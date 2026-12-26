-- Keep feedback generic. No names, report categories, file contents or decline reasons in notices.
create function kalya.member_feedback() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='connection_requests' then
   if old.status='pending' and new.status='declined' and not kalya.blocked(new.recipient_id,new.sender_id) then
     insert into public.notices(owner,kind) select id,'unavailable' from public.profiles
       where id=new.sender_id and social_alerts and is_active and deleted_at is null;
   end if;
 elsif tg_table_name='media_attachments' then
   if old.scan_status='pending' and new.scan_status='rejected' then
     insert into public.notices(owner,kind) values(new.sender_id,'upload_rejected');
   end if;
 elsif tg_table_name='pending_profile_photos' then
   if old.scanned=false and old.revision=new.revision and new.scanned then
     insert into public.notices(owner,kind) values(new.user_id,'photo_review');
   end if;
 end if;
 return new;
end $$;
create trigger connection_feedback after update of status on public.connection_requests
 for each row execute function kalya.member_feedback();
create trigger upload_feedback after update of scan_status on public.media_attachments
 for each row execute function kalya.member_feedback();
create trigger portrait_feedback after update of scanned on public.pending_profile_photos
 for each row execute function kalya.member_feedback();
