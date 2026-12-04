begin;

create table public.user_weather_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  location_label text not null check (length(btrim(location_label)) between 1 and 120)
);

alter table public.user_weather_preferences enable row level security;

revoke all on table public.user_weather_preferences from public, anon, authenticated;
grant select on table public.user_weather_preferences to authenticated;
grant insert (user_id, latitude, longitude, location_label)
  on public.user_weather_preferences to authenticated;
grant update (latitude, longitude, location_label)
  on public.user_weather_preferences to authenticated;

create policy user_weather_preferences_select_self
  on public.user_weather_preferences for select to authenticated
  using (user_id = (select auth.uid()));

create policy user_weather_preferences_insert_self
  on public.user_weather_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy user_weather_preferences_update_self
  on public.user_weather_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

commit;
