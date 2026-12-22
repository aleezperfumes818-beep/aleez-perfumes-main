import React, { createContext, useContext, useState, useEffect } from 'react';
import { CartItem, Product, Coupon } from '../types';
import { validateCouponAsync } from '../lib/couponService';
import { useAuth } from './AuthContext';

interface CartContextType {
  cart: CartItem[];
  addToCart: (
    product: Product,
    quantity?: number,
    selectedSize?: string,
    selectedPrice?: number
  ) => { success: boolean; message?: string };
  removeFromCart: (productId: string, selectedSize?: string) => void;
  updateQuantity: (productId: string, quantity: number, selectedSize?: string) => { success: boolean; message?: string };
  clearCart: () => void;
  subtotal: number;
  shippingCharge: number;
  total: number;
  itemCount: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  freeShippingThreshold: number;
  progressToFreeShipping: number;
  appliedCoupon: Coupon | null;
  discountAmount: number;
  applyCoupon: (code: string) => Promise<{ success: boolean; message: string; requiresAuth?: boolean }>;
  removeCoupon: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'aleez_perfumes_cart';
const COUPON_STORAGE_KEY = 'aleez_perfumes_coupon';
const FREE_SHIPPING_THRESHOLD = 0;
const STANDARD_SHIPPING_FEE = 0;

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading: authLoading } = useAuth();
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(() => {
    try {
      const saved = localStorage.getItem(COUPON_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch (e) {
      console.error('Error saving cart to storage:', e);
    }
  }, [cart]);

  useEffect(() => {
    try {
      if (appliedCoupon) {
        localStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(appliedCoupon));
      } else {
        localStorage.removeItem(COUPON_STORAGE_KEY);
      }
    } catch (e) {
      console.error('Error saving coupon to storage:', e);
    }
  }, [appliedCoupon]);

  const getItemEffectivePrice = (product: Product, size?: string, customPrice?: number): number => {
    if (customPrice !== undefined && customPrice !== null && !isNaN(customPrice)) {
      return customPrice;
    }
    const targetSize = (size || (product.volume_ml === 100 ? '100ml' : (product.volume_label?.toLowerCase() || '50ml'))).toLowerCase();

    // Check custom size options
    if (product.size_options && product.size_options.length > 0) {
      const match = product.size_options.find((o) => o.size.toLowerCase() === targetSize)
        || (product.size_options.length === 1 ? product.size_options[0] : null);
      if (match) {
        return match.sale_price !== null && match.sale_price !== undefined ? match.sale_price : match.price;
      }
    }

    if (targetSize === '100ml') {
      return (
        product.sale_price_100ml ??
        product.price_100ml ??
        Math.round((product.sale_price ?? product.price) * 1.6)
      );
    } else {
      return (
        product.sale_price_50ml ??
        product.price_50ml ??
        product.sale_price ??
        product.price
      );
    }
  };

  const addToCart = (
    product: Product,
    quantity = 1,
    selectedSize?: string,
    selectedPrice?: number
  ): { success: boolean; message?: string } => {
    const effectiveSize = selectedSize || (product.size_options?.[0]?.size) || (product.volume_ml === 100 ? '100ml' : (product.volume_label?.toLowerCase() || '50ml'));
    if (!product.is_active) {
      return { success: false, message: 'This fragrance is currently unavailable.' };
    }

    if (product.stock_quantity <= 0) {
      return { success: false, message: 'Sorry, this fragrance is currently out of stock.' };
    }

    const calculatedPrice = getItemEffectivePrice(product, effectiveSize, selectedPrice);

    let message = '';
    let success = true;

    setCart((prev) => {
      const existing = prev.find(
        (item) => item.product.id === product.id && (item.selected_size || '50ml').toLowerCase() === effectiveSize.toLowerCase()
      );

      if (existing) {
        const newQty = existing.quantity + quantity;
        if (newQty > product.stock_quantity) {
          success = false;
          message = `Cannot add more. Only ${product.stock_quantity} available in stock.`;
          return prev;
        }
        message = `Updated ${product.name} (${effectiveSize.toUpperCase()}) quantity to ${newQty}.`;
        return prev.map((item) =>
          item.product.id === product.id && (item.selected_size || '50ml').toLowerCase() === effectiveSize.toLowerCase()
            ? { ...item, quantity: newQty, selected_price: calculatedPrice }
            : item
        );
      } else {
        if (quantity > product.stock_quantity) {
          success = false;
          message = `Only ${product.stock_quantity} available in stock.`;
          return prev;
        }
        message = `${product.name} (${effectiveSize.toUpperCase()}) added to your bag.`;
        return [
          ...prev,
          {
            product,
            quantity,
            selected_size: effectiveSize,
            selected_price: calculatedPrice,
          },
        ];
      }
    });

    if (success) {
      setIsCartOpen(true);
    }

    return { success, message };
  };

  const updateQuantity = (
    productId: string,
    quantity: number,
    selectedSize?: string
  ): { success: boolean; message?: string } => {
    if (quantity <= 0) {
      removeFromCart(productId, selectedSize);
      return { success: true, message: 'Item removed from bag.' };
    }

    let success = true;
    let message = '';

    setCart((prev) => {
      const item = prev.find(
        (i) => i.product.id === productId && (!selectedSize || (i.selected_size || '50ml') === selectedSize)
      );
      if (!item) return prev;

      if (quantity > item.product.stock_quantity) {
        success = false;
        message = `Maximum available stock is ${item.product.stock_quantity}.`;
        return prev;
      }

      return prev.map((i) =>
        i.product.id === productId && (!selectedSize || (i.selected_size || '50ml') === selectedSize)
          ? { ...i, quantity }
          : i
      );
    });

    return { success, message };
  };

  const removeFromCart = (productId: string, selectedSize?: string) => {
    setCart((prev) =>
      prev.filter(
        (item) => !(item.product.id === productId && (!selectedSize || (item.selected_size || '50ml') === selectedSize))
      )
    );
  };

  const clearCart = () => {
    setCart([]);
    setAppliedCoupon(null);
  };

  const subtotal = cart.reduce((sum, item) => {
    const itemPrice = getItemEffectivePrice(item.product, item.selected_size, item.selected_price);
    return sum + itemPrice * item.quantity;
  }, 0);

  // Auto-remove coupon if subtotal falls below minimum requirement or cart is emptied
  useEffect(() => {
    if (appliedCoupon) {
      if (cart.length === 0 || subtotal === 0) {
        setAppliedCoupon(null);
      } else if (appliedCoupon.min_order_amount && subtotal < appliedCoupon.min_order_amount) {
        setAppliedCoupon(null);
      }
    }
  }, [subtotal, cart.length, appliedCoupon]);

  const discountAmount = appliedCoupon
    ? appliedCoupon.discount_type === 'percentage'
      ? Math.round((subtotal * appliedCoupon.discount_value) / 100)
      : appliedCoupon.discount_type === 'fixed'
      ? Math.min(subtotal, appliedCoupon.discount_value)
      : 0
    : 0;

  const isFreeShippingCoupon = appliedCoupon?.discount_type === 'free_shipping';
  const shippingCharge =
    isFreeShippingCoupon || subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0
      ? 0
      : STANDARD_SHIPPING_FEE;

  const total = Math.max(0, subtotal - discountAmount + shippingCharge);
  const itemCount = cart.reduce((count, item) => count + item.quantity, 0);

  const progressToFreeShipping = FREE_SHIPPING_THRESHOLD > 0
    ? Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100))
    : 100;

  // Clear any cached coupon if the visitor is signed out
  useEffect(() => {
    if (!authLoading && !user && appliedCoupon) {
      setAppliedCoupon(null);
    }
  }, [authLoading, user, appliedCoupon]);

  const applyCoupon = async (
    rawCode: string
  ): Promise<{ success: boolean; message: string; requiresAuth?: boolean }> => {
    if (!user) {
      return {
        success: false,
        requiresAuth: true,
        message: 'Please sign in to your account to apply coupon codes.',
      };
    }

    const res = await validateCouponAsync(rawCode, subtotal);
    if (!res.valid || !res.coupon) {
      return {
        success: false,
        requiresAuth: res.requiresAuth,
        message: res.error || 'Invalid coupon code.',
      };
    }
    setAppliedCoupon(res.coupon);
    return {
      success: true,
      message: `Coupon "${res.coupon.code}" applied! ${res.coupon.description}`,
    };
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        subtotal,
        shippingCharge,
        total,
        itemCount,
        isCartOpen,
        setIsCartOpen,
        freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
        progressToFreeShipping,
        appliedCoupon,
        discountAmount,
        applyCoupon,
        removeCoupon,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
