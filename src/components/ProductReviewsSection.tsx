import React, { useState, useEffect } from 'react';
import {
  Star,
  CheckCircle2,
  ThumbsUp,
  Camera,
  X,
  Upload,
  ShieldCheck,
  Clock,
  Wind,
  Sparkles,
  MessageSquare,
} from 'lucide-react';
import { Product, ProductReview } from '../types';
import { reviewService, computeReviewStats, hasVotedHelpful } from '../lib/reviewService';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';

interface ProductReviewsSectionProps {
  product: Product;
  onStatsLoaded?: (stats: { average: number; count: number; reviews: ProductReview[] }) => void;
}

const LONGEVITY_LABELS = ['Light (2-3h)', 'Moderate (4-6h)', 'Long (6-8h)', 'Very Long (8-12h)', 'All-Day (12h+)'];
const SILLAGE_LABELS = ['Intimate', 'Soft', 'Moderate', 'Strong', 'Room-Filling'];
const STAR_WORDS = ['Poor', 'Fair', 'Good', 'Very Good', 'Masterpiece'];

export const StarRatingDisplay: React.FC<{ rating: number; size?: 'sm' | 'md' | 'lg' }> = ({
  rating,
  size = 'sm',
}) => {
  const dim = size === 'lg' ? 'w-5 h-5' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const rounded = Math.round(rating * 2) / 2;
  return (
    <div className="inline-flex items-center space-x-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${dim} ${
            star <= Math.round(rounded)
              ? 'fill-black text-black'
              : 'fill-neutral-100 text-neutral-300'
          }`}
        />
      ))}
    </div>
  );
};

export const ProductReviewsSection: React.FC<ProductReviewsSectionProps> = ({
  product,
  onStatsLoaded,
}) => {
  const { settings } = useSettings();
  const { user } = useAuth();

  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<'all' | 'photos' | 'verified' | '5star'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'highest' | 'helpful'>('newest');
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [votedIds, setVotedIds] = useState<Record<string, boolean>>({});

  // Write Review Form State
  const [isWriting, setIsWriting] = useState(false);
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [longevityRating, setLongevityRating] = useState(5);
  const [sillageRating, setSillageRating] = useState(4);
  const [reviewerName, setReviewerName] = useState(user?.full_name || '');
  const [reviewerEmail, setReviewerEmail] = useState(user?.email || '');
  const [orderNumber, setOrderNumber] = useState('');
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<{
    type: 'success' | 'error';
    text: string;
    rewardCode?: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      if (!reviewerName && user.full_name) setReviewerName(user.full_name);
      if (!reviewerEmail && user.email) setReviewerEmail(user.email);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    reviewService
      .getProductReviews(product.id)
      .then((list) => {
        if (!active) return;
        setReviews(list);
        const st = computeReviewStats(list, product.rating, product.review_count);
        onStatsLoaded?.({ average: st.average, count: st.count, reviews: list });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [product.id]);

  if (settings.reviews_enabled === false) {
    return null;
  }

  const allowPhotos = settings.reviews_allow_photos !== false;
  const showScentMeters = settings.reviews_show_scent_meters !== false;
  const stats = computeReviewStats(reviews, product.rating, reviews.length > 0 ? reviews.length : 0);

  // All customer photos across approved reviews
  const allGalleryPhotos = reviews.flatMap((r) => r.photos || []).slice(0, 12);

  // Filter and sort displayed reviews
  const displayedReviews = reviews
    .filter((r) => {
      if (filterMode === 'photos') return Array.isArray(r.photos) && r.photos.length > 0;
      if (filterMode === 'verified') return r.is_verified_buyer;
      if (filterMode === '5star') return r.rating === 5;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'highest') return b.rating - a.rating;
      if (sortBy === 'helpful') return (b.helpful_count || 0) - (a.helpful_count || 0);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (photos.length >= 3) return;

    setUploadingPhoto(true);
    try {
      const remaining = 3 - photos.length;
      const picked = Array.from(files).slice(0, remaining);
      const uploadedUrls: string[] = [];
      for (const file of picked) {
        const url = await reviewService.uploadReviewPhoto(file);
        uploadedUrls.push(url);
      }
      setPhotos((prev) => [...prev, ...uploadedUrls]);
    } catch (err: any) {
      setSubmitMessage({ type: 'error', text: err.message || 'Could not upload photo.' });
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewerName.trim() || !comment.trim()) return;

    setSubmitting(true);
    setSubmitMessage(null);
    try {
      const res = await reviewService.submitReview({
        product_id: product.id,
        product_name: product.name,
        product_slug: product.slug,
        reviewer_name: reviewerName.trim(),
        reviewer_email: reviewerEmail.trim() || undefined,
        order_number: orderNumber.trim() || undefined,
        rating,
        longevity_rating: showScentMeters ? longevityRating : undefined,
        sillage_rating: showScentMeters ? sillageRating : undefined,
        title: title.trim() || undefined,
        comment: comment.trim(),
        photos,
      });

      if (!res.success) {
        setSubmitMessage({ type: 'error', text: res.error || 'Could not submit review.' });
        return;
      }

      if (res.review && res.autoApproved) {
        const nextList = [res.review, ...reviews];
        setReviews(nextList);
        const st = computeReviewStats(nextList, product.rating, nextList.length);
        onStatsLoaded?.({ average: st.average, count: st.count, reviews: nextList });
      }

      setSubmitMessage({
        type: 'success',
        text: res.autoApproved
          ? 'Thank you! Your review is now live.'
          : 'Thank you! Your review has been received and will appear once approved by our concierge.',
        rewardCode: res.rewardCouponCode,
      });

      setTitle('');
      setComment('');
      setPhotos([]);
      setIsWriting(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleHelpful = async (review: ProductReview) => {
    if (votedIds[review.id] || hasVotedHelpful(review.id)) return;
    setVotedIds((prev) => ({ ...prev, [review.id]: true }));
    setReviews((prev) =>
      prev.map((r) =>
        r.id === review.id ? { ...r, helpful_count: (r.helpful_count || 0) + 1 } : r
      )
    );
    await reviewService.markHelpful(review.id);
  };

  return (
    <section id="customer-reviews" className="border-t border-neutral-200 pt-14 mt-14 space-y-10">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] uppercase tracking-[0.25em] text-neutral-500 font-semibold block">
            Client Feedback &amp; Scent Performance
          </span>
          <h2 className="font-serif text-3xl text-black font-normal mt-1">
            Customer Reviews
          </h2>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsWriting((v) => !v);
            setSubmitMessage(null);
          }}
          className="px-6 py-3 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.2em] font-semibold transition-colors self-start sm:self-auto"
        >
          {isWriting ? 'Close Review Form' : 'Write a Review'}
        </button>
      </div>

      {/* Submission Confirmation / Thank-you Reward */}
      {submitMessage && (
        <div
          className={`p-4 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            submitMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{submitMessage.text}</span>
          </div>
          {submitMessage.rewardCode && (
            <div className="px-3 py-1.5 bg-black text-white font-mono text-xs font-bold tracking-wider">
              Photo Reward Code: {submitMessage.rewardCode}
            </div>
          )}
        </div>
      )}

      {/* Write a Review Form */}
      {isWriting && (
        <form
          onSubmit={handleSubmit}
          className="p-6 sm:p-8 bg-neutral-50 border border-neutral-300 space-y-5 animate-fade-in"
        >
          <div className="border-b border-neutral-200 pb-3">
            <h3 className="font-serif text-xl text-black">Share Your Experience with {product.name}</h3>
            <p className="text-xs text-neutral-500 font-light">
              Your feedback helps fellow collectors discover their next signature scent.
            </p>
          </div>

          {/* Interactive Star Picker */}
          <div className="space-y-1.5">
            <label className="block text-xs uppercase tracking-wider text-neutral-700 font-semibold">
              Overall Rating *
            </label>
            <div className="flex items-center space-x-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = (hoverRating || rating) >= star;
                return (
                  <button
                    key={star}
                    type="button"
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(star)}
                    className="p-1 focus:outline-none transition-transform hover:scale-110"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`w-6 h-6 ${
                        active ? 'fill-black text-black' : 'fill-white text-neutral-300'
                      }`}
                    />
                  </button>
                );
              })}
              <span className="text-xs font-medium text-black ml-2">
                {STAR_WORDS[(hoverRating || rating) - 1]}
              </span>
            </div>
          </div>

          {/* Perfume Longevity & Sillage Pickers */}
          {showScentMeters && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="p-3.5 bg-white border border-neutral-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-black flex items-center space-x-1.5 uppercase tracking-wider text-[11px]">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Longevity</span>
                  </span>
                  <span className="text-[11px] font-mono text-neutral-600">
                    {LONGEVITY_LABELS[longevityRating - 1]}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setLongevityRating(val)}
                      className={`py-1.5 text-[11px] font-mono border transition-colors ${
                        longevityRating === val
                          ? 'bg-black text-white border-black font-bold'
                          : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-black'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 bg-white border border-neutral-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-black flex items-center space-x-1.5 uppercase tracking-wider text-[11px]">
                    <Wind className="w-3.5 h-3.5" />
                    <span>Projection / Sillage</span>
                  </span>
                  <span className="text-[11px] font-mono text-neutral-600">
                    {SILLAGE_LABELS[sillageRating - 1]}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSillageRating(val)}
                      className={`py-1.5 text-[11px] font-mono border transition-colors ${
                        sillageRating === val
                          ? 'bg-black text-white border-black font-bold'
                          : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-black'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                Your Name *
              </label>
              <input
                type="text"
                required
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                placeholder="e.g. Aarav K."
                className="w-full bg-white border border-neutral-300 focus:border-black px-3 py-2 text-xs text-black focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                Email (For Verified Badge, Kept Private)
              </label>
              <input
                type="email"
                value={reviewerEmail}
                onChange={(e) => setReviewerEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-white border border-neutral-300 focus:border-black px-3 py-2 text-xs text-black focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                Order Number (Optional)
              </label>
              <input
                type="text"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                placeholder="e.g. ALZ-123456"
                className="w-full bg-white border border-neutral-300 focus:border-black px-3 py-2 text-xs font-mono text-black focus:outline-none uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
              Review Headline
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Compliment magnet and lasts all day!"
              className="w-full bg-white border border-neutral-300 focus:border-black px-3 py-2 text-xs text-black focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
              Your Review *
            </label>
            <textarea
              rows={3}
              required
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="How does it smell on your skin? How long did it project?"
              className="w-full bg-white border border-neutral-300 focus:border-black px-3 py-2 text-xs text-black focus:outline-none leading-relaxed"
            />
          </div>

          {/* Photo Uploads */}
          {allowPhotos && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-neutral-700 font-medium flex items-center space-x-1.5">
                  <Camera className="w-3.5 h-3.5" />
                  <span>Add Photos (Optional, up to 3)</span>
                </span>
                {photos.length < 3 && (
                  <label className="cursor-pointer px-3 py-1.5 bg-white border border-neutral-300 hover:border-black text-xs text-black font-medium inline-flex items-center space-x-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingPhoto}
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {photos.length > 0 && (
                <div className="flex items-center gap-3 pt-1">
                  {photos.map((url, idx) => (
                    <div key={idx} className="relative w-16 h-16 border border-neutral-300 bg-white">
                      <img src={url} alt="Review upload" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotos((p) => p.filter((_, i) => i !== idx))}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-black text-white rounded-full flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsWriting(false)}
              className="px-5 py-2.5 border border-neutral-300 bg-white text-neutral-700 text-xs uppercase tracking-wider font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingPhoto}
              className="px-6 py-2.5 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.2em] font-semibold disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Post Review'}
            </button>
          </div>
        </form>
      )}

      {/* Rating Snapshot + Scent Performance Meters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-neutral-50 border border-neutral-200 p-6 sm:p-8">
        {/* Average & Recommendation */}
        <div className="lg:col-span-4 flex flex-col justify-center space-y-2 lg:border-r lg:border-neutral-200 lg:pr-6">
          <div className="flex items-baseline space-x-3">
            <span className="font-serif text-5xl font-medium text-black">
              {stats.average.toFixed(1)}
            </span>
            <span className="text-xs text-neutral-500 font-mono">/ 5.0</span>
          </div>
          <StarRatingDisplay rating={stats.average} size="md" />
          <p className="text-xs text-neutral-600 pt-1">
            {stats.count > 0 ? (
              <>
                Based on <strong>{stats.count}</strong> customer {stats.count === 1 ? 'review' : 'reviews'} •{' '}
                <strong className="text-black">{stats.recommendPercent}%</strong> recommend
              </>
            ) : (
              'Be the first to share your impression of this scent.'
            )}
          </p>
        </div>

        {/* 5-Star Breakdown Bars */}
        <div className="lg:col-span-4 space-y-1.5 lg:border-r lg:border-neutral-200 lg:pr-6">
          {[5, 4, 3, 2, 1].map((star) => {
            const pct = stats.breakdown[star] || 0;
            return (
              <div key={star} className="flex items-center space-x-2 text-xs">
                <span className="w-7 font-mono text-neutral-700">{star}★</span>
                <div className="flex-1 h-2 bg-neutral-200 overflow-hidden">
                  <div className="h-full bg-black transition-all duration-500" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-9 text-right font-mono text-[11px] text-neutral-500">{pct}%</span>
              </div>
            );
          })}
        </div>

        {/* Perfume Scent Meters (Longevity & Projection) */}
        <div className="lg:col-span-4 space-y-4 flex flex-col justify-center">
          {showScentMeters ? (
            <>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-black uppercase tracking-wider text-[11px]">
                    Longevity
                  </span>
                  <span className="font-mono text-[11px] text-neutral-600">
                    {stats.avgLongevity ? `${stats.avgLongevity}/5 (${LONGEVITY_LABELS[Math.round(stats.avgLongevity) - 1]})` : '8–12 Hours Avg.'}
                  </span>
                </div>
                <div className="h-2 bg-neutral-200 overflow-hidden">
                  <div
                    className="h-full bg-black transition-all duration-500"
                    style={{ width: `${((stats.avgLongevity || 4.6) / 5) * 100}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-neutral-400">
                  <span>Light</span>
                  <span>All-Day 12h+</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-black uppercase tracking-wider text-[11px]">
                    Projection / Sillage
                  </span>
                  <span className="font-mono text-[11px] text-neutral-600">
                    {stats.avgSillage ? `${stats.avgSillage}/5 (${SILLAGE_LABELS[Math.round(stats.avgSillage) - 1]})` : 'Strong'}
                  </span>
                </div>
                <div className="h-2 bg-neutral-200 overflow-hidden">
                  <div
                    className="h-full bg-black transition-all duration-500"
                    style={{ width: `${((stats.avgSillage || 4.4) / 5) * 100}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-neutral-400">
                  <span>Intimate</span>
                  <span>Room-Filling</span>
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-neutral-600 space-y-1">
              <div className="flex items-center space-x-1.5 font-semibold text-black">
                <ShieldCheck className="w-4 h-4" />
                <span>Verified Boutique Authenticity</span>
              </div>
              <p className="font-light">
                Every review is screened for genuine order history and fragrance experience.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Customer Photo Strip */}
      {allGalleryPhotos.length > 0 && (
        <div className="space-y-2.5">
          <span className="text-xs uppercase tracking-wider font-semibold text-black block">
            Customer Photos ({allGalleryPhotos.length})
          </span>
          <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
            {allGalleryPhotos.map((url, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setLightboxImage(url)}
                className="w-20 h-20 flex-shrink-0 border border-neutral-200 hover:border-black overflow-hidden bg-neutral-100 transition-colors"
              >
                <img src={url} alt={`Customer photo ${idx + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Sort Controls */}
      {reviews.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-neutral-200">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All (${reviews.length})` },
              { id: 'verified', label: 'Verified Buyers' },
              { id: 'photos', label: 'With Photos' },
              { id: '5star', label: '5 Stars' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id as any)}
                className={`px-3 py-1.5 text-xs border transition-colors ${
                  filterMode === f.id
                    ? 'bg-black text-white border-black font-semibold'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:border-black'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-white border border-neutral-300 text-xs text-black px-3 py-1.5 focus:outline-none focus:border-black"
          >
            <option value="newest">Sort: Most Recent</option>
            <option value="highest">Sort: Highest Rated</option>
            <option value="helpful">Sort: Most Helpful</option>
          </select>
        </div>
      )}

      {/* Reviews List */}
      {loading ? (
        <div className="py-10 text-center text-xs text-neutral-500">Loading reviews...</div>
      ) : displayedReviews.length === 0 ? (
        <div className="py-10 text-center bg-neutral-50 border border-neutral-200 p-6 space-y-2">
          <Sparkles className="w-6 h-6 text-black mx-auto opacity-70" />
          <p className="font-serif text-lg text-black">
            {reviews.length === 0 ? 'No written reviews yet' : 'No reviews match this filter'}
          </p>
          <p className="text-xs text-neutral-500 font-light">
            {reviews.length === 0
              ? 'Have you tried this fragrance? Share your experience and scent impression above!'
              : 'Try selecting "All" above to see every client review.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-neutral-200">
          {displayedReviews.map((review) => {
            const hasVoted = votedIds[review.id] || hasVotedHelpful(review.id);
            return (
              <article key={review.id} className="py-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center flex-wrap gap-2">
                    <StarRatingDisplay rating={review.rating} size="sm" />
                    <span className="text-sm font-semibold text-black">{review.reviewer_name}</span>
                    {review.is_verified_buyer && (
                      <span className="inline-flex items-center space-x-1 text-[10px] uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Verified Buyer</span>
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-neutral-400">
                    {new Date(review.created_at).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                {review.title && (
                  <h4 className="font-serif text-base font-semibold text-black">{review.title}</h4>
                )}

                <p className="text-xs sm:text-sm text-neutral-700 font-light leading-relaxed">
                  {review.comment}
                </p>

                {/* Scent performance pills on individual review */}
                {(review.longevity_rating || review.sillage_rating) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {review.longevity_rating && (
                      <span className="text-[10px] uppercase tracking-wider bg-neutral-100 text-neutral-700 px-2 py-0.5 border border-neutral-200 font-mono">
                        Longevity: {LONGEVITY_LABELS[review.longevity_rating - 1]}
                      </span>
                    )}
                    {review.sillage_rating && (
                      <span className="text-[10px] uppercase tracking-wider bg-neutral-100 text-neutral-700 px-2 py-0.5 border border-neutral-200 font-mono">
                        Projection: {SILLAGE_LABELS[review.sillage_rating - 1]}
                      </span>
                    )}
                  </div>
                )}

                {/* Photos */}
                {review.photos && review.photos.length > 0 && (
                  <div className="flex gap-2.5 pt-1">
                    {review.photos.map((url, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightboxImage(url)}
                        className="w-16 h-16 border border-neutral-200 hover:border-black overflow-hidden bg-neutral-100"
                      >
                        <img src={url} alt="Client review" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Official Store Owner Reply */}
                {review.admin_reply && (
                  <div className="ml-4 pl-4 border-l-2 border-black bg-neutral-50 p-3 space-y-1 text-xs">
                    <span className="font-semibold text-black flex items-center space-x-1.5 text-[11px] uppercase tracking-wider">
                      <MessageSquare className="w-3 h-3" />
                      <span>Response from {settings.brand_name || 'Aleez Perfumes'}</span>
                    </span>
                    <p className="text-neutral-700 font-light leading-relaxed">{review.admin_reply}</p>
                  </div>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    disabled={hasVoted}
                    onClick={() => handleHelpful(review)}
                    className={`inline-flex items-center space-x-1.5 text-[11px] px-2.5 py-1 border transition-colors ${
                      hasVoted
                        ? 'bg-neutral-100 border-neutral-300 text-black font-semibold'
                        : 'bg-white border-neutral-200 text-neutral-600 hover:border-black hover:text-black'
                    }`}
                  >
                    <ThumbsUp className="w-3 h-3" />
                    <span>Helpful ({review.helpful_count || 0})</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[90] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-6 right-6 p-2 bg-white text-black"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Customer photo preview"
            className="max-h-[85vh] max-w-full object-contain shadow-2xl"
          />
        </div>
      )}
    </section>
  );
};
