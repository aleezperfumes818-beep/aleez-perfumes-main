import { ProductReview } from '../types';
import { dbService, getAuthHeaders } from './supabase';

const REVIEWS_CACHE_KEY = 'aleez_product_reviews';
const HELPFUL_VOTES_KEY = 'aleez_helpful_review_votes';

export interface ReviewStats {
  average: number;
  count: number;
  breakdown: Record<number, number>; // 5 -> %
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
    return {
      average: fallbackRating ?? 4.9,
      count: fallbackCount ?? 0,
      breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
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
  const avgLongevity = longevityItems.length > 0
    ? Number((longevityItems.reduce((s, r) => s + Number(r.longevity_rating), 0) / longevityItems.length).toFixed(1))
    : null;

  const sillageItems = approved.filter((r) => typeof r.sillage_rating === 'number' && r.sillage_rating > 0);
  const avgSillage = sillageItems.length > 0
    ? Number((sillageItems.reduce((s, r) => s + Number(r.sillage_rating), 0) / sillageItems.length).toFixed(1))
    : null;

  return {
    average,
    count: approved.length,
    breakdown,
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
          return json.reviews;
        }
      }
    } catch {}
    return getCachedReviews().filter((r) => r.product_id === productId && r.status === 'approved');
  },

  async getFeaturedHomeReviews(): Promise<ProductReview[]> {
    try {
      const res = await fetch('/api/reviews?featured=true');
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.reviews)) {
          return json.reviews;
        }
      }
    } catch {}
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
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error || 'Could not submit review.' };
      }
      if (json.review) {
        const cached = getCachedReviews();
        saveCachedReviews([json.review, ...cached]);
      }
      return json;
    } catch (err: any) {
      const fallbackReview: ProductReview = {
        id: `rev-${Date.now()}`,
        product_id: payload.product_id,
        product_name: payload.product_name,
        product_slug: payload.product_slug,
        reviewer_name: payload.reviewer_name,
        reviewer_email: payload.reviewer_email,
        order_number: payload.order_number,
        rating: payload.rating,
        longevity_rating: payload.longevity_rating,
        sillage_rating: payload.sillage_rating,
        title: payload.title,
        comment: payload.comment,
        photos: payload.photos || [],
        is_verified_buyer: Boolean(payload.order_number),
        status: payload.rating >= 4 ? 'approved' : 'pending',
        helpful_count: 0,
        created_at: new Date().toISOString(),
      };
      const cached = getCachedReviews();
      saveCachedReviews([fallbackReview, ...cached]);
      return { success: true, review: fallbackReview, autoApproved: fallbackReview.status === 'approved' };
    }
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
          saveCachedReviews(json.reviews);
          return json.reviews;
        }
      }
    } catch {}
    return getCachedReviews();
  },

  async saveAdminReview(review: Partial<ProductReview>): Promise<ProductReview> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/reviews', {
      method: 'POST',
      headers,
      body: JSON.stringify({ review }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Failed to save review');
    }
    return json.review;
  },

  async deleteAdminReview(id: string): Promise<void> {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/reviews/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Failed to delete review');
    }
  },
};
