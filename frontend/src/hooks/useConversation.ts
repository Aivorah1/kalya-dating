'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { apiAuthed, supabase } from '@/lib/supabase';

export interface Message {
  id: string;
  chat_id: string;
  sender_id: string;
  content: string;
  status: string;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

interface Quota {
  messagesRemaining: number | null;
  allowed: boolean;
  used: number;
  limit: number | null;
  resetsAt: string;
}

const pageSize = 50;
function merge(previous: Message[], incoming: Message[]) {
  const items = new Map(previous.map(m => [m.id, m]));
  for (const m of incoming) {
    const old = items.get(m.id);
    if (!old || old.updated_at <= m.updated_at) items.set(m.id, m);
  }
  return [...items.values()].sort((a,b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

export function useConversation(chatId: string) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [more, setMore] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const pending = useRef<{ content: string; key: string } | null>(null);
  const path = '/chat/conversations/' + chatId;
  const token = session?.access_token;

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, value) => {
      setSession(value);
      if (!value) { setMessages([]); pending.current = null; }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const refreshQuota = useCallback(async () => {
    if (!token) return;
    try { setQuota(await apiAuthed<Quota>('/chat/quota', token)); }
    catch { setQuota(null); }
  }, [token]);

  const fail = useCallback((err: unknown) => {
    if (err instanceof Error && 'status' in err && (err.status === 403 || err.status === 401)) {
      setUnavailable(true);
      setMessages([]);
      pending.current = null;
    }
    setError(err instanceof Error ? err.message : 'Unable to reach your conversation.');
  }, []);

  const refresh = useCallback(async (before?: string) => {
    if (!token) return;
    try {
      const page = await apiAuthed<Message[]>(path + '?limit=' + pageSize + (before ? '&before=' + before : ''), token);
      setMessages(prev => merge(prev, page));
      if (before || !messagesLoaded.current) setMore(page.length === pageSize);
      messagesLoaded.current = true;
    } catch (err) { fail(err); }
    finally { setLoading(false); }
  }, [token, path, fail]);
  const messagesLoaded = useRef(false);

  useEffect(() => {
    if (!token || unavailable) return;
    refresh();
    refreshQuota();
    let lastChange = 0;
    const channel = supabase.channel('chat:' + chatId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'chat_id=eq.' + chatId },
        event => {
          lastChange = Date.now();
          const item = event.new as Message;
          if (item?.chat_id === chatId) setMessages(prev => merge(prev, [item]));
        })
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
    // Revalidate access even when a block stops all realtime events.
    const sync = () => { if (!document.hidden) { refresh(); refreshQuota(); } };
    // Recover missed changes while connecting or when the stream goes silent.
    let pending = false;
    let lastCheck = Date.now();
    const interval = window.setInterval(async () => {
      if (document.hidden || pending) return;
      const now = Date.now();
      const checkAccess = now - lastCheck >= 15000;
      if (!checkAccess && now - lastChange < 12000) return;
      pending = true;
      try {
        if (checkAccess) { lastCheck = now; refreshQuota(); }
        await refresh();
      } finally { pending = false; }
    }, 3000);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', sync);
      supabase.removeChannel(channel);
    };
  }, [token, chatId, refresh, refreshQuota, unavailable]);

  const acknowledging = useRef(new Set<string>());
  useEffect(() => {
    if (!session || unavailable) return;
    let active = true;
    const acknowledge = async () => {
      const action = document.hidden ? 'delivered' : 'read';
      for (const m of messages) {
        if (!active) break;
        if (m.sender_id === session.user.id || m.is_deleted || m.status === 'read' || m.status === action ||
            acknowledging.current.has(m.id)) continue;
        acknowledging.current.add(m.id);
        try {
          const updated = await apiAuthed<Message>('/chat/messages/' + m.id + '/' + action + '?chatId=' + chatId,
            session.access_token, { method: 'PUT' });
          setMessages(prev => merge(prev, [updated]));
        } catch (err) { fail(err); break; }
        finally { acknowledging.current.delete(m.id); }
      }
    };
    acknowledge();
    document.addEventListener('visibilitychange', acknowledge);
    return () => { active = false; document.removeEventListener('visibilitychange', acknowledge); };
  }, [messages, session, chatId, fail, unavailable]);

  async function sendMessage(content: string) {
    if (!token || unavailable) return null;
    if (pending.current?.content !== content) pending.current = { content, key: crypto.randomUUID() };
    setError('');
    try {
      const message = await apiAuthed<Message>(path + '/messages', token, {
        method: 'POST', body: JSON.stringify({ content, clientId: pending.current.key }),
      });
      pending.current = null;
      setMessages(prev => merge(prev, [message]));
      return message;
    } catch (err) { fail(err); return null; }
    finally { refreshQuota(); }
  }

  async function deleteMessage(id: string) {
    if (!token || unavailable) return;
    try {
      const item = await apiAuthed<Message>('/chat/messages/' + id + '?chatId=' + chatId, token, { method: 'DELETE' });
      setMessages(prev => merge(prev, [item]));
    } catch (err) { fail(err); }
  }

  return { messages, loading, error, session, quota, sendMessage, deleteMessage, refresh, refreshQuota, more, unavailable };
}
