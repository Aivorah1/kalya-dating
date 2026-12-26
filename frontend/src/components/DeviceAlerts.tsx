'use client';
import {useEffect, useState} from 'react';
import {apiAuthed,supabase} from '@/lib/supabase';

const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function supported() {
  return window.isSecureContext && 'serviceWorker' in navigator &&
    'PushManager' in window && 'Notification' in window;
}

export default function DeviceAlerts(){
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [available,setAvailable]=useState(false);
  useEffect(()=>{ setAvailable(supported()); },[]);

  async function change(enabled:boolean){
    if (busy || !available) return;
    setBusy(true);
    setNotice('');
    try {
      if (enabled && !key) throw Error('Device alerts are not configured yet.');
      if (enabled && Notification.permission === 'denied') {
        setNotice('Notifications are blocked. Allow them in site settings, then try again.');
        return;
      }
      if (enabled && Notification.permission !== 'granted' && await Notification.requestPermission()!=='granted') {
        throw Error('Notifications are disabled in your browser.');
      }
      const {data:{session}}=await supabase.auth.getSession();
      if (!session) throw Error('Please sign in again.');
      await navigator.serviceWorker.register('/alerts.js');
      const reg=await navigator.serviceWorker.ready;
      const save = async (subscription:PushSubscription, active:boolean) => {
        await apiAuthed('/profiles/device',session.access_token,{
          method:'PUT',body:JSON.stringify({enabled:active,subscription:subscription.toJSON()})
        });
      };
      let sub=await reg.pushManager.getSubscription();
      if (sub && enabled && key) {
        const oldKey = sub.options.applicationServerKey;
        const existing = oldKey && btoa(String.fromCharCode(...new Uint8Array(oldKey)))
          .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
        if (existing && existing!==key) {
          await save(sub,false);
          await sub.unsubscribe();
          sub=null;
        }
      }
      if (enabled) {
        const active=sub || await reg.pushManager.subscribe({applicationServerKey:key,userVisibleOnly:true});
        try { await save(active,true); }
        catch (error) {
          if (!sub) await active.unsubscribe().catch(()=>false);
          throw error;
        }
      } else if (sub) {
        await save(sub,false);
        await sub.unsubscribe();
      }
      setNotice(enabled?'Device alerts enabled.':'Device alerts off.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update device alerts.');
    } finally { setBusy(false); }
  }
  return <aside>
    <p>Device alerts show a generic update without names or messages.</p>
    {!available && <p>Use a browser with Web Push support over HTTPS or localhost.</p>}
    {!key && <p>Device alerts are not available yet. You can still turn off an existing subscription.</p>}
    <button type="button" disabled={busy||!key||!available} onClick={()=>change(true)}>Enable device alerts</button>
    <button type="button" disabled={busy||!available} onClick={()=>change(false)}>Disable device alerts</button>
    <p role="status">{busy?'Updating alerts…':notice}</p>
  </aside>;
}
