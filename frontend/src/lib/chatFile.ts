import { apiAuthed } from './supabase';

export async function chatFile(mid:string,token:string,signal?:AbortSignal) {
  const file=await apiAuthed<{mime:string;payload?:string;url?:string}>('/media/'+mid,token,{signal});
  if(file.url){
    const response=await fetch(file.url,{signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok) throw Error('Attachment unavailable');
    return {mime:file.mime,blob:await response.blob()};
  }
  if(!file.payload) throw Error('Attachment unavailable');
  const bytes=Uint8Array.from(atob(file.payload),c=>c.charCodeAt(0));
  return {mime:file.mime,blob:new Blob([bytes],{type:file.mime})};
}
