import { Coupon } from '../types';
import { getAuthHeaders, supabase } from './supabase';

export const DEFAULT_COUPONS: Coupon[] = [
  {
    id: 'coup-1',
    code: 'WELCOME10',
    discount_type: 'percentage',
    discount_value: 10,
    min_order_amount: 0,
    description: '10% off your entire order (Welcome offer)',
    is_active: true,
    visibility: 'public',
    usage_count: 0,
    max_uses: 100,
    max_uses_per_user: 1,
    created_at: new Date('2026-01-01').toISOString(),
  },
  {
    id: 'coup-2',
    code: 'ALEEZ10',
    discount_type: 'percentage',
    discount_value: 10,
    min_order_amount: 0,
    description: '10% off your fragrance order',
    is_active: true,
    visibility: 'public',
    usage_count: 0,
    max_uses: 100,
    max_uses_per_user: 1,
    created_at: new Date('2026-01-15').toISOString(),
  },
  {
    id: 'coup-3',
    code: 'ALEEZ15',
    discount_type: 'percentage',
    discount_value: 15,
    min_order_amount: 1999,
    description: '15% off on orders above ₹1,999',
    is_active: true,
    visibility: 'public',
    usage_count: 0,
    max_uses: 50,
    max_uses_per_user: 1,
    created_at: new Date('2026-02-01').toISOString(),
  },
  {
    id: 'coup-4',
    code: 'LUXURY20',
    discount_type: 'percentage',
    discount_value: 20,
    min_order_amount: 2999,
    description: '20% off on orders above ₹2,999',
    is_active: true,
    visibility: 'public',
    usage_count: 0,
    max_uses: 50,
    max_uses_per_user: 1,
    created_at: new Date('2026-02-10').toISOString(),
  },
  {
    id: 'coup-5',
    code: 'EXTRAIT200',
    discount_type: 'fixed',
    discount_value: 200,
    min_order_amount: 1499,
    description: 'Flat ₹200 off on orders above ₹1,499',
    is_active: true,
    visibility: 'public',
    usage_count: 0,
    max_uses: 50,
    max_uses_per_user: 1,
    created_at: new Date('2026-02-15').toISOString(),
  },
  {
    id: 'coup-6',
    code: 'FREESHIP',
    discount_type: 'free_shipping',
    discount_value: 0,
    min_order_amount: 0,
    description: '100% Free Express Shipping on any order',
    is_active: true,
    visibility: 'public',
    usage_count: 0,
    max_uses: 100,
    max_uses_per_user: 1,
    created_at: new Date('2026-03-01').toISOString(),
  },
];

const COUPONS_STORAGE_KEY = 'aleez_admin_coupons';

const normalizeLimit = (val?: number | null): number | null => {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : null;
};

const normalizeCoupons = (list: Coupon[]): Coupon[] =>
  list.map((c) => ({
    ...c,
    visibility: c.visibility || (c.code.startsWith('CREDIT') ? 'private' : 'public'),
    usage_count: Math.max(0, Math.floor(Number(c.usage_count) || 0)),
    max_uses: normalizeLimit(c.max_uses),
    max_uses_per_user: normalizeLimit(c.max_uses_per_user),
  }));

export const persistCouponsToServer = async (coupons: Coupon[]): Promise<void> => {
  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch('/api/admin/coupons', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ coupons }),
    });
    if (res.ok) return;
  } catch (e) {
    // Fallback below
  }
  if (supabase) {
    try {
      await supabase.from('store_settings').upsert({ key: 'coupons', value: coupons });
    } catch (e) {
      console.warn('Direct Supabase coupon sync warning:', e);
    }
  }
};

export const fetchAdminCoupons = async (): Promise<Coupon[]> => {
  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch('/api/admin/coupons', { headers: authHeaders });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.coupons)) {
        const normalized = normalizeCoupons(json.coupons);
        localStorage.setItem(COUPONS_STORAGE_KEY, JSON.stringify(normalized));
        return normalized;
      }
      if (json.coupons === null) {
        const current = getCoupons();
        persistCouponsToServer(current).catch(() => {});
        return current;
      }
    }
  } catch (e) {
    // Fallback to local
  }
  return getCoupons();
};

export const fetchPublicCoupons = async (): Promise<Coupon[]> => {
  try {
    const res = await fetch('/api/coupons');
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.coupons)) {
        return normalizeCoupons(json.coupons);
      }
    }
  } catch (e) {
    // Fallback to local
  }
  return getPublicCoupons();
};

export const getCoupons = (): Coupon[] => {
  try {
    const raw = localStorage.getItem(COUPONS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(COUPONS_STORAGE_KEY, JSON.stringify(DEFAULT_COUPONS));
      return DEFAULT_COUPONS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return normalizeCoupons(parsed);
    }
    return DEFAULT_COUPONS;
  } catch (err) {
    console.error('Error reading admin coupons:', err);
    return DEFAULT_COUPONS;
  }
};

export const getPublicCoupons = (): Coupon[] => {
  return getCoupons().filter((c) => c.is_active !== false && c.visibility !== 'private');
};

export const getPrivateCoupons = (): Coupon[] => {
  return getCoupons().filter((c) => c.visibility === 'private');
};

export const generateStoreCreditCode = (prefix = 'CREDIT-ALZ'): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}-${rand}`;
};

export const saveCoupon = (coupon: Omit<Coupon, 'id'> & { id?: string }): Coupon[] => {
  const current = getCoupons();
  const normalizedCode = coupon.code.trim().toUpperCase();

  const existingIndex = current.findIndex(
    (c) => (coupon.id && c.id === coupon.id) || c.code.toUpperCase() === normalizedCode
  );

  let updated: Coupon[];
  if (existingIndex >= 0) {
    const target = current[existingIndex];
    const nextUsage =
      coupon.usage_count !== undefined && coupon.usage_count !== null
        ? Math.max(0, Math.floor(Number(coupon.usage_count)))
        : target.usage_count || 0;
    const nextUsedBy =
      coupon.used_by !== undefined
        ? coupon.used_by
        : nextUsage === 0
        ? {}
        : target.used_by;

    current[existingIndex] = {
      ...target,
      ...coupon,
      code: normalizedCode,
      visibility: coupon.visibility || target.visibility || 'public',
      is_active: coupon.is_active !== undefined ? coupon.is_active : target.is_active ?? true,
      max_uses: coupon.max_uses !== undefined ? normalizeLimit(coupon.max_uses) : normalizeLimit(target.max_uses),
      max_uses_per_user:
        coupon.max_uses_per_user !== undefined
          ? normalizeLimit(coupon.max_uses_per_user)
          : normalizeLimit(target.max_uses_per_user),
      usage_count: nextUsage,
      used_by: nextUsedBy,
    };
    updated = [...current];
  } else {
    const isPrivate = (coupon.visibility || (normalizedCode.startsWith('CREDIT') ? 'private' : 'public')) === 'private';
    const newCoupon: Coupon = {
      ...coupon,
      id: coupon.id || `coup-${Date.now()}`,
      code: normalizedCode,
      visibility: isPrivate ? 'private' : 'public',
      is_active: coupon.is_active !== undefined ? coupon.is_active : true,
      max_uses: coupon.max_uses !== undefined ? normalizeLimit(coupon.max_uses) : isPrivate ? 1 : 50,
      max_uses_per_user: coupon.max_uses_per_user !== undefined ? normalizeLimit(coupon.max_uses_per_user) : 1,
      usage_count: 0,
      used_by: {},
      created_at: new Date().toISOString(),
    };
    updated = [newCoupon, ...current];
  }

  try {
    localStorage.setItem(COUPONS_STORAGE_KEY, JSON.stringify(updated));
    persistCouponsToServer(updated).catch(() => {});
  } catch (e) {
    console.error('Failed to save coupons:', e);
  }
  return updated;
};

export const resetCouponUsage = (identifier: string): Coupon[] => {
  const current = getCoupons();
  const updated = current.map((c) => {
    if (c.id === identifier || c.code.toUpperCase() === identifier.toUpperCase()) {
      return { ...c, usage_count: 0, used_by: {}, is_active: true };
    }
    return c;
  });
  try {
    localStorage.setItem(COUPONS_STORAGE_KEY, JSON.stringify(updated));
    persistCouponsToServer(updated).catch(() => {});
  } catch (e) {
    console.error('Failed to reset coupon usage:', e);
  }
  return updated;
};

export const deleteCoupon = (identifier: string): Coupon[] => {
  const current = getCoupons();
  const updated = current.filter(
    (c) => c.id !== identifier && c.code.toUpperCase() !== identifier.toUpperCase()
  );
  try {
    localStorage.setItem(COUPONS_STORAGE_KEY, JSON.stringify(updated));
    persistCouponsToServer(updated).catch(() => {});
  } catch (e) {
    console.error('Failed to delete coupon:', e);
  }
  return updated;
};

export const toggleCouponStatus = (identifier: string): Coupon[] => {
  const current = getCoupons();
  const updated = current.map((c) => {
    if (c.id === identifier || c.code.toUpperCase() === identifier.toUpperCase()) {
      return { ...c, is_active: !(c.is_active ?? true) };
    }
    return c;
  });
  try {
    localStorage.setItem(COUPONS_STORAGE_KEY, JSON.stringify(updated));
    persistCouponsToServer(updated).catch(() => {});
  } catch (e) {
    console.error('Failed to toggle coupon status:', e);
  }
  return updated;
};

export const resetToDefaultCoupons = (): Coupon[] => {
  try {
    localStorage.setItem(COUPONS_STORAGE_KEY, JSON.stringify(DEFAULT_COUPONS));
    persistCouponsToServer(DEFAULT_COUPONS).catch(() => {});
  } catch (e) {
    console.error('Failed to reset coupons:', e);
  }
  return DEFAULT_COUPONS;
};

export const validateCouponAsync = async (
  rawCode: string,
  subtotal: number
): Promise<{ valid: boolean; coupon?: Coupon; error?: string; requiresAuth?: boolean }> => {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { valid: false, error: 'Please enter a coupon code.' };
  }

  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ code, subtotal }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401 || json.requiresAuth) {
      return {
        valid: false,
        requiresAuth: true,
        error: json.error || 'Please sign in to your account to apply coupon codes.',
      };
    }
    if (res.ok) {
      if (!json.notConfigured) {
        return json;
      }
    }
  } catch (e) {
    // Fallback to local cache validation
  }

  return validateCoupon(rawCode, subtotal);
};

export const validateCoupon = (
  rawCode: string,
  subtotal: number
): { valid: boolean; coupon?: Coupon; error?: string } => {
  const code = rawCode.trim().toUpperCase();

  if (!code) {
    return { valid: false, error: 'Please enter a coupon code.' };
  }

  const coupons = getCoupons();
  const match = coupons.find((c) => c.code.toUpperCase() === code);
  if (!match) {
    return { valid: false, error: 'Invalid coupon or store credit code. Please verify and try again.' };
  }

  if (match.is_active === false) {
    return { valid: false, error: `Coupon "${match.code}" is currently deactivated or already utilized.` };
  }

  // Check 6 months expiration on private store credits / dated coupons
  if (match.expires_at) {
    const expiryTime = new Date(match.expires_at).getTime();
    if (!isNaN(expiryTime) && expiryTime < Date.now()) {
      return {
        valid: false,
        error: `Store credit code "${match.code}" expired on ${new Date(match.expires_at).toLocaleDateString('en-IN')}. Store credits are valid for 6 months from issue date.`,
      };
    }
  }

  if (match.min_order_amount && subtotal < match.min_order_amount) {
    return {
      valid: false,
      error: `Coupon "${match.code}" requires a minimum order value of ₹${match.min_order_amount.toLocaleString('en-IN')}.`,
    };
  }

  if (match.max_uses && Number(match.max_uses) > 0 && Number(match.usage_count || 0) >= Number(match.max_uses)) {
    return {
      valid: false,
      error: `Coupon "${match.code}" has reached its maximum redemption limit.`,
    };
  }

  return { valid: true, coupon: match };
};
