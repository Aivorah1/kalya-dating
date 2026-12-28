import {
  Controller, Delete, Get, Post, Put, Body, Param, Request, Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ChatService } from './chat.service';
import { ConnectionRequestService } from './connection-request.service';

@ApiTags('chat')
@ApiBearerAuth()
@Controller('chat')
export class ChatController {
  constructor(
    private chatService: ChatService,
    private requestService: ConnectionRequestService,
  ) {}

  // ---- Connection Requests ----
  @Post('requests')
  @ApiOperation({ summary: 'Send a connection request (DISC-02)' })
  async sendRequest(
    @Request() req: any,
    @Body() body: { recipientId: string; introMessage?: string },
  ) {
    return this.requestService.sendRequest(req.user.id, body.recipientId, body.introMessage);
  }

  @Put('requests/:id/respond')
  @ApiOperation({ summary: 'Accept/decline/block/report a connection request (CHAT-02)' })
  async respondToRequest(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { action: 'accept' | 'decline' | 'block' | 'report' | 'withdraw'; reason?: string },
  ) {
    return this.requestService.respondToRequest(id, req.user.id, body.action, body.reason);
  }

  @Get('inbox')
  inbox(@Request() req: any) {
    return this.requestService.inbox(req.user.id);
  }

  @Put('conversations/:chatId/close')
  close(@Request() req: any, @Param('chatId') id: string) {
    return this.requestService.close(req.user.id, id);
  }

  @Get('requests/incoming')
  @ApiOperation({ summary: 'Get incoming connection requests (CHAT-02)' })
  async getIncomingRequests(@Request() req: any) {
    return this.requestService.getIncomingRequests(req.user.id);
  }

  @Get('requests/outgoing')
  @ApiOperation({ summary: 'Get outgoing connection requests' })
  async getOutgoingRequests(@Request() req: any) {
    return this.requestService.getOutgoingRequests(req.user.id);
  }

  // ---- Chats Inbox (CHAT-01) ----
  @Get('conversations')
  @ApiOperation({ summary: 'Get accepted conversations (CHAT-01)' })
  async getChats(@Request() req: any) {
    return this.requestService.getAcceptedChats(req.user.id);
  }

  @Get('quota')
  @ApiOperation({ summary: 'Get daily message quota status' })
  async getQuota(@Request() req: any) {
    return this.chatService.checkQuota(req.user.id);
  }

  @Get('conversations/:chatId')
  @ApiOperation({ summary: 'Get conversation messages (CHAT-03)' })
  async getConversation(
    @Request() req: any,
    @Param('chatId') chatId: string,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    return this.chatService.getConversation(
      chatId,
      req.user.id,
      limit ? Number(limit) : 50, before,
    );
  }

  @Post('conversations/:chatId/messages')
  @ApiOperation({ summary: 'Send a message (CHAT-03)' })
  async sendMessage(
    @Request() req: any,
    @Param('chatId') chatId: string,
    @Body() body: { content: string; clientId?: string },
  ) {
    return this.chatService.sendMessage(chatId, req.user.id, body.content, body.clientId);
  }

  @Put('conversations/:chatId/presence')
  presence(@Request() req:any,@Param('chatId') cid:string,@Body() body:{visit:string;operation:string}) {
    return this.chatService.presence(cid,req.user.id,body.visit,body.operation);
  }

  @Put('messages/:messageId/edit')
  edit(@Request() req:any,@Param('messageId') mid:string,@Query('chatId') cid:string,@Body() body:{content:string}) {
    return this.chatService.action(cid,req.user.id,mid,'edit',body.content);
  }

  @Put('messages/:messageId/hide')
  hide(@Request() req:any,@Param('messageId') mid:string,@Query('chatId') cid:string) {
    return this.chatService.action(cid,req.user.id,mid,'hide');
  }

  @Put('messages/:messageId/delivered')
  delivered(@Request() req: any, @Param('messageId') id: string, @Query('chatId') cid: string) {
    return this.chatService.change(cid, req.user.id, id, 'delivered');
  }

  @Put('messages/:messageId/read')
  @ApiOperation({ summary: 'Mark message as read' })
  async markMessageRead(
    @Request() req: any,
    @Param('messageId') messageId: string,
    @Query('chatId') chatId: string,
  ) {
    return this.chatService.change(chatId, req.user.id, messageId, 'read');
  }

  @Delete('messages/:messageId')
  @ApiOperation({ summary: 'Delete a message (soft delete)' })
  async deleteMessage(
    @Request() req: any,
    @Param('messageId') messageId: string,
    @Query('chatId') chatId: string,
  ) {
    return this.chatService.change(chatId, req.user.id, messageId, 'delete');
  }
}
