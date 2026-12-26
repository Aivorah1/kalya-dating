'use client';

import { Icon } from '@/components/Icon';
import { Jewel } from '@/components/Pearl';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, apiAuthed } from '@/lib/supabase';

import {Answer,Feedback,problem} from '@/components/AiControls';
interface CompanionMessage {
  answer?:Answer;
  role: 'user' | 'assistant';
  content: string;
}

export default function CompanionPage() {
  const router = useRouter();
  const [messages, setMessages] = useState<CompanionMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState<any>(null);
  const [started,setStarted]=useState(false);
  const [past,setPast]=useState<{id:string;created_at:string}[]>([]);
  const [save,setSave] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) {
        apiAuthed<{save:boolean}>('/ai/privacy',session.access_token).then(x=>setSave(x.save)).catch(()=>setError('Settings unavailable'));
        setMessages([
          {
            role: 'assistant',
            content:
              "Hi! I'm Kalya Companion — an AI friend here to chat with you. I'm not a real person and can't meet up, but I'm happy to talk, listen, or help you think through things. What's on your mind? 💜",
          },
        ]);
      }
    });
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading || !session) return;

    const userMsg = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userMsg }]);
    setLoading(true);
    setError('');

    try {
      const response = await apiAuthed<Answer & { sessionId: string }>('/ai/companion', session.access_token, {
        method: 'POST',
        body: JSON.stringify({ actionId:crypto.randomUUID(),previousKind:messages.at(-1)?.answer?.kind,message: userMsg, consent:true, sessionId: sessionId || undefined }),
      });
      setSessionId(response.sessionId);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: response.text,answer:response },
      ]);
    } catch (err: any) {
      setError(problem(err));setInput(userMsg);
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  const clearHistory = async () => {
    if (sessionId && session) {
      try {
        await apiAuthed(`/ai/companion/session?sessionId=${sessionId}`, session.access_token, {
          method: 'DELETE',
        });
      } catch {
        setError('Could not delete the conversation. Try again.');return;
      }
    }
    setSessionId(null);
    setMessages([
      {
        role: 'assistant',
        content: 'History cleared. Let’s start fresh! 💜',
      },
    ]);
  };

  if(session&&!started)return <section className="state pearl"><Jewel art="rings"/><span className="eyebrow">AI companion</span><h1>A space to talk</h1>
    <p>This is an AI conversation. Your companion cannot meet you or match with you. Gemini or Groq processes the messages you send.</p>
    <button className="ruby" onClick={()=>setStarted(true)}>Start AI conversation</button> <button onClick={()=>router.push('/ai')}>Exit</button>
  </section>;
  if (!session) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p className="checking" role="status">Loading…</p>
      </div>
    );
  }

  return (
    <div className="assistant"
      style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--canvas)',
      }}
    >
      {save&&<details style={{padding:12,maxHeight:'30vh',overflow:'auto'}} onToggle={e=>{
        if(e.currentTarget.open)apiAuthed<typeof past>('/ai/companion/sessions',session.access_token).then(setPast).catch(()=>setError('History unavailable.'));
      }}><summary>Saved AI conversations</summary>
        {past.map(row=><button key={row.id} disabled={loading} onClick={async()=>{
          try{
            const result=await apiAuthed<{messages:CompanionMessage[]}>('/ai/companion/session?sessionId='+row.id,session.access_token);
            setSessionId(row.id);setMessages(result.messages);
          }catch{setError('Conversation unavailable.');}
        }}>{new Date(row.created_at).toLocaleString()}</button>)}
      </details>}
      {/* Header */}
      <div
        style={{
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexShrink: 0,
        }}
      >
        <button
          onClick={() => router.push('/ai')}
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
          <Icon name="Connect"/>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600, fontSize: '16px' }}>Kalya Companion</div>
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
            AI companion — not a real person
          <label style={{display:'block'}}>
            <input type="checkbox" checked={save} onChange={async e=>{
              const enabled=e.target.checked;
              if(!enabled && !confirm('Delete all saved companion conversations?'))return;
              try{
                await apiAuthed('/ai/privacy',session.access_token,{method:'POST',body:JSON.stringify({save:enabled})});
                setSave(enabled);setSessionId(null);
                if(!enabled)setMessages([]);
              }catch{setError('Could not save privacy settings');}
            }}/> Save companion history. Gemini or Groq receives your submitted text.
          </label>
          </div>
        </div>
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
      </div>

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
                background: m.role === 'user' ? 'var(--cta)' : 'var(--surface)',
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
              {m.content}{m.answer?.unsaved&&<small> History wasn’t saved.</small>}<Feedback token={session.access_token} id={m.answer?.feedback}/>
            </div>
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
          placeholder="Chat with your companion…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={2000}
          disabled={loading}
          style={{
            flex: 1,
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
          disabled={loading || !input.trim()}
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
