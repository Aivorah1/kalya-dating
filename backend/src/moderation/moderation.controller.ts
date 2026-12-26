import { AccessLevel } from '../auth/access.guard';
import {
  ForbiddenException, Controller, Get, Post, Put, Body, Param, UseGuards, Request, Query, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ModerationService } from './moderation.service';
import { AdminGuard } from '../common/guards/admin.guard';
import { RateLimitGuard } from '../common/guards/rate-limit.guard';

@ApiTags('moderation')
@ApiBearerAuth()
@Controller('moderation')
export class ModerationController {
  constructor(private moderationService: ModerationService) {}

  // ---- User-facing (any authenticated user) ----

  @Post('report')
  @AccessLevel('account')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Report a user' })
  async reportUser(
    @Request() req: any,
    @Body() body: { reportedUserId: string; category: string; details?: string; relatedChatId?: string; clientKey?:string; relatedMessageId?: string },
  ) {
    return this.moderationService.createReport(
      req.user.id,
      body.reportedUserId,
      body.category,
      body.details,
      body.relatedChatId,
      body.relatedMessageId,body.clientKey,
    );
  }

  @Post('block')
  @AccessLevel('account')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Block a user' })
  async blockUser(
    @Request() req: any,
    @Body() body: { blockedUserId: string; reason?: string },
  ) {
    return this.moderationService.createBlock(req.user.id, body.blockedUserId, body.reason);
  }

  // ---- Moderator-only endpoints ----

  @Get('mine')
  @AccessLevel('account')
  mine(@Request() req:any) {return this.moderationService.mine(req.user.id);}

  @Put('appeals/:id')
  @AccessLevel('account')
  appeal(@Request() req:any,@Param('id') id:string,@Body() body:{decision:string;statement?:string}) {
    if(body.decision!=='appeal' && req.user.role!=='admin') throw new ForbiddenException();
    return this.moderationService.appeal(req.user.id,id,body.decision,body.statement || '');
  }

  @Put('reports/:id/escalate') @UseGuards(AdminGuard)
  escalate(@Request() req:any,@Param('id') id:string,@Body() b:any){
    return this.moderationService.escalate(req.user.id,id,b.reason);
  }
  @Put('suspension-appeals/:id')
  decideAppeal(@Request() req:any,@Param('id') id:string,@Body() body:{restore:boolean}){
    if(req.user.role!=='admin')throw new ForbiddenException();
    return this.moderationService.reviewSuspensionAppeal(id,req.user.id,body?.restore);
  }

  @Put('suspensions/:id')
  decideSuspension(@Request() req:any,@Param('id') id:string,@Body() b:any){
    if(req.user.role!=='admin')throw new ForbiddenException();
    return this.moderationService.decide(req.user.id,id,b.approved);
  }

  @Put('photos/:id')
  photo(@Request() req:any,@Param('id') id:string,@Body() b:any) {
    if(req.user.role!=='admin') throw new ForbiddenException();
    return this.moderationService.photo(req.user.id,id,b.approved);
  }

  @Get('operations')
  operations(@Request() req:any) {
    if(req.user.role!=='admin') throw new ForbiddenException();
    return this.moderationService.operations(req.user.id);
  }

  @Put('refunds/:id')
  refund(@Request() req:any,@Param('id') id:string,@Body() body:{state:string}) {
    if(req.user.role!=='admin') throw new ForbiddenException();
    return this.moderationService.refund(id,body.state);
  }

  @Get('age-reviews')
  @UseGuards(AdminGuard)
  ageReviews(@Request() req:any) {
    if(req.user.role!=='admin' || process.env.AGE_REVIEW_ENABLED!=='true') throw new ForbiddenException();
    return this.moderationService.ageReviews();
  }

  @Put('age-reviews/:id')
  @UseGuards(AdminGuard)
  decide(@Request() req:any,@Param('id') id:string,@Body() body:{approved:boolean;reference:string}) {
    if(req.user.role!=='admin' || process.env.AGE_REVIEW_ENABLED!=='true') throw new ForbiddenException();
    return this.moderationService.review(id,req.user.id,body.approved,body.reference);
  }

  @Get('reports')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Get open reports (moderator)' })
  async getOpenReports(@Request() req: any) {
    return this.moderationService.getOpenReports(req.user.id, req.user.role);
  }

  @Get('reports/stats')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Moderation statistics dashboard data' })
  async getStats() {
    return this.moderationService.getStats();
  }

  @Get('reports/:id')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Get report details with evidence (moderator)' })
  async getReport(@Param('id') id: string, @Request() req: any) {
    return this.moderationService.getReport(id, req.user.id, req.user.role);
  }

  @Put('reports/:id/status')
  @UseGuards(AdminGuard, RateLimitGuard)
  @ApiOperation({ summary: 'Update report status (moderator)' })
  async updateReportStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { status: string; notes?: string },
  ) {
    await this.moderationService.getReport(id,req.user.id,req.user.role);
    return this.moderationService.updateReportStatus(id, body.status, req.user.id, body.notes);
  }

  @Post('reports/:id/assign')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Assign a report to a moderator' })
  async assignReport(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { moderatorId: string },
  ) {
    if (req.user.role !== 'admin') throw new ForbiddenException('Admin access required');
    return this.moderationService.assignReport(id, req.user.id, body.moderatorId);
  }

  @Post('users/:id/suspend')
  @UseGuards(AdminGuard, RateLimitGuard)
  @ApiOperation({ summary: 'Suspend a user (moderator)' })
  async suspendUser(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { reason: string; durationHours?: number },
  ) {
    if (req.user.role !== 'admin') throw new ForbiddenException('Admin access required');
    return this.moderationService.suspendUser(id, req.user.id, body.reason, body.durationHours);
  }

  @Post('users/:id/unsuspend')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Unsuspend a user (moderator)' })
  async unsuspendUser(
    @Request() req: any,
    @Param('id') id: string,
  ) {
    if (req.user.role !== 'admin') throw new ForbiddenException('Admin access required');
    return this.moderationService.unsuspendUser(id, req.user.id);
  }

  @Get('logs')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Moderation audit log (moderator)' })
  async getLogs(@Request() req: any,
    @Query('limit') limit?: string,
    @Query('action') action?: string,
  ) {
    if (req.user.role !== 'admin') throw new ForbiddenException('Admin access required');
    return this.moderationService.getLogs(
      limit ? parseInt(limit, 10) : 50,
      action,
    );
  }
}
