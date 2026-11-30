-- Add optional project deadlines while preserving the existing project rows.
-- Keep legacy Deep Work columns for older open app versions; the updated client writes false.
alter table public.projects
  add column if not exists deadline_date date,
  add column if not exists deadline_time time without time zone;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.projects'::regclass
      and conname = 'projects_deadline_time_requires_date'
  ) then
    alter table public.projects
      add constraint projects_deadline_time_requires_date
      check (deadline_time is null or deadline_date is not null);
  end if;
end;
$$;

-- Deep Work-only goal definitions no longer match a supported activity filter.
update public.goals goal
set status = 'archived', updated_at = now()
where goal.status <> 'archived'
  and exists (
    select 1 from public.goal_versions goal_version
    where goal_version.user_id = goal.user_id and goal_version.goal_id = goal.id
      and (goal_version.filters->>'is_deep_work' = 'true'
        or goal_version.filters->>'focus_category' = 'Deep Work')
  );

-- Keep legacy imports working and include deadline fields for newly imported projects.
create or replace function public.import_focusos_data(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  if exists (select 1 from public.projects where user_id = owner_id)
    or exists (select 1 from public.habits where user_id = owner_id)
    or exists (select 1 from public.focus_sessions where user_id = owner_id)
    or exists (select 1 from public.sports where user_id = owner_id)
    or exists (select 1 from public.habit_completions where user_id = owner_id) then
    raise exception 'account_not_empty';
  end if;

  delete from public.weekly_goals where user_id = owner_id;
  delete from public.user_state where user_id = owner_id;

  insert into public.projects (user_id, id, name, description, color, status, created_at, deadline_date, deadline_time)
  select owner_id, item.id, item.name, item.description, item.color, item.status, item.created_at, item.deadline_date, item.deadline_time
  from jsonb_to_recordset(coalesce(payload->'projects', '[]'::jsonb))
    as item(id text, name text, description text, color text, status text, created_at date, deadline_date date, deadline_time time);

  insert into public.habits (user_id, id, name, color, archived, created_at)
  select owner_id, item.id, item.name, item.color, item.archived, item.created_at
  from jsonb_to_recordset(coalesce(payload->'habits', '[]'::jsonb))
    as item(id text, name text, color text, archived boolean, created_at date);

  insert into public.weekly_goals (user_id, id, label, target_minutes, category)
  select owner_id, item.id, item.label, item.target_minutes, item.category
  from jsonb_to_recordset(coalesce(payload->'goals', '[]'::jsonb))
    as item(id text, label text, target_minutes integer, category text);

  insert into public.sports (user_id, id, sport, duration_minutes, date, intensity, notes)
  select owner_id, item.id, item.sport, item.duration_minutes, item.date, item.intensity, item.notes
  from jsonb_to_recordset(coalesce(payload->'sports', '[]'::jsonb))
    as item(id text, sport text, duration_minutes integer, date date, intensity integer, notes text);

  insert into public.focus_sessions (user_id, id, title, category, is_deep_work, project_id,
    start_at, end_at, duration_minutes, duration_seconds, rating, notes)
  select owner_id, item.id, item.title,
    case when item.category = 'Deep Work' then case when item.project_id is null then 'Other' else 'Project' end else item.category end,
    coalesce(item.is_deep_work, item.category = 'Deep Work'), item.project_id,
    item.start_at, item.end_at, item.duration_minutes, item.duration_seconds, item.rating, item.notes
  from jsonb_to_recordset(coalesce(payload->'sessions', '[]'::jsonb))
    as item(id text, title text, category text, is_deep_work boolean, project_id text,
      start_at timestamptz, end_at timestamptz, duration_minutes numeric,
      duration_seconds integer, rating integer, notes text);

  insert into public.habit_completions (user_id, id, habit_id, date)
  select owner_id, item.id, item.habit_id, item.date
  from jsonb_to_recordset(coalesce(payload->'completions', '[]'::jsonb))
    as item(id text, habit_id text, date date);

  insert into public.user_state (user_id, timer_status, title, category, timer_is_deep_work,
    project_id, began_at, started_at, elapsed_ms)
  select owner_id, item.timer_status, item.title,
    case when item.category = 'Deep Work' then case when item.project_id is null then 'Other' else 'Project' end else item.category end,
    coalesce(item.timer_is_deep_work, item.category = 'Deep Work'),
    item.project_id, item.began_at, item.started_at, item.elapsed_ms
  from jsonb_to_recordset(jsonb_build_array(payload->'timer'))
    as item(timer_status text, title text, category text, timer_is_deep_work boolean,
      project_id text, began_at bigint, started_at bigint, elapsed_ms bigint);
end;
$$;
