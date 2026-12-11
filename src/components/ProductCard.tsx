import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Eye, Check, Star } from 'lucide-react';
import { Product } from '../types';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useSettings } from '../context/SettingsContext';
import { onImageErrorFallback } from '../lib/media';

interface ProductCardProps {
  product: Product;
  onQuickView?: (product: Product) => void;
}

export const inspiredByMap: Record<string, string> = {
  'Royal Amber Royale': 'Inspired by Baccarat Rouge 540',
  'Velvet Oud Noir': 'Inspired by Tom Ford Ombré Leather',
  'Santal Imperial': 'Inspired by Le Labo Santal 33',
  'Elysian Rose Attar': 'Inspired by MFK Oud Satin Mood',
  'Midnight Saffron': 'Inspired by Byredo Black Saffron',
  'Aqua Celestia': 'Inspired by Acqua Di Gio Profondo',
};

export const ProductCard: React.FC<ProductCardProps> = ({ product, onQuickView }) => {
  const { addToCart } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const { settings, formatPrice } = useSettings();
  const [isAdding, setIsAdding] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const isWished = isInWishlist(product.id);
  const isOutOfStock = product.stock_quantity <= 0;

  const primaryImage =
    product.images && product.images.length > 0
      ? product.images[0].image_url
      : 'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=600&q=80';

  const secondaryImage =
    product.images && product.images.length > 1
      ? product.images[1].image_url
      : primaryImage;

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isOutOfStock) return;

    setIsAdding(true);
    const effectivePrice = product.sale_price_50ml ?? product.price_50ml ?? product.sale_price ?? product.price;
    const result = addToCart(product, 1, '50ml', effectivePrice);
    if (result.success) {
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 1800);
    }
    setIsAdding(false);
  };

  const handleToggleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product);
  };

  const handleQuickView = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onQuickView) onQuickView(product);
  };

  const discountPercent =
    product.sale_price && product.price > product.sale_price
      ? Math.round(((product.price - product.sale_price) / product.price) * 100)
      : null;

  return (
    <div className="group relative bg-white border border-neutral-200 hover:border-black rounded-sm overflow-hidden transition-all duration-300 flex flex-col h-full shadow-card hover:shadow-luxury">
      {/* Product Image & Badges Container */}
      <Link to={`/product/${product.slug}`} className="relative aspect-[4/5] overflow-hidden bg-[#FAFAFA] block">
        {/* Primary & Hover Images */}
        <img
          src={primaryImage}
          alt={`Luxury bottle of ${product.name} fragrance`}
          decoding="async"
          onError={onImageErrorFallback}
          className={`w-full h-full object-cover transition-all duration-700 ease-out group-hover:scale-105 ${
            secondaryImage !== primaryImage ? 'group-hover:opacity-0' : ''
          }`}
          loading="lazy"
        />

        {secondaryImage !== primaryImage && (
          <img
            src={secondaryImage}
            alt={`Alternative flacon presentation of ${product.name}`}
            decoding="async"
            onError={onImageErrorFallback}
            className="absolute inset-0 w-full h-full object-cover transition-all duration-700 ease-out opacity-0 group-hover:opacity-100 group-hover:scale-105"
            loading="lazy"
          />
        )}

        {/* Badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1.5 z-10">
          {product.is_bestseller && (
            <span className="bg-black text-white text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-sm shadow-sm">
              Bestseller
            </span>
          )}
          {product.is_new_arrival && (
            <span className="bg-white/95 backdrop-blur-sm text-black border border-neutral-300 text-[9px] font-medium uppercase tracking-wider px-2 py-0.5 rounded-sm shadow-sm">
              New
            </span>
          )}
          {discountPercent && (
            <span className="bg-black text-white text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-sm shadow-sm">
              -{discountPercent}%
            </span>
          )}
          {isOutOfStock && (
            <span className="bg-neutral-800 text-white text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-sm shadow-sm">
              Sold Out
            </span>
          )}
        </div>

        {/* Top Right Wishlist Button */}
        <button
          onClick={handleToggleWishlist}
          className={`absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-sm flex items-center justify-center transition-all duration-200 border ${
            isWished
              ? 'bg-black text-white border-black shadow-sm'
              : 'bg-white/90 text-neutral-700 border-neutral-200 hover:text-black hover:border-black shadow-sm'
          }`}
          aria-label={isWished ? 'Remove from wishlist' : 'Add to wishlist'}
        >
          <Heart className={`w-4 h-4 ${isWished ? 'fill-white' : ''}`} />
        </button>

        {/* Quick View Button */}
        {onQuickView && (
          <button
            onClick={handleQuickView}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-3.5 py-1.5 rounded-sm bg-white/95 backdrop-blur-sm border border-neutral-300 text-black hover:bg-black hover:text-white text-[11px] uppercase tracking-wider font-light opacity-0 group-hover:opacity-100 transition-all duration-300 hidden sm:flex items-center space-x-1.5 shadow-md"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Quick View</span>
          </button>
        )}
      </Link>

      {/* Product Content Details */}
      <div className="p-3 sm:p-4 flex flex-col flex-1 justify-between bg-white">
        <div>
          {/* Category & Volume */}
          <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-neutral-500 uppercase tracking-wider sm:tracking-widest mb-1 font-medium gap-1">
            <span className="truncate">{product.category_name || 'Haute Parfumerie'}</span>
            <span className="shrink-0 font-mono text-[10px]">
              {product.size_options && product.size_options.length === 1
                ? product.size_options[0].size.toUpperCase()
                : product.size_options && product.size_options.length > 1
                ? product.size_options.map((o) => o.size.toUpperCase()).join(' • ')
                : product.volume_label || (product.volume_ml && product.volume_ml !== 50 ? `${product.volume_ml}ml` : '50ml • 100ml')}
            </span>
          </div>

          {/* Inspired By Formulation Tag */}
          {(product.inspired_by || inspiredByMap[product.name]) && (
            <div className="mb-1.5">
              <span className="inline-block text-[10px] uppercase tracking-wider text-black bg-neutral-100 border border-neutral-200 px-2 py-0.5 rounded-sm font-medium">
                {product.inspired_by
                  ? product.inspired_by.toLowerCase().startsWith('inspired by')
                    ? product.inspired_by
                    : `Inspired by ${product.inspired_by}`
                  : inspiredByMap[product.name]}
              </span>
            </div>
          )}

          {/* Title */}
          <Link to={`/product/${product.slug}`} className="focus:outline-none focus:underline">
            <h3 className="font-serif text-base sm:text-lg text-black group-hover:text-neutral-600 transition-colors duration-200 leading-snug line-clamp-1 font-medium">
              {product.name}
            </h3>
          </Link>

          {settings.reviews_enabled !== false && (product.rating || 0) > 0 && (
            <div className="flex items-center gap-1 pt-0.5 text-[11px] text-neutral-700">
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              <span className="font-medium text-black">{Number(product.rating).toFixed(1)}</span>
              <span className="text-neutral-400">({product.review_count || 0})</span>
            </div>
          )}

          {/* Fragrance Notes hint if available */}
          {product.top_notes && (
            <p className="text-[11px] text-neutral-500 mt-1 line-clamp-1 font-light italic">
              {product.top_notes}
            </p>
          )}
        </div>

        {/* Price & Add to Bag Row */}
        <div className="pt-2.5 sm:pt-3 mt-2 sm:mt-3 border-t border-neutral-200 flex items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="font-mono text-sm sm:text-base font-semibold text-black whitespace-nowrap">
              {formatPrice(product.sale_price !== null && product.sale_price !== undefined ? product.sale_price : product.price)}
            </span>
            {product.sale_price && (
              <span className="font-mono text-[11px] sm:text-xs text-neutral-400 line-through whitespace-nowrap">
                {formatPrice(product.price)}
              </span>
            )}
          </div>

          <button
            onClick={handleAddToCart}
            disabled={isOutOfStock || isAdding}
            className={`shrink-0 rounded-sm text-xs font-semibold uppercase tracking-wider transition-all duration-200 flex items-center justify-center ${
              isOutOfStock
                ? 'bg-neutral-100 text-neutral-400 cursor-not-allowed border border-neutral-200 px-2 py-1.5'
                : justAdded
                ? 'bg-black text-white shadow-sm w-8 h-8 sm:w-auto sm:px-3 sm:py-1.5 sm:space-x-1.5'
                : 'bg-black text-white hover:bg-neutral-800 shadow-sm w-8 h-8 sm:w-auto sm:px-3 sm:py-1.5 sm:space-x-1.5 active:scale-95'
            }`}
            aria-label={`Add ${product.name} to bag`}
          >
            {justAdded ? (
              <>
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Added</span>
              </>
            ) : isOutOfStock ? (
              <span className="text-[10px] sm:text-xs">Sold Out</span>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Add</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
