import { demoRegion } from './demo-scope';
import { DiscoveryService } from '../discovery/discovery.service';
import { AccessLevel } from '../auth/access.guard';
import {
  Controller, Get, Put, Delete, Body, Param, Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ProfilesService, Profile } from './profiles.service';

@ApiTags('profiles')
@ApiBearerAuth()
@Controller('profiles')
export class ProfilesController {
  constructor(private profilesService: ProfilesService, private discovery: DiscoveryService) {}

  @Put('device')
  device(@Request() req:any,@Body() body:{enabled:boolean;subscription:any}) {
    return this.profilesService.device(req.user.id,body.enabled,body.subscription);
  }

  @Get('notices')
  notices(@Request() req:any) { return this.profilesService.notices(req.user.id); }

  @Put('notices')
  changeNotices(@Request() req:any,@Body() body:{social?:boolean;id?:string}) {
    return this.profilesService.notices(req.user.id,body);
  }

  @Get('portrait/:revision')
  portrait(@Request() req:any,@Param('revision') item:string){return this.profilesService.portrait(req.user.id,item);}

  @Get('me')
  @AccessLevel('account')
  @ApiOperation({ summary: 'Get current user profile' })
  async getMyProfile(@Request() req: any) {
    return this.profilesService.getProfile(req.user.id);
  }

  @Put('me')
  @ApiOperation({ summary: 'Update current user profile' })
  async updateMyProfile(@Request() req: any, @Body() updates: Partial<Profile>) {
    if(updates?.broad_region!==undefined)updates.broad_region=demoRegion(req.user.demoGroup,updates.broad_region) as string;
    return this.profilesService.updateProfile(req.user.id, updates);
  }

  @Delete('me')
  @AccessLevel('account')
  @ApiOperation({ summary: 'Soft delete account' })
  async deleteMyAccount(@Request() req: any, @Body() body: { password: string; confirm: boolean }) {
    await this.profilesService.deleteAccount(req.user.id, req.user.email, body?.password, body?.confirm);
    return { success: true, message: 'Account scheduled for deletion' };
  }

  @Get(':id/public')
  @ApiOperation({ summary: 'Get public profile for discovery' })
  async getPublicProfile(@Request() req: any, @Param('id') id: string) {
    return this.discovery.getPublicProfile(id, req.user.id);
  }
}
