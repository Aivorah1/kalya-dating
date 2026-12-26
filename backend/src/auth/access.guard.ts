import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';

type Access = 'public' | 'account' | 'adult';
export const AccessLevel = (level: Access) => SetMetadata('kalya:access', level);

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private reflector: Reflector, private auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const access = this.reflector.getAllAndOverride<Access>('kalya:access', [
      context.getHandler(), context.getClass(),
    ]) ?? 'adult';
    if (access === 'public') return true;
    const request = context.switchToHttp().getRequest();
    const token = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Sign in to continue');
    const user = await this.auth.authenticate(token);
    if (access === 'adult' && (!user.is_age_verified || !user.onboarded)) {
      throw new ForbiddenException('Complete onboarding first');
    }
    request.user = user;
    request.accessToken = token;
    return true;
  }
}
