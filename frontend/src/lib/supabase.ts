import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const googleFlow = typeof window !== 'undefined' && /^\/auth\/google\/?$/.test(window.location.pathname);
export const supabase = createClient(supabaseUrl || 'https://placeholder.supabase.co', supabaseAnonKey || 'placeholder', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Signup links confirm the email at Supabase. Discard their temporary
    // tokens instead of signing the browser in before the password screen.
    flowType: googleFlow ? 'pkce' : 'implicit',
    detectSessionInUrl: !googleFlow && (typeof window === 'undefined' || !/^\/auth\/verify\/?$/.test(window.location.pathname)),
  },
});

// The recovery event can fire during hydration, before the page subscribes.
let recoveryUser: string | null = null;
if (typeof window !== 'undefined') {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' && session) recoveryUser = session.user.id;
    if (event === 'SIGNED_OUT' || event === 'USER_UPDATED' || event === 'SIGNED_IN') recoveryUser = null;
  });
}
export function hasRecoverySession(userId: string) {
  return recoveryUser === userId;
}

// API client helper
const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: res.statusText }));
    throw Object.assign(new Error(error.message || error.error || `API error: ${res.status}`), { status: res.status,code:error.code });
  }

  return res.json();
}

// Authed API call helper
export async function apiAuthed<T>(
  path: string,
  token: string,
  options: RequestInit = {},
): Promise<T> {
  const send = (accessToken: string) => api<T>(path, {
    ...options,
    headers: { ...options.headers, Authorization: 'Bearer ' + accessToken },
  });
  try {
    return await send(token);
  } catch (error) {
    // A rejected request is not a logout. Only retry reads, once, after
    // Supabase has rotated the token for this same sign-in.
    if ((error as { status?: number })?.status !== 401 || (options.method || 'GET').toUpperCase() !== 'GET') throw error;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.access_token === token) throw error;
    const original = sessionId(token);
    if (!original || original !== sessionId(session.access_token)) throw error;
    return send(session.access_token);
  }
}

// Only compare session IDs for retries. Authentication is enforced by the API.
function sessionId(token: string): string | undefined {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const id = JSON.parse(atob(payload)).session_id;
    return typeof id === 'string' ? id : undefined;
  } catch {
    return undefined;
  }
}

// Auth helpers using Supabase directly
export async function signUp(email: string, password: string, displayName: string, dateOfBirth: string, gender='prefer_not_to_say') {
  return api<{ message: string }>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password, displayName, dateOfBirth, gender, termsVersion:'pilot-v1' }),
  });
}

export async function signIn(email: string, password: string) {
  const tokens=await api<{accessToken:string;refreshToken:string}>('/auth/login',{method:'POST',body:JSON.stringify({email,password})});
  const {data,error}=await supabase.auth.setSession({access_token:tokens.accessToken,refresh_token:tokens.refreshToken});
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function resendVerificationEmail(email: string) {
  await api('/auth/verify/resend',{method:'POST',body:JSON.stringify({email})});
}

export async function resetPassword(email: string) {
  await api('/auth/forgot-password',{method:'POST',body:JSON.stringify({email})});
}

export async function updatePassword(newPassword: string) {
  const { data: updated, error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
  });
  if (updateError) throw updateError;
  return updated;
}
