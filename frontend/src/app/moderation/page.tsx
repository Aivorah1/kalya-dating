'use client';

import { Jewel } from '@/components/Pearl';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, apiAuthed } from '@/lib/supabase';

interface Report {
  escalated_at?:string;severity: number;
  id: string;
  reported_user_id: string;
  category: string;
  details: string | null;
  status: string;
  created_at: string;
  assigned_to: string | null;
}

interface Stats {
  openReports: number;
  totalBlocks: number;
  activeUsers: number;
}

export default function ModerationConsole() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  type Event={action:string;created_at:string;details?:{reason?:string}};
  const [history,setHistory]=useState<Event[]>([]);
  const [evidence,setEvidence] = useState<string[]>([]);
  async function inspect(id: string) {
    try {
      const result = await apiAuthed<{history:Event[];report: Report; messages:{content:string}[]}>('/moderation/reports/'+id, session.access_token);
      setHistory(result.history);
      setEvidence(result.messages.map(m=>m.content));
      setSelectedReport(result.report);
    } catch { alert('Case unavailable or assignment required.'); }
  }
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [notes, setNotes] = useState('');
  const [acting, setActing] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) {
        loadReports(session.access_token);
        loadStats(session.access_token);
      }
    });
  }, []);

  const loadReports = async (token: string) => {
    try {
      const data = await apiAuthed<Report[]>('/moderation/reports', token);
      setReports(data || []);
    } catch (e: any) {
      setError('Moderator access required or failed to load reports.');
      setReports([]);
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async (token: string) => {
    try {
      const data = await apiAuthed<Stats>('/moderation/reports/stats', token);
      setStats(data);
    } catch {
      // ignore
    }
  };

  const resolveReport = async (id: string, status: 'resolved' | 'dismissed') => {
    setActing(true);
    try {
      await apiAuthed(`/moderation/reports/${id}/status`, session.access_token, {
        method: 'PUT',
        body: JSON.stringify({ status, notes: notes || undefined }),
      });
      setNotes('');
      setSelectedReport(null);
      await loadReports(session.access_token);
      await loadStats(session.access_token);
    } catch (e: any) {
      setError(e.message || 'Failed to update report');
    } finally {
      setActing(false);
    }
  };

  const suspendUser = async (userId: string, reason: string, hours = 24) => {
    setActing(true);
    try {
      await apiAuthed(`/moderation/users/${userId}/suspend`, session.access_token, {
        method: 'POST',
        body: JSON.stringify({ reason, durationHours: hours }),
      });
      await loadReports(session.access_token);
    } catch (e: any) {
      setError(e.message || 'Failed to suspend user');
    } finally {
      setActing(false);
    }
  };

  if (!session) {
    return (
      <div style={{ minHeight: 'calc(100dvh - var(--top))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p className="checking" role="status">Loading…</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ minHeight: 'calc(100dvh - var(--top))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p className="checking" role="status">Loading moderation console…</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 16px 96px' }}>
      <div className="pearl staff"><Jewel art="scales"/>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '32px', color: 'var(--primary)', margin: 0 }}>
            {error ? "Reports unavailable" : "Moderation console"}
          </h1>
          <p style={{ color: 'var(--text-secondary)', margin: '4px 0 0' }}>Review reports, manage users, audit actions. {session.user.app_metadata.role==='admin' && <a href="/operations">Open operations</a>}</p>
        </div>
        <button
          onClick={() => router.push('/overview')}
          style={{
            background: 'var(--canvas)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border)',
            padding: '8px 16px',
            borderRadius: '12px',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          ← Back
        </button>
      </div>

      {error && (
        <div role="alert"
          style={{
            background: 'var(--danger)',
            color: 'var(--surface)',
            padding: '12px 16px',
            borderRadius: '12px',
            marginBottom: '24px',
            fontSize: '14px',
          }}
        >
          {error} <button className="ruby" onClick={()=>window.location.reload()}>Try again</button>
        </div>
      )}

      {/* Stats */}
      {stats && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '16px',
            marginBottom: '32px',
          }}
        >
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px' }}>
            <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--primary)' }}>{stats.openReports}</div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Open reports</div>
          </div>
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px' }}>
            <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--text-primary)' }}>{stats.totalBlocks}</div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Total blocks</div>
          </div>
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px' }}>
            <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--text-primary)' }}>{stats.activeUsers}</div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Active users</div>
          </div>
        </div>
      )}

      {/* Reports list */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '20px', overflow: 'auto' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', fontWeight: 600, fontSize: '16px' }}>
          Open Reports
        </div>
        {reports.length === 0 ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            {error ? 'The number of open reports is unknown.' : 'No open reports.'}
          </div>
        ) : (
          <div>
            {reports.map((r) => (
              <div
                key={r.id}
                style={{
                  padding: '16px 20px',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '16px',
                  cursor: 'pointer',
                }}
                onClick={() => inspect(r.id)}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500, marginBottom: '4px' }}>
                    {r.category}
                    <span
                      style={{
                        marginLeft: '8px',
                        fontSize: '11px',
                        padding: '2px 8px',
                        borderRadius: '8px',
                        background: 'var(--secondary-surface)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', overflow: 'auto', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.escalated_at&&'Escalated · '}{r.severity===3 && 'Urgent · '}{r.assigned_to ? 'Assigned' : 'Awaiting assignment'}
                  </div>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                  {new Date(r.created_at).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Report detail modal */}
      {selectedReport && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={() => {
            setSelectedReport(null);
            setNotes('');
          }}
        >
          <div
            style={{
              background: 'var(--surface)',
              borderRadius: '20px',
              padding: '24px',
              maxWidth: '560px',
              width: '100%',
              maxHeight: '80vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontFamily: 'var(--font-display)', margin: '0 0 12px' }}>
              Report Details
            </h3>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
              Category: <strong>{selectedReport.category}</strong>
            </div>
            <div style={{ fontSize: '14px', marginBottom: '16px', lineHeight: 1.5 }}>
              {selectedReport.details || 'No details provided by reporter.'}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
              Reported user: {selectedReport.reported_user_id}
              {history.map((entry,i)=><span style={{display:'block'}} key={i}>{new Date(entry.created_at).toLocaleString()} · {entry.action} {entry.details?.reason}</span>)}
              <button onClick={async()=>{
                const reason=prompt('Why should an administrator review this case?');
                if(!reason||!session)return;
                try{await apiAuthed('/moderation/reports/'+selectedReport.id+'/escalate',session.access_token,
                  {method:'PUT',body:JSON.stringify({reason})});window.location.reload();}
                catch{setError('Only the assigned reviewer can escalate.');}
              }}>Escalate to admin</button>
              {evidence.map((text,i)=><span key={i}> · Reported message “{text}”</span>)}
              {session.user.app_metadata.role === 'admin' && <button onClick={async () => {
                const moderatorId = prompt('Moderator account ID',session.user.id);
                if (!moderatorId) return;
                try {
                  await apiAuthed('/moderation/reports/'+selectedReport.id+'/assign',session.access_token,
                    {method:'POST',body:JSON.stringify({moderatorId})});
                  await loadReports(session.access_token);
                  setSelectedReport(null);
                } catch { alert('Unable to assign this report.'); }
              }}>Assign case</button>}
            </div>

            <label style={{ fontSize: '13px', fontWeight: 500, display: 'block', marginBottom: '6px' }}>
              Resolution notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes for the audit log…"
              rows={3}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                background: 'var(--canvas)',
                color: 'var(--text-primary)',
                fontSize: '14px',
                fontFamily: 'var(--font-ui)',
                resize: 'vertical',
                marginBottom: '16px',
              }}
            />

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                onClick={() => resolveReport(selectedReport.id, 'resolved')}
                disabled={acting}
                style={{
                  background: 'var(--primary)',
                  color: 'var(--surface)',
                  border: 'none',
                  padding: '8px 16px',
                  borderRadius: '12px',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: acting ? 'not-allowed' : 'pointer',
                  opacity: acting ? 0.6 : 1,
                }}
              >
                ✓ Resolve
              </button>
              <button
                onClick={() => resolveReport(selectedReport.id, 'dismissed')}
                disabled={acting}
                style={{
                  background: 'var(--canvas)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border)',
                  padding: '8px 16px',
                  borderRadius: '12px',
                  fontSize: '14px',
                  cursor: acting ? 'not-allowed' : 'pointer',
                  opacity: acting ? 0.6 : 1,
                }}
              >
                ✕ Dismiss
              </button>
              <button
                onClick={() => suspendUser(selectedReport.reported_user_id, selectedReport.details || 'Reported', 24)}
                disabled={acting}
                style={{
                  background: 'var(--danger)',
                  color: 'var(--surface)',
                  border: 'none',
                  padding: '8px 16px',
                  borderRadius: '12px',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: acting ? 'not-allowed' : 'pointer',
                  opacity: acting ? 0.6 : 1,
                }}
              >
                ⚠ Suspend 24h
              </button>
              <button
                onClick={() => {
                  setSelectedReport(null);
                  setNotes('');
                }}
                style={{
                  background: 'var(--canvas)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border)',
                  padding: '8px 16px',
                  borderRadius: '12px',
                  fontSize: '14px',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
