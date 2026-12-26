// KALYA Backend — Environment Configuration
// All secrets injected at runtime. Never commit real values.

export interface AppConfig {
  env: string;
  port: number;
  isProduction: boolean;
  isStaging: boolean;

  // Supabase
  supabase: {
    url: string;
    anonKey: string;
    serviceRoleKey: string;
  };

  // AI Providers
  ai: {
    gemini: {
      apiKey: string;
      model: string;
    };
    groq: {
      apiKey: string;
      model: string;
    };
  };

  // Payments (Razorpay)
  razorpay: {
    keyId: string;
    keySecret: string;
    webhookSecret: string;
    bypassEnabled: boolean; // HARD GATE: false in production
  };

  // Storage
  storage: {
    bucket: string;
    maxFileSizeBytes: number;
  };

  // Quotas (Free plan defaults from PRD)
  quotas: {
    freeConcurrentChats: number;
    requestCooldownHours: number;
  };
}

export const configSchema = {
  env: { default: 'development' },
  port: { default: 3001 },
  supabase: {
    url: { required: true },
    anonKey: { required: true },
    serviceRoleKey: { required: true },
  },
  ai: {
    gemini: {
      apiKey: { required: false }, // optional for Phase 1
      model: { default: 'gemini-1.5-flash' },
    },
    groq: {
      apiKey: { required: false },
      model: { default: 'llama-3.1-8b-instant' },
    },
  },
  razorpay: {
    keyId: { required: false },
    keySecret: { required: false },
    webhookSecret: { required: false },
    bypassEnabled: { default: false },
  },
  storage: {
    bucket: { default: 'kalya-media' },
    maxFileSizeBytes: { default: 10485760 }, // 10MB
  },
  quotas: {
    freeConcurrentChats: { default: 2 },
    requestCooldownHours: { default: 24 },
  },
};
