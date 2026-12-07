alter table public.appearance_preferences drop constraint if exists appearance_preferences_active_slot_check;
alter table public.appearance_preferences add constraint appearance_preferences_active_slot_check check (active_slot between 0 and 3);
alter table public.appearance_preferences alter column active_slot set default 3;
