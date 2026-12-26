create policy "Calls require an open chat" on public.call_sessions as restrictive for select to authenticated
  using (exists(select from public.chats where id=chat_id));
create function public.connect_call(actor uuid,sid uuid) returns void language plpgsql as $$
declare c public.call_sessions; day_start timestamptz:=date_trunc('day',now(),'UTC'); cap int;
begin
  select * into c from public.call_sessions where id=sid and actor in (caller_id,callee_id) for update;
  if not found then raise exception 'Unavailable'; end if;
  perform kalya.check_chat(actor,c.chat_id);
  if c.status='connected' then return; end if;
  if c.status<>'accepted' or c.answer_sdp is null then raise exception 'Call not answered'; end if;
  cap:=case kalya.current_plan(c.caller_id) when 'elite' then 2 when 'premium' then -1 else 0 end;
  if cap=0 then raise exception 'Upgrade required'; end if;
  insert into public.call_quota_usage(user_id,partner_id,period_start,period_end,used,"limit")
    values(c.caller_id,c.callee_id,day_start,day_start+interval '24 hours',1,cap)
    on conflict(user_id,partner_id,period_start) do update set used=call_quota_usage.used+1,"limit"=cap
    where cap=-1 or call_quota_usage.used<cap;
  if not found then raise exception 'Call limit reached'; end if;
  update public.call_sessions set status='connected',started_at=now() where id=sid;
end $$;
revoke all on function public.connect_call from public,anon,authenticated;
grant execute on function public.connect_call to service_role;

-- Private quarantine. A trusted scanner must validate and sanitize the bytes before release.
create table kalya.uploads (
  id uuid primary key references public.media_attachments on delete cascade,
  payload text not null
);
grant select,insert,update,delete on kalya.uploads to service_role;
create function public.hold_upload(actor uuid,cid uuid,kind public.media_type,mime text,bytes int,payload text)
returns uuid language plpgsql as $$
declare aid uuid:=gen_random_uuid(); cap int; cutoff timestamptz;
begin
  perform id from public.profiles where id=actor for update;
  perform kalya.check_chat(actor,cid);
  cap:=case kalya.current_plan(actor) when 'free' then 10 when 'elite' then 20 end;
  cutoff:=case when cap=20 then date_trunc('day',now(),'UTC') else '-infinity'::timestamptz end;
  if (select count(*) from public.media_attachments where sender_id=actor and created_at>=cutoff
    and scan_status in ('clean','pending'))>=coalesce(cap,1000) then raise exception 'Attachment limit reached'; end if;
  insert into public.media_attachments(id,chat_id,sender_id,media_type,storage_path,file_size_bytes,mime_type)
    values(aid,cid,actor,kind,aid::text,bytes,mime);
  insert into kalya.uploads values(aid,payload);
  return aid;
end $$;
create function public.release_upload(aid uuid,clean boolean) returns void language plpgsql as $$
declare a public.media_attachments; mid uuid;
begin
  select * into a from public.media_attachments where id=aid and scan_status='pending' for update;
  if not found then return; end if;
  if not clean then
    update public.media_attachments set scan_status='rejected' where id=aid;
    delete from kalya.uploads where id=aid;
    return;
  end if;
  perform kalya.check_chat(a.sender_id,a.chat_id);
  if a.media_type='voice_note' then
    mid:=(public.message_send(a.sender_id,a.chat_id,'Voice note',aid)->>'id')::uuid;
  else
    insert into public.messages(chat_id,sender_id,content) values(a.chat_id,a.sender_id,'Shared '||a.media_type::text) returning id into mid;
  end if;
  update public.media_attachments set scan_status='clean',message_id=mid where id=aid;
end $$;
create function public.read_upload(actor uuid,mid uuid) returns jsonb language plpgsql as $$
declare a public.media_attachments;
begin
  select * into a from public.media_attachments where message_id=mid and not is_deleted and scan_status='clean';
  if not found or not exists(select from public.messages where id=mid and not is_deleted) then raise exception 'Unavailable'; end if;
  perform kalya.check_chat(actor,a.chat_id);
  return (select jsonb_build_object('mime',a.mime_type,'payload',payload) from kalya.uploads where id=a.id);
end $$;
revoke all on function public.hold_upload,public.read_upload,public.release_upload from public,anon,authenticated;
grant execute on function public.hold_upload,public.read_upload,public.release_upload to service_role;
