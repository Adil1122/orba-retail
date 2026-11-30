import { HttpException, HttpStatus } from '@nestjs/common';
import { NextRequest, NextResponse } from 'next/server';

export class TooManyRequestsException extends HttpException {
  constructor(
    message = 'Too many requests. Please wait a moment and try again.',
    retryAfterSeconds = 60
  ) {
    super(
      {
        code: 'TOO_MANY_REQUESTS',
        message,
        retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS
    );
  }
}

export function getClientIp(request: NextRequest): string {
  const xff = request.headers.get('x-forwarded-for');
  let raw = '';
  if (xff) {
    raw = xff.split(',')[0].trim();
  }
  if (!raw) {
    const realIp = request.headers.get('x-real-ip');
    if (realIp) raw = realIp.trim();
  }
  if (!raw) return '127.0.0.1';
  const ipv4Port = raw.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/);
  if (ipv4Port) return ipv4Port[1];
  const ipv6Clean = raw.replace(/^\[|\](?::\d+)?$/g, '').split('%')[0];
  if (/^[0-9a-fA-F:]+$/.test(ipv6Clean) && ipv6Clean.includes(':')) {
    return ipv6Clean;
  }
  return '127.0.0.1';
}

export function getUserAgent(request: NextRequest): string {
  return (request.headers.get('user-agent') || '').slice(0, 255);
}

function isNestHttpException(err: any): err is HttpException {
  if (err instanceof HttpException) return true;
  return Boolean(
    err &&
      typeof err === 'object' &&
      typeof err.getStatus === 'function' &&
      typeof err.getResponse === 'function'
  );
}

export function formatExceptionResponse(err: any): NextResponse {
  if (isNestHttpException(err)) {
    const status = err.getStatus();
    const resp: any = err.getResponse();
    let code = 'AUTH_ERROR';
    let message = 'Request could not be completed.';
    let details: Record<string, any> | undefined;
    const extraHeaders: Record<string, string> = {};

    if (typeof resp === 'string') {
      message = resp;
    } else if (resp && typeof resp === 'object') {
      code = resp.code || codeFromStatus(status);
      message = Array.isArray(resp.message)
        ? resp.message[0]
        : resp.message || message;
      if (resp.details !== undefined) details = resp.details;
      if (resp.retryAfterSeconds) {
        extraHeaders['Retry-After'] = String(resp.retryAfterSeconds);
      }
      if (resp.remainingAttempts !== undefined) {
        details = { ...(details || {}), remainingAttempts: resp.remainingAttempts };
      }
    }

    const body = {
      ok: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    };
    return NextResponse.json(body, {
      status,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        ...extraHeaders,
      },
    });
  }

  console.error('[ZYRO Auth Error]', err?.name || 'Error', err?.message || err);
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Something went wrong while processing your request. Please try again.',
      },
    },
    {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    }
  );
}

function codeFromStatus(status: number): string {
  switch (status) {
    case 400:
      return 'VALIDATION_ERROR';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 429:
      return 'TOO_MANY_REQUESTS';
    default:
      return 'SERVER_ERROR';
  }
}

export async function parseJsonBody(request: NextRequest): Promise<Record<string, any>> {
  try {
    const raw = await request.text();
    if (!raw || !raw.trim()) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpException(
        { code: 'INVALID_JSON', message: 'Request body must be a JSON object.' },
        HttpStatus.BAD_REQUEST
      );
    }
    return parsed as Record<string, any>;
  } catch (err) {
    if (err instanceof HttpException) throw err;
    throw new HttpException(
      { code: 'INVALID_JSON', message: 'Invalid JSON request body.' },
      HttpStatus.BAD_REQUEST
    );
  }
}
