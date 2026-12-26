import {spendStatus} from '../ai/spend';
import { isUUID } from 'class-validator';
import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class ModerationService {
  private supabase: SupabaseClient;

  constructor(private config: ConfigService) {
    this.supabase = createClient(
      this.config.getOrThrow<string>('supabase.url'),
      this.config.getOrThrow<string>('supabase.serviceRoleKey'),
    );
  }

  async mine(actor:string){
    return (await this.supabase.from('reports').select('id,status,created_at,category,appeals(state)')
      .eq('reporter_id',actor).order('created_at',{ascending:false}).limit(50).throwOnError()).data;
  }

  async appeal(actor:string,case_id:string,decision:string,statement:string){
    const {error}=await this.supabase.rpc('safety_action',{actor,case_id,decision,statement});
    if(error) throw new BadRequestException('Review unavailable. Check the decision and explanation.');
    return {saved:true};
  }

  async reviewSuspensionAppeal(item:string,staff:string,restore:boolean){
    if(typeof restore!=='boolean')throw new BadRequestException('Choose a decision.');
    const {error}=await this.supabase.rpc('review_suspension_appeal',{item,staff,restore});
    if(error)throw new BadRequestException('An open appeal and independent administrator are required.');
    return {saved:true};
  }

  async refund(id:string,state:string){
    if(!['declined','reviewing'].includes(state))throw new BadRequestException('Invalid decision');
    const {error}=await this.supabase.from('refund_requests').update({state}).eq('order_id',id)
      .in('state',['requested','reviewing']).select('order_id').single();
    if(error)throw new BadRequestException('Unavailable');
    return {saved:true};
  }

  async photo(staff:string,item:string,decision:boolean){
    if(typeof decision!=='boolean'||!isUUID(item))throw new BadRequestException('Choose a decision.');
    const {error}=await this.supabase.rpc('photo_review',{staff,item,decision});
    if(error)throw new BadRequestException('Photo no longer available.');
    return {saved:true};
  }
  async escalate(staff:string,item:string,reason:string){
    if(typeof reason!=='string'||reason.trim().length<3||reason.length>500)throw new BadRequestException('Explain the escalation.');
    const {error}=await this.supabase.rpc('escalate_report',{staff,item,reason});
    if(error)throw new ForbiddenException('Assignment required.');
    return {escalated:true};
  }
  async decide(staff:string,item:string,decision:boolean){
    if(typeof decision!=='boolean')throw new BadRequestException('Choose a decision.');
    const {error}=await this.supabase.rpc('decide_suspension',{staff,item,decision});
    if(error)throw new ForbiddenException('Independent review required.');
    return {saved:true};
  }
  async operations(staff:string){
    await this.supabase.from('moderation_logs').insert({moderator_id:staff,action:'view_operations',
      target_type:'dashboard',target_id:staff,details:{}}).throwOnError();
    const {data:suspensions}=await this.supabase.from('suspension_reviews').select('id,target,reason,hours')
      .is('decided_at',null).neq('proposed_by',staff).neq('target',staff).limit(100).throwOnError();
    const providers={Gemini:!!process.env.GEMINI_API_KEY,Groq:!!process.env.GROQ_API_KEY,
      Razorpay:!!(process.env.RAZORPAY_KEY_ID&&process.env.RAZORPAY_KEY_SECRET&&process.env.RAZORPAY_WEBHOOK_SECRET),
      TURN:!!((process.env.METERED_DOMAIN && process.env.METERED_SECRET_KEY) || (process.env.TURN_URL && process.env.TURN_SHARED_SECRET))};
    const {data:photos}=await this.supabase.from('pending_profile_photos').select('revision,jpeg_base64')
      .eq('scanned',true).neq('user_id',staff).order('submitted_at').limit(3).throwOnError();
    const [metrics,appeals,refunds,suspensionAppeals]=await Promise.all([
      this.supabase.rpc('operations_summary').throwOnError(),
      this.supabase.from('appeals').select('report_id,statement').eq('state','submitted').limit(100).throwOnError(),
      this.supabase.from('refund_requests').select('order_id,reason,state,requested_at,checkout_orders!inner(plan,amount,refunded_paise,payment_id,state)').order('requested_at',{ascending:false}).limit(100).throwOnError(),
      this.supabase.from('suspension_appeals').select('id,reason,statement')
        .not('submitted_at','is',null).is('closed_at',null).order('submitted_at').limit(100),
    ]);
    const {data:extra}=await this.supabase.rpc('maintenance_summary').throwOnError();
    // An installation awaiting migration 020 can still process independent age reviews.
    if (suspensionAppeals.error && suspensionAppeals.error.code !== 'PGRST205') throw suspensionAppeals.error;
    return {spend:await spendStatus(this.supabase),providers,suspensions,photos,metrics:{...metrics.data,...extra},appeals:appeals.data,refunds:refunds.data,
      suspensionAppeals:suspensionAppeals.data ?? [], suspensionAppealsUnavailable:!!suspensionAppeals.error,
      reviews:process.env.AGE_REVIEW_ENABLED==='true'?await this.ageReviews():[]};
  }

  async ageReviews() {
    const {data,error}=await this.supabase.from('age_reviews').select('user_id,requested_at,status')
      .in('status',['pending','appealed']).order('requested_at').limit(100);
    if(error) throw new BadRequestException('Queue unavailable');
    return data;
  }

  async review(person:string,staff:string,approved:boolean,ref:string) {
    if(typeof approved!=='boolean' || typeof ref!=='string') throw new BadRequestException('Provide decision and review reference');
    const {error}=await this.supabase.rpc('review_adult',{person,staff,approved,ref});
    if(error) throw new BadRequestException('Review unavailable');
    return {saved:true};
  }

  async createReport(
    reporterId: string | null,
    reportedUserId: string,
    category: string,
    details?: string,
    relatedChatId?: string,
    relatedMessageId?: string,
    clientKey?:string,
  ) {
    if(!isUUID(reportedUserId)|| (clientKey!==undefined&&!isUUID(clientKey)) ||
       (details!==undefined&&(typeof details!=='string'||details.length>2000))) throw new BadRequestException('Check report details.');
    if (!reporterId || reporterId === reportedUserId) throw new BadRequestException('Invalid report');
    if (relatedChatId || relatedMessageId) {
      if (!relatedChatId || !relatedMessageId) throw new BadRequestException('Choose a single message.');
      const { data: chat } = await this.supabase.from('chats').select('user_a_id,user_b_id').eq('id',relatedChatId).maybeSingle();
      const { data: evidence } = await this.supabase.from('messages').select('id').eq('chat_id',relatedChatId)
        .eq('sender_id',reportedUserId).eq('id',relatedMessageId).eq('is_deleted',false).maybeSingle();
      if (!chat || !evidence || ![reporterId,reportedUserId].every(id => [chat.user_a_id,chat.user_b_id].includes(id))) {
        throw new ForbiddenException('Evidence unavailable');
      }
    }
    const { data, error } = await this.supabase
      .from('reports')
      .insert({
        client_key:clientKey,
        reporter_id: reporterId,
        reported_user_id: reportedUserId,
        category,
        details: details || null,
        related_chat_id: relatedChatId || null,
        related_message_id: relatedMessageId || null,
      })
      .select()
      .single();
    if(error?.code==='23505' && clientKey){
      const {data:prior}=await this.supabase.from('reports').select('*').eq('reporter_id',reporterId)
        .eq('client_key',clientKey).eq('reported_user_id',reportedUserId).eq('category',category).maybeSingle();
      if(prior) return prior;
    }
    if (error) throw new BadRequestException('Failed to create report');
    return data;
  }

  async createBlock(blockerId: string, blockedId: string, reason?: string) {
    if(!isUUID(blockedId)||blockedId===blockerId) throw new BadRequestException('Invalid person.');
    const { data, error } = await this.supabase
      .from('blocks')
      .insert({ blocker_id: blockerId, blocked_id: blockedId, reason: reason || null })
      .select()
      .single();
    if (error?.code==='23505') return {blocked:true};
    if (error) throw new BadRequestException('Failed to create block');

    // Cancel any pending requests between these two (both directions)
    await this.supabase
      .from('connection_requests')
      .update({ status: 'declined', responded_at: new Date().toISOString() })
      .or(
        `and(sender_id.eq.${blockerId},recipient_id.eq.${blockedId}),and(sender_id.eq.${blockedId},recipient_id.eq.${blockerId})`,
      )
      .eq('status', 'pending');

    // Log the block action
    await this.supabase
      .from('moderation_logs')
      .insert({
        moderator_id: blockerId,
        action: 'block_user',
        target_type: 'user',
        target_id: blockedId,
        details: { reason: reason || null },
      });

    return data;
  }

  async getOpenReports(viewer: string, role: string) {
    const query = this.supabase.from('reports').select('id,status,category,created_at,assigned_to,severity,escalated_at')
      .in('status',['open','in_progress']).order('escalated_at',{ascending:true,nullsFirst:false}).order('severity',{ascending:false}).order('created_at');
    if (role !== 'admin') query.eq('assigned_to',viewer);
    const { data,error } = await query;
    if (error) throw new BadRequestException('Queue unavailable');
    return data;
  }

  // Moderation dashboard statistics
  async getStats() {
    const [reports, blocks, users] = await Promise.all([
      this.supabase
        .from('reports')
        .select('id', { count: 'exact', head: true }).in('status', ['open','in_progress']),
      this.supabase
        .from('blocks')
        .select('id', { count: 'exact', head: true }),
      this.supabase
        .from('profiles')
        .select('is_active', { count: 'exact', head: true })
        .eq('is_active', true),
    ]);
    return {
      openReports: reports.count || 0,
      totalBlocks: blocks.count || 0,
      activeUsers: users.count || 0,
    };
  }

  // Get report with evidence (messages, user info)
  async getReport(reportId: string, viewerId: string, role: string) {
    const { data: report, error: rError } = await this.supabase
      .from('reports')
      .select('*')
      .eq('id', reportId)
      .single();
    if (rError || !report) throw new NotFoundException('Report not found');

    if (role !== 'admin' && report.assigned_to !== viewerId) {
      throw new ForbiddenException('Case assignment required');
    }
    await this.supabase.from('moderation_logs').insert({moderator_id:viewerId,action:'view_evidence',
      target_type:'report',target_id:reportId,details:{}}).throwOnError();
    // Fetch reported user info
    const { data: reportedUser } = await this.supabase
      .from('profiles')
      .select('id, display_name, avatar_url, plan, is_active, created_at')
      .eq('id', report.reported_user_id)
      .single();

    // Fetch related messages if any
    let messages: { id: string; content: string; sender_id: string; created_at: string }[] = [];
    if (report.related_chat_id && report.related_message_id) {
      const { data } = await this.supabase
        .from('messages')
        .select('id, content, sender_id, created_at')
        .eq('chat_id', report.related_chat_id)
        .order('created_at', { ascending: false })
        .eq('id',report.related_message_id).eq('sender_id',report.reported_user_id).limit(1);
      messages = data || [];
    }

    const {data:history}=await this.supabase.from('moderation_logs').select('action,created_at,details')
      .eq('target_type','report').eq('target_id',reportId).order('created_at',{ascending:false}).limit(30).throwOnError();
    return { report, reportedUser, messages,history };
  }

  async updateReportStatus(
    reportId: string,
    status: string,
    moderatorId: string,
    notes?: string,
  ) {
    const update: any = { status, updated_at: new Date().toISOString() };
    if (status === 'resolved' || status === 'dismissed') {
      update.resolved_at = new Date().toISOString();
      update.resolution_notes = notes || null;
    }
    const { data, error } = await this.supabase
      .from('reports')
      .update(update)
      .eq('id', reportId)
      .select()
      .single();
    if (error) throw new BadRequestException('Failed to update report');

    // Log moderation action
    await this.supabase
      .from('moderation_logs')
      .insert({
        moderator_id: moderatorId,
        action: `report_${status}`,
        target_type: 'report',
        target_id: reportId,
        details: { notes },
      });

    return data;
  }

  async assignReport(reportId: string, moderatorId: string, assignedTo: string) {
    const { data: assignee, error: missing } = await this.supabase.auth.admin.getUserById(assignedTo);
    if (missing || !['admin','moderator'].includes(assignee.user?.app_metadata.role)) throw new BadRequestException('Select a moderator');
    // Verify moderator can assign
    const { data: report } = await this.supabase
      .from('reports')
      .select('status')
      .eq('id', reportId)
      .single();
    if (!report || !['open', 'in_progress'].includes(report.status)) {
      throw new BadRequestException('Report cannot be assigned');
    }

    const { data, error } = await this.supabase
      .from('reports')
      .update({ assigned_to: assignedTo, status: 'in_progress' })
      .eq('id', reportId)
      .select()
      .single();
    if (error) throw new BadRequestException('Failed to assign report');

    await this.logAction(moderatorId, 'assign_report', 'report', reportId, { assigned_to: assignedTo });
    return data;
  }

  async suspendUser(userId: string, moderatorId: string, reason: string, durationHours?: number) {
    if(userId===moderatorId||typeof reason!=='string'||!reason.trim()||reason.length>2000||
       (durationHours!=null&&(!Number.isInteger(durationHours)||durationHours<0||durationHours>87600)))throw new BadRequestException('Check suspension reason or duration.');
    if(process.env.DUAL_APPROVAL==='true'){
      const {data,error}=await this.supabase.from('suspension_reviews')
        .insert({target:userId,proposed_by:moderatorId,reason,hours:durationHours||null}).select('id').single();
      if(error)throw new BadRequestException('Check pending suspension reviews.');
      return {pending:true,id:data.id};
    }
    const isPermanent = !durationHours || durationHours <= 0;
    const suspendUntil = isPermanent
      ? null
      : new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();

    const { data, error } = await this.supabase
      .from('profiles')
      .update({
        is_active: false,
        is_discoverable: false,
        suspended_until: suspendUntil,
      })
      .eq('id', userId).is('deleted_at',null)
      .select('id,is_active,suspended_until')
      .single();
    if (error) throw new BadRequestException('Failed to suspend user');

    // Log suspension
    await this.supabase
      .from('moderation_logs')
      .insert({
        moderator_id: moderatorId,
        action: 'suspend_user',
        target_type: 'user',
        target_id: userId,
        details: { reason, duration_hours: durationHours || null, permanent: isPermanent },
      });

    return { ...data, suspended_until: suspendUntil };
  }

  async unsuspendUser(userId: string, moderatorId: string) {
    const { data, error } = await this.supabase
      .from('profiles')
      .update({ is_active: true, suspended_until: null })
      .eq('id', userId).is('deleted_at',null)
      .select('id,is_active,suspended_until')
      .single();
    if (error) throw new BadRequestException('Failed to unsuspend user');

    await this.logAction(moderatorId, 'unsuspend_user', 'user', userId, {});
    return data;
  }

  async getLogs(limit = 50, action?: string) {
    let query = this.supabase
      .from('moderation_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (action) {
      query = query.eq('action', action);
    }
    const { data, error } = await query;
    if (error) throw new BadRequestException('Failed to fetch logs');
    return data;
  }

  async logAction(
    moderatorId: string | null,
    action: string,
    targetType: string,
    targetId: string,
    details?: any,
  ) {
    const { data } = await this.supabase
      .from('moderation_logs')
      .insert({
        moderator_id: moderatorId,
        action,
        target_type: targetType,
        target_id: targetId,
        details: details || {},
      })
      .select()
      .single();
    return data;
  }
}
