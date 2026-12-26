import { RateLimitGuard } from '../common/guards/rate-limit.guard';
import { UseGuards } from '@nestjs/common';
import { AccessLevel } from '../auth/access.guard';
import {
  Controller, Post, Get, Body, HttpCode, HttpStatus, Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBody, ApiOkResponse } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { SuspensionAppealDto } from './dto/auth.dto';
import { LoginDto, RefreshTokenDto, RegisterDto, ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto';

@ApiTags('auth')
@Controller('auth')

@AccessLevel('public')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register') @HttpCode(202)
  async register(@Body() dto:RegisterDto) {
    await this.signup(dto);
    return {status:'verification_required'};
  }

  @Post('signup')
  @ApiOperation({ summary: 'Create account (AUTH-01)' })
  @ApiBody({ type: RegisterDto })
  @ApiOkResponse({ description: 'Account created, verify email' })
  async signup(@Body() dto: RegisterDto) {
    return this.authService.signup(
      dto.email,
      dto.password,
      dto.displayName,
      dto.dateOfBirth,dto.gender,
    );
  }

  @Post('suspension-appeal')
  async appeal(@Body() dto: SuspensionAppealDto) {
    return this.authService.submitSuspensionAppeal(dto.email,dto.password,dto.statement);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'User login (AUTH-02)' })
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({ description: 'Tokens returned' })
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto.email, dto.password);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token' })
  @ApiBody({ type: RefreshTokenDto })
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('verify/resend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resend email verification (AUTH-03)' })
  async resendVerification(@Body() dto: ForgotPasswordDto) {
    return this.authService.resendVerificationEmail(dto.email);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password reset (AUTH-04)' })
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.authService.forgotPassword(body.email);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password with token' })
  async resetPassword(
    @Body() body: ResetPasswordDto,
  ) {
    return this.authService.resetPassword(body.token, body.newPassword);
  }

  @Post('logout')
  @AccessLevel('account')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout with session revocation' })
  async logout(@Request() req: any) {
    return this.authService.logout(req.accessToken);
  }
}
