import { ProductReview } from '../types';
import { dbService, getAuthHeaders, supabase } from './supabase';

const REVIEWS_CACHE_KEY = 'aleez_product_reviews';
const HELPFUL_VOTES_KEY = 'aleez_helpful_review_votes';

export interface ReviewStats {
  average: number;
  count: number;
  breakdown: Record<number, number>; // 5 -> %
  counts: Record<number, number>; // 5 -> count
  recommendPercent: number;
  avgLongevity: number | null; // 1..5
  avgSillage: number | null; // 1..5
}

export const computeReviewStats = (
  reviews: ProductReview[],
  fallbackRating?: number,
  fallbackCount?: number
): ReviewStats => {
  const approved = reviews.filter((r) => r.status === 'approved');
  if (approved.length === 0) {
    const hasSeedCount = (fallbackCount ?? 0) > 0;
    return {
      average: hasSeedCount ? (fallbackRating ?? 0) : 0,
      count: hasSeedCount ? (fallbackCount ?? 0) : 0,
      breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      counts: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      recommendPercent: 100,
      avgLongevity: null,
      avgSillage: null,
    };
  }

  const total = approved.reduce((sum, r) => sum + Number(r.rating || 5), 0);
  const average = Number((total / approved.length).toFixed(1));
  const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  approved.forEach((r) => {
    const star = Math.min(5, Math.max(1, Math.round(r.rating || 5)));
    counts[star] += 1;
  });

  const breakdown: Record<number, number> = {
    5: Math.round((counts[5] / approved.length) * 100),
    4: Math.round((counts[4] / approved.length) * 100),
    3: Math.round((counts[3] / approved.length) * 100),
    2: Math.round((counts[2] / approved.length) * 100),
    1: Math.round((counts[1] / approved.length) * 100),
  };

  const recommendCount = approved.filter((r) => r.rating >= 4).length;
  const recommendPercent = Math.round((recommendCount / approved.length) * 100);

  const longevityItems = approved.filter((r) => typeof r.longevity_rating === 'number' && r.longevity_rating > 0);
  const avgLongevity =
    longevityItems.length > 0
      ? Number((longevityItems.reduce((s, r) => s + Number(r.longevity_rating), 0) / longevityItems.length).toFixed(1))
      : null;

  const sillageItems = approved.filter((r) => typeof r.sillage_rating === 'number' && r.sillage_rating > 0);
  const avgSillage =
    sillageItems.length > 0
      ? Number((sillageItems.reduce((s, r) => s + Number(r.sillage_rating), 0) / sillageItems.length).toFixed(1))
      : null;

  return {
    average,
    count: approved.length,
    breakdown,
    counts,
    recommendPercent,
    avgLongevity,
    avgSillage,
  };
};

const getCachedReviews = (): ProductReview[] => {
  try {
    const raw = localStorage.getItem(REVIEWS_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveCachedReviews = (list: ProductReview[]) => {
  try {
    localStorage.setItem(REVIEWS_CACHE_KEY, JSON.stringify(list));
  } catch {}
};

// Direct Supabase helpers as resilient fallback whenever backend Express/service key isn't active
const fetchAllReviewsDirect = async (): Promise<ProductReview[] | null> => {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('store_settings')
      .select('value')
      .eq('key', 'reviews')
      .maybeSingle();
    if (!error && Array.isArray(data?.value)) {
      return data.value as ProductReview[];
    }
    if (!error && data === null) {
      return [];
    }
  } catch {}
  return null;
};

const saveAllReviewsDirect = async (list: ProductReview[]): Promise<{ ok: boolean; error?: string }> => {
  saveCachedReviews(list);
  if (!supabase) return { ok: false };
  try {
    const { error } = await supabase
      .from('store_settings')
      .upsert({ key: 'reviews', value: list }, { onConflict: 'key' });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Supabase error' };
  }
};

const syncProductStatsDirect = async (productId: string, allReviews: ProductReview[]) => {
  if (!supabase || !productId) return;
  try {
    const approved = allReviews.filter((r) => r.product_id === productId && r.status === 'approved');
    const avg =
      approved.length > 0
        ? Number((approved.reduce((sum, r) => sum + Number(r.rating || 5), 0) / approved.length).toFixed(1))
        : 0;
    await supabase
      .from('products')
      .update({ rating: avg, review_count: approved.length })
      .eq('id', productId);
  } catch {}
};

export const hasVotedHelpful = (reviewId: string): boolean => {
  try {
    const raw = localStorage.getItem(HELPFUL_VOTES_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    return list.includes(reviewId);
  } catch {
    return false;
  }
};

const markVotedHelpfulLocal = (reviewId: string) => {
  try {
    const raw = localStorage.getItem(HELPFUL_VOTES_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(reviewId)) {
      list.push(reviewId);
      localStorage.setItem(HELPFUL_VOTES_KEY, JSON.stringify(list));
    }
  } catch {}
};

export const reviewService = {
  async getProductReviews(productId: string): Promise<ProductReview[]> {
    try {
      const res = await fetch(`/api/reviews?productId=${encodeURIComponent(productId)}`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.reviews)) {
          // If server returned empty because service role key isn't set, check Supabase direct as well
          if (json.reviews.length === 0) {
            const direct = await fetchAllReviewsDirect();
            if (direct && direct.length > 0) {
              saveCachedReviews(direct);
              return direct
                .filter((r) => r.product_id === productId && r.status === 'approved')
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
            }
          }
          return json.reviews;
        }
      }
    } catch {}

    const direct = await fetchAllReviewsDirect();
    if (direct) {
      saveCachedReviews(direct);
      return direct
        .filter((r) => r.product_id === productId && r.status === 'approved')
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    return getCachedReviews()
      .filter((r) => r.product_id === productId && r.status === 'approved')
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  async getFeaturedHomeReviews(): Promise<ProductReview[]> {
    try {
      const res = await fetch('/api/reviews?featured=true');
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.reviews)) {
          if (json.reviews.length === 0) {
            const direct = await fetchAllReviewsDirect();
            if (direct && direct.length > 0) {
              const approved = direct.filter((r) => r.status === 'approved');
              const featured = approved.filter((r) => r.featured_on_home);
              return (featured.length > 0 ? featured : approved.filter((r) => r.rating >= 4))
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
            }
          }
          return json.reviews;
        }
      }
    } catch {}

    const direct = await fetchAllReviewsDirect();
    if (direct) {
      const approved = direct.filter((r) => r.status === 'approved');
      const featured = approved.filter((r) => r.featured_on_home);
      return (featured.length > 0 ? featured : approved.filter((r) => r.rating >= 4))
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    return getCachedReviews().filter((r) => r.status === 'approved' && r.rating >= 4);
  },

  async uploadReviewPhoto(file: File): Promise<string> {
    const { base64Data, contentType } = await dbService.optimizeImageForUpload(file, 1000, 0.8);
    if (!base64Data) throw new Error('Could not process photo');

    try {
      const res = await fetch('/api/reviews/upload-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileData: base64Data,
          fileName: file.name || `review-${Date.now()}.jpg`,
          contentType,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.url) return json.url;
      }
    } catch {}

    // Direct Supabase Storage fallback
    if (supabase) {
      try {
        const resp = await fetch(base64Data);
        const blob = await resp.blob();
        const filePath = `reviews/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
        const { error } = await supabase.storage
          .from('product-images')
          .upload(filePath, blob, { contentType: contentType || 'image/jpeg', upsert: true });
        if (!error) {
          const { data: pub } = supabase.storage.from('product-images').getPublicUrl(filePath);
          if (pub?.publicUrl) return pub.publicUrl;
        }
      } catch {}
    }

    return base64Data;
  },

  async submitReview(payload: {
    product_id: string;
    product_name?: string;
    product_slug?: string;
    reviewer_name: string;
    reviewer_email?: string;
    order_number?: string;
    rating: number;
    longevity_rating?: number;
    sillage_rating?: number;
    title?: string;
    comment: string;
    photos?: string[];
  }): Promise<{
    success: boolean;
    review?: ProductReview;
    autoApproved?: boolean;
    rewardCouponCode?: string;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (res.ok && json.success && json.review) {
          const cached = getCachedReviews();
          saveCachedReviews([json.review, ...cached.filter((r) => r.id !== json.review.id)]);
          return json;
        }
        if (res.status >= 400 && res.status < 500 && json.error) {
          return { success: false, error: json.error };
        }
      }
    } catch {}

    // Direct Supabase fallback if Express endpoint is unavailable (e.g. local Vite-only dev)
    let isVerifiedBuyer = false;
    let moderationMode = 'smart_auto';
    let rewardCouponCode = '';
    const cleanOrderNumber = payload.order_number
      ? payload.order_number.trim().replace(/^#/, '').toUpperCase()
      : '';

    try {
      const settings = await dbService.getSettings();
      if (settings.reviews_enabled === false) {
        return { success: false, error: 'Product reviews are currently disabled.' };
      }
      moderationMode = settings.reviews_moderation_mode || 'smart_auto';
      rewardCouponCode = settings.reviews_reward_coupon_code || '';

      if (supabase && (cleanOrderNumber || payload.reviewer_email)) {
        if (cleanOrderNumber) {
          const { data } = await supabase
            .from('orders')
            .select('id, payment_status')
            .ilike('order_number', cleanOrderNumber)
            .maybeSingle();
          if (data && data.payment_status !== 'failed' && data.payment_status !== 'refunded') {
            isVerifiedBuyer = true;
          }
        }
        if (!isVerifiedBuyer && payload.reviewer_email) {
          const { data } = await supabase
            .from('orders')
            .select('id')
            .ilike('customer_email', payload.reviewer_email.trim())
            .eq('payment_status', 'paid')
            .limit(1);
          if (Array.isArray(data) && data.length > 0) isVerifiedBuyer = true;
        }
      } else if (cleanOrderNumber) {
        isVerifiedBuyer = /^ALZ-/i.test(cleanOrderNumber);
      }
    } catch {}

    let status: ProductReview['status'] = 'pending';
    if (moderationMode === 'auto_all') {
      status = 'approved';
    } else if (moderationMode === 'smart_auto') {
      status = isVerifiedBuyer || payload.rating >= 4 ? 'approved' : 'pending';
    }

    const newReview: ProductReview = {
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product_id: payload.product_id,
      product_name: payload.product_name,
      product_slug: payload.product_slug,
      reviewer_name: payload.reviewer_name,
      reviewer_email: payload.reviewer_email,
      order_number: cleanOrderNumber || undefined,
      rating: payload.rating,
      longevity_rating: payload.longevity_rating,
      sillage_rating: payload.sillage_rating,
      title: payload.title,
      comment: payload.comment,
      photos: payload.photos || [],
      is_verified_buyer: isVerifiedBuyer,
      status,
      featured_on_home: false,
      helpful_count: 0,
      created_at: new Date().toISOString(),
    };

    const existing = (await fetchAllReviewsDirect()) ?? getCachedReviews();
    const updated = [newReview, ...existing];
    const dbRes = await saveAllReviewsDirect(updated);

    if (supabase && !dbRes.ok) {
      return {
        success: false,
        error: 'Could not reach the review server right now. Please try again in a moment.',
      };
    }

    if (status === 'approved') {
      await syncProductStatsDirect(payload.product_id, updated);
    }

    return {
      success: true,
      review: newReview,
      autoApproved: status === 'approved',
      rewardCouponCode: (payload.photos?.length || 0) > 0 && rewardCouponCode ? rewardCouponCode : '',
    };
  },

  async markHelpful(reviewId: string): Promise<number | null> {
    if (hasVotedHelpful(reviewId)) return null;
    markVotedHelpfulLocal(reviewId);
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}/helpful`, {
        method: 'POST',
      });
      if (res.ok) {
        const json = await res.json();
        return json.helpful_count ?? null;
      }
    } catch {}

    const direct = await fetchAllReviewsDirect();
    if (direct) {
      const idx = direct.findIndex((r) => r.id === reviewId);
      if (idx >= 0) {
        direct[idx] = { ...direct[idx], helpful_count: (direct[idx].helpful_count || 0) + 1 };
        await saveAllReviewsDirect(direct);
        return direct[idx].helpful_count;
      }
    }
    return null;
  },

  // --- ADMIN OPERATIONS ---
  async getAdminReviews(): Promise<ProductReview[]> {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/reviews', { headers });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.reviews)) {
          if (json.reviews.length > 0) {
            saveCachedReviews(json.reviews);
            return json.reviews;
          }
          const direct = await fetchAllReviewsDirect();
          if (direct && direct.length > 0) {
            saveCachedReviews(direct);
            return direct;
          }
          return json.reviews;
        }
      }
    } catch {}

    const direct = await fetchAllReviewsDirect();
    if (direct) {
      saveCachedReviews(direct);
      return direct.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    return getCachedReviews().sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  async saveAdminReview(review: Partial<ProductReview>): Promise<ProductReview> {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/reviews', {
        method: 'POST',
        headers,
        body: JSON.stringify({ review }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (res.ok && json.success && json.review) {
          const cached = getCachedReviews();
          const idx = cached.findIndex((r) => r.id === json.review.id);
          if (idx >= 0) cached[idx] = json.review;
          else cached.unshift(json.review);
          saveCachedReviews(cached);
          return json.review;
        }
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw new Error(json.error || 'Unauthorized admin action');
        }
      }
    } catch (err: any) {
      if (err?.message && /Unauthorized|Forbidden|required/i.test(err.message)) {
        throw err;
      }
    }

    // Direct Supabase Admin session persistence fallback
    const existing = (await fetchAllReviewsDirect()) ?? getCachedReviews();
    const idx = review.id ? existing.findIndex((r) => r.id === review.id) : -1;
    const savedItem: ProductReview = {
      ...(idx >= 0 ? existing[idx] : ({} as ProductReview)),
      id: review.id || `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product_id: String(review.product_id || ''),
      product_name: review.product_name || (idx >= 0 ? existing[idx].product_name : ''),
      product_slug: review.product_slug || (idx >= 0 ? existing[idx].product_slug : ''),
      reviewer_name: review.reviewer_name || (idx >= 0 ? existing[idx].reviewer_name : 'Verified Client'),
      reviewer_email: review.reviewer_email ?? (idx >= 0 ? existing[idx].reviewer_email : undefined),
      order_number:
        review.order_number !== undefined
          ? review.order_number.trim().replace(/^#/, '').toUpperCase()
          : idx >= 0
          ? existing[idx].order_number
          : undefined,
      rating: Math.min(5, Math.max(1, Number(review.rating ?? (idx >= 0 ? existing[idx].rating : 5)))),
      title: review.title ?? (idx >= 0 ? existing[idx].title : ''),
      comment: review.comment || (idx >= 0 ? existing[idx].comment : ''),
      longevity_rating: review.longevity_rating ?? (idx >= 0 ? existing[idx].longevity_rating : undefined),
      sillage_rating: review.sillage_rating ?? (idx >= 0 ? existing[idx].sillage_rating : undefined),
      photos: Array.isArray(review.photos) ? review.photos.slice(0, 3) : (idx >= 0 ? existing[idx].photos : []),
      is_verified_buyer: review.is_verified_buyer !== undefined ? !!review.is_verified_buyer : (idx >= 0 ? existing[idx].is_verified_buyer : true),
      status: review.status || (idx >= 0 ? existing[idx].status : 'approved'),
      featured_on_home: review.featured_on_home !== undefined ? !!review.featured_on_home : (idx >= 0 ? !!existing[idx].featured_on_home : false),
      helpful_count: Number(review.helpful_count ?? (idx >= 0 ? existing[idx].helpful_count : 0)) || 0,
      admin_reply: review.admin_reply !== undefined ? review.admin_reply : (idx >= 0 ? existing[idx].admin_reply : ''),
      admin_replied_at:
        review.admin_reply !== undefined
          ? (review.admin_reply ? new Date().toISOString() : '')
          : (idx >= 0 ? existing[idx].admin_replied_at : undefined),
      created_at: review.created_at || (idx >= 0 ? existing[idx].created_at : new Date().toISOString()),
    };

    const nextList = [...existing];
    if (idx >= 0) nextList[idx] = savedItem;
    else nextList.unshift(savedItem);

    const dbRes = await saveAllReviewsDirect(nextList);
    if (supabase && !dbRes.ok) {
      throw new Error(dbRes.error || 'Could not save review to database');
    }
    await syncProductStatsDirect(savedItem.product_id, nextList);
    return savedItem;
  },

  async deleteAdminReview(id: string): Promise<void> {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/reviews/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok) {
        const cached = getCachedReviews().filter((r) => r.id !== id);
        saveCachedReviews(cached);
        return;
      }
      if (contentType.includes('application/json') && (res.status === 401 || res.status === 403)) {
        const json = await res.json();
        throw new Error(json.error || 'Unauthorized admin action');
      }
    } catch (err: any) {
      if (err?.message && /Unauthorized|Forbidden/i.test(err.message)) {
        throw err;
      }
    }

    const existing = (await fetchAllReviewsDirect()) ?? getCachedReviews();
    const target = existing.find((r) => r.id === id);
    const filtered = existing.filter((r) => r.id !== id);
    const dbRes = await saveAllReviewsDirect(filtered);
    if (supabase && !dbRes.ok) {
      throw new Error(dbRes.error || 'Could not delete review from database');
    }
    if (target?.product_id) {
      await syncProductStatsDirect(target.product_id, filtered);
    }
  },
};
