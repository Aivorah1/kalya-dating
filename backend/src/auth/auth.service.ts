import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { allowsLocalDob, isAdultBirthDate } from '../config/age-check';
import { createClient, Session, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly admin: SupabaseClient;
  private readonly frontend = process.env.FRONTEND_URL || 'http://localhost:3000';

  constructor(private config: ConfigService) {
    this.admin = this.client('serviceRoleKey');
  }

  // Each sign-in or refresh gets a separate client. Never share user sessions.
  private client(key: 'anonKey' | 'serviceRoleKey' = 'anonKey') {
    return createClient(this.config.getOrThrow<string>('supabase.url'),
      this.config.getOrThrow<string>('supabase.' + key), {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
  }

  async authenticate(token: string) {
    const { data: { user }, error } = await this.admin.auth.getUser(token);
    if (error || !user) throw new UnauthorizedException('Sign in again');
    if (!user.email_confirmed_at) throw new ForbiddenException('Verify your email first');

    const { data, error: profileError } = await this.admin.from('profiles')
      .select('display_name, plan, is_active, suspended_until, deleted_at, is_age_verified, verification_provider, privacy_accepted_at, community_accepted_at')
      .eq('id', user.id).maybeSingle();
    if (profileError) throw new ServiceUnavailableException('Account check unavailable');
    if (data?.suspended_until && !data.deleted_at && Date.parse(data.suspended_until) <= Date.now()) {
      const restored = await this.admin.rpc('restore_expired', { actor: user.id });
      data.is_active = restored.data === true;
    }
    if (!data?.is_active || data.deleted_at) throw new ForbiddenException('Account unavailable');
    return {
      demoGroup: typeof user.app_metadata?.kalya_demo_group==='string' && /^[a-f0-9]{10}$/.test(user.app_metadata.kalya_demo_group)
        ? user.app_metadata.kalya_demo_group : undefined,
      id: user.id, email: user.email, display_name: data.display_name, plan: data.plan,
      role: user.app_metadata?.role, is_email_verified: true, is_age_verified: data.is_age_verified &&
        (data.verification_provider !== 'local_dob' || allowsLocalDob(this.config)),
      onboarded: !!data.privacy_accepted_at && !!data.community_accepted_at,
    };
  }

  async signup(email: string, password: string, displayName: string, dateOfBirth: string, gender='prefer_not_to_say') {
    if (!isAdultBirthDate(dateOfBirth)) {
      throw new BadRequestException('KALYA is for adults 18+ only.');
    }
    const { error } = await this.client().auth.signUp({
      email, password,
      options: {
        data: { gender, display_name: displayName, date_of_birth: dateOfBirth, terms_version: 'pilot-v1' },
        emailRedirectTo: this.frontend + '/auth/verify',
      },
    });
    if (error && !['user_already_exists', 'email_exists'].includes(error.code || '')) {
      this.logger.warn(`Signup failed: code=${error.code || 'unknown'} status=${error.status || 'unknown'} message=${error.message}`);
      if (error.code === 'over_email_send_rate_limit' || error.status === 429) {
        throw new HttpException(
          'Verification emails are temporarily limited. Check your inbox and spam folder, then try again later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException(error.message || 'Could not create account');
    }
    return { message: 'Check your email for verification instructions.' };
  }

  private async tokens(session: Session | null) {
    if (!session) throw new UnauthorizedException('Invalid credentials');
    return {
      user: await this.authenticate(session.access_token),
      accessToken: session.access_token, refreshToken: session.refresh_token, expiresIn: session.expires_in,
    };
  }

  async submitSuspensionAppeal(email:string,password:string,statement:string) {
    if(typeof statement!=='string'||statement.trim().length<10||statement.length>1000)
      throw new BadRequestException('Enter 10 to 1000 characters.');
    // Authenticate only for this submission. No session is returned to the browser.
    const client=this.client();
    const {data}=await client.auth.signInWithPassword({email,password});
    if(!data.session)throw new UnauthorizedException('Invalid credentials');
    try {
      const {error}=await this.admin.from('suspension_appeals')
        .update({statement:statement.trim(),submitted_at:new Date().toISOString()})
        .eq('target',data.session.user.id).is('closed_at',null).is('submitted_at',null)
        .select('id').single();
      if(error)throw new ForbiddenException('No suspension available for appeal.');
      return {submitted:true};
    } finally {
      await client.auth.signOut({scope:'local'});
    }
  }

  async login(email: string, password: string) {
    const { data } = await this.client().auth.signInWithPassword({ email, password });
    return this.tokens(data.session);
  }

  async refresh(refreshToken: string) {
    const { data } = await this.client().auth.refreshSession({ refresh_token: refreshToken });
    return this.tokens(data.session);
  }

  async resendVerificationEmail(email: string) {
    await this.client().auth.resend({
      type: 'signup', email, options: { emailRedirectTo: this.frontend + '/auth/verify' },
    });
    return { message: 'Check your email for verification instructions.' };
  }

  async forgotPassword(email: string) {
    await this.client().auth.resetPasswordForEmail(email, { redirectTo: this.frontend + '/auth/reset' });
    return { message: 'If that email exists, a reset link has been sent.' };
  }

  async resetPassword(token: string, newPassword: string) {
    const client = this.client();
    const { error } = await client.auth.verifyOtp({ token_hash: token, type: 'recovery' });
    if (error) throw new UnauthorizedException('Invalid or expired reset link');
    const result = await client.auth.updateUser({ password: newPassword });
    if (result.error) throw new BadRequestException('Could not change password');
    await client.auth.signOut();
    return { message: 'Password updated. Sign in again.' };
  }

  async logout(token: string) {
    const { error } = await this.admin.auth.admin.signOut(token, 'global');
    if (error) throw new UnauthorizedException('Could not sign out');
    return { success: true };
  }
}
