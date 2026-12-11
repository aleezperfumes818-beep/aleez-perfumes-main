import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Sparkles, ArrowRight } from 'lucide-react';
import { ProductReview } from '../types';
import { reviewService } from '../lib/reviewService';
import { useSettings } from '../context/SettingsContext';
import { StarRatingDisplay } from './ProductReviewsSection';

export const HomeReviewsStrip: React.FC = () => {
  const { settings } = useSettings();
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  const isEnabled =
    settings.reviews_enabled !== false &&
    settings.reviews_show_homepage_strip !== false;

  useEffect(() => {
    if (!isEnabled) return;
    let cancelled = false;

    const load = async () => {
      try {
        const list = await reviewService.getFeaturedHomeReviews();
        if (!cancelled) {
          setReviews(list.slice(0, 4));
        }
      } catch {
        if (!cancelled) setReviews([]);
      } finally {
        if (!cancelled) setIsLoaded(true);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [isEnabled]);

  if (!isEnabled || !isLoaded || reviews.length === 0) {
    return null;
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 pb-6">
        <div className="space-y-1.5">
          <p className="text-[11px] uppercase tracking-[0.25em] text-neutral-500 font-semibold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#9E7884]" />
            Ratings &amp; Reviews
          </p>
          <h2 className="font-serif text-2xl sm:text-3xl text-black tracking-tight">
            Adored by Fragrance Collectors
          </h2>
        </div>
        <Link
          to="/collections"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-black hover:text-neutral-600 transition-colors font-medium"
        >
          <span>Explore All Scents</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          reviews.length >= 4 ? 'lg:grid-cols-4' : reviews.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
        } gap-5`}
      >
        {reviews.map((review) => {
          const initial = (review.reviewer_name || 'A').trim().charAt(0).toUpperCase() || 'A';
          return (
            <article
              key={review.id}
              className="bg-white rounded-2xl border border-neutral-200/80 shadow-[0_2px_14px_rgba(0,0,0,0.04)] p-5 sm:p-6 flex flex-col justify-between space-y-4 hover:border-neutral-300 transition-colors duration-300"
            >
              <div className="space-y-3">
                {/* Circular Avatar + Name + Verified Buyer subtitle */}
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-full bg-[#EFE7EA] text-[#5C444D] font-medium text-xs flex items-center justify-center shrink-0 uppercase"
                    aria-hidden="true"
                  >
                    {initial}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 truncate">
                      {review.reviewer_name}
                    </p>
                    <p className="text-[11px] text-neutral-500 flex items-center gap-1">
                      {review.is_verified_buyer ? (
                        <>
                          <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span>Verified Buyer</span>
                        </>
                      ) : (
                        <span>Customer Review</span>
                      )}
                    </p>
                  </div>
                </div>

                <StarRatingDisplay rating={review.rating} size="sm" />

                {review.title && (
                  <h3 className="text-sm font-semibold text-black leading-snug line-clamp-1">
                    {review.title}
                  </h3>
                )}

                <p className="text-xs sm:text-sm text-neutral-700 leading-relaxed line-clamp-4">
                  {review.comment}
                </p>

                {review.photos && review.photos.length > 0 && (
                  <div className="flex items-center gap-2 pt-1">
                    {review.photos.slice(0, 2).map((photoUrl, idx) => (
                      <img
                        key={`${review.id}-img-${idx}`}
                        src={photoUrl}
                        alt={`${review.reviewer_name} photo`}
                        className="w-12 h-12 rounded-lg object-cover border border-neutral-200"
                        loading="lazy"
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2 text-xs">
                {review.product_slug ? (
                  <Link
                    to={`/product/${review.product_slug}#customer-reviews`}
                    className="text-[11px] text-neutral-500 hover:text-black underline-offset-2 hover:underline line-clamp-1"
                  >
                    {review.product_name || 'View Fragrance'}
                  </Link>
                ) : (
                  <span className="text-[11px] text-neutral-500 line-clamp-1">
                    {review.product_name}
                  </span>
                )}
                {review.longevity_rating && (
                  <span className="text-[10px] text-neutral-600 bg-neutral-100 rounded-full px-2 py-0.5 flex-shrink-0">
                    {review.longevity_rating}/5 Longevity
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
