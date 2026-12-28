import { BadRequestException, ForbiddenException, HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';

@Injectable()
export class ChatService {
  private db: SupabaseClient;

  constructor(config: ConfigService) {
    this.db = createClient(config.getOrThrow('supabase.url'), config.getOrThrow('supabase.serviceRoleKey'));
  }

  private async call(name: string, args: Record<string, unknown>) {
    const { data, error } = await this.db.rpc(name, args);
    if (!error) return data;
    if (error.code === '42501') throw new ForbiddenException('Conversation or message unavailable');
    if (error.code === 'P0001') {
      if (['quota_exceeded', 'rate_limited'].includes(error.message)) {
        throw new HttpException({ code: error.message, message: error.message === 'quota_exceeded'
          ? 'Daily message limit reached. Resets at midnight UTC.' : 'Sending too quickly. Wait a few seconds.' }, 429);
      }
      throw new BadRequestException(error.message);
    }
    throw new ServiceUnavailableException('Unable to update the conversation. Please retry.');
  }

  checkQuota(actor: string) {
    return this.call('message_quota', { actor });
  }

  getConversation(cid: string, actor: string, amount: number, older?: string) {
    if (!isUUID(cid) || (older !== undefined && !isUUID(older)) ||
        !Number.isInteger(amount) || amount < 1 || amount > 100) throw new BadRequestException('Invalid message query');
    return this.call('message_page', { actor, cid, amount, older: older ?? null });
  }

  sendMessage(cid: string, actor: string, content: string, nonce: string = randomUUID()) {
    if (!isUUID(cid) || !isUUID(nonce) || typeof content !== 'string' || !content.trim() || content.length > 10000) {
      throw new BadRequestException('Enter a valid message up to 10,000 characters.');
    }
    return this.call('message_send', { actor, cid, body: content.trim(), nonce });
  }

  presence(cid:string,actor:string,visit:string,operation:string) {
    if(!isUUID(cid)||!isUUID(visit)||!['enter','pulse','leave'].includes(operation))
      throw new BadRequestException('Invalid chat visit');
    return this.call('chat_presence',{actor,cid,visit,operation});
  }

  action(cid:string,actor:string,mid:string,operation:'edit'|'hide',content?:string) {
    if(!isUUID(cid)||!isUUID(mid)) throw new BadRequestException('Invalid message');
    if(operation==='edit' && (typeof content!=='string'||!content.trim()||content.length>10000))
      throw new BadRequestException('Enter a valid message up to 10,000 characters.');
    return this.call('message_action',{actor,cid,mid,operation,body:content?.trim()??null});
  }

  change(cid: string, actor: string, mid: string, operation: 'read' | 'delivered' | 'delete') {
    if (!isUUID(cid) || !isUUID(mid)) throw new BadRequestException('Invalid message');
    return this.call('message_change', { actor, cid, mid, operation });
  }
}
