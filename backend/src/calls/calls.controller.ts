import {
  Controller, Get, Post, Put, Body, Param, Request, Query, Header, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CallsService } from './calls.service';

@ApiTags('calls')
@ApiBearerAuth()
@Controller('calls')
export class CallsController {
  constructor(private callsService: CallsService) {}

  @Get('relay')
  @Header('Cache-Control', 'private, no-store')
  relay(@Request() req: any, @Query('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.callsService.relay(sessionId, req.user.id);
  }

  @Post('start')
  @ApiOperation({ summary: 'Start a voice/video call (CALL-01, US-024)' })
  async startCall(
    @Request() req: any,
    @Body() body: { calleeId: string; callType?: 'voice' | 'video' },
  ) {
    return this.callsService.startCall(
      req.user.id,
      body.calleeId,
      body.callType || 'voice',
    );
  }

  @Put(':sessionId/connected')
  connected(@Request() req:any,@Param('sessionId') sid:string) {
    return this.callsService.connected(sid,req.user.id);
  }

  @Put(':sessionId/answer')
  @ApiOperation({ summary: 'Answer an incoming call' })
  async answerCall(@Request() req: any, @Param('sessionId') sessionId: string) {
    return this.callsService.answerCall(sessionId, req.user.id);
  }

  @Put(':sessionId/offer')
  @ApiOperation({ summary: 'Provide SDP offer (WebRTC signaling)' })
  async provideOffer(
    @Request() req: any,
    @Param('sessionId') sessionId: string,
    @Body() body: { offer: any },
  ) {
    return this.callsService.provideOffer(sessionId, req.user.id, body.offer);
  }

  @Put(':sessionId/answer-sdp')
  @ApiOperation({ summary: 'Provide SDP answer (WebRTC signaling)' })
  async provideAnswer(
    @Request() req: any,
    @Param('sessionId') sessionId: string,
    @Body() body: { answer: any },
  ) {
    return this.callsService.provideAnswer(sessionId, req.user.id, body.answer);
  }

  @Post(':sessionId/ice')
  @ApiOperation({ summary: 'Submit ICE candidate (WebRTC signaling)' })
  async submitIce(
    @Request() req: any,
    @Param('sessionId') sessionId: string,
    @Body() body: { candidate: any },
  ) {
    return this.callsService.submitIceCandidate(sessionId, req.user.id, body.candidate);
  }

  @Put(':sessionId/end')
  @ApiOperation({ summary: 'End/hang up a call' })
  async endCall(
    @Request() req: any,
    @Param('sessionId') sessionId: string,
    @Body() body: { reason?: 'hangup' | 'missed' | 'declined' | 'busy' },
  ) {
    return this.callsService.endCall(sessionId, req.user.id, body.reason || 'hangup');
  }

  @Put(':sessionId/decline')
  @ApiOperation({ summary: 'Decline an incoming call' })
  async declineCall(@Request() req: any, @Param('sessionId') sessionId: string) {
    return this.callsService.declineCall(sessionId, req.user.id);
  }

  @Get('history/:chatId')
  @ApiOperation({ summary: 'Get call history for a chat' })
  async getCallHistory(
    @Request() req: any,
    @Param('chatId') chatId: string,
    @Query('limit') limit?: string,
  ) {
    return this.callsService.getCallHistory(
      chatId,
      req.user.id,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  @Get('quota')
  @ApiOperation({ summary: 'Get daily call quota for a partner' })
  async getCallQuota(
    @Request() req: any,
    @Query('partnerId') partnerId: string,
    @Query('callType') callType?: 'voice' | 'video',
  ) {
    return this.callsService.getCallQuota(
      req.user.id,
      partnerId,
      callType || 'voice',
    );
  }
}
