create table public.appearance_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_slot smallint not null default 0 check (active_slot between 0 and 2),
  profiles jsonb not null check (jsonb_typeof(profiles) = 'array' and jsonb_array_length(profiles) = 3)
);

alter table public.appearance_preferences enable row level security;
grant select, insert, update, delete on public.appearance_preferences to authenticated;
create policy "Users manage their own appearance" on public.appearance_preferences
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
