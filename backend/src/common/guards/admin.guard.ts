import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    // Only the server-controlled Supabase app_metadata role is trusted.
    const role = ctx.switchToHttp().getRequest().user?.role;
    if (role === 'moderator' || role === 'admin') return true;
    throw new ForbiddenException('Moderator access required');
  }
}
