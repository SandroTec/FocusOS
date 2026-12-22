-- Store only the optional repository link; GitHub remains the source for metadata.
alter table public.projects add column if not exists github_url text;

-- Preserve the link when a project and its measurements are created atomically.
create or replace function public.create_project_with_measurements(project_record jsonb, measurement_records jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid := auth.uid(); measurement_record jsonb; project_key text := project_record->>'id';
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  if jsonb_typeof(measurement_records) <> 'array' then raise exception 'measurement_records_must_be_an_array'; end if;
  insert into public.projects (user_id, id, name, description, color, status, created_at, deadline_date, deadline_time, github_url)
  values (owner_id, project_key, project_record->>'name', coalesce(project_record->>'description', ''),
    project_record->>'color', project_record->>'status', (project_record->>'created_at')::date,
    nullif(project_record->>'deadline_date', '')::date, nullif(project_record->>'deadline_time', '')::time,
    nullif(project_record->>'github_url', ''));
  for measurement_record in select value from jsonb_array_elements(measurement_records) loop
    perform public.attach_project_measurement(project_key, measurement_record);
  end loop;
end;
$$;
