alter table public.profiles add column companion_history boolean not null default false;
create function public.ai_allowance(actor uuid,cap int) returns boolean language plpgsql as $$
declare day_start timestamptz:=date_trunc('day',now(),'UTC');
begin
 if cap is null or cap<=0 then return false; end if;
 insert into public.quota_usage(user_id,quota_type,period_start,period_end,used,"limit")
 values(actor,'ai_daily',day_start,day_start+interval '24 hours',1,cap)
 on conflict(user_id,quota_type,period_start) do update set used=quota_usage.used+1,"limit"=cap
 where quota_usage.used<cap;
 return found;
end $$;
create function public.pending_scan() returns table(aid uuid,mime text,body text) language sql as $$
 select a.id,a.mime_type,u.payload from public.media_attachments a join kalya.uploads u on u.id=a.id
 where a.scan_status='pending' and not a.is_deleted order by a.created_at limit 1
$$;
create function public.scan_result(aid uuid,normalized text,mime text) returns void language plpgsql as $$
begin
 if normalized is not null then
   update kalya.uploads u set payload=normalized from public.media_attachments a
     where u.id=aid and a.id=aid and a.scan_status='pending' and a.mime_type=mime;
   if not found then return; end if;
   update public.media_attachments set file_size_bytes=octet_length(decode(normalized,'base64')) where id=aid;
 end if;
 perform public.release_upload(aid,normalized is not null);
end $$;
revoke all on function public.ai_allowance,public.pending_scan,public.scan_result from public,anon,authenticated;
grant execute on function public.ai_allowance,public.pending_scan,public.scan_result to service_role;
create function kalya.remove_stale_uploads() returns void language sql as $$
 delete from kalya.uploads where id in (select a.id from public.media_attachments a left join public.messages m on m.id=a.message_id
 where a.is_deleted or m.is_deleted or a.scan_status in ('flagged','rejected'))
$$;
