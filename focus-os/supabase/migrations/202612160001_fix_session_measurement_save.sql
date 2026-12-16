-- Correct the local variable reference when saving focus session measurements.
create or replace function public.save_focus_session_with_measurements(
  session_record jsonb, measurement_values jsonb, confirm_project_change boolean default false
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  target_session_id text := session_record->>'id';
  old_project text;
  existing boolean;
  row_value jsonb;
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  if target_session_id is null or target_session_id = '' then raise exception 'session_id_required'; end if;
  if jsonb_typeof(measurement_values) <> 'array' then raise exception 'measurement_values_must_be_an_array'; end if;
  select project_id into old_project from public.focus_sessions
    where user_id = owner_id and id = target_session_id for update;
  existing := found;
  if existing and old_project is distinct from nullif(session_record->>'project_id', '') then
    if not confirm_project_change and exists (
      select 1 from public.focus_session_measurements m
      where m.user_id = owner_id and m.session_id = target_session_id
    ) then raise exception 'session_measurements_require_explicit_project_change'; end if;
    delete from public.focus_session_measurements m
      where m.user_id = owner_id and m.session_id = target_session_id;
  end if;
  insert into public.focus_sessions (user_id, id, title, category, is_deep_work, project_id, start_at, end_at, duration_minutes, duration_seconds, rating, notes)
  values (owner_id, target_session_id, session_record->>'title', session_record->>'category', false,
    nullif(session_record->>'project_id', ''), (session_record->>'start_at')::timestamptz,
    (session_record->>'end_at')::timestamptz, (session_record->>'duration_minutes')::numeric,
    (session_record->>'duration_seconds')::integer, (session_record->>'rating')::integer, coalesce(session_record->>'notes', ''))
  on conflict (user_id, id) do update set title = excluded.title, category = excluded.category,
    project_id = excluded.project_id, start_at = excluded.start_at, end_at = excluded.end_at,
    duration_minutes = excluded.duration_minutes, duration_seconds = excluded.duration_seconds,
    rating = excluded.rating, notes = excluded.notes;
  delete from public.focus_session_measurements m
    where m.user_id = owner_id and m.session_id = target_session_id;
  for row_value in select value from jsonb_array_elements(measurement_values) loop
    insert into public.focus_session_measurements (user_id, session_id, measurement_id, value)
    values (owner_id, target_session_id, row_value->>'measurement_id', (row_value->>'value')::numeric);
  end loop;
end;
$$;

revoke all on function public.save_focus_session_with_measurements(jsonb, jsonb, boolean) from public, anon;
grant execute on function public.save_focus_session_with_measurements(jsonb, jsonb, boolean) to authenticated;
