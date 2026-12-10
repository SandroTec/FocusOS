-- Reusable measurements are owned by one account, not by an individual goal.
create table public.measurement_definitions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null default gen_random_uuid()::text,
  name text not null check (length(trim(name)) between 1 and 80),
  unit text not null check (length(trim(unit)) between 1 and 40),
  number_type text not null check (number_type in ('integer', 'decimal')),
  help_text text not null default '' check (length(help_text) <= 200),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.project_measurements (
  user_id uuid not null,
  project_id text not null,
  measurement_id text not null,
  active boolean not null default true,
  primary key (user_id, project_id, measurement_id),
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete cascade,
  foreign key (user_id, measurement_id) references public.measurement_definitions(user_id, id)
);

create table public.focus_session_measurements (
  user_id uuid not null,
  session_id text not null,
  measurement_id text not null,
  value numeric not null check (value >= 0 and value < 1000000000000 and scale(value) <= 6),
  primary key (user_id, session_id, measurement_id),
  foreign key (user_id, session_id) references public.focus_sessions(user_id, id) on delete cascade,
  foreign key (user_id, measurement_id) references public.measurement_definitions(user_id, id)
);

alter table public.measurement_definitions enable row level security;
alter table public.project_measurements enable row level security;
alter table public.focus_session_measurements enable row level security;

create policy "Users manage own measurements" on public.measurement_definitions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage own project measurements" on public.project_measurements for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users manage own session measurements" on public.focus_session_measurements for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.measurement_definitions, public.project_measurements, public.focus_session_measurements to authenticated;
revoke all on public.measurement_definitions, public.project_measurements, public.focus_session_measurements from anon;

-- Send decimal amounts as text to preserve their precision in JavaScript.
create view public.focus_session_measurement_values with (security_invoker = true) as
  select user_id, session_id, measurement_id, value::text as value from public.focus_session_measurements;
grant select on public.focus_session_measurement_values to authenticated;
revoke all on public.focus_session_measurement_values from anon;

-- Protect the meaning of recorded values when changing a measurement definition.
create function public.protect_measurement_definition() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.unit <> old.unit or new.number_type <> old.number_type then
    raise exception 'measurement_unit_and_type_are_immutable';
  end if;
  return new;
end;
$$;
create trigger measurement_definition_immutable before update on public.measurement_definitions
  for each row execute function public.protect_measurement_definition();

-- Values must belong to the session's project and respect the declared number type.
create function public.validate_session_measurement() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare measurement_type text;
begin
  select d.number_type into measurement_type
  from public.focus_sessions s
  join public.project_measurements p on p.user_id = s.user_id and p.project_id = s.project_id
  join public.measurement_definitions d on d.user_id = p.user_id and d.id = p.measurement_id
  where s.user_id = new.user_id and s.id = new.session_id and p.measurement_id = new.measurement_id;
  if measurement_type is null then raise exception 'measurement_not_assigned_to_session_project'; end if;
  if measurement_type = 'integer' and new.value <> trunc(new.value) then raise exception 'measurement_requires_integer'; end if;
  return new;
end;
$$;
create trigger session_measurement_valid before insert or update on public.focus_session_measurements
  for each row execute function public.validate_session_measurement();

-- A project change must explicitly handle the session's existing values first.
create function public.protect_session_measurements_on_project_change() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.project_id is distinct from old.project_id and exists (
    select 1 from public.focus_session_measurements m where m.user_id = old.user_id and m.session_id = old.id
  ) then raise exception 'session_measurements_require_explicit_project_change'; end if;
  return new;
end;
$$;
create trigger session_measurements_project_change before update of project_id on public.focus_sessions
  for each row execute function public.protect_session_measurements_on_project_change();

-- Save the session and its complete set of values in one transaction.
create function public.save_focus_session_with_measurements(
  session_record jsonb, measurement_values jsonb, confirm_project_change boolean default false
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  session_id text := session_record->>'id';
  old_project text;
  existing boolean;
  row_value jsonb;
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  if session_id is null or session_id = '' then raise exception 'session_id_required'; end if;
  if jsonb_typeof(measurement_values) <> 'array' then raise exception 'measurement_values_must_be_an_array'; end if;
  select project_id into old_project from public.focus_sessions
    where user_id = owner_id and id = session_id for update;
  existing := found;
  if existing and old_project is distinct from nullif(session_record->>'project_id', '') then
    if not confirm_project_change and exists (
      select 1 from public.focus_session_measurements where user_id = owner_id and focus_session_measurements.session_id = save_focus_session_with_measurements.session_id
    ) then raise exception 'session_measurements_require_explicit_project_change'; end if;
    delete from public.focus_session_measurements where user_id = owner_id and focus_session_measurements.session_id = save_focus_session_with_measurements.session_id;
  end if;
  insert into public.focus_sessions (user_id, id, title, category, is_deep_work, project_id, start_at, end_at, duration_minutes, duration_seconds, rating, notes)
  values (owner_id, session_id, session_record->>'title', session_record->>'category', false,
    nullif(session_record->>'project_id', ''), (session_record->>'start_at')::timestamptz,
    (session_record->>'end_at')::timestamptz, (session_record->>'duration_minutes')::numeric,
    (session_record->>'duration_seconds')::integer, (session_record->>'rating')::integer, coalesce(session_record->>'notes', ''))
  on conflict (user_id, id) do update set title = excluded.title, category = excluded.category,
    project_id = excluded.project_id, start_at = excluded.start_at, end_at = excluded.end_at,
    duration_minutes = excluded.duration_minutes, duration_seconds = excluded.duration_seconds,
    rating = excluded.rating, notes = excluded.notes;
  delete from public.focus_session_measurements where user_id = owner_id and focus_session_measurements.session_id = save_focus_session_with_measurements.session_id;
  for row_value in select value from jsonb_array_elements(measurement_values) loop
    insert into public.focus_session_measurements (user_id, session_id, measurement_id, value)
    values (owner_id, session_id, row_value->>'measurement_id', (row_value->>'value')::numeric);
  end loop;
end;
$$;
revoke all on function public.save_focus_session_with_measurements(jsonb, jsonb, boolean) from public, anon;
grant execute on function public.save_focus_session_with_measurements(jsonb, jsonb, boolean) to authenticated;

-- Attach an existing measurement or create a new definition as one transaction.
create function public.attach_project_measurement(project_key text, definition_record jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  measurement_key text := definition_record->>'id';
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  if not exists (select 1 from public.projects where user_id = owner_id and id = project_key) then
    raise exception 'project_not_found';
  end if;
  if measurement_key is null or measurement_key = '' then raise exception 'measurement_id_required'; end if;
  insert into public.measurement_definitions (user_id, id, name, unit, number_type, help_text)
  values (owner_id, measurement_key, definition_record->>'name', definition_record->>'unit',
    definition_record->>'number_type', coalesce(definition_record->>'help_text', ''))
  on conflict (user_id, id) do nothing;
  if not exists (select 1 from public.measurement_definitions where user_id = owner_id and id = measurement_key and not archived) then
    raise exception 'measurement_not_available';
  end if;
  insert into public.project_measurements (user_id, project_id, measurement_id, active)
  values (owner_id, project_key, measurement_key, true)
  on conflict (user_id, project_id, measurement_id) do update set active = true;
end;
$$;
revoke all on function public.attach_project_measurement(text, jsonb) from public, anon;
grant execute on function public.attach_project_measurement(text, jsonb) to authenticated;

create function public.create_project_with_measurements(project_record jsonb, measurement_records jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid := auth.uid(); measurement_record jsonb; project_key text := project_record->>'id';
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  if jsonb_typeof(measurement_records) <> 'array' then raise exception 'measurement_records_must_be_an_array'; end if;
  insert into public.projects (user_id, id, name, description, color, status, created_at, deadline_date, deadline_time)
  values (owner_id, project_key, project_record->>'name', coalesce(project_record->>'description', ''),
    project_record->>'color', project_record->>'status', (project_record->>'created_at')::date,
    nullif(project_record->>'deadline_date', '')::date, nullif(project_record->>'deadline_time', '')::time);
  for measurement_record in select value from jsonb_array_elements(measurement_records) loop
    perform public.attach_project_measurement(project_key, measurement_record);
  end loop;
end;
$$;
revoke all on function public.create_project_with_measurements(jsonb, jsonb) from public, anon;
grant execute on function public.create_project_with_measurements(jsonb, jsonb) to authenticated;
