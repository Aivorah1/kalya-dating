import { AccessLevel } from '../auth/access.guard';
import {
  Res, HttpCode, Query, BadRequestException, Controller, Get, Post, Body, Request, Headers,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import type { Response } from 'express';
import { BillingService } from './billing.service';

@ApiTags('billing')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(private billingService: BillingService) {}

  @Get('plans')
  @AccessLevel('public')
  @ApiOperation({ summary: 'List subscription plans (public)' })
  async getPlans(@Query('region') region='IN',@Query('platform') platform='web') {
    return this.billingService.getPlansForDisplay().map(p=>({...p,region,platform,
      demoAvailable:p.plan!=='free'&&this.billingService.publicTestCheckout,
      available:p.plan==='free'||(region==='IN'&&platform==='web'&&this.billingService.checkoutEnabled())}));
  }

  @Get('entitlements')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current plan entitlements' })
  async getEntitlements(@Request() req: any) {
    return this.billingService.getEntitlements(req.user.id);
  }

  @Post('membership-access')
  membershipAccess(@Request() req:any,@Body() body:{order:string;action:string}) {
    return this.billingService.changeAccess(req.user.id,body.order,body.action);
  }

  @Post('refund-request')
  refund(@Request() req:any,@Body() body:{order:string;reason:string}) {
    return this.billingService.requestRefund(req.user.id,body.order,body.reason);
  }

  @Get('history')
  async history(@Request() req: any) {
    return {...await this.billingService.history(req.user.id),customer:{name:req.user.display_name,email:req.user.email}};
  }

  @Get('subscription')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current subscription' })
  async getSubscription(@Request() req: any, @Res() response: Response) {
    // Nest otherwise sends an empty HTTP 200 for a member with no purchase.
    response.json(await this.billingService.getSubscription(req.user.id));
  }

  @Post('demo-checkout')
  demoCheckout(@Request() req:any,@Body() body:{plan:string;expected:string;billing:unknown}){
    return this.billingService.testCheckout(req.user,body);
  }

  @Post('quote')
  quote(@Request() req:any,@Body() body:{plan:string;coupon?:string}) {
    return this.billingService.quote(req.user.id,body.plan,body.coupon);
  }

  @Post('checkout')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create Razorpay checkout order (US-019)' })
  async createCheckout(@Request() req: any, @Body() body: { plan?: string;tier?:string;coupon?:string;reviewed?:number;billing_period?:string;platform?:string;region?:string }) {
    if((body.billing_period && !['30_days','monthly'].includes(body.billing_period))||
      (body.platform && body.platform!=='web')||(body.region && body.region!=='IN')) throw new BadRequestException('Unsupported checkout.');
    return this.billingService.createCheckoutSession(req.user.id, body.plan??body.tier??'',body.coupon,body.reviewed);
  }

  @Post('confirm-payment')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm payment after Razorpay success (defense in depth)' })
  async confirmPayment(
    @Request() req: any,
    @Body() body: {
      plan: string;
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    },
  ) {
    return this.billingService.confirmPayment(
      req.user.id,
      body.plan,
      body.razorpay_order_id,
      body.razorpay_payment_id,
      body.razorpay_signature,
    );
  }

  @Post('webhook') @HttpCode(200) @AccessLevel('public')
  webhook(@Request() req:any,@Headers('x-razorpay-signature') signature:string) {
    return this.billingService.handleWebhook(req.rawBody,signature);
  }

  @Post('webhook/razorpay')
  @AccessLevel('public')
  @ApiOperation({ summary: 'Razorpay webhook (US-020) — public, verified by signature' })
  async razorpayWebhook(
    @Request() req: any,
    @Headers('x-razorpay-signature') signature: string,
  ) {
    return this.billingService.handleWebhook(req.rawBody, signature);
  }
}
