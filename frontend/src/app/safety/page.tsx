'use client';
import { Banner } from '@/components/Pearl';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, apiAuthed } from '@/lib/supabase';
import css from '@/components/ProfileSetup.module.css';

export default function Safety() {
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const router = useRouter();
  type Case = {id:string;category:string;status:string;appeals:{state:string}|null};
  const [cases,setCases]=useState<Case[]>();
  async function review(id?:string) {
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)return;
    try{
      if(id){
        const statement=prompt('Explain why the decision should be reviewed.');
        if(!statement)return;
        await apiAuthed('/moderation/appeals/'+id,session.access_token,{method:'PUT',body:JSON.stringify({decision:'appeal',statement})});
      }
      setCases(await apiAuthed<Case[]>('/moderation/mine',session.access_token));
    }catch{alert('Unable to access this review.');}
  }
  return <section className={css.card}>
    <Banner art="shield" label="Help &amp; support"><h1>Safety centre</h1></Banner>

    <p className="notice">If you are in immediate danger, move somewhere safe and contact local emergency services. Reports here are reviewed asynchronously.</p>
    {process.env.NEXT_PUBLIC_SUPPORT_EMAIL&&<a href={'mailto:'+process.env.NEXT_PUBLIC_SUPPORT_EMAIL}>Contact support</a>}
    <div className="columns"><div className="pearl settings"><h2>Report or block</h2>
    <p>Use Report on a profile or request. In a conversation, use Report beside a received message to include just that message. Blocking stops contact in both directions.</p>
    <button className={css.save} onClick={() => router.push('/chats')}>Open conversations</button>
    <button onClick={() => router.push('/profile')}>Manage visibility</button>
    <button onClick={()=>review()}>My reports and appeals</button>
    {cases?.length===0 && <p>No submitted reports.</p>}
    {cases?.map(c=><aside key={c.id}>{c.category} · {c.status}
      {c.appeals ? <p>Appeal · {c.appeals.state}</p> :
        ['resolved','dismissed'].includes(c.status) && <button onClick={()=>review(c.id)}>Appeal decision</button>}
    </aside>)}
    </div><div className="pearl"><h2>Protect your privacy</h2>
    <p>Keep contact details private. Ask for consent before sharing personal information. Never send money to someone you meet here.</p>
    <details><summary>Delete my account</summary>
      <p>Deletion signs you out on all devices and hides your profile immediately. Account data enters a deletion queue. Restricted records may be retained for safety or billing review. Web purchases do not renew. Save your receipts and request any refund before deleting.</p>
      <form onSubmit={async e => {
        e.preventDefault();
        if (busy || !confirm('Request permanent deletion and sign out everywhere?')) return;
        const password = new FormData(e.currentTarget).get('password');
        setBusy(true);
        try {
          const {data:{session}} = await supabase.auth.getSession();
          if (!session) return router.replace('/login');
          await apiAuthed('/profiles/me',session.access_token,{method:'DELETE',body:JSON.stringify({ password, confirm:true })});
          await supabase.auth.signOut({scope:'local'});
          router.replace('/login');
        } catch (err) { setError(err instanceof Error ? err.message : 'Unable to delete account.'); }
        finally {setBusy(false);}
      }}>
        <label>Current password<input name="password" type="password" autoComplete="current-password" required /></label>
        <button aria-label="Request deletion" disabled={busy}>Request deletion</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details></div></div>
  </section>;
}
