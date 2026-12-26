import { ServiceUnavailableException, Injectable, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { createHmac, timingSafeEqual } from 'crypto';
import Razorpay from 'razorpay';

export interface PlanEntitlement {
  plan: string;
  monthlyPricePaise: number;
  concurrentChatSlots: number | null;
  messagesPerDay: number | null;
  voiceCallsPerPartnerPerDay: number;
  videoCalls: boolean;
  aiConversationDraft: boolean;
  aiPersonal: boolean;
  discoveryPriority: boolean;
}

export interface CheckoutSession {
  orderId: string;
  plan: string;
  amount: number; // in paise
  currency: string;
  key: string;
  period: string;
}

// Only publish snapshots supplied by the billing operator after approval.
// Never derive a tax rate or issue a new invoice number when rendering history.
export function approvedInvoice(receipt:any, invoice:any) {
  if(receipt.provider!=='razorpay'||receipt.status!=='completed'||receipt.type!=='charge'||
    !receipt.provider_payment_id?.startsWith('pay_')||invoice?.approved!==true||
    invoice.paymentId!==receipt.provider_payment_id||!Number.isSafeInteger(invoice.totalPaise)||
    invoice.totalPaise<=0||invoice.totalPaise*10000!==Number(receipt.amount_micros)||
    !Number.isSafeInteger(invoice.taxPaise)||invoice.taxPaise<0||invoice.taxPaise>=invoice.totalPaise||
    !['number','issued','supplier','address','gstin','serviceCode','placeOfSupply','taxBreakdown','recipient']
      .every(k=>typeof invoice[k]==='string'&&invoice[k].trim()&&invoice[k].length<=500))return null;
  const {number,issued,supplier,address,gstin,serviceCode,placeOfSupply,taxBreakdown,recipient,taxPaise,totalPaise}=invoice;
  return {number,issued,supplier,address,gstin,serviceCode,placeOfSupply,taxBreakdown,recipient,taxPaise,totalPaise};
}

@Injectable()
export class BillingService {
  private supabase: SupabaseClient;
  private razorpay: Razorpay | null;
  private keyId: string;
  private keySecret: string;
  private webhookSecret: string;


  constructor(private config: ConfigService) {
    this.supabase = createClient(
      this.config.getOrThrow<string>('supabase.url'),
      this.config.getOrThrow<string>('supabase.serviceRoleKey'),
    );
    this.keyId = this.config.get<string>('razorpay.keyId') || '';
    this.keySecret = this.config.get<string>('razorpay.keySecret') || '';
    this.webhookSecret = this.config.get<string>('razorpay.webhookSecret') || '';
    if (this.config.get('env') === 'production' && this.config.get('razorpay.bypassEnabled')) {
      throw new Error('Payment bypass forbidden in production');
    }

    // Initialize Razorpay only if keys are configured
    if (this.keyId && this.keySecret) {
      this.razorpay = new Razorpay({
        key_id: this.keyId,
        key_secret: this.keySecret,
      });
    } else {
      this.razorpay = null;
    }
  }

  // Plan definitions from PRD §13 / database seed
  private readonly plans: Record<string, PlanEntitlement> = {
    free: {
      plan: 'free',
      monthlyPricePaise: 0,
      concurrentChatSlots: 2,
      messagesPerDay: 30,
      voiceCallsPerPartnerPerDay: 0,
      videoCalls: false,
      aiConversationDraft: false,
      aiPersonal: false,
      discoveryPriority: false,
    },
    elite: {
      plan: 'elite',
      monthlyPricePaise: 29900, // ₹299.00
      concurrentChatSlots: 50,
      messagesPerDay: 500,
      voiceCallsPerPartnerPerDay: 2,
      videoCalls: true,
      aiConversationDraft: true,
      aiPersonal: false,
      discoveryPriority: false,
    },
    premium: {
      plan: 'premium',
      monthlyPricePaise: 79900, // ₹799.00
      concurrentChatSlots: null,
      messagesPerDay: null,
      voiceCallsPerPartnerPerDay: 999,
      videoCalls: true,
      aiConversationDraft: true,
      aiPersonal: true,
      discoveryPriority: false,
    },
  };

  // Set to false and redeploy the API to end public testing for new checkouts.
  readonly publicTestCheckout = true;

  async testCheckout(user:{id:string;email:string},body:any) {
    if(!this.publicTestCheckout) throw new BadRequestException('Payment bypass is closed.');
    if(!['elite','premium'].includes(body?.plan)||!['free','elite'].includes(body?.expected)||!user.email)
      throw new BadRequestException('Choose a valid plan.');
    const field=(key:string,max:number)=>{
      const value=body.billing?.[key];
      if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x1f\x7f]/.test(value))
        throw new BadRequestException('Check your billing details.');
      return value.trim();
    };
    const billing={name:field('name',90),address:field('address',180),city:field('city',80),
      state:field('state',80),pin:field('pin',6),country:'India',email:user.email};
    if(!/^[1-9][0-9]{5}$/.test(billing.pin))throw new BadRequestException('Enter a valid six-digit PIN code.');
    const {data,error}=await this.supabase.rpc('complete_test_checkout',{
      actor:user.id,tier:body.plan,expected:body.expected,billing,
    });
    if(error||data?.plan!==body.plan)throw new BadRequestException('Refresh your plan and check for pending payments.');
    return {...data,simulated:true,amount:0,status:'completed'};
  }

  async quote(user:string,plan:string,coupon='') {
    if(!['elite','premium'].includes(plan)||typeof coupon!=='string'||coupon.length>48)
      throw new BadRequestException('Choose a valid plan and offer.');
    const price=this.plans[plan].monthlyPricePaise;
    const sub=await this.getSubscription(user);
    let credit=0;
    if(plan==='premium'&&sub?.plan==='elite'&&sub.provider==='razorpay'&&sub.status==='active'){
      const days=Math.min(30,Math.max(0,Math.floor((Date.parse(sub.current_period_end)-Date.now())/86400000)));
      const {data,error}=await this.supabase.from('checkout_orders').select('amount,refunded_paise')
        .eq('user_id',user).eq('id',sub.provider_subscription_id).eq('plan','elite').eq('state','captured').maybeSingle();
      if(error||!data) throw new BadRequestException('Could not verify upgrade credit.');
      credit=Math.floor(Math.min(29900,data.amount-data.refunded_paise)*days/30);
    }
    let discount=0;
    if(coupon.trim()){
      const percent=Number(process.env.KALYA_OFFER_PERCENT);
      if(coupon.trim().toUpperCase()!==process.env.KALYA_OFFER_CODE?.trim().toUpperCase()||
        !(Date.parse(process.env.KALYA_OFFER_END||'')>Date.now())||!Number.isInteger(percent)||percent<1||percent>90)
        throw new BadRequestException('Invalid or expired offer.');
      discount=Math.floor((price-credit)*percent/100);
    }
    return {plan,price,credit,discount,amount:price-credit-discount};
  }

  checkoutEnabled(): boolean {
    if (!this.razorpay) return false;
    if (this.webhookSecret.trim()) return true;
    // Local checkout previews may create test orders without a webhook.
    const environment = this.config.get<string>('env');
    return (environment === 'development' || environment === 'test') &&
      /^rzp_test_[a-zA-Z0-9]+$/.test(this.keyId);
  }

  getPlansForDisplay() {
    return Object.values(this.plans).map((p) => ({
      plan: p.plan,
      display_name: p.plan.charAt(0).toUpperCase() + p.plan.slice(1),
      monthly_price_paise: p.monthlyPricePaise,
      monthly_price_inr: (p.monthlyPricePaise / 100).toFixed(2),
      concurrent_chat_slots: p.concurrentChatSlots,
      messages_per_day: p.messagesPerDay,
      voice_calls_per_partner_per_day: p.voiceCallsPerPartnerPerDay,
      video_calls: p.videoCalls,
      ai_conversation_draft: p.aiConversationDraft,
      ai_personal: p.aiPersonal,
      discovery_priority: p.discoveryPriority,
    }));
  }

  async getEntitlements(userId: string): Promise<PlanEntitlement> {
    const {data: plan,error} = await this.supabase.rpc('effective_plan',{actor:userId});
    if (error || !['free','elite','premium'].includes(plan)) {
      throw new ServiceUnavailableException('Could not verify your current plan. Try again.');
    }
    return this.plans[plan];
  }

  // Only member-initiated pauses are reversible. The order and expiry never change.
  async changeAccess(user:string, order:string, action:string) {
    if (typeof order !== 'string' || !order || !['cancel','restore'].includes(action)) {
      throw new BadRequestException('Select an active membership.');
    }
    const {data:purchase,error}=await this.supabase.from('checkout_orders')
      .select('plan').eq('id',order).eq('user_id',user).eq('state','captured').maybeSingle();
    if (error || !purchase || !['elite','premium'].includes(purchase.plan)) {
      throw new BadRequestException('This purchase is no longer available.');
    }
    const now=new Date().toISOString();
    const cancel=action==='cancel';
    const {data,error:failed}=await this.supabase.from('subscriptions')
      .update({status:cancel?'member_paused':'active',cancelled_at:cancel?now:null,updated_at:now})
      .eq('user_id',user).eq('provider_subscription_id',order).eq('plan',purchase.plan)
      .in('provider',['razorpay','demo'])
      .eq('status',cancel?'active':'member_paused')
      .lte('current_period_start',now).gt('current_period_end',now)
      .select('status,current_period_end').maybeSingle();
    if(failed || !data) throw new BadRequestException('Membership changed or expired. Refresh and try again.');
    return data;
  }

  async getSubscription(userId: string) {
    const { data, error } = await this.supabase
      .from('subscriptions')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new ServiceUnavailableException('Membership details unavailable.');
    return data;
  }

  /**
   * Create a Razorpay checkout order (US-019).
   * In production this calls razorpay.orders.create().
   * No simulated purchases are accepted.
   */
  async createCheckoutSession(userId: string, plan: string, coupon='', reviewed?:number): Promise<CheckoutSession> {
    const planDef = this.plans[plan];
    if (!['elite','premium'].includes(plan) || !planDef) {
      throw new BadRequestException('Invalid plan. Choose free, elite, or premium.');
    }
    // Use the effective plan so expired subscriptions can be renewed.
    const { data: current, error: planError } = await this.supabase.rpc('effective_plan', { actor: userId });
    if (planError || !current) throw new BadRequestException('Could not verify your current plan.');
    if (current === plan) throw new BadRequestException('This plan is already active.');

    if (current === 'premium') throw new BadRequestException('You can choose Elite once Premium expires.');
    const sub = await this.getSubscription(userId);
    if (sub?.status === 'member_paused' && Date.parse(sub.current_period_end)>Date.now()) {
      throw new BadRequestException('Restore your remaining access before buying another plan.');
    }
    const currency = 'INR';
    const {amount,credit,discount}=await this.quote(userId,plan,coupon);
    if((reviewed!==undefined || credit || discount) && reviewed!==amount)
      throw new BadRequestException('The price changed. Review your total again.');

    // PRODUCTION: create real Razorpay order
    if (!this.razorpay || !this.checkoutEnabled()) {
      throw new BadRequestException(
        'Checkout is unavailable. You have not been charged.',
      );
    }

    // Recover a recent order after the browser lost the checkout response.
    const {data: pending,error: lookupError}=await this.supabase.from('checkout_orders')
      .select('id').eq('user_id',userId).eq('plan',plan).eq('amount',amount).eq('state','pending')
      .gte('created_at',new Date(Date.now()-600000).toISOString())
      .order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(lookupError)throw new BadRequestException('Unable to check previous orders. Please retry.');
    if(pending){
      const previous=await this.razorpay.orders.fetch(pending.id);
      if(previous.status!=='created'||previous.currency!==currency||Number(previous.amount)!==amount||
          Number(previous.amount_paid)!==0||previous.id!==pending.id)
        throw new BadRequestException('Check your previous payment status before trying again.');
      return {orderId:pending.id,plan,amount,currency,key:this.keyId,period:'monthly'};
    }
    const order = await this.razorpay.orders.create({
      amount, // in paise
      currency,
      receipt: `kalya_${userId.slice(0,12)}_${Date.now()}`,
      notes: {
        user_id: userId,
        plan,
        app: 'kalya', credit_paise:String(credit), discount_paise:String(discount),
      },
    });

    const { error } = await this.supabase.from('checkout_orders').insert({ id: order.id, user_id:userId, plan, amount });
    if (error) throw new BadRequestException('Unable to register checkout');
    return {
      orderId: order.id,
      plan,
      amount,
      currency,
      key: this.keyId,
      period: 'monthly',
    };
  }

  private async settle(payment: any, refund = false) {
    const amount=Number(payment?.amount);
    const refunded=Number(payment?.amount_refunded ?? 0);
    if (!payment?.id || !payment.order_id || payment.currency !== 'INR' ||
        !Number.isSafeInteger(amount) || amount<=0 || !Number.isSafeInteger(refunded) ||
        refunded<0 || refunded>amount ||
        (refund ? refunded===0 : payment.status !== 'captured')) {
      throw new BadRequestException('Payment pending or unverified');
    }
    const { data, error } = await this.supabase.rpc('reconcile_payment', {
      oid: payment.order_id, pid: payment.id, paid: amount, total_refund:refunded,
    });
    if (error) throw new BadRequestException('Order reconciliation failed');
    return data;
  }

  async handleWebhook(raw: Buffer, signature: string) {
    if (!raw || !this.webhookSecret || !this.verifySignature(raw.toString('utf8'), signature)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
    const payload = JSON.parse(raw.toString('utf8'));
    const payment = payload.payload?.payment?.entity;
    if (['payment.captured','order.paid'].includes(payload.event)) return this.settle(payment);
    if (payload.event === 'refund.processed') {
      const pid = payload.payload?.refund?.entity?.payment_id;
      if (payment && (!pid || pid===payment.id)) return this.settle(payment,true);
      if (pid && this.razorpay) return this.settle(await this.razorpay.payments.fetch(pid),true);
      throw new BadRequestException('Payment lookup required');
    }
    return { ignored: true };
  }

  async confirmPayment(user: string, plan: string, order: string, payment: string, signature: string) {
    if (!this.razorpay || !this.verifySignature(order + '|' + payment, signature, this.keySecret)) {
      throw new UnauthorizedException('Invalid payment signature');
    }
    const { data } = await this.supabase.from('checkout_orders').select('id').eq('id',order)
      .eq('user_id',user).eq('plan',plan).maybeSingle();
    if (!data) throw new UnauthorizedException('Unknown order');
    const details = await this.razorpay.payments.fetch(payment);
    if (details.order_id !== order || details.id !== payment) throw new BadRequestException('Payment mismatch');
    const result = await this.settle(details);
    if (result.state !== 'captured') throw new BadRequestException('Payment not active');
    return result;
  }

  async requestRefund(user:string,order:string,reason:string) {
    if(typeof order!=='string'||order.startsWith('demo_'))throw new BadRequestException('Test orders have no refundable payment.');
    if(typeof reason!=='string' || reason.trim().length<3 || reason.length>500) throw new BadRequestException('Provide a reason.');
    const {data}=await this.supabase.from('checkout_orders').select('id')
      .eq('id',order).eq('user_id',user).eq('state','captured').maybeSingle();
    if(!data) throw new BadRequestException('Purchase unavailable.');
    await this.supabase.from('refund_requests').upsert({order_id:order,reason:reason.trim()},{ignoreDuplicates:true}).throwOnError();
    return {requested:true};
  }

  async history(user: string) {
    const {data, error} = await this.supabase.from('billing_transactions')
      .select('id,created_at,amount_micros,type,status,provider,provider_payment_id,metadata').eq('user_id',user)
      .order('created_at',{ascending:false}).limit(50);
    if (error) throw new BadRequestException('History unavailable');
    const orders=await this.supabase.from('checkout_orders')
      .select('id,plan,amount,refunded_paise,state,created_at,refund_requests(state)')
      .eq('user_id',user).order('created_at',{ascending:false}).limit(20).throwOnError();
    const receipts=(data||[]).map(({metadata,...receipt})=>({...receipt,invoice:approvedInvoice(receipt,metadata?.invoice),metadata:{
      ...(receipt.provider==='demo'&&metadata?.invoice_number ? {billing:metadata.billing,invoice_number:metadata.invoice_number,valid_until:metadata.valid_until}:{}),
      plan:metadata?.plan,order_id:metadata?.order_id,list_price_paise:metadata?.list_price_paise
    }}));
    return { bypassAvailable:this.publicTestCheckout, orders:orders.data, receipts, subscription:await this.getSubscription(user) };
  }

  private verifySignature(body: string, signature: string, secret: string = this.webhookSecret): boolean {
    if (!signature || !secret) return false;
    const expected = createHmac('sha256', secret).update(body).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
}
