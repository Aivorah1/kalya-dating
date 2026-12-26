import {
  BadRequestException, Controller, Post, Get, Body, Request, Query, Delete,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AiService } from './ai.service';

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private aiService: AiService) {}

  @Get('preferences')
  preferences(@Request() req:any){return this.aiService.preferences(req.user.id);}
  @Post('preferences')
  update(@Request() req:any,@Body() body:any){return this.aiService.preferences(req.user.id,body.style);}
  @Post('feedback')
  rate(@Request() req:any,@Body() body:any){return this.aiService.feedback(req.user.id,body.feedback,body.reason);}
  @Post('viewed')
  viewed(@Request() req:any,@Body() body:any){return this.aiService.viewed(req.user.id,body.ids);}

  @Get('privacy')
  privacy(@Request() req:any){return this.aiService.privacy(req.user.id);}

  @Post('privacy')
  changePrivacy(@Request() req:any,@Body() body:{save?:boolean;personal?:boolean;sharing?:boolean}){
    return this.aiService.privacy(req.user.id,body.save,body.personal,body.sharing);
  }

  @Get('personal/history')
  history(@Request() req:any){return this.aiService.turns(req.user.id);}
  @Delete('personal/history')
  clear(@Request() req:any){return this.aiService.turns(req.user.id,true);}

  @Post('respond')
  async respond(@Request() req:any,@Body() body:any){
    const result=body.scope==='personal'?await this.aiService.personalAi(req.user.id,body.prompt,body.actionId,undefined,body.previousKind):
      body.scope==='conversation'&&body.consent===true?await this.aiService.conversationDraft(
        req.user.id,body.conversation_id,body.selected_message_ids,body.tone,body.actionId):null;
    if(!result)throw new BadRequestException('Choose an AI scope and confirm sharing.');
    return {...result,answer:result.text,provider:result.provider,request_id:req.requestId||crypto.randomUUID()};
  }

  @Post('personal')
  @ApiOperation({ summary: 'Personal AI assistant (AI-01)' })
  async personalAi(@Request() req: any, @Body() body: { message: string; actionId?:string;previous?:string;previousKind?:string }) {
    return this.aiService.personalAi(req.user.id, body.message,body.actionId,body.previous,body.previousKind);
  }

  @Post('draft')
  @ApiOperation({ summary: 'Generate conversation draft with consent (AI-02)' })
  async conversationDraft(
    @Request() req: any,
    @Body() body: { chatId: string; selectedMessages: string[]; consent: boolean; actionId?:string; tone?: string },
  ) {
    if (body.consent !== true) throw new BadRequestException('Sharing consent required');
    return this.aiService.conversationDraft(
      req.user.id,
      body.chatId,
      body.selectedMessages,
      body.tone || 'friendly',body.actionId,
    );
  }

  @Post('translate')
  @ApiOperation({ summary: 'Translate message (AI-02)' })
  async translate(
    @Request() req: any,
    @Body() body: { text: string; actionId?:string;targetLang: string; consent:boolean },
  ) {
    if(body.consent!==true) throw new BadRequestException('Sharing consent required');
    return this.aiService.translate(req.user.id, body.text, body.targetLang,body.actionId);
  }

  @Post('companion')
  @ApiOperation({ summary: 'Labeled AI companion, opt-in (AI-04)' })
  async companion(
    @Request() req: any,
    @Body() body: { message: string; actionId?:string;sessionId?: string; previousKind?:string; consent?:boolean },
  ) {
    if(body.consent!==true)throw new BadRequestException('Confirm companion mode.');
    return this.aiService.companion(req.user.id, body.message, body.sessionId,body.actionId,body.previousKind);
  }

  @Get('companion/sessions')
  sessions(@Request() req:any){return this.aiService.sessions(req.user.id);}

  @Get('companion/session')
  @ApiOperation({ summary: 'Get companion session history (AI-04)' })
  async getCompanionSession(
    @Request() req: any,
    @Query('sessionId') sessionId: string,
  ) {
    return this.aiService.getCompanionSession(sessionId, req.user.id);
  }

  @Delete('companion/session')
  @ApiOperation({ summary: 'Delete companion session history (AI-03)' })
  async deleteCompanionHistory(
    @Request() req: any,
    @Query('sessionId') sessionId: string,
  ) {
    return this.aiService.deleteCompanionHistory(sessionId, req.user.id);
  }
}
