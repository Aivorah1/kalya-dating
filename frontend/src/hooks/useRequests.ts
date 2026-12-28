'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiAuthed, supabase } from '@/lib/supabase';

export interface RequestProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  broad_region: string | null;
  is_age_verified: boolean;
  available: boolean;
  limited: boolean;
  age: number | null;
  bio: string | null;
  relationship_intent: string | null;
  languages: string[];
  interests: string[];
}

interface ConnectionRequest {
  id: string;
  intro_message: string | null;
  status: string;
  created_at: string;
}

export interface IncomingRequest extends ConnectionRequest {
  sender: RequestProfile;
}

export interface OutgoingRequest extends ConnectionRequest {
  recipient: RequestProfile;
}

export interface AcceptedChat {
  unread: number;
  latest?: {text:string;mine:boolean;at:string;deleted:boolean}|null;
  id: string;
  created_at: string;
  updated_at: string;
  other: {
    id: string;
    display_name: string;
    avatar_url: string | null;
  };
}

export function useRequests() {
  const [incoming, setIncoming] = useState<IncomingRequest[]>([]);
  const [outgoing, setOutgoing] = useState<OutgoingRequest[]>([]);
  const [chats, setChats] = useState<AcceptedChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [session, setSession] = useState<any>(null);

  const fetchAll = useCallback(async () => {
    if (!session) {
      setLoading(false);
      return;
    }

    setError('');
    try {
      const data = await apiAuthed<{ incoming: IncomingRequest[]; outgoing: OutgoingRequest[]; chats: AcceptedChat[] }>(
        '/chat/inbox', session.access_token);
      setIncoming(data.incoming);
      setOutgoing(data.outgoing);
      setChats(data.chats);
    } catch (err: any) {
      setError(err.message || 'Could not load requests');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    const {data}=supabase.auth.onAuthStateChange((_,session)=>{
      setSession(session);
      if (!session) {setLoading(false);setChats([]);setOutgoing([]);setIncoming([]);}
    });
    return ()=>data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if(!session) return;
    void fetchAll();
    const sync=()=>{ if(!document.hidden) void fetchAll(); };
    const timer=setInterval(sync,10000);
    let debounce:ReturnType<typeof setTimeout>;
    const changed=()=>{clearTimeout(debounce); debounce=setTimeout(sync,200);};
    const channel=supabase.channel('inbox-'+session.user.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'messages'},changed)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'hidden_messages'},changed).subscribe();
    document.addEventListener('visibilitychange',sync);
    return ()=>{clearTimeout(debounce);clearInterval(timer);document.removeEventListener('visibilitychange',sync);void supabase.removeChannel(channel);};
  }, [session, fetchAll]);

  return { incoming, outgoing, chats, loading, error, session, refresh: fetchAll };
}
