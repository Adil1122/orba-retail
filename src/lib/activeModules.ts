/**
 * Single source of truth for the 5 active ZYRO Retail POS operational modules.
 * All other sidebar modules remain visible in the UI with a disabled / "Coming Soon"
 * state and are blocked at both navigation and URL route levels.
 */

export type ActivePageId = 'sell' | 'stock' | 'bills' | 'labels' | 'printers';

export const ACTIVE_PAGE_IDS = new Set<string>([
  'sell',
  'stock',
  'bills',
  'labels',
  'printers',
]);

export const ACTIVE_ROUTE_PREFIXES = [
  '/sell',
  '/inventory',
  '/bills',
  '/labels',
  '/printers',
] as const;

export const PUBLIC_AUTH_ROUTES = new Set<string>([
  '/',
  '/login',
  '/register',
  '/join',
  '/signin',
  '/staff-login',
  '/setup',
]);

export function isActivePageId(pageId: string | null | undefined): boolean {
  if (!pageId) return false;
  return ACTIVE_PAGE_IDS.has(String(pageId).toLowerCase());
}

export function isActiveAppPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (PUBLIC_AUTH_ROUTES.has(normalized)) return true;
  return ACTIVE_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function defaultActivePageForRole(role?: string | null): ActivePageId {
  const r = String(role || '').toLowerCase();
  if (r === 'inventory' || r === 'stock_keeper' || r === 'stockkeeper') {
    return 'stock';
  }
  return 'sell';
}

export function defaultActivePathForRole(role?: string | null): string {
  return defaultActivePageForRole(role) === 'stock' ? '/inventory' : '/sell';
}
