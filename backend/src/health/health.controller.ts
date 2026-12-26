import { AccessLevel } from '../auth/access.guard';
import {
  Controller, Get, Req, ServiceUnavailableException,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
@AccessLevel('public')
export class HealthController {
  constructor(private healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Health check (liveness + readiness)' })
  async check(@Req() req: any) {
    return this.ready();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe (dependencies only)' })
  async ready() {
    if(!await this.healthService.ready()) throw new ServiceUnavailableException('Database unavailable or installation incomplete.');
    return {ready:true,database:'ok'};
  }

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe' })
  async live() {
    return { ok: true, uptime: Math.floor(process.uptime()) };
  }
}
