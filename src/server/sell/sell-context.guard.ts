import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { NextRequest } from 'next/server';
import { AuthGuard } from '../auth/auth.guard';
import { SupabaseProvider } from '../common/supabase.provider';
import type { BusinessCategoryAssignment, StockBranchSummary } from '../stock/stock-context.guard';

export interface SellContextOptions {
  requireSell?: boolean;
  requestedBranchId?: string | null;
}

export interface SellContext {
  userId: string;
  memberId: string;
  staffName: string;
  businessId: string;
  businessName: string;
  currency: string;
  branchId: string;
  branchName: string;
  branchAddress: string | null;
  branchCity: string | null;
  branchPhone: string | null;
  branches: StockBranchSummary[];
  roleName: string;
  roleDisplay: string;
  canSell: boolean;
  canHighDiscount: boolean;
  businessCategories: BusinessCategoryAssignment[];
  businessCategorySlugs: string[];
  session: any;
}

const SELL_ROLES = new Set([
  'owner',
  'admin',
  'super_admin',
  'manager',
  'cashier',
  'sales',
  'staff',
  'stock_keeper',
  'stockkeeper',
]);

const HIGH_DISCOUNT_ROLES = new Set(['owner', 'admin', 'super_admin', 'manager']);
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
      // fall through
    }
  }

  const secFetchSite = request.headers?.get?.('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    throw new ForbiddenException({
      code: 'CSRF_REJECTED',
      message: 'Cross-site request blocked.',
    });
  }
}

export class SellContextGuard {
  private readonly authGuard: AuthGuard;
  private readonly supabase: SupabaseProvider;

  constructor(authGuard: AuthGuard, supabaseProvider: SupabaseProvider) {
    this.authGuard = authGuard;
    this.supabase = supabaseProvider;
  }

  /**
   * Authenticates the session, enforces CSRF checks on mutations, resolves the
   * user's active business, branch, cashier member ID, role permissions, and
   * assigned business categories entirely on the server.
   */
  async resolveContext(
    request: NextRequest | Request | any,
    options: SellContextOptions = {}
  ): Promise<SellContext> {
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
    const roleDisplay =
      activeMembership.roles?.display_name ||
      roleName.charAt(0).toUpperCase() + roleName.slice(1);
    const canSell = SELL_ROLES.has(roleName);
    const canHighDiscount = HIGH_DISCOUNT_ROLES.has(roleName);

    if (options.requireSell && !canSell) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PERMISSIONS',
        message: 'Your role is not permitted to record sales on this register.',
      });
    }

    const [branchRes, catAssignRes, profileRes] = await Promise.all([
      admin
        .from('branches')
        .select('id, name, code, city, address, phone, is_main, is_active')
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
      admin
        .from('user_profiles')
        .select('full_name, phone')
        .eq('id', userId)
        .maybeSingle(),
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

    const staffName =
      profileRes.data?.full_name ||
      session.user?.user_metadata?.full_name ||
      session.user?.email?.split('@')[0] ||
      'Staff';

    return {
      userId,
      memberId: activeMembership.id,
      staffName,
      businessId,
      businessName: activeMembership.businesses.name,
      currency: activeMembership.businesses.currency || 'PKR',
      branchId: activeBranch.id,
      branchName: activeBranch.name,
      branchAddress: activeBranch.address || null,
      branchCity: activeBranch.city || null,
      branchPhone: activeBranch.phone || null,
      branches: branches.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code || null,
        city: b.city || null,
        isMain: Boolean(b.is_main),
      })),
      roleName,
      roleDisplay,
      canSell,
      canHighDiscount,
      businessCategories,
      businessCategorySlugs: businessCategories.map((c) => c.slug),
      session,
    };
  }
}

Injectable()(SellContextGuard);
Inject(AuthGuard)(SellContextGuard, undefined, 0);
Inject(SupabaseProvider)(SellContextGuard, undefined, 1);
