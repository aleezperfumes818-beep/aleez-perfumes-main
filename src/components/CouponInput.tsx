import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Tag, Check, X, Sparkles, ChevronDown, ChevronUp, Lock } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { getPublicCoupons, fetchPublicCoupons } from '../lib/couponService';
import { Coupon } from '../types';

interface CouponInputProps {
  className?: string;
  showOffersList?: boolean;
}

export const CouponInput: React.FC<CouponInputProps> = ({
  className = '',
  showOffersList = true,
}) => {
  const { appliedCoupon, discountAmount, applyCoupon, removeCoupon, subtotal } = useCart();
  const { formatPrice } = useSettings();
  const { user } = useAuth();
  const location = useLocation();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [needsLoginPrompt, setNeedsLoginPrompt] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showOffers, setShowOffers] = useState(false);
  const [applying, setApplying] = useState(false);
  const [publicCoupons, setPublicCoupons] = useState<Coupon[]>(() => getPublicCoupons());

  const loginRedirectUrl = `/login?redirect=${encodeURIComponent(location.pathname || '/cart')}`;

  useEffect(() => {
    if (showOffersList) {
      fetchPublicCoupons().then((list) => {
        if (list.length > 0) setPublicCoupons(list);
      });
    }
  }, [showOffersList]);

  const handleApply = async (couponToApply?: string) => {
    setError(null);
    setSuccessMsg(null);
    setNeedsLoginPrompt(false);

    if (!user) {
      setNeedsLoginPrompt(true);
      setError('Please sign in to your account to apply coupon codes.');
      return;
    }

    const targetCode = couponToApply || code;

    if (!targetCode.trim()) {
      setError('Please enter a coupon code.');
      return;
    }

    setApplying(true);
    try {
      const res = await applyCoupon(targetCode);
      if (res.success) {
        setSuccessMsg(res.message);
        setCode('');
        setShowOffers(false);
      } else {
        if (res.requiresAuth) setNeedsLoginPrompt(true);
        setError(res.message);
      }
    } finally {
      setApplying(false);
    }
  };

  const handleRemove = () => {
    removeCoupon();
    setSuccessMsg(null);
    setError(null);
  };

  if (appliedCoupon) {
    return (
      <div className={`p-3 bg-neutral-50 border border-neutral-300 rounded-sm space-y-1.5 ${className}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 min-w-0">
            <span className="w-5 h-5 rounded-full bg-black text-white flex items-center justify-center shrink-0">
              <Check className="w-3 h-3" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <span className="font-mono text-xs font-bold text-black uppercase tracking-wider block truncate">
                  {appliedCoupon.code}
                </span>
                {appliedCoupon.visibility === 'private' && (
                  <span className="text-[9px] uppercase tracking-wider bg-purple-100 text-purple-800 font-semibold px-1.5 py-0.2 rounded-xs">
                    Store Credit
                  </span>
                )}
              </div>
              <span className="text-[11px] text-neutral-600 block">
                {appliedCoupon.discount_type === 'free_shipping'
                  ? 'Free express courier applied'
                  : appliedCoupon.visibility === 'private'
                  ? `Applied Store Credit: -${formatPrice(discountAmount)}`
                  : `Saved ${formatPrice(discountAmount)} on this order`}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRemove}
            className="text-neutral-400 hover:text-black p-1 transition-colors text-xs flex items-center space-x-1 shrink-0"
            title="Remove coupon"
            aria-label="Remove coupon"
          >
            <span className="text-[11px] uppercase tracking-wider font-medium">Remove</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-2.5 ${className}`}>
      {/* Sign-in requirement banner for guests */}
      {!user && (
        <div className="p-2.5 bg-neutral-50 border border-neutral-200 rounded-sm flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center space-x-1.5 text-neutral-700 min-w-0">
            <Lock className="w-3.5 h-3.5 text-black shrink-0" />
            <span className="leading-snug">Sign in to apply coupon codes</span>
          </div>
          <Link
            to={loginRedirectUrl}
            className="px-2.5 py-1 bg-black hover:bg-neutral-800 text-white text-[10px] font-semibold uppercase tracking-wider rounded-sm shrink-0 transition-colors"
          >
            Sign In
          </Link>
        </div>
      )}

      {/* Input Row */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleApply();
        }}
        className="flex items-center space-x-2"
      >
        <div className="relative flex-1">
          <Tag className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={code}
            disabled={!user}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              if (error) setError(null);
            }}
            placeholder={user ? 'PROMO / COUPON CODE' : 'SIGN IN TO USE COUPON'}
            className="w-full pl-9 pr-3 py-2.5 bg-white disabled:bg-neutral-100 disabled:text-neutral-500 border border-neutral-300 focus:border-black text-xs font-mono tracking-wider uppercase text-black placeholder:text-neutral-400 rounded-sm outline-none transition-colors"
            aria-label="Coupon code"
          />
        </div>
        {user ? (
          <button
            type="button"
            disabled={applying}
            onClick={() => handleApply()}
            className="px-4 py-2.5 bg-black hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors shrink-0"
          >
            {applying ? '...' : 'Apply'}
          </button>
        ) : (
          <Link
            to={loginRedirectUrl}
            className="px-4 py-2.5 bg-black hover:bg-neutral-800 text-white text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors shrink-0 text-center"
          >
            Sign In
          </Link>
        )}
      </form>

      {/* Error / Success Feedback */}
      {error && (
        <div className="text-xs text-red-600 font-light flex items-center justify-between gap-2 animate-fade-in">
          <p className="flex items-center space-x-1">
            <span>&bull;</span>
            <span>{error}</span>
          </p>
          {needsLoginPrompt && (
            <Link to={loginRedirectUrl} className="text-black font-semibold underline shrink-0">
              Sign In
            </Link>
          )}
        </div>
      )}
      {successMsg && (
        <p className="text-xs text-emerald-700 font-light flex items-center space-x-1 animate-fade-in">
          <span>&bull;</span>
          <span>{successMsg}</span>
        </p>
      )}

      {/* Available Offers Collapsible */}
      {showOffersList && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowOffers((v) => !v)}
            className="text-[11px] text-neutral-600 hover:text-black transition-colors flex items-center space-x-1 font-medium tracking-wide"
          >
            <Sparkles className="w-3 h-3 text-neutral-800" />
            <span>Available Luxury Offers</span>
            {showOffers ? <ChevronUp className="w-3 h-3 ml-0.5" /> : <ChevronDown className="w-3 h-3 ml-0.5" />}
          </button>

          {showOffers && (
            <div className="mt-2 space-y-2 border border-neutral-200 bg-neutral-50/70 p-3 rounded-sm animate-fade-in">
              {publicCoupons.map((coupon) => {
                const isEligible = !coupon.min_order_amount || subtotal >= coupon.min_order_amount;
                return (
                  <div
                    key={coupon.code}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-neutral-200 last:border-none gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center space-x-1.5">
                        <span className="font-mono font-bold text-black uppercase tracking-wider">
                          {coupon.code}
                        </span>
                        {coupon.min_order_amount ? (
                          <span className="text-[10px] text-neutral-500 font-mono">
                            (Min ₹{coupon.min_order_amount})
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-neutral-600 font-light truncate">
                        {coupon.description}
                      </p>
                      {(coupon.max_uses_per_user || coupon.max_uses) && (
                        <p className="text-[10px] text-neutral-500 font-mono">
                          {coupon.max_uses_per_user ? `${coupon.max_uses_per_user}/user` : ''}
                          {coupon.max_uses_per_user && coupon.max_uses ? ' • ' : ''}
                          {coupon.max_uses ? `${Math.max(0, coupon.max_uses - (coupon.usage_count || 0))} left` : ''}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApply(coupon.code)}
                      disabled={user ? !isEligible : false}
                      className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider rounded-sm transition-colors shrink-0 ${
                        !user
                          ? 'bg-neutral-900 text-white hover:bg-neutral-700'
                          : isEligible
                          ? 'bg-black text-white hover:bg-neutral-800'
                          : 'bg-neutral-200 text-neutral-400 cursor-not-allowed'
                      }`}
                    >
                      {user ? 'Apply' : 'Sign In'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
