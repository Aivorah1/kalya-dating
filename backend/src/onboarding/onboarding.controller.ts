import { demoRegion, demoRegions } from '../profiles/demo-scope';
import { AccessLevel } from '../auth/access.guard';
import {
  BadRequestException, UploadedFile, UseInterceptors, Controller, Get, Post, Put, Body, Request,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { OnboardingService } from './onboarding.service';

@ApiTags('onboarding')
@ApiBearerAuth()
@Controller('onboarding')
@AccessLevel('account')
export class OnboardingController {
  constructor(private onboardingService: OnboardingService) {}

  @Get('status')
  @ApiOperation({ summary: 'Get onboarding progress (which steps are done)' })
  async getStatus(@Request() req: any) {
    return (await this.onboardingService.state(req.user.id)).steps;
  }

  @Get('state')
  state(@Request() req: any) {
    return this.onboardingService.state(req.user.id);
  }

  @Put('finish')
  finish(@Request() req: any, @Body() body: { privacy: boolean; community: boolean; visible: boolean; requestFields?: string[] }) {
    return this.onboardingService.finish(req.user.id, body.privacy, body.community, body.visible, body.requestFields);
  }

  @Post('photo')
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  photo(@Request() req: any, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file?.buffer.length) throw new BadRequestException('Select a photo.');
    return this.onboardingService.setAvatar(req.user.id, '', file.buffer);
  }

  @Post('review')
  review(@Request() req:any) { return this.onboardingService.requestReview(req.user.id); }

  @Put('birth-date')
  recordBirthDate(@Request() req: any, @Body() body: { dateOfBirth: string; terms: boolean }) {
    return this.onboardingService.recordBirthDate(req.user.id, body.dateOfBirth, body.terms);
  }

  @Post('adult-gate')
  @ApiOperation({ summary: 'Complete adult eligibility gate (ONB-01)' })
  async completeAdultGate(
    @Request() req: any,
    @Body() body: { dateOfBirth: string; },
  ) {
    return this.onboardingService.completeAdultGate(
      req.user.id,
      body.dateOfBirth,
    );
  }

  @Put('profile')
  @ApiOperation({ summary: 'Set profile details (ONB-02)' })
  async setupProfile(
    @Request() req: any,
    @Body() body: {
      displayName: string;
      gender: string;
      bio?: string;
      language?: string;
      broadRegion?: string;
      relationshipIntent?: string;
      showAge?: boolean;
      interests?: string[];
    },
  ) {
    return this.onboardingService.setupProfile(
      req.user.id,
      body.displayName,
      body.gender,
      body.bio,
      body.language,
      demoRegion(req.user.demoGroup,body.broadRegion) as string,
      body.relationshipIntent,
      body.showAge, body.interests,
    );
  }

  @Put('avatar')
  @ApiOperation({ summary: 'Set avatar/photo (ONB-03)' })
  async setAvatar(@Request() req: any, @Body() body: { avatarUrl: string }) {
    return this.onboardingService.setAvatar(req.user.id, body.avatarUrl);
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Set discovery preferences (ONB-04)' })
  async setPreferences(
    @Request() req: any,
    @Body() body: {
      interestedIn: string[];
      minAge: number;
      maxAge: number;
      languages?: string[];
      allowedRegions?: string[];
      ageExpansionEnabled?: boolean;
      preferredMin?: number;
      preferredMax?: number;
      intent?:string;
    },
  ) {
    return this.onboardingService.setPreferences(
      req.user.id,
      body.interestedIn,
      body.minAge,
      body.maxAge,
      body.languages,
      demoRegions(req.user.demoGroup,body.allowedRegions) as string[],
      body.ageExpansionEnabled, body.preferredMin, body.preferredMax,body.intent,
    );
  }
}
