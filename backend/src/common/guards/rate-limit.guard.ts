import { intent } from '../../ai/intents';
import { CanActivate, ExecutionContext, HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { createHmac } from 'node:crypto';

// Shared across API replicas. Scope aliases together and keep safety actions independent.
const limits: [RegExp,string,number][]=[
  [/^POST auth\/(signup|register)$/, 'signup', 10],
  [/^POST auth\/(login|suspension-appeal)$/, 'login', 20],
  [/^POST auth\/(verify\/resend|forgot-password|reset-password)$/, 'recovery', 8],
  [/^GET discovery(\/matches|\/profiles\/:id)?$/, 'browse', 120],
  [/^POST (chat\/)?requests$/, 'request', 30],
  [/^POST (chat\/)?conversations\/[^/]+\/messages$/, 'message', 120],
  [/^(POST|PUT) (media\/|onboarding\/photo)/, 'upload', 36],
  [/^POST ai\/(feedback|viewed|preferences)$/, 'ai_controls', 60],
  [/^POST ai\/(personal|draft|translate|companion|respond)$/, 'assistant', 20],
  [/^POST calls\/(start|initiate)$/, 'call', 10],
  [/^POST billing\/(demo-)?checkout$/, 'checkout', 10],
];

@Injectable()
export class RateLimitGuard implements CanActivate {
  private db:SupabaseClient;
  private secret:string;
  constructor(config:ConfigService){
    this.secret=config.getOrThrow('supabase.serviceRoleKey');
    this.db=createClient(config.getOrThrow('supabase.url'),this.secret);
  }
  async canActivate(ctx:ExecutionContext) {
    const req=ctx.switchToHttp().getRequest();
    const route=String(req.route?.path||req.path).replace(/^\//,'');
    const rule=limits.find(([match])=>match.test(req.method+' '+route));
    if(!rule)return true;
    let [,scope,limit]=rule;
    if(scope==='assistant'){
      const message=route==='ai/personal'?req.body?.message:
        route==='ai/respond'&&req.body?.scope==='personal'?req.body.prompt:undefined;
      if(typeof message==='string'&&message.length<=2000&&intent(message).kind!=='personal'){
        scope='assistant_local';
        limit=60;
      }
    }
    const keys:[string,number][]=[['ip:'+req.ip,req.user?limit*10:limit*3]];
    if(req.user) keys.push(['id:'+req.user.id,limit]);
    else if(typeof req.body?.email==='string') keys.push(['email:'+req.body.email.trim().toLowerCase(),limit]);
    for(const [key,ceiling] of keys){
      const fingerprint=createHmac('sha256',this.secret).update('traffic:'+scope+':'+key).digest('hex');
      const {data,error}=await this.db.rpc('traffic_allowed',{fingerprint,ceiling});
      if(error) throw new ServiceUnavailableException('Please retry shortly.');
      if(!data) {
        ctx.switchToHttp().getResponse().setHeader('Retry-After','60');
        throw new HttpException({code:'rate_limited',message:'Too many attempts. Wait a minute before retrying.'},429);
      }
    }
    return true;
  }
}
