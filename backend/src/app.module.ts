import { MemberController } from './member.controller';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { WinstonLoggerModule } from './common/logger/winston-logger.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { ProfilesModule } from './profiles/profiles.module';
import { DiscoveryModule } from './discovery/discovery.module';
import { ChatModule } from './chat/chat.module';
import { ModerationModule } from './moderation/moderation.module';
import { BillingModule } from './billing/billing.module';
import { AiModule } from './ai/ai.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { CallsModule } from './calls/calls.module';

@Module({
  controllers: [MemberController],

  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [() => ({
        env: process.env.NODE_ENV || 'development',
        port: parseInt(process.env.PORT || '3001', 10),
        supabase: {
          url: process.env.SUPABASE_URL || '',
          anonKey: process.env.SUPABASE_ANON_KEY || '',
          serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
        },
        ai: {
          gemini: {
            apiKey: process.env.GEMINI_API_KEY || '',
            model: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
          },
          groq: {
            apiKey: process.env.GROQ_API_KEY || '',
            model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
          },
        },
        razorpay: {
          keyId: process.env.RAZORPAY_KEY_ID || '',
          keySecret: process.env.RAZORPAY_KEY_SECRET || '',
          webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
          bypassEnabled: process.env.PAYMENT_BYPASS_ENABLED === 'true',
        },
        storage: {
          bucket: process.env.STORAGE_BUCKET || 'kalya-media',
          maxFileSizeBytes: parseInt(process.env.MAX_FILE_SIZE_BYTES || '10485760', 10),
        },
        quotas: {
          freeConcurrentChats: parseInt(process.env.QUOTA_FREE_CONCURRENT_CHATS || '2', 10),
          requestCooldownHours: parseInt(process.env.QUOTA_REQUEST_COOLDOWN_HOURS || '24', 10),
        },
      })],
    }),
    WinstonLoggerModule,
    HealthModule,
    AuthModule,
    ProfilesModule,
    DiscoveryModule,
    ChatModule,
    ModerationModule,
    BillingModule,
    AiModule,
    OnboardingModule,
    CallsModule,
  ],
})
export class AppModule {}
