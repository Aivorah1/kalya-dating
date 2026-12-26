import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';

@Injectable()
export class ConnectionRequestService {
  private db: SupabaseClient;

  constructor(config: ConfigService) {
    this.db = createClient(config.getOrThrow('supabase.url'), config.getOrThrow('supabase.serviceRoleKey'));
  }

  private async call(name: string, args: Record<string, unknown>) {
    const { data, error } = await this.db.rpc(name, args);
    if (error?.code === '42501') throw new ForbiddenException('Request unavailable');
    if (error?.code === 'P0001') throw new BadRequestException(error.message);
    if (error) throw new ServiceUnavailableException('Unable to update connections. Please retry.');
    return data;
  }

  sendRequest(actor: string, target: string, intro?: string) {
    if (!isUUID(target) || actor === target) throw new BadRequestException('Choose another profile.');
    if (intro !== undefined && (typeof intro !== 'string' || intro.length > 200 ||
        /https?:\/\/|@|(?:\d[\s.-]*){9}/i.test(intro))) {
      throw new BadRequestException('Keep your intro under 201 characters without contact details.');
    }
    return this.call('request_send', { actor, target, intro: intro?.trim() || null });
  }

  respondToRequest(rid: string, actor: string, decision: string, reason?: string) {
    if (!isUUID(rid) || !['withdraw','accept','decline','block','report'].includes(decision) ||
        (reason !== undefined && (typeof reason !== 'string' || reason.length > 2000))) {
      throw new BadRequestException('Invalid response');
    }
    return this.call('request_decide', { actor, rid, decision, reason: reason?.trim() || 'Reported from requests' });
  }

  inbox(actor: string) { return this.call('connection_inbox', { actor }); }
  async getIncomingRequests(actor: string) { return { incoming: (await this.inbox(actor)).incoming }; }
  async getOutgoingRequests(actor: string) { return { outgoing: (await this.inbox(actor)).outgoing }; }
  async getAcceptedChats(actor: string) { return { chats: (await this.inbox(actor)).chats }; }

  async close(actor: string, cid: string) {
    if (!isUUID(cid) || !await this.call('close_conversation', { actor, cid })) {
      throw new ForbiddenException('Chat unavailable');
    }
    return { closed: true };
  }
}
