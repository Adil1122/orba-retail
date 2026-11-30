import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../common/rate-limit.guard';
import { SupabaseProvider } from '../common/supabase.provider';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { CryptoService } from './crypto.service';
import { OtpService } from './otp.service';
import { SessionService } from './session.service';

export class AuthModule {}

Module({
  controllers: [AuthController],
  providers: [
    SupabaseProvider,
    RateLimitGuard,
    CryptoService,
    OtpService,
    SessionService,
    AuthGuard,
    AuthService,
  ],
  exports: [AuthService, SessionService, AuthGuard, SupabaseProvider],
})(AuthModule);
