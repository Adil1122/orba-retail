import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getAuthConfig } from './config';

export class SupabaseProvider {
  private _adminClient: SupabaseClient<any, any, any> | null = null;

  getAdminClient(): SupabaseClient<any, any, any> {
    if (this._adminClient) return this._adminClient;
    const cfg = getAuthConfig();
    if (!cfg.supabaseUrl || !cfg.supabaseServiceRoleKey) {
      console.error(
        '[ZYRO Auth Config] Missing required env vars:',
        !cfg.supabaseUrl ? 'SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL' : '',
        !cfg.supabaseServiceRoleKey ? 'SUPABASE_SERVICE_ROLE_KEY' : ''
      );
      throw new InternalServerErrorException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Database connection is not configured on the server.',
      });
    }
    if (!/^https?:\/\//i.test(cfg.supabaseUrl)) {
      console.error('[ZYRO Auth Config] Invalid Supabase URL protocol.');
      throw new InternalServerErrorException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Database URL configuration is invalid on the server.',
      });
    }
    try {
      this._adminClient = createClient(cfg.supabaseUrl, cfg.supabaseServiceRoleKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      });
    } catch (err: any) {
      console.error('[ZYRO Auth Config] Failed to initialize Supabase admin client:', err?.message);
      throw new InternalServerErrorException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Database connection could not be initialized on the server.',
      });
    }
    return this._adminClient;
  }

  /**
   * Creates an isolated, non-persisting Supabase client for password verification
   * and session refresh calls so user auth state never mutates the shared admin client.
   */
  createAuthClient(): SupabaseClient<any, any, any> {
    const cfg = getAuthConfig();
    const key = cfg.supabaseAnonKey || cfg.supabaseServiceRoleKey;
    if (!cfg.supabaseUrl || !key || !/^https?:\/\//i.test(cfg.supabaseUrl)) {
      console.error(
        '[ZYRO Auth Config] Missing or invalid auth client env vars:',
        !cfg.supabaseUrl ? 'SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL' : '',
        !key ? 'SUPABASE_ANON_KEY/SUPABASE_SERVICE_ROLE_KEY' : ''
      );
      throw new InternalServerErrorException({
        code: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication service is not configured on the server.',
      });
    }
    try {
      return createClient(cfg.supabaseUrl, key, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      });
    } catch (err: any) {
      console.error('[ZYRO Auth Config] Failed to initialize Supabase auth client:', err?.message);
      throw new InternalServerErrorException({
        code: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication service could not be initialized on the server.',
      });
    }
  }
}

Injectable()(SupabaseProvider);
