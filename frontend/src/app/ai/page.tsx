'use client';

import { Icon } from '@/components/Icon';
import { Jewel } from '@/components/Pearl';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, apiAuthed } from '@/lib/supabase';

import {Answer,Cards,Feedback,Preferences,problem} from '@/components/AiControls';
interface AiMessage {
  answer?:Answer;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
}

export default function AiPage() {
  const router = useRouter();
  type Settings={personal:boolean;sharing:boolean;save:boolean};
  const [settings,setSettings]=useState<Settings>();
  const [saving,setSaving]=useState(false);
  const historyVersion=useRef(0);
  async function update(key:keyof Settings,value:boolean){
    if(!settings||saving)return;
    if(!value&&key!=='sharing'&&!confirm('Turn off history and delete all saved entries for this assistant?'))return;
    setSaving(true);
    try{
      setSettings(await apiAuthed<Settings>('/ai/privacy',session.access_token,{method:'POST',body:JSON.stringify({[key]:value})}));
      if(key==='personal'&&!value){historyVersion.current++;setMessages([]);}
    }catch{setError('Could not save settings. Try again.');}finally{setSaving(false);}
  }
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState<any>(null);
  const [showPlans, setShowPlans] = useState(false);
  const [plan, setPlan] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const version=++historyVersion.current;
    let disposed=false;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if(disposed||version!==historyVersion.current)return;
      setSession(session);
      if (session) {
        apiAuthed<Settings>('/ai/privacy',session.access_token).then(async prefs=>{
          if(disposed||version!==historyVersion.current)return;
          setSettings(prefs);
          if(!prefs.personal)return;
          const rows=await apiAuthed<{question:string;answer:string}[]>('/ai/personal/history',session.access_token);
          if(disposed||version!==historyVersion.current)return;
          setMessages(previous=>[...rows.flatMap(row=>[{role:'user' as const,content:row.question},
            {role:'assistant' as const,content:row.answer}]),...previous]);
        }).catch(()=>setError('Could not load AI settings.'));
        // Check plan entitlement
        apiAuthed('/billing/entitlements', session.access_token)
          .then((ent: any) => setPlan(ent.plan))
          .catch(() => {setPlan('unknown'); setError('Unable to check your plan. Please refresh.');});
        setMessages([
          {
            role: 'assistant',
            content:
              "Check profiles or choose a chat.",
          },
        ]);
      }
    });
    return ()=>{disposed=true;};
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading || saving || !session) return;

    if (!plan) return;
    setShowPlans(false);
    const userMsg = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userMsg }]);
    setLoading(true);
    setError('');

    try {
      const response = await apiAuthed<Answer>('/ai/personal', session.access_token, {
        method: 'POST',
        body: JSON.stringify({message:userMsg,actionId:crypto.randomUUID(),previousKind:messages.at(-1)?.answer?.kind,
          previous:(settings?.personal||/^(shorter|make (it|that)|rewrite|softer|in (telugu|hindi)|too long)/i.test(userMsg)) && messages.at(-1)?.answer?.provider!=='local' ? messages.at(-1)?.answer?.text.slice(0,600) : undefined}),
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: response.text, answer:response, provider: response.provider },
      ]);
    } catch (err: any) {
      setShowPlans(err.code==='upgrade');setError(problem(err));
      setInput(userMsg);
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  const clearHistory = async () => {
    if(loading||saving||!settings||!confirm('Delete your personal AI history?'))return;
    setSaving(true);
    try{
      await apiAuthed('/ai/personal/history',session.access_token,{method:'DELETE'});
      historyVersion.current++;
    }
    catch{setError('Deletion failed. Try again.');return;}
    finally{setSaving(false);}
    setMessages([
      {
        role: 'assistant',
        content: 'History cleared. How can I help? 💬',
      },
    ]);
  };

  if (!session) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p className="checking" role="status">Loading…</p>
      </div>
    );
  }

  const isEntitled = plan === 'premium';

  return (
    <div className="assistant"
      style={{
        height: 'calc(100dvh - 110px)', minHeight:320,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--canvas)',
      }}
    >
      {/* Header */}
      <div
        style={{
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',flexWrap:'wrap',
          flexShrink: 0,
        }}
      >
        <button
          aria-label="Back to overview" onClick={() => router.push('/overview')}
          style={{
            background: 'none',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
            padding: '8px 12px',
            borderRadius: '10px',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          ←
        </button>
        <div
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '50%',
            background: 'var(--secondary-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '20px',
          }}
        >
          <Icon name="AI"/>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600, fontSize: '16px' }}>KALYA AI Assistant</div>
          <div
            style={{
              fontSize: '11px',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: 'var(--primary)',
                display: 'inline-block',
              }}
            />
            AI — not a real person
          </div>
        </div>
        {(plan==='free'||plan==='elite') && <button type="button" className="outline" style={{padding:'6px 10px',fontSize:12}}
          onClick={()=>router.push('/subscription?plan=premium')}>Upgrade to Premium</button>}
        <button
          onClick={clearHistory}
          style={{
            background: 'none',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
            padding: '8px 12px',
            borderRadius: '10px',
            cursor: 'pointer',
            fontSize: '12px',
          }}
        >
          Clear
        </button>
        <button
          onClick={() => router.push('/ai/companion')}
          style={{
            background: 'var(--secondary-surface)',
            border: '1px solid var(--border)',
            color: 'var(--primary)',
            padding: '8px 12px',
            borderRadius: '10px',
            cursor: 'pointer',
            fontSize: '12px',
            fontWeight: 500,
          }}
        >
          Companion →
        </button>
      </div>

      {/* Upgrade banner for Free users */}
      {showPlans && !isEntitled && (
        <div
          style={{
            background: 'var(--secondary-surface)',
            borderBottom: '1px solid var(--border)',
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexShrink: 0, flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
            Personal AI is a Premium feature.
          </div>
          <button
            onClick={() => router.push('/subscription?plan=premium')}
            style={{
              background: 'var(--primary)',
              color: 'var(--surface)',
              border: 'none',
              padding: '6px 14px',
              borderRadius: '12px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            View Premium
          </button>
          <button onClick={()=>setShowPlans(false)}>Not now</button>
        </div>
      )}

      <details style={{padding:'12px 16px',maxHeight:'40vh',overflow:'auto'}}>
        <summary>Privacy, preferences and history</summary><Preferences token={session.access_token}/>
        <p>Live lookups stay in KALYA. New profiles are unseen in the past 24 hours. Gemini or Groq receives generation requests. Rewrites reuse the last reply. With history enabled it can also inform follow-ups. Only messages you select and approve are shared for chat assistance.
          Personal history keeps up to 50 exchanges. Turn history off to erase it.</p>
        {settings&&(['personal','sharing','save'] as const).map(key=><label style={{display:'block',padding:10}} key={key}>
          <input type="checkbox" checked={settings[key]} disabled={saving||loading}
            onChange={e=>update(key,e.target.checked)}/> {{personal:'Save personal history',sharing:'Allow selected messages after confirmation',save:'Save companion history'}[key]}
        </label>)}
      </details>
      {/* Messages */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {messages.length <= 1 && !input && <div className="ai-intro">
          <Jewel art="spark"/><h1>How can I help?</h1>
          <p>I’m an AI assistant, not a real person.</p>
          {['New profiles','Requests','Starting a chat','Dating safety'].map(topic=>
            <button key={topic} disabled={loading} onClick={()=>setInput(topic)}>{topic}</button>)}
        </div>}
        {messages.map((m, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: m.role === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '85%',
            }}
          >
            <div
              style={{
                display:m.content?'block':'none',background: m.role === 'user' ? 'var(--cta)' : 'var(--surface)',
                color: m.role === 'user' ? 'var(--ink)' : 'var(--text-primary)',
                padding: '12px 16px',
                borderRadius: '18px',
                borderTopRightRadius: m.role === 'user' ? '4px' : '18px',
                borderTopLeftRadius: m.role === 'user' ? '18px' : '4px',
                wordBreak: 'break-word',
                lineHeight: 1.5,
                fontSize: '15px',
              }}
            >
              {m.content}
            </div>
            {m.answer&&<>
              <Cards token={session.access_token} answer={m.answer} choose={setInput}/>
              {m.answer.unsaved&&<small>Reply ready. History wasn’t saved.</small>}
              <Feedback token={session.access_token} id={m.answer.feedback}/>
            </>}
          </div>
        ))}
        {loading && (
          <div
            style={{
              alignSelf: 'flex-start',
              background: 'var(--surface)',
              padding: '12px 16px',
              borderRadius: '18px',
              color: 'var(--text-secondary)',
              fontSize: '14px',
            }}
          >
            Thinking…
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {error && (
        <div
          style={{
            background: 'var(--danger)',
            color: 'var(--surface)',
            padding: '10px 16px',
            fontSize: '13px',
            flexShrink: 0,
          }}
        >
          {error}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        style={{
          background: 'var(--surface)',
          borderTop: '1px solid var(--border)',
          padding: '12px 16px',
          display: 'flex',
          gap: '10px',
          alignItems: 'flex-end',
          flexShrink: 0,
        }}
      >
        <input
          type="text" aria-label="Message"
          placeholder="Ask your AI assistant…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={2000}
          disabled={loading}
          style={{
            flex: 1,minWidth:0,
            padding: '12px 16px',
            borderRadius: '20px',
            border: '1px solid var(--border)',
            background: 'var(--canvas)',
            color: 'var(--text-primary)',
            fontSize: '15px',
            fontFamily: 'var(--font-ui)',
          }}
        />
        <button
          type="submit" aria-label="Send message"
          disabled={loading || !plan || !input.trim()}
          style={{
            background: 'var(--primary)',
            color: 'var(--surface)',
            border: 'none',
            padding: '12px 20px',
            borderRadius: '20px',
            fontWeight: 600,
            fontSize: '15px',
            cursor: loading || !input.trim() ? 'not-allowed' : 'pointer',
            opacity: loading || !input.trim() ? 0.6 : 1,
            minHeight: '44px',
          }}
        >
          {loading ? '…' : <Icon name="send"/>}
        </button>
      </form>
    </div>
  );
}
