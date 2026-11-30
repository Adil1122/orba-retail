import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { NextRequest } from 'next/server';
import { ResolvedSession, SessionService } from './session.service';

export class AuthGuard {
  private readonly sessionService: SessionService;

  constructor(sessionService: SessionService) {
    this.sessionService = sessionService;
  }

  async canActivate(request: NextRequest): Promise<ResolvedSession> {
    const resolved = await this.sessionService.resolveSession(request);
    if (!resolved || !resolved.user) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Authentication required. Please sign in to continue.',
      });
    }

    const bannedUntil = resolved.user.banned_until
      ? new Date(resolved.user.banned_until).getTime()
      : 0;
    if (bannedUntil && bannedUntil > Date.now()) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DISABLED',
        message: 'This account has been suspended. Please contact your shop administrator.',
      });
    }

    return resolved;
  }
}

Injectable()(AuthGuard);
Inject(SessionService)(AuthGuard, undefined, 0);
