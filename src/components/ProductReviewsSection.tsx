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
              ? 'fill-amber-400 text-amber-400'
              : 'fill-neutral-200 text-neutral-200'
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
  const [filterMode, setFilterMode] = useState<'all' | 'photos' | 'verified'>('all');
  const [starFilter, setStarFilter] = useState<number | null>(null);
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
    setFilterMode('all');
    setStarFilter(null);
    setIsWriting(false);
    setSubmitMessage(null);
    setTitle('');
    setComment('');
    setPhotos([]);
    setRating(5);
    setLongevityRating(5);
    setSillageRating(4);
    setLoading(true);
    reviewService
      .getProductReviews(product.id)
      .then((list) => {
        if (!active) return;
        setReviews(list);
        const st = computeReviewStats(list, product.rating, list.length > 0 ? list.length : 0);
        onStatsLoaded?.({ average: st.average, count: st.count, reviews: list });
        if (window.location.hash === '#customer-reviews') {
          setTimeout(() => {
            document.getElementById('customer-reviews')?.scrollIntoView({ behavior: 'smooth' });
          }, 120);
        }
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
      if (starFilter !== null && Math.round(r.rating) !== starFilter) return false;
      if (filterMode === 'photos') return Array.isArray(r.photos) && r.photos.length > 0;
      if (filterMode === 'verified') return r.is_verified_buyer;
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
          : 'Thank you! Your review has been received and will appear once approved.',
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

  const displayAverage = stats.count > 0 ? stats.average : (product.rating || 0);

  return (
    <section id="customer-reviews" className="border-t border-neutral-200 pt-12 mt-12 space-y-8">
      {/* Main Section Title */}
      <div>
        <h2 className="font-serif text-3xl sm:text-4xl text-black font-normal tracking-tight">
          Ratings &amp; Reviews
        </h2>
      </div>

      {/* Overview Row: Big Score + Pill Breakdown Bars */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
        {/* Left: Score & Amber Stars */}
        <div className="md:col-span-4 flex flex-col items-start space-y-2">
          <div className="flex items-baseline">
            <span className="text-5xl sm:text-6xl font-normal tracking-tight text-black">
              {displayAverage > 0 ? displayAverage.toFixed(1) : '0.0'}
            </span>
            <span className="text-xl text-neutral-500 font-light ml-1.5">/5</span>
          </div>
          <StarRatingDisplay rating={displayAverage} size="md" />
          <p className="text-xs sm:text-sm text-neutral-500 pt-0.5">
            ({stats.count} {stats.count === 1 ? 'Review' : 'Reviews'})
          </p>
        </div>

        {/* Right: 5 -> 1 Pill Distribution Bars */}
        <div className="md:col-span-8 space-y-2.5 max-w-xl">
          {[5, 4, 3, 2, 1].map((star) => {
            const pct = stats.breakdown[star] || 0;
            const isSelected = starFilter === star;
            return (
              <button
                key={star}
                type="button"
                onClick={() => setStarFilter((prev) => (prev === star ? null : star))}
                className={`w-full flex items-center gap-3 text-sm group focus:outline-none rounded-md px-1.5 py-0.5 transition-colors ${
                  isSelected ? 'bg-[#EFE7EA]/50' : 'hover:bg-neutral-50'
                }`}
                title={`Filter by ${star} star reviews`}
              >
                <span className="w-3 text-left font-medium text-neutral-800 text-xs sm:text-sm">
                  {star}
                </span>
                <Star className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0" />
                <div className="flex-1 h-2.5 sm:h-3 rounded-full bg-neutral-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#9E7884] transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-right text-[11px] text-neutral-400 font-mono">
                  {stats.counts[star] || 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle Perfume Scent Performance Summary Pills (if enabled & available) */}
      {showScentMeters && (stats.avgLongevity || stats.avgSillage) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-neutral-50/80 rounded-2xl border border-neutral-200/70 p-4 sm:p-5">
          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-neutral-800 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#9E7884]" />
                <span>Longevity</span>
              </span>
              <span className="text-neutral-600 font-medium">
                {stats.avgLongevity
                  ? `${stats.avgLongevity}/5 (${LONGEVITY_LABELS[Math.round(stats.avgLongevity) - 1]})`
                  : '8–12 Hours'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-neutral-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#9E7884] transition-all duration-500"
                style={{ width: `${((stats.avgLongevity || 4.6) / 5) * 100}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-neutral-800 flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5 text-[#9E7884]" />
                <span>Projection / Sillage</span>
              </span>
              <span className="text-neutral-600 font-medium">
                {stats.avgSillage
                  ? `${stats.avgSillage}/5 (${SILLAGE_LABELS[Math.round(stats.avgSillage) - 1]})`
                  : 'Strong'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-neutral-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#9E7884] transition-all duration-500"
                style={{ width: `${((stats.avgSillage || 4.4) / 5) * 100}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Centered "Review this product" CTA Block */}
      <div className="text-center py-4 space-y-2.5 border-y border-neutral-100">
        <h3 className="font-serif text-xl sm:text-2xl text-black font-normal">
          Review this product
        </h3>
        <p className="text-xs sm:text-sm text-neutral-500">
          Share your thoughts with other customers
        </p>
        <div className="pt-1">
          <button
            type="button"
            onClick={() => {
              setIsWriting((v) => !v);
              setSubmitMessage(null);
            }}
            className="px-7 py-2.5 rounded-full bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.18em] font-semibold transition-all shadow-sm"
          >
            {isWriting ? 'Close Review Form' : 'Write a Review'}
          </button>
        </div>
      </div>

      {/* Submission Confirmation / Photo Reward */}
      {submitMessage && (
        <div
          className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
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
            <div className="px-3 py-1.5 rounded-lg bg-black text-white font-mono text-xs font-bold tracking-wider">
              Photo Reward Code: {submitMessage.rewardCode}
            </div>
          )}
        </div>
      )}

      {/* Interactive Write a Review Form */}
      {isWriting && (
        <form
          onSubmit={handleSubmit}
          className="p-6 sm:p-8 bg-white rounded-2xl border border-neutral-200 shadow-sm space-y-5 animate-fade-in"
        >
          <div className="border-b border-neutral-100 pb-3">
            <h3 className="font-serif text-xl text-black">Share Your Experience with {product.name}</h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Verified Buyers automatically receive the Verified Buyer badge when matching your order # or email.
            </p>
          </div>

          {/* Interactive Amber Star Picker */}
          <div className="space-y-1.5">
            <label className="block text-xs uppercase tracking-wider text-neutral-700 font-semibold">
              Overall Rating *
            </label>
            <div className="flex items-center space-x-1.5">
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
                      className={`w-7 h-7 ${
                        active ? 'fill-amber-400 text-amber-400' : 'fill-neutral-100 text-neutral-300'
                      }`}
                    />
                  </button>
                );
              })}
              <span className="text-xs font-medium text-neutral-700 ml-2">
                {STAR_WORDS[(hoverRating || rating) - 1]}
              </span>
            </div>
          </div>

          {/* Perfume Longevity & Sillage Pickers */}
          {showScentMeters && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200/80 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-black flex items-center space-x-1.5 uppercase tracking-wider text-[11px]">
                    <Clock className="w-3.5 h-3.5 text-[#9E7884]" />
                    <span>Longevity</span>
                  </span>
                  <span className="text-[11px] font-medium text-neutral-600">
                    {LONGEVITY_LABELS[longevityRating - 1]}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setLongevityRating(val)}
                      className={`py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                        longevityRating === val
                          ? 'bg-black text-white border-black'
                          : 'bg-white text-neutral-700 border-neutral-200 hover:border-black'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200/80 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-black flex items-center space-x-1.5 uppercase tracking-wider text-[11px]">
                    <Wind className="w-3.5 h-3.5 text-[#9E7884]" />
                    <span>Projection / Sillage</span>
                  </span>
                  <span className="text-[11px] font-medium text-neutral-600">
                    {SILLAGE_LABELS[sillageRating - 1]}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSillageRating(val)}
                      className={`py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                        sillageRating === val
                          ? 'bg-black text-white border-black'
                          : 'bg-white text-neutral-700 border-neutral-200 hover:border-black'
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
                placeholder="e.g. Kruthika"
                className="w-full rounded-lg bg-white border border-neutral-300 focus:border-black px-3 py-2.5 text-xs text-black focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                Email (For Verified Badge)
              </label>
              <input
                type="email"
                value={reviewerEmail}
                onChange={(e) => setReviewerEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg bg-white border border-neutral-300 focus:border-black px-3 py-2.5 text-xs text-black focus:outline-none"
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
                className="w-full rounded-lg bg-white border border-neutral-300 focus:border-black px-3 py-2.5 text-xs font-mono text-black focus:outline-none uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
              Review Headline (Optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Compliment magnet and lasts all day!"
              className="w-full rounded-lg bg-white border border-neutral-300 focus:border-black px-3 py-2.5 text-xs text-black focus:outline-none"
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
              className="w-full rounded-lg bg-white border border-neutral-300 focus:border-black px-3 py-2.5 text-xs text-black focus:outline-none leading-relaxed"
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
                  <label className="cursor-pointer rounded-full px-3.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-xs text-black font-medium inline-flex items-center space-x-1.5 transition-colors">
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
                    <div key={idx} className="relative w-16 h-16 rounded-xl border border-neutral-200 overflow-hidden bg-white">
                      <img src={url} alt="Review upload" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotos((p) => p.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 w-5 h-5 bg-black text-white rounded-full flex items-center justify-center"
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
              className="px-5 py-2.5 rounded-full border border-neutral-300 bg-white text-neutral-700 text-xs uppercase tracking-wider font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingPhoto}
              className="px-6 py-2.5 rounded-full bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.2em] font-semibold disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Post Review'}
            </button>
          </div>
        </form>
      )}

      {/* Customer Photo Strip */}
      {allGalleryPhotos.length > 0 && (
        <div className="space-y-2.5">
          <span className="text-xs uppercase tracking-wider font-semibold text-neutral-700 block">
            Customer Photos ({allGalleryPhotos.length})
          </span>
          <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
            {allGalleryPhotos.map((url, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setLightboxImage(url)}
                className="w-20 h-20 rounded-xl flex-shrink-0 border border-neutral-200 hover:border-black overflow-hidden bg-neutral-100 transition-colors"
              >
                <img src={url} alt={`Customer photo ${idx + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Sort Controls */}
      {reviews.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All (${reviews.length})` },
              { id: 'verified', label: 'Verified Buyers' },
              { id: 'photos', label: 'With Photos' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id as any)}
                className={`px-3.5 py-1.5 rounded-full text-xs border transition-colors ${
                  filterMode === f.id
                    ? 'bg-black text-white border-black font-semibold'
                    : 'bg-white text-neutral-700 border-neutral-200 hover:border-black'
                }`}
              >
                {f.label}
              </button>
            ))}
            {starFilter !== null && (
              <button
                type="button"
                onClick={() => setStarFilter(null)}
                className="px-3.5 py-1.5 rounded-full text-xs bg-[#EFE7EA] text-[#4E3840] font-semibold inline-flex items-center gap-1"
              >
                <span>{starFilter} ★ Only</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="rounded-full bg-white border border-neutral-200 text-xs text-black px-4 py-1.5 focus:outline-none focus:border-black"
          >
            <option value="newest">Most Recent</option>
            <option value="highest">Highest Rated</option>
            <option value="helpful">Most Helpful</option>
          </select>
        </div>
      )}

      {/* Rounded Review Cards (Matching Reference Screenshot) */}
      {loading ? (
        <div className="py-10 text-center text-xs text-neutral-500">Loading reviews...</div>
      ) : displayedReviews.length === 0 ? (
        <div className="py-10 text-center rounded-2xl bg-neutral-50/70 border border-neutral-200/70 p-6 space-y-2">
          <Sparkles className="w-6 h-6 text-[#9E7884] mx-auto" />
          <p className="font-serif text-lg text-black">
            {reviews.length === 0 ? 'No written reviews yet' : 'No reviews match this filter'}
          </p>
          <p className="text-xs text-neutral-500">
            {reviews.length === 0
              ? 'Be the first to share your thoughts on this fragrance above.'
              : 'Clear your filters to view all customer reviews.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {displayedReviews.map((review) => {
            const hasVoted = votedIds[review.id] || hasVotedHelpful(review.id);
            const initial = (review.reviewer_name || 'A').trim().charAt(0).toUpperCase() || 'A';
            return (
              <article
                key={review.id}
                className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_2px_14px_rgba(0,0,0,0.04)] p-5 sm:p-6 space-y-3"
              >
                {/* Avatar + Name + Verified Buyer subtitle */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div
                      className="w-10 h-10 rounded-full bg-[#EFE7EA] text-[#5C444D] font-medium text-sm flex items-center justify-center shrink-0 uppercase"
                      aria-hidden="true"
                    >
                      {initial}
                    </div>
                    <div>
                      <div className="text-sm sm:text-base font-semibold text-neutral-900 leading-snug">
                        {review.reviewer_name}
                      </div>
                      <div className="text-xs text-neutral-500 flex items-center gap-1 mt-0.5">
                        {review.is_verified_buyer ? (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Verified Buyer</span>
                          </>
                        ) : (
                          <span>Customer Review</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="text-[11px] text-neutral-400 whitespace-nowrap pt-0.5">
                    {new Date(review.created_at).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                {/* Golden Amber Star Row */}
                <div>
                  <StarRatingDisplay rating={review.rating} size="sm" />
                </div>

                {/* Review Headline & Body Copy */}
                {review.title && (
                  <h4 className="text-sm font-semibold text-black">{review.title}</h4>
                )}
                <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
                  {review.comment}
                </p>

                {/* Scent performance pills on individual review */}
                {(review.longevity_rating || review.sillage_rating) && (
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {review.longevity_rating && (
                      <span className="text-[11px] bg-neutral-100 text-neutral-700 px-2.5 py-1 rounded-full">
                        Longevity: {LONGEVITY_LABELS[review.longevity_rating - 1]}
                      </span>
                    )}
                    {review.sillage_rating && (
                      <span className="text-[11px] bg-neutral-100 text-neutral-700 px-2.5 py-1 rounded-full">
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
                        className="w-16 h-16 rounded-xl border border-neutral-200 hover:border-black overflow-hidden bg-neutral-100"
                      >
                        <img src={url} alt="Client review" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Official Store Owner Reply */}
                {review.admin_reply && (
                  <div className="mt-2 rounded-xl border-l-2 border-[#9E7884] bg-neutral-50 p-3.5 space-y-1 text-xs">
                    <span className="font-semibold text-black flex items-center space-x-1.5 text-[11px] uppercase tracking-wider">
                      <MessageSquare className="w-3 h-3 text-[#9E7884]" />
                      <span>Response from {settings.brand_name || 'Aleez Perfumes'}</span>
                    </span>
                    <p className="text-neutral-700 leading-relaxed">{review.admin_reply}</p>
                  </div>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    disabled={hasVoted}
                    onClick={() => handleHelpful(review)}
                    className={`inline-flex items-center space-x-1.5 text-[11px] px-3 py-1 rounded-full border transition-colors ${
                      hasVoted
                        ? 'bg-neutral-100 border-neutral-300 text-black font-semibold'
                        : 'bg-white border-neutral-200 text-neutral-500 hover:border-black hover:text-black'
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
            className="absolute top-6 right-6 p-2 rounded-full bg-white text-black"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Customer photo preview"
            className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </section>
  );
};
