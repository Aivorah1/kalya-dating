import { Injectable, BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { callRelays } from './relay';
import { ConfigService } from '@nestjs/config';
import { SupabaseClient, createClient } from '@supabase/supabase-js';

export interface CallSession {
  id: string;
  chat_id: string;
  caller_id: string;
  callee_id: string;
  call_type: 'voice' | 'video';
  status: string;
  offer_sdp: string | null;
  answer_sdp: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  ended_by: string | null;
  signaling_channel: string;
  created_at: string;
  updated_at: string;
}

export interface CallQuota {
  callsRemaining: number;
  allowed: boolean;
  used: number;
  limit: number;
}

@Injectable()
export class CallsService {
  private supabase: SupabaseClient;

  constructor(private config: ConfigService) {
    this.supabase = createClient(
      this.config.getOrThrow<string>('supabase.url'),
      this.config.getOrThrow<string>('supabase.serviceRoleKey'),
    );
  }

  // Get call entitlement limits based on plan
  private getCallLimit(plan: string, callType: 'voice' | 'video'): number {
    // Free: 0 calls
    // Elite: 2 connected calls per partner per UTC day
    // Premium: unlimited voice + video
    if (plan === 'premium') {
      return Number.MAX_SAFE_INTEGER;
    }
    if (plan === 'elite') {
      return 2;
    }
    return 0;
  }

  // Verify caller can initiate a call and check quota (US-024)
  private async checkCallEligibility(callerId: string, calleeId: string, callType: 'voice' | 'video') {
    const quota = await this.getCallQuota(callerId,calleeId,callType);
    if (!quota.allowed) throw new ForbiddenException('Call limit reached or upgrade required.');
    return quota;
  }

  // Verify both users share an accepted chat (consent)
  private async getChatId(callerId: string, calleeId: string): Promise<string> {
    const { data: chat, error } = await this.supabase
      .from('chats')
      .select('id')
      .or(`and(user_a_id.eq.${callerId},user_b_id.eq.${calleeId}),and(user_a_id.eq.${calleeId},user_b_id.eq.${callerId})`)
      .single();
    if (error || !chat) {
      throw new ForbiddenException('You can only call people you have an accepted connection with');
    }
    const { error: denied } = await this.supabase.rpc('message_page',{actor:callerId,cid:chat.id,amount:1,older:null});
    if (denied) throw new ForbiddenException('Chat unavailable');
    return chat.id;
  }

  // Start a call — creates a session and returns signaling channel (US-024)
  async startCall(callerId: string, calleeId: string, callType: 'voice' | 'video' = 'voice'): Promise<CallSession> {
    if (!['voice','video'].includes(callType)) throw new BadRequestException('Invalid call type');
    // Consent check
    const chatId = await this.getChatId(callerId, calleeId);
    // Eligibility + quota check
    await this.checkCallEligibility(callerId, calleeId, callType);

    const channel = `call:${chatId}:${Date.now()}`;
    const now = new Date().toISOString();

    const { data, error } = await this.supabase
      .from('call_sessions')
      .insert({
        chat_id: chatId,
        caller_id: callerId,
        callee_id: calleeId,
        call_type: callType,
        status: 'ringing',
        signaling_channel: channel,
      })
      .select()
      .single();
    if (error) {
      throw new BadRequestException('Failed to start call: ' + error.message);
    }

    return data;
  }

  // Answer a call
  async answerCall(sessionId: string, calleeId: string) {
    const session = await this.getOwnSession(sessionId, calleeId);
    if (session.callee_id !== calleeId) {
      throw new ForbiddenException('You are not the recipient of this call');
    }
    if (session.status !== 'ringing'||Date.parse(session.created_at)<Date.now()-45000) {
      throw new BadRequestException('Call is not ringing');
    }

    const { data, error } = await this.supabase
      .from('call_sessions')
      .update({ status: 'accepted' }).eq('status','ringing').gt('created_at',new Date(Date.now()-45000).toISOString())
      .eq('id', sessionId).is('ended_at', null)
      .select()
      .single();
    if (error) throw new BadRequestException('Failed to answer call');
    return data;
  }

  // Provide SDP answer (WebRTC signaling)
  async provideAnswer(sessionId: string, userId: string, answer: any) {
    const c = await this.getOwnSession(sessionId,userId);
    if (c.callee_id !== userId || !c.offer_sdp || answer?.type !== 'answer' || !answer.sdp) throw new ForbiddenException();
    const {error} = await this.supabase.from('call_sessions').update({answer_sdp:JSON.stringify(answer)})
      .eq('id',sessionId).eq('status','accepted').is('answer_sdp',null).select('id').single();
    if (error) throw new BadRequestException('Call unavailable');
    return {success:true};
  }

  async connected(sid:string,actor:string) {
    const {error} = await this.supabase.rpc('connect_call',{sid,actor});
    if (error) throw new ForbiddenException('Call unavailable');
    return {connected:true};
  }

  // Provide SDP offer (WebRTC signaling)
  async provideOffer(sessionId: string, userId: string, offerSdp: any) {
    const session = await this.getOwnSession(sessionId, userId);
    if (session.caller_id !== userId || session.status !== 'ringing' || offerSdp?.type !== 'offer' || !offerSdp.sdp) {
      throw new ForbiddenException('Only the caller can provide the offer');
    }
    await this.supabase
      .from('call_sessions')
      .update({ offer_sdp: JSON.stringify(offerSdp) })
      .eq('id', sessionId);
    return { success: true };
  }

  // Submit ICE candidate (signaling)
  async submitIceCandidate(sessionId: string, userId: string, candidate: any) {
    const session = await this.getOwnSession(sessionId, userId);
    if(session.ended_at || !['ringing','accepted','connected'].includes(session.status))
      throw new BadRequestException('Call is no longer active');
    if(typeof candidate?.candidate!=='string'||!candidate.candidate.startsWith('candidate:')||candidate.candidate.length>2048)
      throw new BadRequestException('Invalid ICE candidate');
    const {error}=await this.supabase.from('call_signaling').insert({
      session_id: sessionId,
      sender_id: userId,
      kind: 'ice',
      payload: { candidate },
    });
    if(error)throw new BadRequestException('Could not save ICE candidate');
    return { success: true };
  }

  // End/hang up a call
  async endCall(sessionId: string, userId: string, reason: 'hangup' | 'missed' | 'declined' | 'busy' = 'hangup') {
    const session = await this.getOwnSession(sessionId, userId);
    const endedAt = new Date().toISOString();
    if (session.ended_at) return session;
    const startedAt = session.started_at ? new Date(session.started_at).getTime() : null;
    const duration = startedAt ? Math.floor((new Date(endedAt).getTime() - startedAt) / 1000) : 0;

    const status = reason === 'missed' ? 'missed' : reason === 'declined' ? 'declined' : 'ended';

    const { data, error } = await this.supabase
      .from('call_sessions')
      .update({
        status,
        ended_at: endedAt,
        duration_seconds: duration,
        ended_by: userId,
      })
      .eq('id', sessionId).is('ended_at', null)
      .select()
      .single();
    if (error) throw new BadRequestException('Failed to end call');
    return data;
  }

  // Decline an incoming call
  async declineCall(sessionId: string, calleeId: string) {
    return this.endCall(sessionId, calleeId, 'declined');
  }

  // Get call history for a chat
  async getCallHistory(chatId: string, userId: string, limit = 20) {
    const { data: chat } = await this.supabase
      .from('chats')
      .select('user_a_id, user_b_id')
      .eq('id', chatId)
      .single();
    if (!chat || (chat.user_a_id !== userId && chat.user_b_id !== userId)) {
      throw new ForbiddenException('Not a participant in this chat');
    }

    const { data, error } = await this.supabase
      .from('call_sessions')
      .select('id,chat_id,caller_id,callee_id,call_type,status,duration_seconds,created_at')
      .eq('chat_id', chatId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new NotFoundException('No call history');
    return data;
  }

  // Get current call quota for a partner
  async getCallQuota(userId: string, partnerId: string, callType: 'voice' | 'video' = 'voice'): Promise<CallQuota> {
    const {data:plan} = await this.supabase.rpc('effective_plan',{actor:userId});
    const limit = this.getCallLimit(plan,callType);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const periodStart = today.toISOString();

    const { data: usage } = await this.supabase
      .from('call_quota_usage')
      .select('used')
      .eq('user_id', userId)
      .eq('partner_id', partnerId)
      .eq('period_start', periodStart)
      .single();

    const used = usage?.used || 0;
    return {
      callsRemaining: Math.max(0, limit - used),
      allowed: used < limit,
      used,
      limit,
    };
  }

  async relay(sessionId: string, userId: string) {
    const call = await this.getOwnSession(sessionId, userId);
    if (call.ended_at || call.status !== 'ringing' ||
        Date.parse(call.created_at) < Date.now() - 45000 ||
        (call.callee_id === userId && !call.offer_sdp)) {
      throw new ForbiddenException('Call setup is no longer available.');
    }
    return callRelays(sessionId, userId);
  }

  // Verify user is a participant of the session
  private async getOwnSession(sessionId: string, userId: string) {
    const { data, error } = await this.supabase
      .from('call_sessions')
      .select('*')
      .eq('id', sessionId)
      .single();
    if (error || !data) {
      throw new NotFoundException('Call session not found');
    }
    if (data.caller_id !== userId && data.callee_id !== userId) {
      throw new ForbiddenException('You are not a participant in this call');
    }
    await this.getChatId(data.caller_id,data.callee_id);
    return data;
  }
}
