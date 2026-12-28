'use client';
import {Answer,Feedback,problem} from '@/components/AiControls';
import { Icon } from '@/components/Icon';
import { Jewel } from '@/components/Pearl';
import { Report } from '@/components/Report';
import { Portrait } from '@/components/Portrait';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase, apiAuthed } from '@/lib/supabase';
import { MessageActions, Receipt } from '@/components/MessageActions';
import { useChatPresence } from '@/hooks/useChatPresence';
import { useConversation } from '@/hooks/useConversation';
import { AttachmentPicker } from '@/components/AttachmentPicker';
import { chatFile } from '@/lib/chatFile';
import { MediaPlayback } from '@/components/VoiceNote';
import { CallScreen } from '@/components/calls/CallScreen';

export default function ConversationPage() {
  const { id } = useParams();
  return <Conversation key={String(id)} />;
}

function Conversation() {
  const router = useRouter();
  const params = useParams();
  const chatId = params.id as string;

  const { messages, loading, error, session, quota, sendMessage, changeMessage, refresh, more, unavailable } =
    useConversation(chatId);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [other, setOther] = useState<any>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [aiAnswer,setAiAnswer]=useState<Answer>();
  const [aiError,setAiError]=useState('');
  const [retryAI,setRetryAI]=useState<'translate'|'draft'>();
  const [tone,setTone]=useState('friendly');
  const [hideLimit,setHideLimit]=useState(false);
  const [aiDraft, setAiDraft] = useState('');
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [plan, setPlan] = useState<string | null>(null);
  const [callType, setCallType] = useState<'voice' | 'video' | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Check plan entitlement for AI draft feature
  useEffect(() => {
    if (!session) return;
    apiAuthed('/billing/entitlements', session.access_token)
      .then((ent: any) => setPlan(ent.plan))
      .catch(() => setPlan('free'));
  }, [session]);

  // Get chat partner info
  useEffect(() => {
    if (!session || !chatId) return;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        supabase
          .from('chats')
          .select('user_a_id, user_b_id')
          .eq('id', chatId)
          .single()
          .then(({ data: chat }) => {
            if (chat) {
              const otherId = chat.user_a_id === session.user.id ? chat.user_b_id : chat.user_a_id;
              supabase
                .from('profiles')
                .select('id, display_name, avatar_url')
                .eq('id', otherId)
                .single()
                .then(({ data: profile }) => {
                  setOther(profile);
                });
            }
          });
      }
    });
  }, [session, chatId]);

  const lastMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    const pane = messagesEndRef.current?.parentElement;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [lastMessageId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    setSending(true);
    if (await sendMessage(input.trim())) setInput('');
    setSending(false);
  };

  async function blockMember(){
    if(!other||!session||!confirm('Block this member and stop contact?'))return;
    try{
      await apiAuthed('/moderation/block',session.access_token,{method:'POST',body:JSON.stringify({blockedUserId:other.id})});
      alert('Account blocked. They can no longer contact you here.');
      router.replace('/chats');
    }catch{alert('Unable to block. Please try again.');}
  }

  const peer=useChatPresence(chatId,unavailable?undefined:session?.access_token);
  const [actionId,setActionId]=useState('');
  const selectedMessage=messages.find(m=>m.id===actionId);
  const press=useRef<ReturnType<typeof setTimeout>>();
  function cancelPress(){clearTimeout(press.current);}
  useEffect(()=>()=>clearTimeout(press.current),[]);

  const [incoming,setIncoming] = useState<string>();
  const [selection,setSelection] = useState<string[]>([]);
  useEffect(()=>{
    if (!session || callType || unavailable) return;
    let active=true;
    const check=async()=>{
      const {data}=await supabase.from('call_sessions').select('id,call_type')
        .eq('chat_id',chatId).eq('callee_id',session.user.id).eq('status','ringing')
        .not('offer_sdp','is',null).gt('created_at',new Date(Date.now()-45000).toISOString())
        .order('created_at',{ascending:false}).limit(1);
      if (active && data?.length) { setIncoming(data[0].id);setCallType(data[0].call_type); }
    };
    check();
    const timer=setInterval(check,4000);
    return ()=>{active=false;clearInterval(timer);};
  },[session,callType,unavailable,chatId]);

  const handleAttachmentUpload = () => void refresh();

  async function download(mid:string) {
    if (!session) return;
    try {
      const file=await chatFile(mid,session.access_token);
      const a=document.createElement('a');
      a.href=URL.createObjectURL(file.blob);
      a.download='attachment.'+file.mime.split('/')[1];
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 30000);
    } catch { alert('Attachment unavailable.'); }
  }

  async function translateSelection(){
    const selected=messages.filter(m=>selection.includes(m.id) && !m.is_deleted);
    if(!selected.length || !session || generatingDraft)return;
    const targetLang=prompt('Share selected text with Gemini or Groq for translation. Enter target language to proceed.', 'Telugu');
    if(!targetLang)return;setGeneratingDraft(true);
    try{
      const reply=await apiAuthed<Answer>('/ai/translate',session.access_token,{method:'POST',
        body:JSON.stringify({actionId:crypto.randomUUID(),text:selected.map(m=>m.content).join('\n'),consent:true,targetLang})});
      setRetryAI(undefined);setSelection([]);setAiAnswer(reply);setAiDraft(reply.text);
    }catch(e){setAiError(problem(e));setRetryAI('translate');}finally{setGeneratingDraft(false);}
  }

  const generateDraft = async () => {
    if (!session || !selection.length) return alert('Select up to six messages using the AI checkboxes.');
    if(generatingDraft)return;
    const preview=messages.filter(m=>selection.includes(m.id)&&!m.is_deleted).map(m=>m.content).join('\n');
    if (!confirm('Share these messages with Gemini or Groq? Review before sending.\n\n'+preview)) return;
    setGeneratingDraft(true);
    try {
      const result=await apiAuthed<Answer>('/ai/draft',session.access_token,{
        method:'POST',body:JSON.stringify({actionId:crypto.randomUUID(),chatId,selectedMessages:selection,tone,consent:true}),
      });
      setRetryAI(undefined);setAiAnswer(result);setAiDraft(result.text);
      setSelection([]);
    } catch(e) { setAiError(problem(e));setRetryAI('draft'); }
    finally {setGeneratingDraft(false);}
  };

  if (unavailable) return <div className="container" role="alert">
    <p>Conversation unavailable.</p><button onClick={() => router.replace('/chats')}>Back to chats</button>
  </div>;

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p>Loading conversation…</p>
      </div>
    );
  }

  const currentUser = session?.user;
  const isDraftEntitled = plan === 'elite' || plan === 'premium';
  const isVoiceCallEntitled = plan === 'elite' || plan === 'premium';
  const isVideoCallEntitled = isVoiceCallEntitled;

  const startCall = (type: 'voice' | 'video') => {
    if (!other?.id) return;
    setCallType(type);
  };

  return (
    <div className="conversation"
      style={{
        height: '100dvh',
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
          gap: '12px',
          flexShrink: 0,
        }}
      >
        <button
          aria-label="Back to chats" onClick={() => router.push('/chats')}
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
            overflow: 'hidden',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {other?.avatar_url ? (
            <Portrait
              src={other.avatar_url}
              alt={other.display_name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <span style={{ fontSize: '18px', opacity: 0.4 }}><Icon name="Profile"/></span>
          )}
        </div>
        <div className="partner" style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: '16px' }}>{other?.display_name || 'Chat'}</div>
          {peer&&<div style={{fontSize:12,color:peer.online?'#16834a':'var(--text-secondary)',fontWeight:peer.online?650:400}}>
            {peer.online?<><span aria-hidden>● </span>Online</>:<time dateTime={peer.lastSeen}>Last seen {new Date(peer.lastSeen).toLocaleString([],{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time>}
          </div>}
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            {quota?.limit === null ? 'Unlimited messages' : quota ? `${quota.used}/${quota.limit} messages today` : ''}
          </div>
        </div>
        <button disabled={!other} className="block-member" onClick={blockMember}>Block</button>
        {/* Call buttons — gated by plan */}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            aria-label="Voice call" onClick={() => startCall('voice')}
            disabled={!isVoiceCallEntitled}
            title={isVoiceCallEntitled ? 'Voice call' : 'Upgrade to Elite or Premium for voice calls'}
            style={{
              background: isVoiceCallEntitled ? 'var(--canvas)' : 'var(--secondary-surface)',
              color: isVoiceCallEntitled ? 'var(--primary)' : 'var(--text-secondary)',
              border: '1px solid var(--border)',
              padding: '8px',
              borderRadius: '12px',
              cursor: isVoiceCallEntitled ? 'pointer' : 'not-allowed',
              fontSize: '18px',
              minHeight: '40px',
              opacity: isVoiceCallEntitled ? 1 : 0.5,
            }}
          >
            <Icon name="phone"/>
          </button>
          <button
            aria-label="Video call" onClick={() => startCall('video')}
            disabled={!isVideoCallEntitled}
            title={isVideoCallEntitled ? 'Video call' : 'Upgrade to Elite or Premium for video calls'}
            style={{
              background: isVideoCallEntitled ? 'var(--canvas)' : 'var(--secondary-surface)',
              color: isVideoCallEntitled ? 'var(--primary)' : 'var(--text-secondary)',
              border: '1px solid var(--border)',
              padding: '8px',
              borderRadius: '12px',
              cursor: isVideoCallEntitled ? 'pointer' : 'not-allowed',
              fontSize: '18px',
              minHeight: '40px',
              opacity: isVideoCallEntitled ? 1 : 0.5,
            }}
          >
            <Icon name="video"/>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert"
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

      {selectedMessage&&<MessageActions key={selectedMessage.id} message={selectedMessage}
        mine={selectedMessage.sender_id===currentUser?.id} close={()=>setActionId('')} change={changeMessage}/>}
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
        {more && messages.length > 0 && <button onClick={() => refresh(messages[0].id)}
          style={{ color: 'var(--primary)', minHeight: 44 }}>Load earlier messages</button>}
        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text-secondary)', marginTop: '40px' }}>
            <Jewel art="chat"/><p>Start the conversation!</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.sender_id === currentUser?.id;
            if (m.is_deleted) {
              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: 'center',
                    color: 'var(--text-secondary)',
                    fontSize: '13px',
                    fontStyle: 'italic',
                  }}
                >
                  Message deleted <button aria-label="Message options" onClick={()=>setActionId(m.id)}>⋯</button>
                </div>
              );
            }
            return (
              <div
                key={m.id} data-message-id={m.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isMine ? 'flex-end' : 'flex-start',
                  maxWidth: 'min(80%, 38rem)',
                  alignSelf: isMine ? 'flex-end' : 'flex-start',
                }}
              >
                <div
                  onContextMenu={e=>{e.preventDefault();cancelPress();setActionId(m.id);}}
                  onPointerDown={e=>{if(e.pointerType!=='mouse'&&!(e.target as Element).closest('button,video,audio')){
                    cancelPress();press.current=setTimeout(()=>setActionId(m.id),480);
                  }}}
                  onPointerUp={cancelPress} onPointerLeave={cancelPress} onPointerCancel={cancelPress}
                  style={{
                    whiteSpace:'pre-wrap',
                    background: isMine ? 'var(--cta)' : 'var(--surface)',
                    color: isMine ? 'var(--ink)' : 'var(--text-primary)',
                    padding: '12px 16px',
                    borderRadius: '18px',
                    borderTopRightRadius: isMine ? '4px' : '18px',
                    borderTopLeftRadius: isMine ? '18px' : '4px',
                    wordBreak: 'break-word',
                    lineHeight: 1.4,
                    fontSize: '15px',
                  }}
                >
                  {m.content}
                  {m.attachment_kind && m.attachment_kind!=='pdf' && session &&
                    <MediaPlayback label={m.content} key={m.id} messageId={m.id} token={session.access_token}/>}
                  {m.attachment_kind &&
                    <button style={{color:'inherit'}} onClick={()=>download(m.id)}> Download</button>}
                </div>
                <div
                  style={{
                    fontSize: '11px',flexWrap:'wrap',
                    color: 'var(--text-secondary)',
                    marginTop: '4px',
                    display: 'flex',
                    gap: '8px',
                    alignItems: 'center',
                  }}
                >
                  <span>
                    {new Date(m.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {isDraftEntitled && <label><input type="checkbox" checked={selection.includes(m.id)}
                    disabled={selection.length>=6 && !selection.includes(m.id)}
                    onChange={e=>setSelection(e.target.checked?[...selection,m.id]:selection.filter(id=>id!==m.id))} /> AI</label>}
                  {!isMine && other && <Report target={other.id} chat={chatId} message={m.id} done={blocked=>{if(blocked)router.replace('/chats');}}/>}
                  {m.edited_at&&<span>Edited</span>}
                  {isMine&&<Receipt status={m.status}/>}
                  <button aria-label="Message options" title="Message options" onClick={()=>setActionId(m.id)}
                    style={{color:'inherit',fontSize:19,minWidth:30,minHeight:30,lineHeight:1}}>⋯</button>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {quota && !quota.allowed && !hideLimit && (
        <div
          style={{
            background: 'var(--secondary-surface)',
            color: 'var(--primary)',
            padding: '8px 16px',
            fontSize: '13px',
            textAlign: 'center',
            flexShrink: 0,
          }}
        >
          Daily message limit reached. Resets at midnight UTC. Your existing conversations remain available.
          <a href="/subscription">View plans</a> <button onClick={()=>setHideLimit(true)}>Not now</button>
        </div>
      )}

      {retryAI&&<aside role="alert">{aiError}
        <button onClick={()=>retryAI==='draft'?generateDraft():translateSelection()}>Try again</button>
        <button onClick={()=>setRetryAI(undefined)}>Close</button>
      </aside>}
      {/* AI Draft suggestion (CHAT-03) — explicit consent before sending */}
      {session&&aiAnswer&&<aside style={{paddingInline:12}}>{aiAnswer.tip&&<p>{aiAnswer.tip}</p>}
        <Feedback key={aiAnswer.feedback} token={session.access_token} id={aiAnswer.feedback}/>
        {!aiDraft&&<button onClick={()=>setAiAnswer(undefined)}>Dismiss</button>}</aside>}
      {aiDraft && (
        <div
          style={{
            background: 'var(--secondary-surface)',
            border: '1px solid var(--border)',
            borderTop: 'none',
            padding: '12px 16px',
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: '12px', color: 'var(--primary)', marginBottom: '6px' }}>
            AI draft — review before sending
          </div>
          <div>{aiDraft}</div>
          <button onClick={()=>navigator.clipboard.writeText(aiDraft).catch(()=>alert('Select the suggestion and copy it manually.'))}>Copy suggestion</button>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                setInput(aiDraft);
                setAiDraft('');setAiAnswer(undefined);
              }}
              style={{
                background: 'var(--primary)',
                color: 'var(--surface)',
                border: 'none',
                padding: '6px 14px',
                borderRadius: '12px',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Use draft
            </button>
            <button
              type="button"
              onClick={() => {setAiDraft('');setAiAnswer(undefined);}}
              style={{
                background: 'var(--canvas)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border)',
                padding: '6px 14px',
                borderRadius: '12px',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {selection.length>0 && <label>Tone <select value={tone} onChange={e=>setTone(e.target.value)}>
          <option value="friendly">Friendly · warm and open</option><option value="brief">Brief · straight to the point</option>
          <option value="formal">Formal · polite and measured</option></select></label>}
        {selection.length>0 && <button onClick={translateSelection} style={{minHeight:44,color:'var(--primary)'}}>Translate selected messages</button>}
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
        <button
          type="button"
          onClick={generateDraft}
          disabled={generatingDraft || messages.length === 0 || !isDraftEntitled}
          title={isDraftEntitled ? 'AI draft reply' : 'Upgrade to Elite or Premium for AI drafts'}
          style={{
            background: 'var(--canvas)',
            color: isDraftEntitled ? 'var(--primary)' : 'var(--text-secondary)',
            border: '1px solid var(--border)',
            padding: '12px',
            borderRadius: '20px',
            cursor: generatingDraft || messages.length === 0 || !isDraftEntitled ? 'not-allowed' : 'pointer',
            fontSize: '18px',
            minHeight: '44px',
            flexShrink: 0,
            opacity: generatingDraft || messages.length === 0 || !isDraftEntitled ? 0.5 : 1,
          }}
        >
          {generatingDraft ? '…' : <Icon name="AI"/>}
        </button>
        <button
          type="button"
          onClick={() => setShowPicker(true)}
          style={{
            background: 'var(--canvas)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border)',
            padding: '12px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontSize: '18px',
            minHeight: '44px',
            flexShrink: 0,
          }}
          title="Attach"
        >
          +
        </button>
        <input
          type="text"
          aria-label="Message"
          placeholder="Type a message…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={10000}
          disabled={sending || quota?.allowed === false}
          style={{
            flex: 1, minWidth: 0,
            padding: '12px 10px',
            borderRadius: '20px',
            border: '1px solid var(--border)',
            background: 'var(--canvas)',
            color: 'var(--text-primary)',
            fontSize: '15px',
            resize: 'none',
            fontFamily: 'var(--font-ui)',
          }}
        />
        <button
          aria-label="Send message"
          type="submit"
          disabled={sending || !input.trim() || quota?.allowed === false}
          style={{
            background: 'var(--primary)',
            color: 'var(--surface)',
            border: 'none',
            padding: '12px 20px',
            borderRadius: '20px',
            fontWeight: 600,
            fontSize: '15px',
            cursor: sending || !input.trim() ? 'not-allowed' : 'pointer',
            opacity: sending || !input.trim() || quota?.allowed === false ? 0.6 : 1,
            minHeight: '44px',
          }}
        >
          {sending ? '…' : <Icon name="send"/>}
        </button>
      </form>

      {/* Upgrade hint for Free users */}
      {!isDraftEntitled && (
        <div
          style={{
            background: 'var(--secondary-surface)',
            borderTop: '1px solid var(--border)',
            padding: '8px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>AI drafts need Elite or Premium</span>
          <button
            onClick={() => router.push('/subscription')}
            style={{
              background: 'var(--primary)',
              color: 'var(--surface)',
              border: 'none',
              padding: '4px 10px',
              borderRadius: '10px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Upgrade
          </button>
        </div>
      )}

      {showPicker && (
        <AttachmentPicker
          chatId={chatId}
          session={session}
          onClose={() => setShowPicker(false)}
          onUpload={handleAttachmentUpload}
        />
      )}

      {/* Call screen (CALL-01) */}
      {callType && other?.id && (
        <CallScreen
          onBlock={blockMember}
          chatId={chatId}
          partnerId={other.id}
          partnerName={other.display_name || 'Contact'}
          callType={callType}
          incoming={incoming}
          onEnd={() => { setCallType(null); setIncoming(undefined); }}
        />
      )}
    </div>
  );
}
