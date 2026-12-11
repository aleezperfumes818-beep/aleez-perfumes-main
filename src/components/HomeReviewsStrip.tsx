import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Sparkles, ArrowRight, Quote } from 'lucide-react';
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
            <Sparkles className="w-3.5 h-3.5 text-black" />
            Verified Client Impressions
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
        {reviews.map((review) => (
          <article
            key={review.id}
            className="bg-white border border-neutral-200 p-6 flex flex-col justify-between space-y-5 hover:border-black transition-colors duration-300"
          >
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <StarRatingDisplay rating={review.rating} size="sm" />
                {review.is_verified_buyer && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold uppercase tracking-wider">
                    <ShieldCheck className="w-3 h-3" />
                    Verified
                  </span>
                )}
              </div>

              {review.title && (
                <h3 className="font-serif text-base text-black font-medium leading-snug line-clamp-1">
                  “{review.title}”
                </h3>
              )}

              <div className="relative">
                <Quote className="w-4 h-4 text-neutral-200 mb-1" />
                <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed line-clamp-4 font-light">
                  {review.comment}
                </p>
              </div>

              {review.photos && review.photos.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  {review.photos.slice(0, 2).map((photoUrl, idx) => (
                    <img
                      key={`${review.id}-img-${idx}`}
                      src={photoUrl}
                      alt={`${review.reviewer_name} photo`}
                      className="w-12 h-12 object-cover border border-neutral-200"
                      loading="lazy"
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-neutral-100 flex items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold text-black">{review.reviewer_name}</p>
                {review.product_slug ? (
                  <Link
                    to={`/product/${review.product_slug}`}
                    className="text-[11px] text-neutral-500 hover:text-black underline-offset-2 hover:underline line-clamp-1"
                  >
                    {review.product_name || 'View Fragrance'}
                  </Link>
                ) : (
                  <span className="text-[11px] text-neutral-500 line-clamp-1">
                    {review.product_name}
                  </span>
                )}
              </div>
              {review.longevity_rating && (
                <span className="text-[10px] uppercase tracking-wider text-neutral-500 bg-neutral-50 border border-neutral-200 px-2 py-1 flex-shrink-0">
                  {review.longevity_rating}/5 Longevity
                </span>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
