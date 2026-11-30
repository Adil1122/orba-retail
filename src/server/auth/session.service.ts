import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthConfig } from '../common/config';
import { SupabaseProvider } from '../common/supabase.provider';
import { CryptoService } from './crypto.service';

const REVOKED_TOKENS_KEY = '__zyroRevokedSessionHashes';

export interface SessionCookiePayload {
  accessToken: string;
  refreshToken: string;
  userId: string;
  keepSignedIn?: boolean;
  sessionExpiresAt?: number;
}

export interface ResolvedSession {
  user: any;
  accessToken: string;
  refreshToken: string;
  keepSignedIn: boolean;
  sessionExpiresAt: number;
  refreshedSession: SessionCookiePayload | null;
}

function getRevokedStore(): Map<string, number> {
  const g = globalThis as Record<string, any>;
  if (!g[REVOKED_TOKENS_KEY]) {
    g[REVOKED_TOKENS_KEY] = new Map<string, number>();
  }
  return g[REVOKED_TOKENS_KEY] as Map<string, number>;
}

export class SessionService {
  private readonly supabase: SupabaseProvider;
  private readonly crypto: CryptoService;

  constructor(supabaseProvider: SupabaseProvider, cryptoService: CryptoService) {
    this.supabase = supabaseProvider;
    this.crypto = cryptoService;
  }

  private _isHttpsRequest(request: NextRequest): boolean {
    const proto = request?.headers?.get('x-forwarded-proto') || '';
    if (proto.toLowerCase().includes('https')) return true;
    const url = request?.url || '';
    if (url.startsWith('https://')) return true;
    return process.env.NODE_ENV === 'production';
  }

  private _cookieOptions(request: NextRequest, maxAgeSeconds: number) {
    const isHttps = this._isHttpsRequest(request);
    return {
      httpOnly: true,
      path: '/',
      maxAge: maxAgeSeconds,
      sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
      secure: isHttps,
      ...(isHttps ? { partitioned: true } : {}),
    };
  }

  setSessionCookie(
    response: NextResponse,
    request: NextRequest,
    sessionPayload: SessionCookiePayload
  ): void {
    const cfg = getAuthConfig();
    const keepSignedIn = Boolean(sessionPayload.keepSignedIn);
    const maxAgeSeconds = keepSignedIn
      ? cfg.rememberTtlDays * 24 * 3600
      : cfg.sessionTtlHours * 3600;

    const absoluteExp = sessionPayload.sessionExpiresAt || Date.now() + maxAgeSeconds * 1000;
    const cookieVal = this.crypto.encryptCookiePayload({
      at: sessionPayload.accessToken,
      rt: sessionPayload.refreshToken,
      uid: sessionPayload.userId,
      keep: keepSignedIn,
      exp: absoluteExp,
    });

    response.cookies.set(cfg.cookieName, cookieVal, this._cookieOptions(request, maxAgeSeconds));
  }

  clearSessionCookie(response: NextResponse, request: NextRequest): void {
    const cfg = getAuthConfig();
    response.cookies.set(cfg.cookieName, '', this._cookieOptions(request, 0));
  }

  readCookiePayload(request: NextRequest): Record<string, any> | null {
    const cfg = getAuthConfig();
    const raw = request.cookies?.get(cfg.cookieName)?.value;
    if (!raw) return null;
    const parsed = this.crypto.decryptCookiePayload(raw);
    if (!parsed || !parsed.at || !parsed.uid) return null;
    if (parsed.exp && Date.now() > Number(parsed.exp)) return null;
    return parsed;
  }

  markRevoked(accessToken: string): void {
    if (!accessToken) return;
    const store = getRevokedStore();
    const hash = this.crypto.hashRawToken(accessToken);
    store.set(hash, Date.now());
    if (store.size > 5000) {
      const cutoff = Date.now() - 24 * 3600 * 1000;
      for (const [k, ts] of store.entries()) {
        if (ts < cutoff) store.delete(k);
      }
    }
  }

  isRevoked(accessToken: string): boolean {
    if (!accessToken) return true;
    const hash = this.crypto.hashRawToken(accessToken);
    return getRevokedStore().has(hash);
  }

  async resolveSession(request: NextRequest): Promise<ResolvedSession | null> {
    const payload = this.readCookiePayload(request);
    if (!payload) return null;
    if (this.isRevoked(payload.at)) return null;

    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin.auth.getUser(payload.at);

    if (!error && data?.user) {
      return {
        user: data.user,
        accessToken: payload.at,
        refreshToken: payload.rt,
        keepSignedIn: Boolean(payload.keep),
        sessionExpiresAt: payload.exp,
        refreshedSession: null,
      };
    }

    if (payload.rt) {
      const authClient = this.supabase.createAuthClient();
      const { data: refData, error: refErr } = await authClient.auth.refreshSession({
        refresh_token: payload.rt,
      });

      if (!refErr && refData?.session?.access_token && refData?.user) {
        return {
          user: refData.user,
          accessToken: refData.session.access_token,
          refreshToken: refData.session.refresh_token || payload.rt,
          keepSignedIn: Boolean(payload.keep),
          sessionExpiresAt: payload.exp,
          refreshedSession: {
            accessToken: refData.session.access_token,
            refreshToken: refData.session.refresh_token || payload.rt,
            userId: refData.user.id,
            keepSignedIn: Boolean(payload.keep),
            sessionExpiresAt: payload.exp,
          },
        };
      }
    }

    return null;
  }

  async revokeSession(request: NextRequest): Promise<void> {
    const payload = this.readCookiePayload(request);
    if (!payload) return;
    this.markRevoked(payload.at);
    try {
      const admin = this.supabase.getAdminClient();
      await admin.auth.admin.signOut(payload.at, 'local');
    } catch {
      // Best-effort remote revocation; local revocation + cookie clearing still apply
    }
  }

  assertSameOrigin(request: NextRequest): void {
    const origin = request.headers.get('origin');
    if (!origin) return;
    const host =
      request.headers.get('x-forwarded-host') ||
      request.headers.get('host') ||
      '';
    if (!host) return;
    try {
      const originHost = new URL(origin).host;
      if (originHost.toLowerCase() !== host.toLowerCase()) {
        throw new ForbiddenException({
          code: 'CSRF_ORIGIN_MISMATCH',
          message: 'Cross-origin request rejected.',
        });
      }
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw new ForbiddenException({
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Invalid request origin.',
      });
    }
  }
}

Injectable()(SessionService);
Inject(SupabaseProvider)(SessionService, undefined, 0);
Inject(CryptoService)(SessionService, undefined, 1);
