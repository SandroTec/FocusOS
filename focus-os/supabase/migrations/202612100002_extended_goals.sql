-- Extend existing goal definitions while preserving all historical rows.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.goal_versions'::regclass and contype = 'c'
      and (pg_get_constraintdef(oid) like '%metric%' or pg_get_constraintdef(oid) like '%period%')
  loop execute format('alter table public.goal_versions drop constraint %I', c.conname); end loop;
end;
$$;

alter table public.goal_versions
  add constraint goal_version_supported_metric check (
    (activity_domain = 'focus' and metric in ('minutes', 'sessions', 'days', 'measurement')) or
    (activity_domain = 'sport' and metric in ('minutes', 'sessions', 'days')) or
    (activity_domain = 'habit' and metric in ('completions', 'days'))
  ),
  add constraint goal_version_supported_period check (period in ('week', 'month', 'once')),
  add constraint goal_version_period_start check (
    period = 'once' or (period = 'week' and extract(isodow from effective_from) = 1)
    or (period = 'month' and extract(day from effective_from) = 1)
  );

-- Validate direct table writes as well as application RPC calls.
create function public.validate_extended_goal() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare project_key text; measurement_key text := new.filters->>'measurement_id';
begin
  if new.filters ? 'end_date' and (new.period <> 'once' or (new.filters->>'end_date')::date < new.effective_from) then
    raise exception 'invalid_goal_end_date';
  end if;
  if new.filters ? 'every_day' and (new.metric <> 'days' or jsonb_typeof(new.filters->'every_day') <> 'boolean') then
    raise exception 'invalid_every_day_goal';
  end if;
  if new.filters ? 'project_ids' then
    if new.activity_domain <> 'focus' or jsonb_typeof(new.filters->'project_ids') <> 'array' then raise exception 'invalid_goal_projects'; end if;
    for project_key in select jsonb_array_elements_text(new.filters->'project_ids') loop
      if not exists (select 1 from public.projects where user_id = new.user_id and id = project_key) then raise exception 'project_not_owned_by_user'; end if;
      if new.metric = 'measurement' and not exists (
        select 1 from public.project_measurements where user_id = new.user_id and project_id = project_key and measurement_id = measurement_key
      ) then raise exception 'project_measurement_incompatible'; end if;
    end loop;
  end if;
  if new.metric = 'measurement' and (new.activity_domain <> 'focus' or measurement_key is null
    or coalesce(jsonb_array_length(coalesce(new.filters->'project_ids', '[]'::jsonb)), 0) = 0
    or not exists (select 1 from public.measurement_definitions where user_id = new.user_id and id = measurement_key)) then
    raise exception 'invalid_goal_measurement';
  end if;
  if new.metric = 'measurement' and (new.target_value > 1000000000 or scale(new.target_value) > 6) then
    raise exception 'invalid_measurement_goal_target';
  end if;
  return new;
end;
$$;
create trigger goal_version_extended_valid before insert or update on public.goal_versions
  for each row execute function public.validate_extended_goal();

-- Historical goal project filters must not silently become dangling references.
create function public.protect_goal_project_history() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from public.goal_versions where user_id = old.user_id and filters->'project_ids' ? old.id) then
    raise exception 'project_referenced_by_goal_history';
  end if;
  return old;
end;
$$;
create trigger protect_goal_project_history before delete on public.projects
  for each row execute function public.protect_goal_project_history();

-- Project link changes can create a newer revision for an earlier effective date.
-- Revise the chronologically latest definition rather than the largest revision number.
do $$
declare definition text;
begin
  select pg_get_functiondef('public.revise_goal(text,jsonb)'::regprocedure) into definition;
  if strpos(definition, 'order by gv.revision desc limit 1 for update') = 0 then
    raise exception 'unexpected_revise_goal_definition';
  end if;
  execute replace(definition, 'order by gv.revision desc limit 1 for update',
    'order by gv.effective_from desc, gv.revision desc limit 1 for update');
end;
$$;

-- Adds a project from the beginning of the current goal period without changing older periods.
create function public.link_project_to_goal(goal_key text, project_key text)
returns void language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid := auth.uid(); v public.goal_versions%rowtype; boundary date; old_until date; next_revision integer; local_day date;
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  perform 1 from public.goals where user_id = owner_id and id = goal_key and status = 'active' for update;
  if not found then raise exception 'active_goal_not_found'; end if;
  if not exists (select 1 from public.projects where user_id = owner_id and id = project_key) then raise exception 'project_not_found'; end if;
  select * into v from public.goal_versions where user_id = owner_id and goal_id = goal_key
    and effective_from <= (now() at time zone time_zone)::date
    and (effective_until is null or effective_until >= (now() at time zone time_zone)::date)
    order by effective_from desc limit 1 for update;
  if not found or v.activity_domain <> 'focus' then raise exception 'compatible_focus_goal_not_found'; end if;
  if v.metric = 'measurement' and not exists (select 1 from public.project_measurements
    where user_id = owner_id and project_id = project_key and measurement_id = v.filters->>'measurement_id' and active) then
    raise exception 'project_measurement_incompatible';
  end if;
  if not (v.filters ? 'project_ids') or jsonb_array_length(v.filters->'project_ids') = 0 then return; end if;
  if v.filters->'project_ids' ? project_key then return; end if;
  local_day := (now() at time zone v.time_zone)::date;
  boundary := case when v.period = 'week' then local_day - (extract(isodow from local_day)::integer - 1)
    when v.period = 'month' then date_trunc('month', local_day)::date else v.effective_from end;
  if boundary < v.effective_from then boundary := v.effective_from; end if;
  if v.effective_from < boundary then
    old_until := v.effective_until;
    update public.goal_versions set effective_until = boundary - 1 where user_id = owner_id and id = v.id;
    select coalesce(max(revision), 0) + 1 into next_revision from public.goal_versions where user_id = owner_id and goal_id = goal_key;
    insert into public.goal_versions (user_id, goal_id, revision, title, activity_domain, metric, target_value, period, filters, effective_from, effective_until, time_zone)
    values (owner_id, goal_key, next_revision, v.title, v.activity_domain, v.metric, v.target_value, v.period,
      jsonb_set(v.filters, '{project_ids}', (v.filters->'project_ids') || to_jsonb(project_key)), boundary, old_until, v.time_zone);
  else
    update public.goal_versions set filters = jsonb_set(filters, '{project_ids}', (filters->'project_ids') || to_jsonb(project_key))
      where user_id = owner_id and id = v.id;
  end if;
  update public.goal_versions set filters = jsonb_set(filters, '{project_ids}', (filters->'project_ids') || to_jsonb(project_key))
    where user_id = owner_id and goal_id = goal_key and effective_from > boundary
      and filters ? 'project_ids' and not (filters->'project_ids' ? project_key);
  update public.goals set updated_at = now() where user_id = owner_id and id = goal_key;
end;
$$;
revoke all on function public.link_project_to_goal(text, text) from public, anon;
grant execute on function public.link_project_to_goal(text, text) to authenticated;

-- Replaces the project selection from the start of the active period onward.
create function public.set_goal_projects(goal_key text, project_ids jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid := auth.uid(); v public.goal_versions%rowtype; boundary date; old_until date; next_revision integer; local_day date;
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  if jsonb_typeof(project_ids) <> 'array' then raise exception 'invalid_goal_projects'; end if;
  perform 1 from public.goals where user_id = owner_id and id = goal_key for update;
  if not found then raise exception 'goal_not_found'; end if;
  select * into v from public.goal_versions where user_id = owner_id and goal_id = goal_key
    and effective_from <= (now() at time zone time_zone)::date
    and (effective_until is null or effective_until >= (now() at time zone time_zone)::date)
    order by effective_from desc limit 1 for update;
  if not found or v.activity_domain <> 'focus' then raise exception 'compatible_focus_goal_not_found'; end if;
  if coalesce(v.filters->'project_ids', '[]'::jsonb) = project_ids then return; end if;
  local_day := (now() at time zone v.time_zone)::date;
  boundary := case when v.period = 'week' then local_day - (extract(isodow from local_day)::integer - 1)
    when v.period = 'month' then date_trunc('month', local_day)::date else v.effective_from end;
  if boundary < v.effective_from then boundary := v.effective_from; end if;
  if v.effective_from < boundary then
    old_until := v.effective_until;
    update public.goal_versions set effective_until = boundary - 1 where user_id = owner_id and id = v.id;
    select coalesce(max(revision), 0) + 1 into next_revision from public.goal_versions where user_id = owner_id and goal_id = goal_key;
    insert into public.goal_versions (user_id, goal_id, revision, title, activity_domain, metric, target_value, period, filters, effective_from, effective_until, time_zone)
    values (owner_id, goal_key, next_revision, v.title, v.activity_domain, v.metric, v.target_value, v.period,
      jsonb_set(v.filters, '{project_ids}', project_ids), boundary, old_until, v.time_zone);
  else
    update public.goal_versions set filters = jsonb_set(filters, '{project_ids}', project_ids) where user_id = owner_id and id = v.id;
  end if;
  update public.goal_versions set filters = jsonb_set(filters, '{project_ids}', project_ids)
    where user_id = owner_id and goal_id = goal_key and effective_from > boundary and activity_domain = 'focus';
  update public.goals set updated_at = now() where user_id = owner_id and id = goal_key;
end;
$$;
revoke all on function public.set_goal_projects(text, jsonb) from public, anon;
grant execute on function public.set_goal_projects(text, jsonb) to authenticated;

create function public.revise_goal_with_projects(goal_key text, goal_record jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid := auth.uid(); v public.goal_versions%rowtype; selected_projects jsonb;
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  perform 1 from public.goals where user_id = owner_id and id = goal_key for update;
  if not found then raise exception 'goal_not_found'; end if;
  select * into v from public.goal_versions where user_id = owner_id and goal_id = goal_key
    and effective_from <= (now() at time zone time_zone)::date
    and (effective_until is null or effective_until >= (now() at time zone time_zone)::date)
    order by effective_from desc limit 1;
  if not found then raise exception 'active_goal_version_not_found'; end if;
  selected_projects := coalesce(goal_record->'filters'->'project_ids', '[]'::jsonb);
  if v.activity_domain = 'focus' and goal_record->>'activity_domain' = 'focus'
    and coalesce(v.filters->'project_ids', '[]'::jsonb) <> selected_projects then
    perform public.set_goal_projects(goal_key, selected_projects);
  end if;
  if v.period = 'once' then
    update public.goal_versions set title = goal_record->>'title', activity_domain = goal_record->>'activity_domain',
      metric = goal_record->>'metric', target_value = (goal_record->>'target_value')::numeric,
      filters = coalesce(goal_record->'filters', '{}'::jsonb), time_zone = goal_record->>'time_zone'
    where user_id = owner_id and id = v.id;
    update public.goals set updated_at = now() where user_id = owner_id and id = goal_key;
  else perform public.revise_goal(goal_key, goal_record); end if;
end;
$$;
revoke all on function public.revise_goal_with_projects(text, jsonb) from public, anon;
grant execute on function public.revise_goal_with_projects(text, jsonb) to authenticated;

-- Creating the project, measurements, and goal links either succeeds together or rolls back.
create function public.create_project_with_measurements_and_goals(project_record jsonb, measurement_records jsonb, goal_ids jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare goal_key text;
begin
  if jsonb_typeof(goal_ids) <> 'array' then raise exception 'goal_ids_must_be_an_array'; end if;
  perform public.create_project_with_measurements(project_record, measurement_records);
  for goal_key in select jsonb_array_elements_text(goal_ids) loop
    perform public.link_project_to_goal(goal_key, project_record->>'id');
  end loop;
end;
$$;
revoke all on function public.create_project_with_measurements_and_goals(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.create_project_with_measurements_and_goals(jsonb, jsonb, jsonb) to authenticated;
