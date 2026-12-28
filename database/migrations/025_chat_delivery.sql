create or replace function public.begin_upload(person uuid, room uuid, format text, size_bytes int) returns uuid language plpgsql as $$
declare ticket uuid;
begin
 delete from public.upload_tickets where expires<now();
 perform id from public.profiles where id=person for update;
 perform kalya.check_chat(person,room);
 if (select count(*) from public.upload_tickets where actor=person and result is null)>=3 then
   raise exception 'Too many unfinished uploads. Try again in a few minutes.';
 end if;
 insert into public.upload_tickets(actor,cid,mime,bytes) values(person,room,format,size_bytes) returning id into ticket;
 return ticket;
end $$;

-- Both legacy and staged uploads arrive here after MediaService validation.
-- Keep existing pending files private. No retroactive sends.
create or replace function public.hold_upload(actor uuid,cid uuid,kind public.media_type,mime text,bytes int,payload text)
returns uuid language plpgsql as $$
declare aid uuid:=gen_random_uuid(); mid uuid;
begin
  perform id from public.profiles where id=actor for update;
  perform kalya.check_chat(actor,cid);
  insert into public.messages(chat_id,sender_id,content)
    values(cid,actor,case when kind='voice_note' then 'Voice note' else 'Shared '||kind::text end)
    returning id into mid;
  insert into public.media_attachments(id,message_id,chat_id,sender_id,media_type,storage_path,file_size_bytes,mime_type,scan_status)
    values(aid,mid,cid,actor,kind,aid::text,bytes,mime,'validated');
  insert into kalya.uploads values(aid,payload);
  return aid;
end $$;

create or replace function public.read_upload(actor uuid,mid uuid) returns jsonb language plpgsql as $$
declare a public.media_attachments;
begin
  select * into a from public.media_attachments where message_id=mid and not is_deleted and scan_status in ('clean','validated');
  if not found or not exists(select from public.messages where id=mid and not is_deleted) then raise exception 'Unavailable'; end if;
  perform kalya.check_chat(actor,a.chat_id);
  return (select jsonb_build_object('mime',a.mime_type,'payload',payload) from kalya.uploads where id=a.id);
end $$;
