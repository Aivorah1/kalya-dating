create table public.web_devices(
 endpoint text primary key, owner uuid not null references public.profiles on delete cascade,
 subscription jsonb not null, registered_at timestamptz default now()
);
create table public.delivery_queue(
 notice uuid references public.notices on delete cascade,
 endpoint text references public.web_devices on delete cascade,
 attempts int default 0, next_attempt timestamptz default now(),
 primary key(notice,endpoint)
);
alter table public.web_devices enable row level security;
alter table public.delivery_queue enable row level security;
revoke all on public.web_devices,public.delivery_queue from public,anon,authenticated;
grant select,update,insert,delete on public.web_devices,public.delivery_queue to service_role;
create function kalya.queue_push() returns trigger language plpgsql as $$
begin
 insert into public.delivery_queue(notice,endpoint)
 select new.id,endpoint from public.web_devices where owner=new.owner;
 return new;
end $$;
create trigger push_notice after insert on public.notices for each row execute function kalya.queue_push();
create function kalya.clear_push() returns trigger language plpgsql as $$
begin
 delete from public.web_devices where owner=new.id;
 return new;
end $$;
create trigger clear_push after update of is_active on public.profiles for each row when (not new.is_active) execute function kalya.clear_push();
create function kalya.reset_device() returns trigger language plpgsql as $$
begin
 delete from public.delivery_queue where endpoint=old.endpoint;
 return new;
end $$;
create trigger rebind_device before update on public.web_devices for each row execute function kalya.reset_device();
