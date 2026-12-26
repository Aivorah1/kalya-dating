import { demoRegion, demoRegions } from './profiles/demo-scope';
import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Request } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { AccessLevel } from './auth/access.guard';
import { ProfilesService } from './profiles/profiles.service';
import { OnboardingService } from './onboarding/onboarding.service';
import { BillingService } from './billing/billing.service';
import { DiscoveryService } from './discovery/discovery.service';
import { ConnectionRequestService } from './chat/connection-request.service';
import { ChatService } from './chat/chat.service';
import { CallsService } from './calls/calls.service';
import { ModerationService } from './moderation/moderation.service';

function size(raw?: string) {
  const n=Number(raw ?? 20);
  if(!Number.isInteger(n)||n<1||n>50) throw new BadRequestException('Choose 1 to 50 results.');
  return n;
}

@Controller()
export class MemberController {
  constructor(private profiles:ProfilesService,private onboarding:OnboardingService,private billing:BillingService,
    private discovery:DiscoveryService,private requests:ConnectionRequestService,private chat:ChatService,
    private calls:CallsService,private moderation:ModerationService) {}

  @Get('me') @AccessLevel('account')
  async me(@Request() r:any) {
    const id=r.user.id;
    const [profile,onboarding_state,entitlements]=await Promise.all([
      this.profiles.getProfile(id),this.onboarding.state(id),this.billing.getEntitlements(id)]);
    return {profile,onboarding_state,entitlements};
  }

  @Patch('me/profile')
  profile(@Request() r:any,@Body() body:any){
    if(body?.broad_region!==undefined)body.broad_region=demoRegion(r.user.demoGroup,body.broad_region);
    return this.profiles.updateProfile(r.user.id,body);
  }
  @Put('me/preferences')
  preferences(@Request() r:any,@Body() body:any){
    const {genders,...prefs}=body;
    if(genders!==undefined) prefs.interested_in=genders;
    if(prefs.allowed_regions!==undefined)prefs.allowed_regions=demoRegions(r.user.demoGroup,prefs.allowed_regions);
    return this.discovery.updatePreferences(r.user.id,prefs);
  }
  @Delete('me') @AccessLevel('account')
  async remove(@Request() r:any,@Body() body:any){
    await this.profiles.deleteAccount(r.user.id,r.user.email,body.password,body.confirm);
    return {status:'queued'};
  }

  @Get('discovery')
  browse(@Request() r:any,@Query() q:any){
    return this.discovery.page(r.user.id,size(q.limit),q.cursor,q.region,q.language);
  }
  @Post('requests')
  async send(@Request() r:any,@Body() b:any) {
    const row=await this.requests.sendRequest(r.user.id,b.recipient_id,b.intro);
    return {request_id:row.id,status:row.status};
  }
  @Post('requests/:id/accept')
  async accept(@Request() r:any,@Param('id') id:string){
    const row=await this.requests.respondToRequest(id,r.user.id,'accept');
    return {conversation_id:row.chat.id,status:row.status};
  }
  @Post('requests/:id/decline')
  async decline(@Request() r:any,@Param('id') id:string){
    const row=await this.requests.respondToRequest(id,r.user.id,'decline');
    return {status:row.status};
  }
  @Get('conversations')
  async list(@Request() r:any,@Query() q:any) {
    const limit=size(q.limit);
    const {chats}=await this.requests.getAcceptedChats(r.user.id);
    const start=q.cursor===undefined?0:chats.findIndex((c:any)=>c.id===q.cursor)+1;
    if(q.cursor!==undefined&&!start) throw new BadRequestException('Refresh the conversation list.');
    const conversations=chats.slice(start,start+limit);
    return {conversations,next_cursor:start+limit<chats.length?conversations[limit-1].id:null};
  }
  @Get('conversations/:id/messages')
  async page(@Request() r:any,@Param('id') id:string,@Query() q:any) {
    const n=size(q.limit);
    const rows=await this.chat.getConversation(id,r.user.id,n+1,q.cursor);
    const messages=rows.slice(-n);
    return {messages,next_cursor:rows.length>n?messages[0].id:null};
  }
  @Post('conversations/:id/messages')
  async post(@Request() r:any,@Param('id') id:string,@Body() b:any) {
    if(!isUUID(b.client_idempotency_key)) throw new BadRequestException('Supply a unique message key.');
    const m=await this.chat.sendMessage(id,r.user.id,b.text,b.client_idempotency_key);
    const q=await this.chat.checkQuota(r.user.id);
    return {message_id:m.id,quota_remaining:q.messagesRemaining};
  }
  @Post('calls/initiate')
  async initiate(@Request() r:any,@Body() b:any) {
    const {chats}=await this.requests.getAcceptedChats(r.user.id);
    const chat=chats.find((c:any)=>c.id===b.conversation_id);
    if(!chat||!['voice','video'].includes(b.type)) throw new BadRequestException('Check conversation and call type.');
    const call=await this.calls.startCall(r.user.id,chat.other.id,b.type);
    return {call_id:call.id,status:call.status,signaling:'/calls/'+call.id};
  }
  @Post('calls/:id/answer')
  answer(@Request() r:any,@Param('id') id:string,@Body() b:any) {
    if(b.decision==='accept') return this.calls.answerCall(id,r.user.id);
    if(b.decision==='decline') return this.calls.declineCall(id,r.user.id);
    throw new BadRequestException('Accept or decline the call.');
  }
  @Post('reports') @AccessLevel('account')
  async report(@Request() r:any,@Body() b:any) {
    const row=await this.moderation.createReport(r.user.id,b.target,b.reason,b.details,b.chat_id,b.message_id,b.client_key);
    return {case_id:row.id};
  }
  @Post('blocks') @AccessLevel('account')
  async block(@Request() r:any,@Body() b:any) {
    await this.moderation.createBlock(r.user.id,b.target_id,b.reason);
    return {blocked:true};
  }
}
