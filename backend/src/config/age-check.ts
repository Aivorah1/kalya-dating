import type { ConfigService } from '@nestjs/config';

export function isAdultBirthDate(value: unknown, today = new Date()): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const dob = new Date(value);
  if (!Number.isFinite(dob.valueOf()) || dob.toISOString().slice(0, 10) !== value) return false;
  const age = today.getUTCFullYear() - dob.getUTCFullYear();
  return age > 18 || (age === 18 && value.slice(5) <= today.toISOString().slice(5, 10));
}

// Running Nest locally does not mean its Supabase project is local.
export function allowsLocalDob(config: ConfigService) {
  return process.env.AGE_REVIEW_ENABLED !== 'true' &&
    ['development', 'test'].includes(config.getOrThrow<string>('env')) &&
    ['localhost', '127.0.0.1'].includes(new URL(config.getOrThrow<string>('supabase.url')).hostname);
}
