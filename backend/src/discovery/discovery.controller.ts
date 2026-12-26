import { demoRegions } from '../profiles/demo-scope';
import {
  Controller, Get, Put, Body, Request, Param, Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DiscoveryService } from './discovery.service';

@ApiTags('discovery')
@ApiBearerAuth()
@Controller('discovery')
export class DiscoveryController {
  constructor(private discoveryService: DiscoveryService) {}

  @Get('preferences')
  @ApiOperation({ summary: 'Get discovery preferences' })
  async getPreferences(@Request() req: any) {
    return this.discoveryService.getPreferences(req.user.id);
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Update discovery preferences (ONB-04)' })
  async updatePreferences(@Request() req: any, @Body() prefs: any) {
    if(prefs?.allowed_regions!==undefined)prefs.allowed_regions=demoRegions(req.user.demoGroup,prefs.allowed_regions);
    return this.discoveryService.updatePreferences(req.user.id, prefs);
  }

  @Get('overview')
  overview(@Request() req: any) {
    return this.discoveryService.overview(req.user.id);
  }

  @Get('matches')
  @ApiOperation({ summary: 'Get recommended profiles (DISC-01)' })
  async getMatches(
    @Request() req: any,
    @Query('limit') limit?: string,
  ) {
    const result = await this.discoveryService.findMatches(
      req.user.id,
      limit ? Number(limit) : 20,
    );
    return {
      matches: result.matches,
      count: result.matches.length,
      no_suitable: result.noSuitable,
    };
  }

  @Put('profiles/:id/skip')
  async skip(@Request() req: any, @Param('id') id: string) {
    await this.discoveryService.getPublicProfile(id, req.user.id, true);
    return { skipped: true };
  }

  @Get('profiles/:id')
  @ApiOperation({ summary: 'Get public profile for discovery detail (DISC-01)' })
  async getPublicProfile(
    @Request() req: any,
    @Param('id') id: string,
  ) {
    return this.discoveryService.getPublicProfile(id, req.user.id);
  }
}
