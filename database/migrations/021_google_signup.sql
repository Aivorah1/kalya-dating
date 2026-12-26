-- Google does not supply a birth date. Incomplete accounts cannot enter discovery.
alter table public.profiles alter column date_of_birth drop not null;
alter table public.profiles add constraint adult_requires_birth_date
  check (date_of_birth is not null or is_age_verified is false);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, extensions as $$
declare
  google boolean := coalesce(new.raw_app_meta_data->>'provider' = 'google', false);
begin
  if not google and new.raw_user_meta_data->>'date_of_birth' is null then
    raise exception 'Birth date required';
  end if;
  insert into public.profiles (id, display_name, date_of_birth, gender)
  values (new.id,
    case when google then 'New User'
         else coalesce(new.raw_user_meta_data->>'display_name','New User') end,
    case when not google then (new.raw_user_meta_data->>'date_of_birth')::date end,
    case when google then 'prefer_not_to_say'::public.user_gender
         else coalesce((new.raw_user_meta_data->>'gender')::public.user_gender,'prefer_not_to_say') end);
  insert into public.discovery_preferences (user_id) values (new.id);
  return new;
end;
$$;
