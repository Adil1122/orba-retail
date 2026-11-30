import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { NextRequest } from 'next/server';
import { AuthGuard } from '../auth/auth.guard';
import { SupabaseProvider } from '../common/supabase.provider';

export interface StockBranchSummary {
  id: string;
  name: string;
  code: string | null;
  city: string | null;
  isMain: boolean;
}

export interface BusinessCategoryAssignment {
  id: string;
  slug: string;
  name: string;
  isPrimary: boolean;
}

export interface StockContextOptions {
  requireWrite?: boolean;
  requireOwner?: boolean;
  requestedBranchId?: string | null;
}

export interface StockContext {
  userId: string;
  memberId: string;
  businessId: string;
  businessName: string;
  currency: string;
  branchId: string;
  branchName: string;
  branches: StockBranchSummary[];
  roleName: string;
  canWrite: boolean;
  isOwnerOrManager: boolean;
  businessCategories: BusinessCategoryAssignment[];
  businessCategorySlugs: string[];
  session: any;
}

const WRITE_ROLES = new Set([
  'owner',
  'admin',
  'super_admin',
  'manager',
  'inventory',
  'stockkeeper',
  'stock_keeper',
  'stock',
]);

const OWNER_OR_MANAGER_ROLES = new Set(['owner', 'admin', 'super_admin', 'manager']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function verifySameOriginOrAjaxHeader(request: NextRequest | Request | any): void {
  const method = String(request?.method || 'GET').toUpperCase();
  if (!MUTATING_METHODS.has(method)) return;

  const xhr = request.headers?.get?.('x-requested-with');
  if (xhr && xhr.toLowerCase() === 'xmlhttprequest') return;

  const origin = request.headers?.get?.('origin');
  const host = request.headers?.get?.('x-forwarded-host') || request.headers?.get?.('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return;
    } catch {
      // Fall through to reject
    }
  }

  // Allow server-to-server or test invocations without Origin header only when Fetch metadata isn't cross-site
  const secFetchSite = request.headers?.get?.('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    throw new ForbiddenException({
      code: 'CSRF_REJECTED',
      message: 'Cross-site request blocked.',
    });
  }
}

export class StockContextGuard {
  private readonly authGuard: AuthGuard;
  private readonly supabase: SupabaseProvider;

  constructor(authGuard: AuthGuard, supabaseProvider: SupabaseProvider) {
    this.authGuard = authGuard;
    this.supabase = supabaseProvider;
  }

  /**
   * Authenticates the request, enforces CSRF protection on mutations, resolves the
   * user's active business membership (NEVER trusting client-supplied business_id),
   * checks role permissions, validates optional branch_id within the business,
   * and returns the scoped business context.
   */
  async resolveContext(
    request: NextRequest | Request | any,
    options: StockContextOptions = {}
  ): Promise<StockContext> {
    verifySameOriginOrAjaxHeader(request);

    const session = await this.authGuard.canActivate(request);
    const userId = session.user.id;
    const admin = this.supabase.getAdminClient();

    const { data: memberships, error: memErr } = await admin
      .from('business_members')
      .select(
        'id, business_id, status, role_id, roles(id, name, display_name), businesses(id, name, currency, timezone, shop_kit, status)'
      )
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('joined_at', { ascending: true });

    if (memErr) {
      throw new ForbiddenException({
        code: 'MEMBERSHIP_LOOKUP_FAILED',
        message: 'Could not verify your business access.',
      });
    }

    const activeMembership: any = (memberships || []).find(
      (m: any) => m.status === 'active' && m.businesses && m.businesses.status === 'active'
    );

    if (!activeMembership || !activeMembership.business_id) {
      throw new ForbiddenException({
        code: 'NO_ACTIVE_BUSINESS',
        message: 'No active business workspace found for your account.',
      });
    }

    const businessId: string = activeMembership.business_id;
    const roleName = String(activeMembership.roles?.name || 'owner').toLowerCase();
    const canWrite = WRITE_ROLES.has(roleName);
    const isOwnerOrManager = OWNER_OR_MANAGER_ROLES.has(roleName);

    if (options.requireWrite && !canWrite) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PERMISSIONS',
        message: 'Your role has read-only access to Stock. Contact your shop owner or manager.',
      });
    }

    if (options.requireOwner && !isOwnerOrManager) {
      throw new ForbiddenException({
        code: 'OWNER_ACCESS_REQUIRED',
        message: 'This action requires owner or manager permissions.',
      });
    }

    // Load active branches and assigned business categories in parallel
    const [branchRes, catAssignRes] = await Promise.all([
      admin
        .from('branches')
        .select('id, name, code, city, address, is_main, is_active')
        .eq('business_id', businessId)
        .eq('is_active', true)
        .is('deleted_at', null)
        .order('is_main', { ascending: false })
        .order('created_at', { ascending: true }),
      admin
        .from('business_category_assignments')
        .select('is_primary, business_categories(id, slug, name)')
        .eq('business_id', businessId)
        .order('is_primary', { ascending: false }),
    ]);

    const branches: any[] = branchRes.data || [];
    const primaryBranch = branches.find((b) => b.is_main) || branches[0] || null;
    if (!primaryBranch) {
      throw new ForbiddenException({
        code: 'NO_ACTIVE_BRANCH',
        message: 'No active branch configured for your shop.',
      });
    }

    const requestedBranchId =
      options.requestedBranchId ||
      request.headers?.get?.('x-branch-id') ||
      request.nextUrl?.searchParams?.get?.('branchId') ||
      null;

    let activeBranch = primaryBranch;
    if (requestedBranchId && UUID_RE.test(String(requestedBranchId))) {
      const matched = branches.find((b) => b.id === requestedBranchId);
      if (!matched) {
        throw new ForbiddenException({
          code: 'INVALID_BRANCH_ACCESS',
          message: 'The selected branch does not belong to your business.',
        });
      }
      activeBranch = matched;
    }

    let businessCategories: BusinessCategoryAssignment[] = [];
    if (!catAssignRes.error && Array.isArray(catAssignRes.data) && catAssignRes.data.length > 0) {
      businessCategories = catAssignRes.data
        .map((r: any): BusinessCategoryAssignment | null =>
          r.business_categories?.slug
            ? {
                id: r.business_categories.id,
                slug: r.business_categories.slug,
                name: r.business_categories.name,
                isPrimary: Boolean(r.is_primary),
              }
            : null
        )
        .filter((item): item is BusinessCategoryAssignment => item !== null);
    } else {
      const { data: settingsRow } = await admin
        .from('business_settings')
        .select('settings_payload')
        .eq('business_id', businessId)
        .maybeSingle();
      const stored = settingsRow?.settings_payload?.business_categories;
      if (Array.isArray(stored) && stored.length > 0) {
        businessCategories = stored.map((slug: string, idx: number) => ({
          id: slug,
          slug,
          name: slug === 'bags' ? 'Bags' : 'Footwear',
          isPrimary: idx === 0,
        }));
      } else {
        businessCategories = [{ id: 'footwear', slug: 'footwear', name: 'Footwear', isPrimary: true }];
      }
    }

    return {
      userId,
      memberId: activeMembership.id,
      businessId,
      businessName: activeMembership.businesses.name,
      currency: activeMembership.businesses.currency || 'PKR',
      branchId: activeBranch.id,
      branchName: activeBranch.name,
      branches: branches.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code || null,
        city: b.city || null,
        isMain: Boolean(b.is_main),
      })),
      roleName,
      canWrite,
      isOwnerOrManager,
      businessCategories,
      businessCategorySlugs: businessCategories.map((c) => c.slug),
      session,
    };
  }
}

Injectable()(StockContextGuard);
Inject(AuthGuard)(StockContextGuard, undefined, 0);
Inject(SupabaseProvider)(StockContextGuard, undefined, 1);
