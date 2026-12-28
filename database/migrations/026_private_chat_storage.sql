-- Dedicated private bucket. Standalone PostgreSQL install drills have no Storage schema.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    values ('kalya-chat','kalya-chat',false,26214400,
      array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime',
            'audio/mp4','audio/webm','audio/ogg','application/pdf'])
    on conflict (id) do nothing;
    if exists(select from storage.buckets where id='kalya-chat' and public) then
      raise exception 'Chat bucket must be private';
    end if;
  end if;
end $$;

-- Only the API can publish a normalized object. Serialize competing retries.
create function public.publish_chat_file(person uuid,ticket uuid,digest text,kind public.media_type,
  format text,object_id uuid,byte_count int) returns uuid language plpgsql as $$
declare t public.upload_tickets; mid uuid;
begin
  select * into t from public.upload_tickets where actor=person and id=ticket and expires>now() for update;
  if not found or (t.checksum is not null and t.checksum<>digest) then raise exception 'Upload unavailable'; end if;
  if t.result is not null then return t.result; end if;
  perform kalya.check_chat(person,t.cid);
  insert into public.messages(chat_id,sender_id,content)
    values(t.cid,person,case when kind='voice_note' then 'Voice note' else 'Shared '||kind::text end)
    returning id into mid;
  insert into public.media_attachments(id,message_id,chat_id,sender_id,media_type,storage_path,file_size_bytes,mime_type,scan_status)
    values(object_id,mid,t.cid,person,kind,'files/'||object_id,byte_count,format,'validated');
  update public.upload_tickets set checksum=digest,result=object_id,payload=null where id=ticket;
  return object_id;
end $$;

create or replace function public.read_upload(actor uuid,mid uuid) returns jsonb language plpgsql as $$
declare a public.media_attachments;
begin
  select * into a from public.media_attachments where message_id=mid and not is_deleted and scan_status in ('clean','validated');
  if not found or not exists(select from public.messages where id=mid and not is_deleted) then raise exception 'Unavailable'; end if;
  perform kalya.check_chat(actor,a.chat_id);
  if a.storage_path='files/'||a.id then
    return jsonb_build_object('mime',a.mime_type,'path',a.storage_path);
  end if;
  return (select jsonb_build_object('mime',a.mime_type,'payload',payload) from kalya.uploads where id=a.id);
end $$;

-- Return keys only. Storage API removal also removes the backing objects.
create function public.stale_chat_files() returns table(path text)
language plpgsql security definer set search_path='' as $$
begin
  return query select o.name from storage.objects o
    where o.bucket_id='kalya-chat' and (
      (o.name like 'incoming/%' and o.created_at < now()-interval '15 minutes')
      or (o.name like 'files/%' and o.created_at < now()-interval '15 minutes'
        and not exists(select from public.media_attachments a join public.messages m on m.id=a.message_id
          where a.storage_path=o.name and not a.is_deleted and not m.is_deleted)))
    order by o.created_at limit 100;
end $$;
revoke all on function public.publish_chat_file,public.stale_chat_files from public,anon,authenticated;
grant execute on function public.publish_chat_file,public.stale_chat_files to service_role;
notify pgrst,'reload schema';
