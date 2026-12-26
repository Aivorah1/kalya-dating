'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, apiAuthed } from '@/lib/supabase';

export interface Match {
  id: string;
  display_name: string;
  broad_region: string | null;
  relationship_intent: string | null;
  avatar_url: string | null;
  is_age_verified: boolean;
  languages: string[] | null;
  age: number | null;
}

export function useMatches() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noSuitable, setNoSuitable] = useState(false);
  const [session, setSession] = useState<any>(null);

  const fetchMatches = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiAuthed<{ matches: Match[]; no_suitable: boolean }>('/discovery/matches?limit=20', session.access_token);
      setMatches(data.matches || []);
      setNoSuitable(!!data.no_suitable);
    } catch (err: any) {
      setError(err.message || 'Could not load matches');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (!session) {
        // Not logged in — redirect handled by layout or page
        setLoading(false);
      }
    });
  }, []);

  useEffect(() => { if (session) fetchMatches(); }, [session, fetchMatches]);

  return { matches, loading, error, noSuitable, session, refresh: fetchMatches };
}
