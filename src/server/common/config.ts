import crypto from 'node:crypto';

export interface AuthConfig {
  isProd: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  sessionSecret: string;
  otpDemoMode: boolean;
  cookieName: string;
  sessionTtlHours: number;
  rememberTtlDays: number;
  otpTtlMinutes: number;
  otpMaxAttempts: number;
  otpResendCooldownSeconds: number;
  verificationTokenTtlMinutes: number;
  syntheticEmailDomain: string;
}

let cachedFallbackSecret: string | null = null;

function cleanEnv(val: unknown): string {
  if (val === undefined || val === null) return '';
  let str = String(val).trim();
  if (
    (str.startsWith('"') && str.endsWith('"')) ||
    (str.startsWith("'") && str.endsWith("'"))
  ) {
    str = str.slice(1, -1).trim();
  }
  return str;
}

function parsePositiveInt(val: unknown, fallback: number): number {
  const n = Number.parseInt(cleanEnv(val), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getAuthConfig(): AuthConfig {
  const supabaseUrl =
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    cleanEnv(process.env.SUPABASE_URL) ||
    cleanEnv(process.env.VITE_SUPABASE_URL) ||
    '';

  const supabaseAnonKey =
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    cleanEnv(process.env.SUPABASE_ANON_KEY) ||
    cleanEnv(process.env.VITE_SUPABASE_ANON_KEY) ||
    '';

  const supabaseServiceRoleKey =
    cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnv(process.env.SUPABASE_SERVICE_KEY) ||
    '';

  const isProd = process.env.NODE_ENV === 'production';

  let sessionSecret = cleanEnv(process.env.SESSION_SECRET);
  if (!sessionSecret) {
    if (supabaseServiceRoleKey) {
      sessionSecret = crypto
        .createHmac('sha256', supabaseServiceRoleKey)
        .update('zyro-session-secret-fallback-v1')
        .digest('hex');
    } else if (!isProd) {
      if (!cachedFallbackSecret) {
        cachedFallbackSecret = crypto
          .createHash('sha256')
          .update(`zyro-session-fallback:zyro-dev-${process.cwd()}`)
          .digest('hex');
      }
      sessionSecret = cachedFallbackSecret;
    }
  }

  const otpDemoMode = cleanEnv(process.env.AUTH_OTP_DEMO_MODE).toLowerCase() === 'true';

  return {
    isProd,
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    sessionSecret,
    otpDemoMode,
    cookieName: cleanEnv(process.env.AUTH_COOKIE_NAME) || 'zyro_session',
    sessionTtlHours: parsePositiveInt(process.env.AUTH_SESSION_TTL_HOURS, 24),
    rememberTtlDays: parsePositiveInt(process.env.AUTH_REMEMBER_TTL_DAYS, 30),
    otpTtlMinutes: parsePositiveInt(process.env.AUTH_OTP_TTL_MINUTES, 10),
    otpMaxAttempts: parsePositiveInt(process.env.AUTH_OTP_MAX_ATTEMPTS, 5),
    otpResendCooldownSeconds: parsePositiveInt(process.env.AUTH_OTP_RESEND_COOLDOWN_SECONDS, 30),
    verificationTokenTtlMinutes: parsePositiveInt(process.env.AUTH_VERIFY_TOKEN_TTL_MINUTES, 15),
    syntheticEmailDomain: 'phone.zyropos.app',
  };
}
