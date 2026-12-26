'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiAuthed, supabase } from '@/lib/supabase';

export interface IncomingRequest {
  id: string;
  intro_message: string | null;
  status: string;
  created_at: string;
  sender: {
    id: string;
    display_name: string;
    avatar_url: string | null;
    broad_region: string | null;
    is_age_verified: boolean;
  };
}

export interface OutgoingRequest {
  id: string;
  intro_message: string | null;
  status: string;
  created_at: string;
  recipient: {
    id: string;
    display_name: string;
    avatar_url: string | null;
    broad_region: string | null;
    is_age_verified: boolean;
  };
}

export interface AcceptedChat {
  unread: number;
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
    setLoading(true);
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
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (!session) setLoading(false);
    });
  }, []);
  useEffect(() => { if (session) fetchAll(); }, [session, fetchAll]);

  return { incoming, outgoing, chats, loading, error, session, refresh: fetchAll };
}
