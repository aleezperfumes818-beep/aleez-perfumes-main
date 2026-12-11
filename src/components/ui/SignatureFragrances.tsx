import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, Check, X, Star } from 'lucide-react';
import { Product } from '../../types';
import { useSettings } from '../../context/SettingsContext';
import { useCart } from '../../context/CartContext';
import { onImageErrorFallback } from '../../lib/media';

export interface SignatureHotspot {
  id: string;
  product_id: string;
  x: number;
  y: number;
}

export interface SignatureFragrancesConfig {
  enabled: boolean;
  eyebrow: string;
  title: string;
  subtitle?: string;
  layout_mode: 'both' | 'carousel_only' | 'lookbook_only';
  cta_text: string;
  cta_link: string;
  banner_image_url: string;
  hotspots: SignatureHotspot[];
  carousel_product_ids?: string[];
}

interface SignatureFragrancesProps {
  config: SignatureFragrancesConfig;
  products: Product[];
}

interface SignatureProductCardProps {
  product: Product;
  onQuickAdd: (e: React.MouseEvent, product: Product) => void;
  isAdded: boolean;
  className?: string;
}

const SignatureProductCard: React.FC<SignatureProductCardProps> = ({
  product,
  onQuickAdd,
  isAdded,
  className = '',
}) => {
  const { settings, formatPrice } = useSettings();

  const primaryImage =
    product.images?.[0]?.image_url ||
    'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80';
  const secondaryImage = product.images?.[1]?.image_url;
  const hasSecondary = Boolean(secondaryImage && secondaryImage !== primaryImage);

  const regularPrice = product.price_50ml ?? product.price;
  const salePrice =
    product.sale_price_50ml !== undefined ? product.sale_price_50ml : product.sale_price;
  const effectivePrice =
    salePrice !== null && salePrice !== undefined && salePrice < regularPrice
      ? salePrice
      : regularPrice;
  const hasDiscount =
    salePrice !== null && salePrice !== undefined && salePrice < regularPrice;

  return (
    <article className={`group/card flex flex-col items-center ${className}`}>
      {/* Sharp 4:5 Studio Image Figure */}
      <div className="relative w-full aspect-[4/5] bg-[#EFE7DF]/60 overflow-hidden">
        <Link
          to={`/product/${product.slug}`}
          className="block w-full h-full relative focus:outline-none"
          aria-label={product.name}
        >
          <img
            src={primaryImage}
            alt={product.name}
            loading="lazy"
            decoding="async"
            onError={onImageErrorFallback}
            className={`w-full h-full object-cover object-center transition-opacity duration-200 ease-in-out ${
              hasSecondary ? 'group-hover/card:opacity-0' : 'group-hover/card:scale-[1.03] transition-transform duration-500'
            }`}
          />
          {hasSecondary && (
            <img
              src={secondaryImage}
              alt={`${product.name} alternate view`}
              loading="lazy"
              decoding="async"
              onError={onImageErrorFallback}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-0 group-hover/card:opacity-100 transition-opacity duration-200 ease-in-out"
            />
          )}
        </Link>

        {/* Bottom-Right Quick Add (+) Square Button */}
        <button
          type="button"
          onClick={(e) => onQuickAdd(e, product)}
          disabled={product.stock_quantity <= 0}
          aria-label={`Quick add ${product.name} to bag`}
          title={product.stock_quantity <= 0 ? 'Out of Stock' : 'Quick Add to Bag'}
          className="group/btn absolute bottom-2 right-2 w-8 h-8 bg-white hover:bg-neutral-50 text-black flex items-center justify-center rounded-none shadow-sm transition-all duration-200 ease-in-out md:opacity-0 md:translate-y-[5px] md:group-hover/card:opacity-100 md:group-hover/card:translate-y-0 md:focus-visible:opacity-100 md:focus-visible:translate-y-0 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isAdded ? (
            <Check className="w-3.5 h-3.5 text-emerald-700" strokeWidth={2.2} />
          ) : (
            <Plus
              className="w-3.5 h-3.5 text-black transition-transform duration-200 ease-in-out group-hover/btn:rotate-90"
              strokeWidth={1.75}
            />
          )}
        </button>
      </div>

      {/* Centered Title & Price Info */}
      <div className="pt-5 text-center space-y-2 px-1">
        <Link
          to={`/product/${product.slug}`}
          className="block text-[11px] sm:text-xs uppercase tracking-[0.18em] text-black hover:text-neutral-600 transition-colors font-normal leading-relaxed"
        >
          {product.name}
        </Link>
        <div className="flex items-center justify-center space-x-2 text-[11px] sm:text-xs uppercase tracking-[0.18em] font-normal">
          <span className="text-neutral-600">{formatPrice(effectivePrice)}</span>
          {hasDiscount && (
            <span className="text-neutral-400 line-through text-[10px]">
              {formatPrice(regularPrice)}
            </span>
          )}
        </div>
        {settings.reviews_enabled !== false && (product.rating || 0) > 0 && (
          <div className="flex items-center justify-center gap-1 text-[10px] tracking-[0.14em] text-neutral-600">
            <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
            <span className="font-medium text-black">{Number(product.rating).toFixed(1)}</span>
            {(product.review_count || 0) > 0 && (
              <span className="text-neutral-400">({product.review_count})</span>
            )}
          </div>
        )}
      </div>
    </article>
  );
};

export const SignatureFragrances: React.FC<SignatureFragrancesProps> = ({
  config,
  products,
}) => {
  const { addToCart, setIsCartOpen } = useCart();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const [activeHotspotIdx, setActiveHotspotIdx] = useState<number>(0);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState<boolean>(false);

  if (!config || config.enabled === false || products.length === 0) {
    return null;
  }

  // Resolve curated carousel products cleanly
  const explicitCarouselProducts = (config.carousel_product_ids || [])
    .map((id) => products.find((p) => p.id === id))
    .filter(Boolean) as Product[];

  const carouselProducts =
    explicitCarouselProducts.length > 0
      ? explicitCarouselProducts
      : products.filter((p) => p.is_featured).length >= 3
      ? products.filter((p) => p.is_featured).slice(0, 8)
      : products.slice(0, 4);

  // Resolve hotspots paired with real active products
  const resolvedHotspots = (config.hotspots || [])
    .map((hs) => {
      const matchedProduct =
        products.find((p) => p.id === hs.product_id) ||
        carouselProducts[0] ||
        products[0];
      return matchedProduct ? { ...hs, product: matchedProduct } : null;
    })
    .filter(Boolean) as Array<SignatureHotspot & { product: Product }>;

  const safeHotspotIndex =
    resolvedHotspots.length > 0 ? Math.min(activeHotspotIdx, resolvedHotspots.length - 1) : 0;
  const activeHotspot = resolvedHotspots[safeHotspotIndex];

  const handleQuickAdd = (e: React.MouseEvent, product: Product) => {
    e.preventDefault();
    e.stopPropagation();
    const res = addToCart(product, 1);
    if (res.success) {
      setAddedProductId(product.id);
      setIsCartOpen(true);
      setTimeout(() => setAddedProductId(null), 1800);
    }
  };

  const scrollCarousel = (direction: 'prev' | 'next') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.72));
    el.scrollBy({
      left: direction === 'next' ? step : -step,
      behavior: 'smooth',
    });
  };

  const showCarousel = config.layout_mode !== 'lookbook_only' && carouselProducts.length > 0;
  const showLookbook = config.layout_mode !== 'carousel_only' && resolvedHotspots.length > 0;

  return (
    <div className="space-y-0">
      {/* ===================================================================== */}
      {/* PART 1: SIGNATURE FRAGRANCES 4-CARD SHOWCASE / CAROUSEL               */}
      {/* ===================================================================== */}
      {showCarousel && (
        <section className="py-10 sm:py-16 bg-white">
          <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 space-y-9 sm:space-y-12">
            {/* Centered Eyebrow & Title */}
            <div className="text-center space-y-3 sm:space-y-4">
              {config.eyebrow && (
                <p className="text-[11px] sm:text-xs uppercase tracking-[0.22em] text-neutral-700 font-normal">
                  {config.eyebrow}
                </p>
              )}
              <h2 className="text-xl sm:text-2xl lg:text-[28px] uppercase tracking-[0.2em] text-black font-normal">
                {config.title || 'Signature Fragrances'}
              </h2>
              {config.subtitle && (
                <p className="text-xs sm:text-sm text-neutral-500 font-light max-w-xl mx-auto">
                  {config.subtitle}
                </p>
              )}
            </div>

            {/* Carousel Stage with Floating Circular Prev/Next Buttons */}
            <div className="relative group/carousel">
              {/* Left Circular Arrow */}
              {carouselProducts.length > 1 && (
                <button
                  type="button"
                  onClick={() => scrollCarousel('prev')}
                  aria-label="Scroll signature fragrances left"
                  className={`hidden sm:flex items-center justify-center w-11 h-11 rounded-full bg-white text-black shadow-[0_2px_10px_rgba(0,0,0,0.14)] border border-neutral-100 absolute left-3 lg:left-6 top-[calc(50%-28px)] -translate-y-1/2 z-10 transition-all duration-200 hover:scale-105 ${
                    carouselProducts.length <= 4
                      ? 'lg:hidden opacity-100'
                      : 'opacity-0 -translate-y-[calc(50%+6px)] group-hover/carousel:opacity-100 group-hover/carousel:-translate-y-1/2'
                  }`}
                >
                  <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
                </button>
              )}

              {/* Scrollable Grid (4 columns clean on desktop when <=4, horizontal snap carousel on mobile or >4 items) */}
              <div
                ref={scrollContainerRef}
                className={`flex gap-5 sm:gap-6 lg:gap-10 xl:gap-12 overflow-x-auto snap-x snap-mandatory scrollbar-none -mx-5 px-5 sm:mx-0 sm:px-0 ${
                  carouselProducts.length <= 4
                    ? 'lg:grid lg:grid-cols-4 lg:overflow-visible'
                    : ''
                }`}
              >
                {carouselProducts.map((product) => (
                  <div
                    key={product.id}
                    className={`flex-shrink-0 snap-start ${
                      carouselProducts.length <= 4
                        ? 'w-[64vw] max-w-[285px] sm:w-[31%] md:w-[30%] lg:w-auto lg:max-w-none'
                        : 'w-[64vw] max-w-[285px] sm:w-[31%] lg:w-[calc(25%-36px)]'
                    }`}
                  >
                    <SignatureProductCard
                      product={product}
                      onQuickAdd={handleQuickAdd}
                      isAdded={addedProductId === product.id}
                    />
                  </div>
                ))}
              </div>

              {/* Right Circular Arrow */}
              {carouselProducts.length > 1 && (
                <button
                  type="button"
                  onClick={() => scrollCarousel('next')}
                  aria-label="Scroll signature fragrances right"
                  className={`flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white text-black shadow-[0_2px_10px_rgba(0,0,0,0.14)] border border-neutral-100 absolute right-2 sm:right-3 lg:right-6 top-[calc(50%-28px)] -translate-y-1/2 z-10 transition-all duration-200 hover:scale-105 ${
                    carouselProducts.length <= 4
                      ? 'lg:hidden opacity-95'
                      : 'sm:opacity-0 sm:-translate-y-[calc(50%+6px)] sm:group-hover/carousel:opacity-100 sm:group-hover/carousel:-translate-y-1/2 opacity-95'
                  }`}
                >
                  <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
              )}
            </div>

            {/* Centered Sharp Rectangular VIEW ALL Button */}
            {config.cta_text && (
              <div className="flex justify-center pt-1">
                <Link
                  to={config.cta_link || '/shop'}
                  className="inline-flex items-center justify-center px-8 py-3 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.2em] font-normal rounded-none transition-colors duration-200"
                >
                  {config.cta_text}
                </Link>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* PART 2: INTERACTIVE "SHOP THE LOOK" HOTSPOT SHOWCASE                  */}
      {/* ===================================================================== */}
      {showLookbook && activeHotspot && (
        <section className="py-12 sm:py-16 bg-white border-t border-neutral-200">
          <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-12 space-y-10 sm:space-y-12">
            {/* Centered Eyebrow & Title */}
            <div className="text-center space-y-3 sm:space-y-4">
              {config.eyebrow && (
                <p className="text-[11px] sm:text-xs uppercase tracking-[0.22em] text-neutral-700 font-normal">
                  {config.eyebrow}
                </p>
              )}
              <h2 className="text-xl sm:text-2xl lg:text-[28px] uppercase tracking-[0.2em] text-black font-normal">
                {config.title || 'Signature Fragrances'}
              </h2>
            </div>

            {/* Split Layout: Left Group Photo with Hotspot Pins | Right Active Product Card */}
            <div className="max-w-[980px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,550px)_minmax(0,1fr)] gap-8 lg:gap-12 items-center">
              {/* Left: Group Collection Banner + Interactive Pulsing Hotspots */}
              <div className="relative w-full overflow-hidden bg-[#EFE7DF]/60">
                <img
                  src={config.banner_image_url || '/images/signature-collection.jpg'}
                  alt={`${config.title || 'Signature Fragrances'} collection`}
                  className="w-full h-auto block object-cover"
                  loading="lazy"
                  decoding="async"
                  onError={onImageErrorFallback}
                />

                {resolvedHotspots.map((hs, idx) => {
                  const isActive = idx === safeHotspotIndex;
                  return (
                    <button
                      key={hs.id || idx}
                      type="button"
                      onClick={() => {
                        setActiveHotspotIdx(idx);
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                          setIsMobileDrawerOpen(true);
                        }
                      }}
                      aria-label={`Select ${hs.product.name}`}
                      aria-current={isActive ? 'true' : 'false'}
                      style={{ top: `${hs.y}%`, left: `${hs.x}%` }}
                      className="group/dot absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center focus:outline-none z-10"
                    >
                      {/* Soft pulsing outer halo */}
                      <span
                        className={`absolute w-7 h-7 rounded-full bg-white/40 transition-transform duration-300 ${
                          isActive ? 'animate-ping opacity-75' : 'group-hover/dot:scale-125'
                        }`}
                      />
                      {/* Crisp white center dot */}
                      <span
                        className={`relative w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.35)] transition-transform duration-200 ${
                          isActive
                            ? 'scale-125 ring-2 ring-black/25'
                            : 'opacity-90 group-hover/dot:scale-125 group-hover/dot:opacity-100'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Desktop Right Column: Active Focused Product Card + VIEW PRODUCT + Pagination Dots */}
              <div className="hidden lg:flex flex-col items-center space-y-6">
                <SignatureProductCard
                  key={activeHotspot.product.id}
                  product={activeHotspot.product}
                  onQuickAdd={handleQuickAdd}
                  isAdded={addedProductId === activeHotspot.product.id}
                  className="w-full max-w-[270px] animate-fade-in"
                />

                <Link
                  to={`/product/${activeHotspot.product.slug}`}
                  className="inline-flex items-center justify-center px-7 py-3 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.2em] font-normal rounded-none transition-colors duration-200"
                >
                  View Product
                </Link>

                {/* Pagination Dots */}
                {resolvedHotspots.length > 1 && (
                  <div className="flex items-center justify-center space-x-2.5 pt-1">
                    {resolvedHotspots.map((hs, idx) => {
                      const isActive = idx === safeHotspotIndex;
                      return (
                        <button
                          key={hs.id || idx}
                          type="button"
                          onClick={() => setActiveHotspotIdx(idx)}
                          aria-label={`View ${hs.product.name}`}
                          className={`w-1.5 h-1.5 rounded-full transition-all duration-200 ${
                            isActive ? 'bg-black scale-125' : 'bg-black/30 hover:bg-black/60'
                          }`}
                        />
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Mobile View Products Button (Opens Bottom Drawer) */}
              <div className="lg:hidden">
                <button
                  type="button"
                  onClick={() => setIsMobileDrawerOpen(true)}
                  className="w-full py-3.5 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.2em] font-normal rounded-none transition-colors"
                >
                  View Products ({resolvedHotspots.length})
                </button>
              </div>
            </div>
          </div>

          {/* Mobile Bottom Drawer Modal for "Shop the Look" */}
          {isMobileDrawerOpen && (
            <div
              className="fixed inset-0 z-[80] bg-black/50 backdrop-blur-xs flex items-end lg:hidden animate-fade-in"
              onClick={() => setIsMobileDrawerOpen(false)}
            >
              <div
                className="bg-white w-full max-h-[82vh] rounded-none border-t border-neutral-200 p-5 space-y-5 overflow-y-auto shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                  <span className="text-xs uppercase tracking-[0.22em] text-black font-normal">
                    {config.title || 'Signature Fragrances'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsMobileDrawerOpen(false)}
                    aria-label="Close drawer"
                    className="p-1 text-neutral-500 hover:text-black"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex gap-4 overflow-x-auto snap-x snap-mandatory pb-2 scrollbar-none">
                  {resolvedHotspots.map((hs, idx) => (
                    <div
                      key={hs.id || idx}
                      className={`flex-shrink-0 w-[68vw] max-w-[250px] snap-center space-y-3 ${
                        idx === safeHotspotIndex ? 'ring-1 ring-black/15 p-2 bg-neutral-50/40' : ''
                      }`}
                    >
                      <SignatureProductCard
                        product={hs.product}
                        onQuickAdd={handleQuickAdd}
                        isAdded={addedProductId === hs.product.id}
                      />
                      <Link
                        to={`/product/${hs.product.slug}`}
                        onClick={() => setIsMobileDrawerOpen(false)}
                        className="block w-full text-center py-2.5 bg-black text-white text-[11px] uppercase tracking-[0.2em] rounded-none"
                      >
                        View Product
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
