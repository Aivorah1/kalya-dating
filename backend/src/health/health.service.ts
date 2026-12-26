import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseClient, createClient } from '@supabase/supabase-js';

export interface HealthStatus {
  status: 'ok' | 'degraded' | 'error';
  timestamp: string;
  version: string;
  uptime: number;
  checks: {
    database: { status: 'ok' | 'error'; latencyMs?: number };
    supabase: { status: 'ok' | 'error' };
    aiProviders: { status: 'ok' | 'error'; configured: boolean };
    paymentProvider: { status: 'ok' | 'error'; configured: boolean };
  };
  metrics?: {
    openReports: number;
    activeCalls: number;
  };
}

@Injectable()
export class HealthService {
  private supabase: SupabaseClient;
  private startTime: number;

  constructor(private config: ConfigService) {
    this.supabase = createClient(
      this.config.getOrThrow<string>('supabase.url'),
      this.config.getOrThrow<string>('supabase.serviceRoleKey'),
    );
    this.startTime = Date.now();
  }

  async ready():Promise<boolean>{
    try{
      const {data,error}=await this.supabase.rpc('kalya_ready').abortSignal(AbortSignal.timeout(4500));
      return !error&&data===true;
    }catch{return false;}
  }

  async check(): Promise<HealthStatus> {
    const checks: HealthStatus['checks'] = {
      database: { status: 'ok' },
      supabase: { status: 'ok' },
      aiProviders: { status: 'ok', configured: false },
      paymentProvider: { status: 'ok', configured: false },
    };

    // Database check with latency
    const dbStart = Date.now();
    try {
      const { error } = await this.supabase.from('profiles').select('id').limit(1);
      if (error) {
        checks.database = { status: 'error' };
        checks.supabase = { status: 'error' };
      } else {
        checks.database.latencyMs = Date.now() - dbStart;
      }
    } catch {
      checks.database = { status: 'error' };
      checks.supabase = { status: 'error' };
    }

    // AI providers configured?
    const geminiKey = this.config.get<string>('ai.gemini.apiKey');
    const groqKey = this.config.get<string>('ai.groq.apiKey');
    checks.aiProviders.configured = !!(geminiKey || groqKey);

    // Payment provider configured?
    const rzpKey = this.config.get<string>('razorpay.keyId');
    checks.paymentProvider.configured = !!rzpKey;

    // Metrics (best-effort)
    let metrics: HealthStatus['metrics'] | undefined;
    try {
      const [reports, calls] = await Promise.all([
        this.supabase
          .from('reports')
          .select('id', { count: 'exact', head: true })
          .in('status', ['open', 'in_progress']),
        this.supabase
          .from('call_sessions')
          .select('id', { count: 'exact', head: true })
          .in('status', ['ringing', 'accepted', 'connected']),
      ]);
      metrics = {
        openReports: reports.count || 0,
        activeCalls: calls.count || 0,
      };
    } catch {
      // metrics optional
    }

    const anyError = Object.values(checks).some(
      (c: any) => c.status === 'error',
    );
    const degraded = metrics === undefined;

    return {
      status: anyError ? 'error' : degraded ? 'degraded' : 'ok',
      timestamp: new Date().toISOString(),
      version: this.config.get<string>('env') || 'dev',
      uptime: Math.floor((Date.now() - this.startTime) / 1000),
      checks,
      metrics,
    };
  }
}
