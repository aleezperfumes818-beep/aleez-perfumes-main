import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { sendWelcomeEmail, sendOrderConfirmationEmail, sendAdminOrderNotificationEmail, sendRecoveryEmail, sendNewsletterWelcomeEmail, sendNewReleaseBroadcastEmail } from './emailService.js';
import { sanitizeText, sanitizeEmail, sanitizePhone, sanitizePincode, sanitizeMultiline } from './sanitize.js';
import { createShiprocketOrder, generateShippingLabel, trackShipment, getShiprocketToken, calculateShiprocketRates } from './shiprocketService.js';
import { sendWhatsAppNotification, buildWhatsAppTemplate } from './whatsappService.js';
import { globalApiLimiter, authLimiter, orderLimiter, emailLimiter, adminLimiter, reviewLimiter } from './rateLimit.js';
import { getPhonePeConfig, testPhonePeConnection, initiatePhonePePayment, verifyPhonePeOrderStatus, verifyPhonePeWebhookAuth } from './phonepeService.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

// --- HTTP SECURITY HEADERS (XSS, MIME-SNIFFING & CLICKJACKING PROTECTION) ---
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// --- STRICT ORIGIN-RESTRICTED CORS ---
const normalizeOrigin = (url) => (url ? url.trim().replace(/\/+$/, '') : '');

const envAdditionalOrigins = (process.env.ADDITIONAL_ALLOWED_ORIGINS || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const staticAllowedOrigins = [
  'https://aleezperfumes.in',
  'https://www.aleezperfumes.in',
  'https://aleez-perfumes-main-61o4.vercel.app',
  'http://localhost:5173',
  'http://localhost:5000',
  'http://localhost:3000',
  normalizeOrigin(process.env.FRONTEND_URL),
  ...envAdditionalOrigins,
].filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Permit server-to-server, mobile or non-browser agents without an Origin header
    if (!origin) return callback(null, true);

    const cleanOrigin = normalizeOrigin(origin);
    const isAllowed =
      staticAllowedOrigins.includes(cleanOrigin) ||
      /^https:\/\/aleez-perfumes[a-z0-9-]*\.vercel\.app$/.test(cleanOrigin);

    if (isAllowed) {
      return callback(null, true);
    }
    return callback(new Error('Blocked by CORS policy: Origin unauthorized.'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  credentials: true,
  maxAge: 86400,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// --- GLOBAL API RATE LIMITER (After CORS so preflights are never throttled) ---
app.use('/api', (req, res, next) => {
  // Allow health checks and browser preflight OPTIONS without rate limiting
  if (req.path === '/health' || req.method === 'OPTIONS') return next();
  return globalApiLimiter(req, res, next);
});

// Sane payload size limit to prevent memory exhaustion DoS
app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true, limit: '6mb' }));

// Initialize Supabase Admin Client (if configured)
const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
let supabase = null;

if (supabaseUrl && supabaseServiceKey && !supabaseServiceKey.includes('mock_')) {
  supabase = createClient(supabaseUrl, supabaseServiceKey);
}

// Check PhonePe Business Gateway Config
const initialPhonePeConfig = getPhonePeConfig();

// Fallback in-memory product cache for server-side price validation if DB not connected
const fallbackProducts = [
  { id: 'a1111111-1111-1111-1111-111111111111', name: 'Royal Amber Royale', price: 2499, sale_price: 1999, stock_quantity: 35 },
  { id: 'a2222222-2222-2222-2222-222222222222', name: 'Velvet Oud Noir', price: 3299, sale_price: 2799, stock_quantity: 20 },
  { id: 'a3333333-3333-3333-3333-333333333333', name: 'Santal Imperial', price: 2699, sale_price: 2199, stock_quantity: 25 },
  { id: 'a4444444-4444-4444-4444-444444444444', name: 'Elysian Rose Attar', price: 1499, sale_price: 1199, stock_quantity: 40 },
  { id: 'a5555555-5555-5555-5555-555555555555', name: 'Midnight Saffron', price: 2899, sale_price: 2399, stock_quantity: 18 },
  { id: 'a6666666-6666-6666-6666-666666666666', name: 'Aqua Celestia', price: 1999, sale_price: 1699, stock_quantity: 45 },
];

// In-memory orders store for development persistence
const serverOrders = new Map();

// --- HELPER UTILITIES ---
const isValidUUID = (id) =>
  typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

const isAllowedUrlOrigin = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    const cleanOrigin = normalizeOrigin(parsed.origin);
    return (
      staticAllowedOrigins.includes(cleanOrigin) ||
      /^https:\/\/aleez-perfumes[a-z0-9-]*\.vercel\.app$/.test(cleanOrigin)
    );
  } catch {
    return false;
  }
};

const DEV_FALLBACK_COUPONS = [
  { code: 'WELCOME10', discount_type: 'percentage', discount_value: 10, min_order_amount: 0, max_uses: 100, max_uses_per_user: 1, usage_count: 0, is_active: true },
  { code: 'ALEEZ10', discount_type: 'percentage', discount_value: 10, min_order_amount: 0, max_uses: 100, max_uses_per_user: 1, usage_count: 0, is_active: true },
  { code: 'ALEEZ15', discount_type: 'percentage', discount_value: 15, min_order_amount: 1999, max_uses: 50, max_uses_per_user: 1, usage_count: 0, is_active: true },
  { code: 'LUXURY20', discount_type: 'percentage', discount_value: 20, min_order_amount: 2999, max_uses: 50, max_uses_per_user: 1, usage_count: 0, is_active: true },
  { code: 'EXTRAIT200', discount_type: 'fixed', discount_value: 200, min_order_amount: 1499, max_uses: 50, max_uses_per_user: 1, usage_count: 0, is_active: true },
  { code: 'FREESHIP', discount_type: 'free_shipping', discount_value: 0, min_order_amount: 0, max_uses: 100, max_uses_per_user: 1, usage_count: 0, is_active: true },
];

const getAuthenticatedUser = async (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || !supabase) {
    return null;
  }
  const token = authHeader.split(' ')[1];
  if (!token) return null;
  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) return null;
    return user;
  } catch {
    return null;
  }
};

const evaluateCouponEligibility = ({ coupon, subtotal = 0, userId = null }) => {
  if (!coupon) {
    return { valid: false, error: 'Invalid coupon or store credit code. Please verify and try again.' };
  }
  if (coupon.is_active === false) {
    return { valid: false, error: `Coupon "${coupon.code}" is currently inactive or already utilized.` };
  }
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
    return { valid: false, error: `Coupon "${coupon.code}" has expired.` };
  }
  if (coupon.min_order_amount && subtotal < Number(coupon.min_order_amount)) {
    return {
      valid: false,
      error: `Coupon "${coupon.code}" requires a minimum order value of ₹${Number(coupon.min_order_amount).toLocaleString('en-IN')}.`,
    };
  }
  const maxUses = coupon.max_uses !== null && coupon.max_uses !== undefined ? Number(coupon.max_uses) : 0;
  if (maxUses > 0 && Number(coupon.usage_count || 0) >= maxUses) {
    return { valid: false, error: `Coupon "${coupon.code}" has reached its maximum redemption limit.` };
  }
  const maxPerUser =
    coupon.max_uses_per_user !== null && coupon.max_uses_per_user !== undefined
      ? Number(coupon.max_uses_per_user)
      : 0;
  if (maxPerUser > 0 && userId) {
    const usedByUser = Number(coupon.used_by?.[userId] || 0);
    if (usedByUser >= maxPerUser) {
      return {
        valid: false,
        error:
          maxPerUser === 1
            ? `You have already used coupon "${coupon.code}" on this account.`
            : `You have reached the ${maxPerUser}-use limit for coupon "${coupon.code}" on this account.`,
      };
    }
  }
  return { valid: true };
};

const sanitizePublicCoupon = (c) => ({
  id: c.id,
  code: c.code,
  discount_type: c.discount_type,
  discount_value: c.discount_value,
  min_order_amount: c.min_order_amount,
  description: c.description,
  visibility: c.visibility,
  expires_at: c.expires_at,
  is_active: c.is_active,
  usage_count: Number(c.usage_count) || 0,
  max_uses: c.max_uses !== undefined && c.max_uses !== null && Number(c.max_uses) > 0 ? Number(c.max_uses) : null,
  max_uses_per_user:
    c.max_uses_per_user !== undefined && c.max_uses_per_user !== null && Number(c.max_uses_per_user) > 0
      ? Number(c.max_uses_per_user)
      : null,
});

const computeServerShippingCharge = async ({ storeGeneralSettings, deliveryPincode, isFreeShipping }) => {
  if (isFreeShipping) return 0;

  const feeType = storeGeneralSettings?.shipping_fee_type || 'live_shiprocket';
  if (feeType === 'free') return 0;

  const standardFee = Math.max(0, Number(storeGeneralSettings?.standard_shipping_fee ?? 48) || 0);
  if (feeType === 'flat') return standardFee;

  if (deliveryPincode && /^\d{6}$/.test(deliveryPincode)) {
    try {
      const pickupPincode =
        storeGeneralSettings?.shiprocket_pickup_pincode ||
        storeGeneralSettings?.pickup_pincode ||
        process.env.SHIPROCKET_PICKUP_PINCODE ||
        '608306';
      const quote = await calculateShiprocketRates({
        pickupPincode,
        deliveryPincode,
        weight: 0.45,
      });
      if (quote?.success && Number.isFinite(Number(quote.rate)) && Number(quote.rate) >= 0) {
        return Math.round(Number(quote.rate));
      }
    } catch (err) {
      console.warn('[Shipping] Live rate quote fallback:', err?.message);
    }
  }

  return standardFee;
};

const decrementOrderItemsStock = async (items) => {
  if (!Array.isArray(items)) return;

  if (supabase) {
    for (const item of items) {
      if (!isValidUUID(item.product_id)) continue;
      const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
      const { error: rpcErr } = await supabase.rpc('decrement_product_stock', {
        p_id: item.product_id,
        p_qty: qty,
      });
      if (rpcErr) {
        const { data: prod } = await supabase
          .from('products')
          .select('stock_quantity')
          .eq('id', item.product_id)
          .single();
        if (prod) {
          const newStock = Math.max(0, prod.stock_quantity - qty);
          await supabase.from('products').update({ stock_quantity: newStock }).eq('id', item.product_id);
        }
      }
    }
    return;
  }

  for (const item of items) {
    const p = fallbackProducts.find((fp) => fp.id === item.product_id);
    if (p) {
      p.stock_quantity = Math.max(0, p.stock_quantity - (Number(item.quantity) || 1));
    }
  }
};

const markCouponUsedIfNeeded = async (couponCode, userId = null) => {
  if (!supabase || !couponCode) return;
  try {
    const { data } = await supabase
      .from('store_settings')
      .select('value')
      .eq('key', 'coupons')
      .maybeSingle();
    if (!Array.isArray(data?.value)) return;

    const targetCode = String(couponCode).trim().toUpperCase();
    let changed = false;
    const updatedCoupons = data.value.map((c) => {
      if (!c || !c.code || c.code.toUpperCase() !== targetCode) return c;
      changed = true;
      const nextUsage = (Number(c.usage_count) || 0) + 1;
      const nextUsedBy = { ...(c.used_by && typeof c.used_by === 'object' ? c.used_by : {}) };
      if (userId) {
        nextUsedBy[userId] = (Number(nextUsedBy[userId]) || 0) + 1;
      }
      const maxUses = c.max_uses !== null && c.max_uses !== undefined ? Number(c.max_uses) : 0;
      const hitGlobalLimit = maxUses > 0 && nextUsage >= maxUses;
      const isLegacySingleUsePrivate =
        (c.visibility === 'private' || targetCode.startsWith('CREDIT')) &&
        (c.max_uses === undefined || c.max_uses === null);
      return {
        ...c,
        usage_count: nextUsage,
        used_by: nextUsedBy,
        is_active: hitGlobalLimit || isLegacySingleUsePrivate ? false : c.is_active,
      };
    });

    if (changed) {
      await supabase
        .from('store_settings')
        .upsert({ key: 'coupons', value: updatedCoupons, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    }
  } catch (err) {
    console.warn('[Coupons] Failed to record coupon usage:', err?.message);
  }
};

const dispatchOrderPaidNotifications = async (resolvedOrder) => {
  if (!resolvedOrder) return;
  const emailItems = resolvedOrder.order_items || resolvedOrder.items || [];
  const customerInfo = {
    name: resolvedOrder.customer_name || 'Customer',
    email: resolvedOrder.customer_email,
    phone: resolvedOrder.customer_phone || '',
  };
  const shippingInfo = {
    address: resolvedOrder.shipping_address || '',
    city: resolvedOrder.shipping_city || '',
    state: resolvedOrder.shipping_state || '',
    pincode: resolvedOrder.shipping_pincode || '',
  };

  const notificationTasks = [];

  if (customerInfo.email) {
    notificationTasks.push(
      sendOrderConfirmationEmail({
        order: resolvedOrder,
        items: emailItems,
        customer: customerInfo,
        shippingAddress: shippingInfo,
      }).catch((err) => console.warn('[EmailService] Order confirmation email error:', err))
    );
  }

  if (resolvedOrder.customer_phone) {
    notificationTasks.push(
      sendWhatsAppNotification('ORDER_PLACED', resolvedOrder).catch((err) =>
        console.warn('[WhatsAppService] Automated order confirmation notice:', err.message)
      )
    );
  }

  notificationTasks.push(
    sendAdminOrderNotificationEmail({
      order: resolvedOrder,
      items: emailItems,
      customer: customerInfo,
    }).catch((err) => console.warn('[EmailService] Admin order notification error:', err))
  );

  await Promise.allSettled(notificationTasks);
};

// Idempotent payment finalization shared by /verify-payment and /webhook
const finalizePaidOrder = async ({ orderNumber, paymentId, paymentRef, paidAmountPaisa }) => {
  const cachedOrder = serverOrders.get(orderNumber);

  if (supabase) {
    const { data: existingOrder } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('order_number', orderNumber)
      .maybeSingle();

    if (!existingOrder) {
      return { notFound: true };
    }

    if (existingOrder.payment_status === 'paid') {
      return {
        alreadyPaid: true,
        order: { ...existingOrder, items: existingOrder.order_items || [] },
      };
    }

    const expectedPaisa = Math.round(Number(existingOrder.total_amount || 0) * 100);
    if (
      paidAmountPaisa !== undefined &&
      paidAmountPaisa !== null &&
      Number(paidAmountPaisa) > 0 &&
      Math.abs(Number(paidAmountPaisa) - expectedPaisa) > 100
    ) {
      return {
        amountMismatch: true,
        expectedPaisa,
        paidAmountPaisa: Number(paidAmountPaisa),
      };
    }

    // Conditional update prevents race-condition double stock decrement
    const { data: updatedOrder, error: updateErr } = await supabase
      .from('orders')
      .update({
        payment_method: 'phonepe',
        payment_status: 'paid',
        order_status: 'confirmed',
        razorpay_payment_id: paymentId,
        razorpay_signature: paymentRef,
      })
      .eq('order_number', orderNumber)
      .neq('payment_status', 'paid')
      .select('*, order_items(*)')
      .maybeSingle();

    if (updateErr || !updatedOrder) {
      const { data: refetched } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('order_number', orderNumber)
        .maybeSingle();
      if (refetched?.payment_status === 'paid') {
        return {
          alreadyPaid: true,
          order: { ...refetched, items: refetched.order_items || [] },
        };
      }
      throw new Error(updateErr?.message || 'Unable to confirm order state.');
    }

    const resolvedItems = updatedOrder.order_items?.length
      ? updatedOrder.order_items
      : cachedOrder?.items || [];

    const resolvedOrder = {
      ...updatedOrder,
      items: resolvedItems,
      phonepe_transaction_id: paymentId,
      phonepe_order_id: updatedOrder.razorpay_order_id,
    };

    await decrementOrderItemsStock(resolvedItems);
    await markCouponUsedIfNeeded(
      updatedOrder.coupon_code || cachedOrder?.coupon_code,
      updatedOrder.user_id || cachedOrder?.user_id || null
    );
    await dispatchOrderPaidNotifications(resolvedOrder);

    return { order: resolvedOrder, transitioned: true };
  }

  if (cachedOrder) {
    if (cachedOrder.payment_status === 'paid') {
      return { alreadyPaid: true, order: cachedOrder };
    }

    const expectedPaisa = Math.round(Number(cachedOrder.total_amount || 0) * 100);
    if (
      paidAmountPaisa !== undefined &&
      paidAmountPaisa !== null &&
      Number(paidAmountPaisa) > 0 &&
      Math.abs(Number(paidAmountPaisa) - expectedPaisa) > 100
    ) {
      return { amountMismatch: true, expectedPaisa, paidAmountPaisa: Number(paidAmountPaisa) };
    }

    cachedOrder.payment_status = 'paid';
    cachedOrder.order_status = 'confirmed';
    cachedOrder.payment_method = 'phonepe';
    cachedOrder.razorpay_payment_id = paymentId;
    cachedOrder.phonepe_transaction_id = paymentId;
    cachedOrder.razorpay_signature = paymentRef;

    await decrementOrderItemsStock(cachedOrder.items);
    serverOrders.set(orderNumber, cachedOrder);
    await dispatchOrderPaidNotifications(cachedOrder);

    return { order: cachedOrder, transitioned: true };
  }

  return { order: null };
};

// --- ADMIN AUTHORIZATION MIDDLEWARE ---
// Validates Supabase JWT and ensures caller possesses the verified 'admin' role in public.profiles
const requireAdmin = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized: Missing or invalid authentication token.' });
    }

    const token = authHeader.split(' ')[1];
    if (!supabase) {
      return res.status(503).json({ error: 'Database service is currently unconfigured.' });
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) {
      return res.status(401).json({ error: 'Unauthorized: Session token is expired or invalid.' });
    }

    // Check database role in public.profiles table
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile || profile.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Administrator privileges required.' });
    }

    req.authUser = user;
    req.adminProfile = profile;
    next();
  } catch (err) {
    console.error('Admin middleware authorization error:', err);
    return res.status(500).json({ error: 'Internal server authorization error.' });
  }
};

// --- 1. SECURE HEALTH CHECK (Minimal telemetry without secret exposure) ---
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    brand: 'Aleez Perfumes',
    timestamp: new Date().toISOString(),
  });
});

// --- 2. PHONEPE GATEWAY STATUS & CREATE CHECKOUT SESSION ---
app.get('/api/phonepe/status', async (req, res) => {
  try {
    if (req.query.test === '1') {
      const result = await testPhonePeConnection();
      return res.json(result);
    }
    const cfg = getPhonePeConfig();
    return res.json({
      success: true,
      isMock: cfg.isMock,
      mode: cfg.mode,
      env: cfg.env,
    });
  } catch (err) {
    return res.status(400).json({
      success: false,
      isMock: getPhonePeConfig().isMock,
      error: err.message || 'PhonePe gateway connection failed',
    });
  }
});

app.post('/api/phonepe/create-order', orderLimiter, async (req, res) => {
  try {
    const { items, customer, shippingAddress, couponCode, redirectBaseUrl, userId } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty or invalid.' });
    }

    if (!customer || !customer.name || !customer.email || !customer.phone) {
      return res.status(400).json({ error: 'Customer information is incomplete.' });
    }

    // Sanitize customer and shipping details immediately
    const cleanCustomer = {
      name: sanitizeText(customer.name, 100),
      email: sanitizeEmail(customer.email),
      phone: sanitizePhone(customer.phone),
    };

    const cleanShipping = {
      address: sanitizeMultiline(shippingAddress?.address || '', 255),
      city: sanitizeText(shippingAddress?.city || '', 50),
      state: sanitizeText(shippingAddress?.state || '', 50),
      pincode: sanitizePincode(shippingAddress?.pincode || ''),
    };

    // SERVER-SIDE PRICE & STOCK VALIDATION (Never trust prices sent from frontend)
    // Pre-fetch dynamic store settings (custom scent pricing & live coupons)
    let storeGeneralSettings = null;
    let storeCouponsList = null;
    if (supabase) {
      try {
        const { data: settingsRows } = await supabase
          .from('store_settings')
          .select('key, value')
          .in('key', ['general', 'coupons']);
        if (Array.isArray(settingsRows)) {
          for (const row of settingsRows) {
            if (row.key === 'general') storeGeneralSettings = row.value;
            if (row.key === 'coupons' && Array.isArray(row.value)) storeCouponsList = row.value;
          }
        }
      } catch (e) {}
    }

    let validatedSubtotal = 0;
    const validatedItems = [];

    for (const item of items) {
      // Support for Bespoke Custom Fragrances created on demand
      const isCustomFragrance =
        typeof item.productId === 'string' &&
        (item.productId.startsWith('custom-scent-') || item.productId.startsWith('custom-'));

      if (isCustomFragrance) {
        const requestedQty = Number(item.quantity);
        if (!Number.isInteger(requestedQty) || requestedQty <= 0 || requestedQty > 50) {
          return res.status(400).json({ error: 'Invalid quantity for bespoke fragrance.' });
        }
        const is100ml = item.selected_size === '100ml' || item.size === '100ml' || item.volume_ml === 100;
        const p50Custom = Number(storeGeneralSettings?.custom_scent_price_50ml) || 2499;
        const p100Custom = Number(storeGeneralSettings?.custom_scent_price_100ml) || 3499;
        const customPrice = is100ml ? p100Custom : p50Custom;
        const itemTotal = customPrice * requestedQty;
        validatedSubtotal += itemTotal;
        validatedItems.push({
          product_id: sanitizeText(item.productId, 80),
          product_name: sanitizeText(
            item.name || `Bespoke Custom Eau de Parfum (${is100ml ? '100ML' : '50ML'})`,
            140
          ),
          unit_price: customPrice,
          quantity: requestedQty,
          total_price: itemTotal,
          product_image: typeof item.image === 'string' && /^https?:\/\//i.test(item.image) ? item.image.slice(0, 500) : '',
          selected_size: is100ml ? '100ML' : '50ML',
        });
        continue;
      }

      let product = null;

      if (supabase) {
        if (!isValidUUID(item.productId)) {
          return res.status(400).json({ error: `Invalid product identifier: ${sanitizeText(String(item.name || ''), 60)}` });
        }
        const { data, error } = await supabase
          .from('products')
          .select('id, name, price, sale_price, stock_quantity, is_active, description')
          .eq('id', item.productId)
          .single();

        if (error || !data) {
          return res.status(404).json({ error: `Product not found: ${item.name || item.productId}` });
        }
        product = data;
      } else {
        // Fallback store (only use server-known catalog prices)
        const knownFallback = fallbackProducts.find((p) => p.id === item.productId);
        if (!knownFallback) {
          return res.status(404).json({ error: `Product not found: ${sanitizeText(String(item.name || item.productId), 60)}` });
        }
        product = knownFallback;
      }

      if (product.is_active === false) {
        return res.status(400).json({ error: `${product.name} is currently inactive.` });
      }

      const requestedQty = Number(item.quantity);
      if (!Number.isInteger(requestedQty) || requestedQty <= 0 || requestedQty > 50) {
        return res.status(400).json({ error: `Invalid quantity for ${product.name}.` });
      }

      if (product.stock_quantity < requestedQty) {
        return res.status(400).json({
          error: `Insufficient stock for ${product.name}. Only ${product.stock_quantity} available.`,
        });
      }

      // Check for size pricing metadata encoded in description
      let sizeMeta = null;
      if (product.description) {
        const match = product.description.match(/<!--sizes:(.*?)-->/);
        if (match) {
          try {
            sizeMeta = JSON.parse(match[1]);
          } catch (e) {}
        }
      }

      const is100ml = item.selected_size === '100ml' || item.size === '100ml' || item.volume_ml === 100;
      const rawSize = String(item.selected_size || item.size || '').toLowerCase();
      let unitPrice = 0;

      // Check if custom or single size options exist
      if (sizeMeta && Array.isArray(sizeMeta.options) && sizeMeta.options.length > 0) {
        const matchedOpt = sizeMeta.options.find(
          (o) => o.size && o.size.toLowerCase() === rawSize
        ) || (sizeMeta.options.length === 1 ? sizeMeta.options[0] : null);

        if (matchedOpt) {
          unitPrice = Number(matchedOpt.sale_price !== null && matchedOpt.sale_price !== undefined ? matchedOpt.sale_price : matchedOpt.price);
        }
      }

      if (!unitPrice) {
        if (is100ml) {
          if (sizeMeta && sizeMeta.sp100 !== null && sizeMeta.sp100 !== undefined && sizeMeta.sp100 !== '') {
            unitPrice = Number(sizeMeta.sp100);
          } else if (sizeMeta && sizeMeta.p100 !== null && sizeMeta.p100 !== undefined && sizeMeta.p100 !== '') {
            unitPrice = Number(sizeMeta.p100);
          } else if (product.sale_price_100ml != null) {
            unitPrice = Number(product.sale_price_100ml);
          } else if (product.price_100ml != null) {
            unitPrice = Number(product.price_100ml);
          } else {
            const basePrice = product.sale_price ? Number(product.sale_price) : Number(product.price);
            unitPrice = Math.round(basePrice * 1.6);
          }
        } else {
          if (sizeMeta && sizeMeta.sp50 !== null && sizeMeta.sp50 !== undefined && sizeMeta.sp50 !== '') {
            unitPrice = Number(sizeMeta.sp50);
          } else if (sizeMeta && sizeMeta.p50 !== null && sizeMeta.p50 !== undefined && sizeMeta.p50 !== '') {
            unitPrice = Number(sizeMeta.p50);
          } else if (product.sale_price_50ml != null) {
            unitPrice = Number(product.sale_price_50ml);
          } else if (product.price_50ml != null) {
            unitPrice = Number(product.price_50ml);
          } else {
            unitPrice = product.sale_price ? Number(product.sale_price) : Number(product.price);
          }
        }
      }

      const itemTotal = unitPrice * requestedQty;
      validatedSubtotal += itemTotal;

      const effectiveSizeLabel = item.selected_size ? String(item.selected_size).toUpperCase() : (is100ml ? '100ML' : '50ML');
      const itemDisplayName = product.name.toUpperCase().includes(effectiveSizeLabel)
        ? product.name
        : `${product.name} (${effectiveSizeLabel})`;

      validatedItems.push({
        product_id: product.id,
        product_name: itemDisplayName,
        unit_price: unitPrice,
        quantity: requestedQty,
        total_price: itemTotal,
        product_image: item.image || '',
        selected_size: effectiveSizeLabel,
      });
    }

    // Strict Server-Side Coupon & Discount Validation (Requires Login + Checks Usage Limits)
    const authUser = await getAuthenticatedUser(req);
    const verifiedUserId = authUser?.id || (!supabase && isValidUUID(userId) ? userId : null);

    let validatedDiscount = 0;
    let isFreeShipping = false;
    const cleanCouponCode =
      typeof couponCode === 'string' && couponCode.trim()
        ? sanitizeText(couponCode.trim().toUpperCase(), 30)
        : null;

    if (cleanCouponCode) {
      if (supabase && !authUser) {
        return res.status(401).json({
          error: 'Please sign in to your account to apply a coupon code.',
          requiresAuth: true,
        });
      }

      const activeCouponSource = Array.isArray(storeCouponsList)
        ? storeCouponsList
        : DEV_FALLBACK_COUPONS;
      const dbCoupon = activeCouponSource.find(
        (c) => c && c.code && c.code.toUpperCase() === cleanCouponCode
      );

      const eligibility = evaluateCouponEligibility({
        coupon: dbCoupon,
        subtotal: validatedSubtotal,
        userId: verifiedUserId,
      });
      if (!eligibility.valid) {
        return res.status(400).json({ error: eligibility.error });
      }

      if (dbCoupon.discount_type === 'free_shipping') {
        isFreeShipping = true;
      } else if (dbCoupon.discount_type === 'percentage') {
        const pct = Math.min(100, Math.max(0, Number(dbCoupon.discount_value || 0)));
        validatedDiscount = Math.round((validatedSubtotal * pct) / 100);
      } else if (dbCoupon.discount_type === 'fixed') {
        const fixedVal = Math.max(0, Number(dbCoupon.discount_value || 0));
        validatedDiscount = Math.min(validatedSubtotal, fixedVal);
      }
    }

    // Strict Server-Side Shipping Calculation (Free / Flat / Live Shiprocket)
    const shippingCharge = await computeServerShippingCharge({
      storeGeneralSettings,
      deliveryPincode: cleanShipping.pincode,
      isFreeShipping,
    });
    const finalTotal = Math.max(0, validatedSubtotal - validatedDiscount) + shippingCharge;
    const orderNumber = `ALZ-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const candidateOrigin = redirectBaseUrl || req.headers.origin || '';
    const safeBaseUrl = isAllowedUrlOrigin(candidateOrigin)
      ? normalizeOrigin(new URL(candidateOrigin).origin)
      : 'https://www.aleezperfumes.in';
    const callbackUrl = `${safeBaseUrl}/phonepe-callback?merchantOrderId=${encodeURIComponent(orderNumber)}`;

    const phonepeInit = await initiatePhonePePayment({
      merchantOrderId: orderNumber,
      amountPaisa: Math.round(finalTotal * 100),
      redirectUrl: callbackUrl,
      customerName: cleanCustomer.name,
      customerEmail: cleanCustomer.email,
      customerPhone: cleanCustomer.phone,
      userId,
    });

    const orderRecord = {
      order_number: orderNumber,
      user_id: verifiedUserId,
      customer_name: cleanCustomer.name,
      customer_email: cleanCustomer.email,
      customer_phone: cleanCustomer.phone,
      shipping_address: cleanShipping.address,
      shipping_city: cleanShipping.city,
      shipping_state: cleanShipping.state,
      shipping_pincode: cleanShipping.pincode,
      subtotal: validatedSubtotal,
      shipping_charge: shippingCharge,
      discount_amount: validatedDiscount,
      coupon_code: cleanCouponCode || null,
      total_amount: finalTotal,
      payment_method: 'phonepe',
      payment_status: 'pending',
      order_status: 'pending',
      razorpay_order_id: phonepeInit.phonepeOrderId || orderNumber,
      phonepe_order_id: phonepeInit.phonepeOrderId || orderNumber,
      items: validatedItems,
      created_at: new Date().toISOString(),
    };

    if (supabase) {
      const insertOrderRow = {
        order_number: orderRecord.order_number,
        user_id: orderRecord.user_id,
        customer_name: orderRecord.customer_name,
        customer_email: orderRecord.customer_email,
        customer_phone: orderRecord.customer_phone,
        shipping_address: orderRecord.shipping_address,
        shipping_city: orderRecord.shipping_city,
        shipping_state: orderRecord.shipping_state,
        shipping_pincode: orderRecord.shipping_pincode,
        subtotal: orderRecord.subtotal,
        shipping_charge: orderRecord.shipping_charge,
        discount_amount: orderRecord.discount_amount,
        coupon_code: orderRecord.coupon_code,
        total_amount: orderRecord.total_amount,
        payment_method: orderRecord.payment_method,
        payment_status: orderRecord.payment_status,
        order_status: orderRecord.order_status,
        razorpay_order_id: orderRecord.razorpay_order_id,
      };

      let { data: dbOrder, error: orderErr } = await supabase
        .from('orders')
        .insert([insertOrderRow])
        .select()
        .single();

      // Fallback if orders table has not run discount_amount/coupon_code migration yet
      if (orderErr && /discount_amount|coupon_code/i.test(orderErr.message || '')) {
        const legacyInsert = { ...insertOrderRow };
        delete legacyInsert.discount_amount;
        delete legacyInsert.coupon_code;
        const retry = await supabase.from('orders').insert([legacyInsert]).select().single();
        dbOrder = retry.data;
        orderErr = retry.error;
      }

      if (orderErr) {
        console.error('[Orders] Failed to insert pending order:', orderErr.message);
      }

      if (!orderErr && dbOrder) {
        orderRecord.id = dbOrder.id;
        const dbItems = validatedItems.map((it) => ({
          order_id: dbOrder.id,
          product_id: isValidUUID(it.product_id) ? it.product_id : null,
          product_name: it.product_name,
          product_image: it.product_image,
          unit_price: it.unit_price,
          quantity: it.quantity,
          total_price: it.total_price,
          selected_size: it.selected_size || null,
          custom_product_ref: isValidUUID(it.product_id) ? null : it.product_id,
        }));
        let { error: itemsErr } = await supabase.from('order_items').insert(dbItems);
        if (itemsErr && /selected_size|custom_product_ref/i.test(itemsErr.message || '')) {
          const legacyItems = validatedItems
            .filter((it) => isValidUUID(it.product_id))
            .map((it) => ({
              order_id: dbOrder.id,
              product_id: it.product_id,
              product_name: it.product_name,
              product_image: it.product_image,
              unit_price: it.unit_price,
              quantity: it.quantity,
              total_price: it.total_price,
            }));
          if (legacyItems.length > 0) {
            const retryItems = await supabase.from('order_items').insert(legacyItems);
            itemsErr = retryItems.error;
          }
        }
        if (itemsErr) {
          console.warn('[Orders] Could not persist order_items:', itemsErr.message);
        }
      }
    }

    serverOrders.set(orderNumber, orderRecord);

    return res.json({
      success: true,
      orderNumber,
      merchantOrderId: orderNumber,
      phonepeOrderId: phonepeInit.phonepeOrderId || orderNumber,
      redirectUrl: phonepeInit.redirectUrl,
      amount: Math.round(finalTotal * 100),
      currency: 'INR',
      subtotal: validatedSubtotal,
      shipping: shippingCharge,
      total: finalTotal,
      isMock: phonepeInit.isMock,
      mode: phonepeInit.mode,
    });
  } catch (error) {
    console.error('Error creating PhonePe order:', error);
    return res.status(500).json({ error: error.message || 'Server error initializing PhonePe checkout' });
  }
});

// --- 3. VERIFY PHONEPE PAYMENT (SERVER-SIDE STATUS CHECK & STOCK REDUCTION) ---
app.post('/api/phonepe/verify-payment', orderLimiter, async (req, res) => {
  try {
    const merchantOrderId = sanitizeText(
      req.body.merchantOrderId || req.body.orderNumber || req.body.order_number || '',
      60
    );

    if (!merchantOrderId) {
      return res.status(400).json({ success: false, message: 'Merchant Order ID is required.' });
    }

    if (supabase) {
      const { data: existingOrder } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('order_number', merchantOrderId)
        .maybeSingle();

      if (existingOrder && existingOrder.payment_status === 'paid') {
        return res.json({
          success: true,
          verified: true,
          orderNumber: merchantOrderId,
          order: { ...existingOrder, items: existingOrder.order_items || [] },
          message: 'Order is already verified and processed.',
        });
      }
    }

    const phonepeStatus = await verifyPhonePeOrderStatus(merchantOrderId);

    if (phonepeStatus.state === 'PENDING') {
      return res.json({
        success: false,
        verified: false,
        pending: true,
        state: 'PENDING',
        orderNumber: merchantOrderId,
        message: 'Payment is still awaiting confirmation from PhonePe. Please wait a moment.',
      });
    }

    if (phonepeStatus.state !== 'COMPLETED') {
      if (supabase) {
        await supabase
          .from('orders')
          .update({ payment_status: 'failed' })
          .eq('order_number', merchantOrderId);
      }
      return res.status(400).json({
        success: false,
        verified: false,
        state: phonepeStatus.state || 'FAILED',
        orderNumber: merchantOrderId,
        message: 'PhonePe payment was not completed. Your order was not charged.',
      });
    }

    const paymentId = phonepeStatus.transactionId || phonepeStatus.orderId || `PP_${Date.now()}`;
    const paymentRef = `COMPLETED | ${phonepeStatus.paymentMode || 'PHONEPE'}`;

    const finalResult = await finalizePaidOrder({
      orderNumber: merchantOrderId,
      paymentId,
      paymentRef,
      paidAmountPaisa: phonepeStatus.amount,
    });

    if (finalResult.amountMismatch) {
      return res.status(400).json({
        success: false,
        verified: false,
        message: 'Paid amount does not match expected order total.',
      });
    }

    return res.json({
      success: true,
      verified: true,
      order_number: merchantOrderId,
      orderNumber: merchantOrderId,
      paymentId,
      order: finalResult.order || null,
      message: finalResult.alreadyPaid
        ? 'Order is already verified and processed.'
        : 'PhonePe payment verified and order confirmed successfully.',
    });
  } catch (error) {
    console.error('Error verifying PhonePe payment:', error);
    return res.status(500).json({ success: false, message: error.message || 'PhonePe payment verification failed' });
  }
});

// --- 3A. PHONEPE SERVER-TO-SERVER WEBHOOK (ASYNCHRONOUS RECONCILIATION) ---
app.post('/api/phonepe/webhook', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const xVerify = req.headers['x-verify'];
    const responseBase64 = req.body?.response;

    const cfg = getPhonePeConfig();
    const hasWebhookCreds = Boolean(cfg.webhookUsername && cfg.webhookPassword);
    const hasV1Checksum = Boolean(cfg.saltKey && xVerify && responseBase64);

    let verifiedBySignature = false;
    if (hasWebhookCreds || hasV1Checksum) {
      const valid = verifyPhonePeWebhookAuth({
        authorizationHeader: authHeader,
        xVerifyHeader: xVerify,
        responseBase64,
      });
      if (!valid) {
        console.warn('[Webhook] Invalid PhonePe webhook signature denied.');
        return res.status(401).json({ error: 'Invalid webhook authorization.' });
      }
      verifiedBySignature = true;
    }

    let parsedPayload = req.body?.payload || req.body;
    if (responseBase64 && typeof responseBase64 === 'string') {
      try {
        parsedPayload = JSON.parse(Buffer.from(responseBase64, 'base64').toString('utf8'));
      } catch {}
    }

    const merchantOrderId = sanitizeText(
      parsedPayload?.merchantOrderId ||
        parsedPayload?.data?.merchantTransactionId ||
        parsedPayload?.orderId ||
        '',
      60
    );

    if (!merchantOrderId) {
      return res.status(400).json({ error: 'Missing merchantOrderId in webhook.' });
    }

    // Never trust an unauthenticated webhook body; verify directly with PhonePe S2S API
    let state =
      parsedPayload?.state ||
      (parsedPayload?.code === 'PAYMENT_SUCCESS' ? 'COMPLETED' : undefined);
    let txnId =
      parsedPayload?.paymentDetails?.[0]?.transactionId ||
      parsedPayload?.data?.transactionId ||
      parsedPayload?.orderId ||
      merchantOrderId;
    let paidAmountPaisa = parsedPayload?.amount ?? parsedPayload?.data?.amount;

    if (!verifiedBySignature) {
      if (cfg.isMock) {
        return res.status(401).json({ error: 'Webhook authorization not configured.' });
      }
      const liveCheck = await verifyPhonePeOrderStatus(merchantOrderId);
      state = liveCheck.state;
      txnId = liveCheck.transactionId || txnId;
      paidAmountPaisa = liveCheck.amount ?? paidAmountPaisa;
    }

    if (state === 'COMPLETED') {
      const resConfirm = await finalizePaidOrder({
        orderNumber: merchantOrderId,
        paymentId: txnId,
        paymentRef: 'COMPLETED | WEBHOOK',
        paidAmountPaisa,
      });
      if (resConfirm.amountMismatch) {
        console.warn(`[Webhook] Amount mismatch for ${merchantOrderId}`);
        return res.status(400).json({ error: 'Order amount mismatch.' });
      }
      if (resConfirm.transitioned) {
        console.log(`[Webhook] Order ${merchantOrderId} confirmed via PhonePe webhook.`);
      }
    }

    return res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('[Webhook] Error handling PhonePe webhook:', err);
    return res.status(500).json({ error: 'Webhook processing error.' });
  }
});

// --- 3B. SEND LUXURY WELCOME EMAIL VIA RESEND (Authenticated User Only) ---
app.post('/api/emails/welcome', emailLimiter, async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    if (!supabase) {
      return res.status(503).json({ success: false, error: 'Auth service unavailable.' });
    }

    const token = authHeader.split(' ')[1];
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user?.email) {
      return res.status(401).json({ success: false, error: 'Invalid session token.' });
    }

    const safeName = sanitizeText(req.body?.name || user.user_metadata?.full_name || '', 80);
    const result = await sendWelcomeEmail({ email: user.email, name: safeName });
    return res.json(result);
  } catch (err) {
    console.error('Welcome email endpoint error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// --- 3C. RESILIENT REGISTRATION FALLBACK (Auto-Confirms When Custom SMTP is Unverified) ---
app.post('/api/auth/register-fallback', authLimiter, async (req, res) => {
  try {
    const { email, password, fullName, phone } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required.' });
    }

    if (!supabase) {
      return res.status(503).json({ success: false, error: 'Database service is currently unconfigured.' });
    }

    const cleanEmail = sanitizeEmail(email);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please provide a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ success: false, error: 'Password must be at least 8 characters long.' });
    }

    const cleanName = sanitizeText(fullName, 100);
    const cleanPhone = sanitizePhone(phone);

    // Check if user already exists
    const { data: existingUser } = await supabase.from('profiles').select('id').eq('email', cleanEmail).maybeSingle();
    if (existingUser) {
      return res.status(400).json({ success: false, error: 'An account with this email address already exists. Please sign in.' });
    }

    // Create user pre-confirmed using service role key (role always enforced as 'customer' by DB trigger)
    const { error } = await supabase.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: cleanName,
        phone: cleanPhone,
      },
    });

    if (error) {
      console.warn('Admin createUser error:', error);
      return res.status(400).json({ success: false, error: error.message });
    }

    // Await welcome email so Vercel serverless functions complete delivery before responding
    await sendWelcomeEmail({ email: cleanEmail, name: cleanName }).catch((e) =>
      console.warn('[EmailService] Welcome email warning:', e)
    );

    return res.json({ success: true, autoConfirmed: true });
  } catch (err) {
    console.error('Register fallback error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// --- 3D. RESILIENT PASSWORD RECOVERY FALLBACK ---
app.post('/api/auth/recover-fallback', authLimiter, async (req, res) => {
  try {
    const { email, redirectTo } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, error: 'Email is required.' });
    }

    if (supabase) {
      const cleanEmail = sanitizeEmail(email);
      const safeRedirect = isAllowedUrlOrigin(redirectTo)
        ? redirectTo
        : 'https://www.aleezperfumes.in/reset-password';

      const { data, error } = await supabase.auth.admin.generateLink({
        type: 'recovery',
        email: cleanEmail,
        options: { redirectTo: safeRedirect },
      });

      if (!error && data?.properties?.action_link) {
        // Dispatch branded password recovery email via Resend (awaited for Vercel serverless)
        await sendRecoveryEmail({ email: cleanEmail, recoveryUrl: data.properties.action_link }).catch((e) =>
          console.warn('[EmailService] Recovery email warning:', e)
        );
      }
    }

    // Always return success to prevent account enumeration
    return res.json({ success: true, message: 'Recovery instructions dispatched if account exists.' });
  } catch (err) {
    console.error('Recovery fallback error:', err);
    return res.json({ success: true }); // Always return neutral response
  }
});

// --- 3E. VIP CIRCLE & NEW RELEASE ANNOUNCEMENTS SUBSCRIPTION ---
const NEWSLETTER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalizeSubscribersList = (rawList) => {
  const list = Array.isArray(rawList) ? rawList : [];
  const byEmail = new Map();

  for (const entry of list) {
    const rawEmail = typeof entry === 'string' ? entry : entry?.email;
    if (typeof rawEmail !== 'string') continue;
    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!NEWSLETTER_EMAIL_REGEX.test(cleanEmail)) continue;

    const normalized =
      typeof entry === 'object' && entry !== null
        ? {
            ...entry,
            email: cleanEmail,
            status: entry.status === 'unsubscribed' ? 'unsubscribed' : 'active',
            subscribed_at: entry.subscribed_at || null,
          }
        : {
            email: cleanEmail,
            status: 'active',
            subscribed_at: null,
          };

    const existing = byEmail.get(cleanEmail);
    if (!existing) {
      byEmail.set(cleanEmail, normalized);
    } else {
      const existingTs = Date.parse(existing.resubscribed_at || existing.unsubscribed_at || existing.subscribed_at || '') || 0;
      const nextTs = Date.parse(normalized.resubscribed_at || normalized.unsubscribed_at || normalized.subscribed_at || '') || 0;
      if (nextTs >= existingTs) {
        byEmail.set(cleanEmail, { ...existing, ...normalized });
      }
    }
  }

  return Array.from(byEmail.values()).sort((a, b) => {
    const tsA = Date.parse(a.resubscribed_at || a.subscribed_at || a.unsubscribed_at || '') || 0;
    const tsB = Date.parse(b.resubscribed_at || b.subscribed_at || b.unsubscribed_at || '') || 0;
    return tsB - tsA;
  });
};

const readSubscribersFromDb = async () => {
  if (!supabase) {
    throw new Error('Database service is currently unavailable.');
  }
  const { data, error } = await supabase
    .from('store_settings')
    .select('value')
    .eq('key', 'subscribers')
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Failed to read subscribers from database.');
  }
  return normalizeSubscribersList(data?.value);
};

const writeSubscribersToDb = async (subscribers) => {
  if (!supabase) {
    throw new Error('Database service is currently unavailable.');
  }
  const normalized = normalizeSubscribersList(subscribers);
  const { error } = await supabase
    .from('store_settings')
    .upsert(
      {
        key: 'subscribers',
        value: normalized,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );

  if (error) {
    throw new Error(error.message || 'Failed to save subscribers to database.');
  }
  return normalized;
};

app.post('/api/newsletter/subscribe', authLimiter, async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!NEWSLETTER_EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }

    let alreadyActive = false;
    let reactivated = false;

    if (!supabase) {
      return res.status(503).json({ success: false, error: 'Subscription service is temporarily unavailable.' });
    }

    const currentSubscribers = await readSubscribersFromDb();
    const existingIdx = currentSubscribers.findIndex((s) => s.email === cleanEmail);
    const now = new Date().toISOString();

    if (existingIdx >= 0) {
      if (currentSubscribers[existingIdx].status === 'unsubscribed') {
        const updated = [...currentSubscribers];
        const nextEntry = {
          ...updated[existingIdx],
          email: cleanEmail,
          status: 'active',
          subscribed_at: updated[existingIdx].subscribed_at || now,
          resubscribed_at: now,
        };
        delete nextEntry.unsubscribed_at;
        delete nextEntry.unsubscribe_reason;
        updated[existingIdx] = nextEntry;
        await writeSubscribersToDb(updated);
        reactivated = true;
      } else {
        alreadyActive = true;
      }
    } else {
      await writeSubscribersToDb([
        { email: cleanEmail, subscribed_at: now, status: 'active', source: 'homepage' },
        ...currentSubscribers,
      ]);
    }

    if (alreadyActive) {
      return res.json({
        success: true,
        alreadySubscribed: true,
        message: 'You are already subscribed to the Aleez Parfums Circle.',
      });
    }

    // Dispatch welcome email via Resend
    const emailResult = await sendNewsletterWelcomeEmail({ email: cleanEmail }).catch((e) => {
      console.warn('[EmailService] VIP welcome email warning:', e);
      return { success: false };
    });

    return res.json({
      success: true,
      reactivated,
      emailSent: Boolean(emailResult?.success),
      message: reactivated
        ? 'Welcome back to the Aleez Parfums Circle! Your subscription has been reactivated.'
        : 'Welcome to the Aleez Parfums Circle! You will receive private announcements for all new releases.',
    });
  } catch (err) {
    console.error('Newsletter subscribe error:', err);
    return res.status(500).json({ success: false, error: 'Subscription request could not be processed.' });
  }
});

// --- 3F. VIP CIRCLE UNSUBSCRIBE ---
app.post('/api/newsletter/unsubscribe', authLimiter, async (req, res) => {
  try {
    const { email, reason } = req.body || {};
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!NEWSLETTER_EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }

    if (!supabase) {
      return res.status(503).json({ success: false, error: 'Subscription service is temporarily unavailable.' });
    }

    const currentSubscribers = await readSubscribersFromDb();
    const now = new Date().toISOString();
    const cleanReason = sanitizeText(reason || '', 120);
    let matched = false;

    const updatedSubscribers = currentSubscribers.map((entry) => {
      if (entry.email === cleanEmail) {
        matched = true;
        return {
          ...entry,
          email: cleanEmail,
          status: 'unsubscribed',
          unsubscribed_at: now,
          unsubscribe_reason: cleanReason,
        };
      }
      return entry;
    });

    if (!matched) {
      updatedSubscribers.push({
        email: cleanEmail,
        status: 'unsubscribed',
        subscribed_at: null,
        unsubscribed_at: now,
        unsubscribe_reason: cleanReason,
        source: 'unsubscribe_form',
      });
    }

    await writeSubscribersToDb(updatedSubscribers);

    return res.json({
      success: true,
      message: 'You have been unsubscribed from Aleez Perfumes release announcements.',
    });
  } catch (err) {
    console.error('Newsletter unsubscribe error:', err);
    return res.status(500).json({ success: false, error: 'Unsubscribe request could not be processed.' });
  }
});

// --- 4. IMAGE UPLOAD TO SUPABASE STORAGE ---
app.post('/api/upload', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { fileData, fileName, contentType } = req.body;
    if (!fileData || !fileName) {
      return res.status(400).json({ error: 'Missing fileData or fileName' });
    }

    if (!supabase) {
      return res.status(503).json({ error: 'Supabase storage is not configured' });
    }

    // Whitelist image MIME types to block executable and script uploads
    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const mime = contentType || 'image/jpeg';
    if (!allowedMimeTypes.includes(mime)) {
      return res.status(400).json({ error: 'Forbidden file type. Only JPEG, PNG, WEBP, and GIF images are permitted.' });
    }

    const base64Content = fileData.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64Content, 'base64');

    // Max 5MB file upload limit
    if (buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'File size exceeds maximum allowable limit (5MB).' });
    }

    // Secure randomized filename prevents path traversal
    const rawExt = (fileName.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(rawExt) ? rawExt : 'jpg';
    const filePath = `uploads/${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${safeExt}`;

    const { data, error } = await supabase.storage
      .from('product-images')
      .upload(filePath, buffer, {
        contentType: contentType || 'image/jpeg',
        upsert: true,
      });

    if (error) {
      console.error('Storage upload error:', error);
      return res.status(500).json({ error: error.message });
    }

    const { data: publicData } = supabase.storage
      .from('product-images')
      .getPublicUrl(filePath);

    return res.json({
      success: true,
      url: publicData.publicUrl,
      path: filePath,
    });
  } catch (err) {
    console.error('Upload endpoint error:', err);
    return res.status(500).json({ error: err.message || 'Image upload failed' });
  }
});

// --- 5. ADMIN PRODUCT MANAGEMENT ---
app.post('/api/admin/products', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { product } = req.body;
    if (!product || !product.name) {
      return res.status(400).json({ error: 'Product name and details are required.' });
    }

    if (!supabase) {
      return res.status(503).json({ error: 'Supabase server client not configured.' });
    }

    const productId = product.id && isValidUUID(product.id) ? product.id : crypto.randomUUID();
    const categoryId = product.category_id && isValidUUID(product.category_id) ? product.category_id : null;
    const slug =
      product.slug ||
      product.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

    const p50 = product.price_50ml !== undefined && product.price_50ml !== null && product.price_50ml !== '' ? Number(product.price_50ml) : (Number(product.price) || 0);
    const sp50 = product.sale_price_50ml !== undefined && product.sale_price_50ml !== null && product.sale_price_50ml !== '' ? Number(product.sale_price_50ml) : null;
    const p100 = product.price_100ml !== undefined && product.price_100ml !== null && product.price_100ml !== '' ? Number(product.price_100ml) : Math.round(p50 * 1.6);
    const sp100 = product.sale_price_100ml !== undefined && product.sale_price_100ml !== null && product.sale_price_100ml !== '' ? Number(product.sale_price_100ml) : null;

    const rawDesc = product.description || '';
    const cleanDesc = rawDesc.replace(/<!--sizes:(.*?)-->/g, '').trim();
    const sizeMeta = {
      p50,
      sp50,
      p100,
      sp100,
      options: product.size_options || undefined,
      selector_type: product.size_selector_type || undefined,
      volume_label: product.volume_label || undefined,
    };
    const encodedDesc = `${cleanDesc}\n<!--sizes:${JSON.stringify(sizeMeta)}-->`;

    const dbPayload = {
      id: productId,
      name: product.name.trim(),
      slug,
      category_id: categoryId,
      price: p50,
      sale_price: sp50,
      description: encodedDesc,
      fragrance_family: product.fragrance_family || null,
      inspired_by: product.inspired_by ? product.inspired_by.trim() : null,
      top_notes: product.top_notes || null,
      heart_notes: product.heart_notes || null,
      base_notes: product.base_notes || null,
      volume_ml: Number(product.volume_ml) || 50,
      stock_quantity: Number(product.stock_quantity) || 0,
      sku: product.sku || `ALZ-${Math.floor(1000 + Math.random() * 9000)}`,
      is_bestseller: !!product.is_bestseller,
      is_new_arrival: !!product.is_new_arrival,
      is_featured: !!product.is_featured,
      is_active: product.is_active !== undefined ? product.is_active : true,
    };

    let { data: savedProduct, error: pError } = await supabase
      .from('products')
      .upsert(dbPayload)
      .select('*, categories(name)')
      .single();

    // If optional column 'inspired_by' is not yet in Supabase table, strip and retry safely
    if (pError && pError.message && pError.message.includes('inspired_by')) {
      delete dbPayload.inspired_by;
      const retry = await supabase.from('products').upsert(dbPayload).select('*, categories(name)').single();
      savedProduct = retry.data;
      pError = retry.error;
    }

    if (pError) {
      console.error('Supabase product upsert error:', pError);
      return res.status(500).json({ error: pError.message });
    }

    // Attach prices, category_name, and clean description to return object
    if (savedProduct) {
      savedProduct.category_name = savedProduct.categories?.name || product.category_name || undefined;
      savedProduct.price = p50;
      savedProduct.sale_price = sp50;
      savedProduct.price_50ml = p50;
      savedProduct.sale_price_50ml = sp50;
      savedProduct.price_100ml = p100;
      savedProduct.sale_price_100ml = sp100;
      savedProduct.description = cleanDesc;
    }

    // Handle product images if provided (deduplicate by URL so repeated saves never double rows)
    let savedImages = [];
    if (product.images && Array.isArray(product.images) && product.images.length > 0) {
      const seenUrls = new Set();
      const dedupedImages = [];
      for (const img of product.images) {
        const url = (typeof img === 'string' ? img : img?.image_url || '').trim();
        if (!url || seenUrls.has(url)) continue;
        seenUrls.add(url);
        dedupedImages.push({
          product_id: productId,
          image_url: url,
          alt_text: (typeof img === 'object' && img?.alt_text) || product.name,
          display_order: dedupedImages.length + 1,
          is_primary: dedupedImages.length === 0,
        });
      }

      if (dedupedImages.length > 0) {
        await supabase.from('product_images').delete().eq('product_id', productId);
        const { data: imgData, error: imgError } = await supabase
          .from('product_images')
          .insert(dedupedImages)
          .select('*');

        if (!imgError && imgData) {
          savedImages = imgData;
        }
      }
    }

    return res.json({
      success: true,
      product: {
        ...savedProduct,
        images: savedImages,
      },
    });
  } catch (err) {
    console.error('Save product endpoint error:', err);
    return res.status(500).json({ error: err.message || 'Failed to save product' });
  }
});

app.delete('/api/admin/products/:id', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isValidUUID(id)) return res.status(400).json({ error: 'Valid UUID product identifier is required.' });

    if (supabase) {
      // product_images and wishlist cascade automatically; order_items sets product_id to NULL to preserve order history
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) {
        const statusCode = error.code === '23503' ? 409 : 500;
        return res.status(statusCode).json({ error: error.message });
      }
    }

    return res.json({ success: true, id });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// --- 5B. BROADCAST NEW RELEASE TO VIP CIRCLE SUBSCRIBERS ---
app.post('/api/admin/broadcast-new-release', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { product } = req.body;
    if (!product || !product.name) {
      return res.status(400).json({ success: false, error: 'Product details are required for broadcast.' });
    }

    if (!supabase) {
      return res.status(500).json({ success: false, error: 'Database service is currently unavailable.' });
    }

    // 1. Fetch active deduplicated subscribers from store_settings
    const subscriberList = await readSubscribersFromDb();
    const activeEmails = Array.from(
      new Set(
        subscriberList
          .filter((s) => s.status !== 'unsubscribed')
          .map((s) => s.email)
          .filter(Boolean)
      )
    );

    if (activeEmails.length === 0) {
      return res.json({
        success: true,
        count: 0,
        total: 0,
        failed: 0,
        message: 'No active subscribers found in the Aleez Circle yet. New subscribers who join will receive future announcements.',
      });
    }

    // 2. Broadcast release email to all active members concurrently
    const results = await Promise.allSettled(
      activeEmails.map((email) => sendNewReleaseBroadcastEmail({ product, email }))
    );

    const sentCount = results.filter((r) => r.status === 'fulfilled' && r.value?.success).length;
    const failedCount = activeEmails.length - sentCount;

    if (sentCount === 0) {
      const firstError = results.find((r) => r.status === 'fulfilled' && !r.value?.success)?.value?.error;
      const errDetail =
        typeof firstError === 'string'
          ? firstError
          : firstError?.message || 'Email provider rejected the broadcast. Check RESEND_API_KEY and verified sender domain.';
      return res.status(502).json({
        success: false,
        count: 0,
        total: activeEmails.length,
        failed: failedCount,
        error: errDetail,
      });
    }

    return res.json({
      success: true,
      count: sentCount,
      total: activeEmails.length,
      failed: failedCount,
      message:
        failedCount > 0
          ? `Sent to ${sentCount} of ${activeEmails.length} active subscribers (${failedCount} failed).`
          : `Successfully broadcasted release announcement to ${sentCount} subscriber${sentCount === 1 ? '' : 's'}!`,
    });
  } catch (err) {
    console.error('[Broadcast] Unexpected broadcast error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Internal server error while broadcasting.' });
  }
});

// --- 6. ADMIN CATEGORY MANAGEMENT ---
app.post('/api/admin/categories', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { category } = req.body;
    if (!category || !category.name) {
      return res.status(400).json({ error: 'Category name is required' });
    }

    if (!supabase) return res.status(503).json({ error: 'Supabase offline' });

    const catId = category.id && isValidUUID(category.id) ? category.id : crypto.randomUUID();
    const slug =
      category.slug ||
      category.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

    const dbCategory = {
      id: catId,
      name: category.name.trim(),
      slug,
      description: category.description || '',
      image_url:
        category.image_url ||
        'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80',
      display_order: Number(category.display_order) || 1,
      is_active: category.is_active !== undefined ? category.is_active : true,
    };

    const { data, error } = await supabase
      .from('categories')
      .upsert(dbCategory)
      .select('*')
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true, category: data });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/categories/:id', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isValidUUID(id)) return res.status(400).json({ error: 'Valid UUID category identifier is required.' });
    if (supabase) {
      const { error } = await supabase.from('categories').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });
    }
    return res.json({ success: true, id });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// --- 7. ADMIN HOMEPAGE CONTENT MANAGEMENT ---
app.get('/api/admin/homepage', async (req, res) => {
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'homepage')
        .single();
      if (!error && data && data.value) {
        return res.json({ success: true, content: data.value });
      }
    }
    return res.json({ success: true, content: null });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/homepage', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { content } = req.body;
    if (!content) {
      return res.status(400).json({ error: 'Homepage content is required' });
    }
    if (supabase) {
      const { data, error } = await supabase
        .from('store_settings')
        .upsert({ key: 'homepage', value: content })
        .select('*')
        .single();
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ success: true, content: data?.value || content });
    }
    return res.json({ success: true, content });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// --- 7B. ADMIN SETTINGS, COUPONS & SUBSCRIBERS MANAGEMENT ---
const SECRET_SETTINGS_KEYS = [
  'shiprocket_email',
  'shiprocket_password',
  'shiprocket',
  'whatsapp_access_token',
  'whatsapp_phone_number_id',
  'whatsapp_bsp_api_key',
  'whatsapp_bsp_endpoint',
  'razorpay_key_secret',
  'phonepe_client_secret',
  'phonepe_salt_key',
];

const stripSettingsSecrets = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const clean = { ...raw };
  for (const k of SECRET_SETTINGS_KEYS) {
    delete clean[k];
  }
  return clean;
};

app.get('/api/admin/integrations/status', adminLimiter, requireAdmin, async (req, res) => {
  const srEmail = (process.env.SHIPROCKET_EMAIL || '').trim();
  const srPass = (process.env.SHIPROCKET_PASSWORD || '').trim();
  const shiprocketConfigured =
    Boolean(srEmail && srPass) &&
    !srEmail.includes('example.com') &&
    !srPass.includes('your_');

  const metaToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const metaPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const bspKey = (process.env.WHATSAPP_BSP_API_KEY || '').trim();
  const bspEndpoint = (process.env.WHATSAPP_BSP_ENDPOINT || '').trim();

  const phonepeCfg = getPhonePeConfig();
  return res.json({
    success: true,
    shiprocket: {
      configured: shiprocketConfigured,
    },
    whatsapp: {
      metaConfigured: Boolean(metaToken && metaPhoneId),
      bspConfigured: Boolean(bspKey && bspEndpoint),
    },
    phonepe: {
      configured: !phonepeCfg.isMock,
      mode: phonepeCfg.mode,
      env: phonepeCfg.env,
    },
    resend: {
      configured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    },
  });
});

app.post('/api/admin/settings', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { settings } = req.body;
    if (!settings) {
      return res.status(400).json({ error: 'Settings payload is required.' });
    }
    const cleanSettings = stripSettingsSecrets(settings);
    if (supabase) {
      const { data, error } = await supabase
        .from('store_settings')
        .upsert({ key: 'general', value: cleanSettings }, { onConflict: 'key' })
        .select('*')
        .single();
      if (error) return res.status(500).json({ error: error.message });
      return res.json({ success: true, settings: stripSettingsSecrets(data?.value || cleanSettings) });
    }
    return res.json({ success: true, settings: cleanSettings });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/coupons', async (req, res) => {
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'coupons')
        .maybeSingle();
      if (!error && Array.isArray(data?.value)) {
        const publicCoupons = data.value
          .filter((c) => {
            if (!c || c.is_active === false || c.visibility === 'private') return false;
            if (c.expires_at && new Date(c.expires_at).getTime() < Date.now()) return false;
            const maxUses = c.max_uses !== null && c.max_uses !== undefined ? Number(c.max_uses) : 0;
            if (maxUses > 0 && Number(c.usage_count || 0) >= maxUses) return false;
            return true;
          })
          .map(sanitizePublicCoupon);
        return res.json({ success: true, coupons: publicCoupons });
      }
    }
    return res.json({ success: true, coupons: null });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/coupons/validate', async (req, res) => {
  try {
    const rawCode = String(req.body?.code || '').trim().toUpperCase();
    const subtotal = Number(req.body?.subtotal) || 0;
    if (!rawCode) {
      return res.status(400).json({ valid: false, error: 'Please enter a coupon code.' });
    }

    const authUser = await getAuthenticatedUser(req);
    if (supabase && !authUser) {
      return res.status(401).json({
        valid: false,
        requiresAuth: true,
        error: 'Please sign in to your account to apply coupon codes.',
      });
    }

    if (supabase) {
      const { data, error } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'coupons')
        .maybeSingle();
      if (!error && Array.isArray(data?.value)) {
        const match = data.value.find((c) => c && c.code && c.code.toUpperCase() === rawCode);
        const eligibility = evaluateCouponEligibility({
          coupon: match,
          subtotal,
          userId: authUser?.id || null,
        });
        if (!eligibility.valid) {
          return res.json({ valid: false, error: eligibility.error });
        }
        return res.json({
          valid: true,
          coupon: sanitizePublicCoupon(match),
        });
      }
    }
    return res.json({ valid: false, notConfigured: true });
  } catch (err) {
    return res.status(500).json({ valid: false, error: err.message });
  }
});

app.get('/api/admin/coupons', adminLimiter, requireAdmin, async (req, res) => {
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'coupons')
        .maybeSingle();
      if (!error && Array.isArray(data?.value)) {
        return res.json({ success: true, coupons: data.value });
      }
    }
    return res.json({ success: true, coupons: null });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/coupons', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { coupons } = req.body;
    if (!Array.isArray(coupons)) {
      return res.status(400).json({ error: 'Coupons array is required.' });
    }

    let normalizedCoupons = coupons;
    if (supabase) {
      // Preserve server-tracked used_by map unless admin explicitly reset usage_count to 0
      const { data: existingRow } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'coupons')
        .maybeSingle();
      const existingByCode = new Map();
      if (Array.isArray(existingRow?.value)) {
        for (const item of existingRow.value) {
          if (item?.code) existingByCode.set(item.code.toUpperCase(), item);
        }
      }

      normalizedCoupons = coupons.map((c) => {
        if (!c || !c.code) return c;
        const codeKey = String(c.code).trim().toUpperCase();
        const prev = existingByCode.get(codeKey);
        const maxUses =
          c.max_uses !== null && c.max_uses !== undefined && Number(c.max_uses) > 0
            ? Math.floor(Number(c.max_uses))
            : null;
        const maxPerUser =
          c.max_uses_per_user !== null && c.max_uses_per_user !== undefined && Number(c.max_uses_per_user) > 0
            ? Math.floor(Number(c.max_uses_per_user))
            : null;
        const explicitUsage = c.usage_count !== undefined && c.usage_count !== null ? Math.max(0, Math.floor(Number(c.usage_count))) : (Number(prev?.usage_count) || 0);
        const preservedUsedBy =
          c.used_by && typeof c.used_by === 'object'
            ? c.used_by
            : explicitUsage === 0
            ? {}
            : prev?.used_by || {};

        return {
          ...c,
          code: codeKey,
          max_uses: maxUses,
          max_uses_per_user: maxPerUser,
          usage_count: explicitUsage,
          used_by: preservedUsedBy,
        };
      });

      const { error } = await supabase
        .from('store_settings')
        .upsert({ key: 'coupons', value: normalizedCoupons, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (error) return res.status(500).json({ error: error.message });
    }
    return res.json({ success: true, coupons: normalizedCoupons });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/subscribers', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const subscribers = await readSubscribersFromDb();
    const active = subscribers.filter((s) => s.status !== 'unsubscribed').length;
    const unsubscribed = subscribers.length - active;
    return res.json({
      success: true,
      subscribers,
      summary: { total: subscribers.length, active, unsubscribed },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/subscribers', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const rawEmail = req.body?.email;
    if (!rawEmail || typeof rawEmail !== 'string') {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }
    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!NEWSLETTER_EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }

    const current = await readSubscribersFromDb();
    const now = new Date().toISOString();
    const existingIdx = current.findIndex((s) => s.email === cleanEmail);
    let updated;

    if (existingIdx >= 0) {
      updated = [...current];
      const reactivated = {
        ...updated[existingIdx],
        email: cleanEmail,
        status: 'active',
        subscribed_at: updated[existingIdx].subscribed_at || now,
        resubscribed_at: now,
      };
      delete reactivated.unsubscribed_at;
      delete reactivated.unsubscribe_reason;
      updated[existingIdx] = reactivated;
    } else {
      updated = [
        { email: cleanEmail, status: 'active', subscribed_at: now, source: 'admin' },
        ...current,
      ];
    }

    const saved = await writeSubscribersToDb(updated);
    const active = saved.filter((s) => s.status !== 'unsubscribed').length;
    return res.json({
      success: true,
      subscribers: saved,
      summary: { total: saved.length, active, unsubscribed: saved.length - active },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/subscribers', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const rawEmail = req.body?.email;
    const nextStatus = req.body?.status;
    if (!rawEmail || typeof rawEmail !== 'string' || !['active', 'unsubscribed'].includes(nextStatus)) {
      return res.status(400).json({ success: false, error: 'Valid email and status (active or unsubscribed) are required.' });
    }
    const cleanEmail = rawEmail.trim().toLowerCase();
    const current = await readSubscribersFromDb();
    const idx = current.findIndex((s) => s.email === cleanEmail);
    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'Subscriber not found.' });
    }

    const now = new Date().toISOString();
    const updated = [...current];
    if (nextStatus === 'active') {
      const entry = { ...updated[idx], status: 'active', resubscribed_at: now };
      delete entry.unsubscribed_at;
      delete entry.unsubscribe_reason;
      updated[idx] = entry;
    } else {
      updated[idx] = {
        ...updated[idx],
        status: 'unsubscribed',
        unsubscribed_at: now,
        unsubscribe_reason: 'Updated by admin',
      };
    }

    const saved = await writeSubscribersToDb(updated);
    const active = saved.filter((s) => s.status !== 'unsubscribed').length;
    return res.json({
      success: true,
      subscribers: saved,
      summary: { total: saved.length, active, unsubscribed: saved.length - active },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/subscribers', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const rawEmail = req.body?.email || req.query?.email;
    if (!rawEmail || typeof rawEmail !== 'string') {
      return res.status(400).json({ success: false, error: 'Subscriber email is required.' });
    }
    const cleanEmail = rawEmail.trim().toLowerCase();
    const current = await readSubscribersFromDb();
    const filtered = current.filter((s) => s.email !== cleanEmail);
    if (filtered.length === current.length) {
      return res.status(404).json({ success: false, error: 'Subscriber not found.' });
    }

    const saved = await writeSubscribersToDb(filtered);
    const active = saved.filter((s) => s.status !== 'unsubscribed').length;
    return res.json({
      success: true,
      subscribers: saved,
      summary: { total: saved.length, active, unsubscribed: saved.length - active },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// --- 7C. CUSTOMER RATINGS & REVIEWS APIS ---
let memoryReviews = [];

const getStoredReviews = async () => {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'reviews')
        .maybeSingle();
      if (!error && Array.isArray(data?.value)) {
        return data.value;
      }
    } catch (e) {
      console.warn('Error fetching reviews from store_settings:', e.message);
    }
  }
  return memoryReviews;
};

const saveStoredReviews = async (reviewsList) => {
  memoryReviews = reviewsList;
  if (supabase) {
    const { error } = await supabase
      .from('store_settings')
      .upsert({ key: 'reviews', value: reviewsList }, { onConflict: 'key' });
    if (error) throw new Error(error.message);
  }
};

const syncProductRatingStats = async (productId, allReviews) => {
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
  } catch (e) {
    console.warn('Could not sync product aggregate rating:', e.message);
  }
};

const sanitizePublicReview = (r) => ({
  id: r.id,
  product_id: r.product_id,
  product_name: r.product_name,
  product_slug: r.product_slug,
  reviewer_name: r.reviewer_name,
  rating: r.rating,
  title: r.title,
  comment: r.comment,
  longevity_rating: r.longevity_rating,
  sillage_rating: r.sillage_rating,
  photos: Array.isArray(r.photos) ? r.photos : [],
  is_verified_buyer: !!r.is_verified_buyer,
  status: r.status,
  featured_on_home: !!r.featured_on_home,
  helpful_count: Number(r.helpful_count) || 0,
  admin_reply: r.admin_reply || '',
  admin_replied_at: r.admin_replied_at || '',
  created_at: r.created_at,
});

app.get('/api/reviews', async (req, res) => {
  try {
    const { productId, featured } = req.query;
    const all = await getStoredReviews();
    let approved = all.filter((r) => r && r.status === 'approved');
    if (productId) {
      approved = approved.filter((r) => r.product_id === String(productId));
    }
    if (featured === 'true') {
      const explicitFeatured = approved.filter((r) => r.featured_on_home);
      approved = explicitFeatured.length > 0 ? explicitFeatured : approved.filter((r) => r.rating >= 4);
    }
    approved.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return res.json({ success: true, reviews: approved.map(sanitizePublicReview) });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/reviews/upload-photo', reviewLimiter, async (req, res) => {
  try {
    const { fileData, fileName, contentType } = req.body;
    if (!fileData) {
      return res.status(400).json({ success: false, error: 'Image data is required.' });
    }
    if (!supabase) {
      return res.json({ success: true, url: fileData });
    }
    const base64Content = String(fileData).replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64Content, 'base64');
    if (buffer.length > 3 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: 'Review photo must be under 3MB.' });
    }
    const rawExt = (String(fileName || 'photo.jpg').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(rawExt) ? rawExt : 'jpg';
    const filePath = `reviews/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${safeExt}`;

    const { error } = await supabase.storage
      .from('product-images')
      .upload(filePath, buffer, {
        contentType: contentType || 'image/jpeg',
        upsert: true,
      });

    if (error) {
      return res.status(500).json({ success: false, error: error.message });
    }
    const { data: publicData } = supabase.storage.from('product-images').getPublicUrl(filePath);
    return res.json({ success: true, url: publicData.publicUrl });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || 'Failed to upload review photo' });
  }
});

app.post('/api/reviews', reviewLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const productId = sanitizeText(body.product_id || '', 100);
    const reviewerName = sanitizeText(body.reviewer_name || '', 80);
    const reviewerEmail = body.reviewer_email ? sanitizeEmail(body.reviewer_email) : '';
    const orderNumber = body.order_number
      ? sanitizeText(String(body.order_number).trim().replace(/^#/, '').toUpperCase(), 40)
      : '';
    const rating = Math.min(5, Math.max(1, parseInt(body.rating, 10) || 5));
    const longevityRating = body.longevity_rating ? Math.min(5, Math.max(1, parseInt(body.longevity_rating, 10))) : undefined;
    const sillageRating = body.sillage_rating ? Math.min(5, Math.max(1, parseInt(body.sillage_rating, 10))) : undefined;
    const title = body.title ? sanitizeText(body.title, 120) : '';
    const comment = sanitizeMultiline(body.comment || '', 1500);
    const photos = Array.isArray(body.photos)
      ? body.photos.filter((u) => typeof u === 'string' && u.length > 0).slice(0, 3)
      : [];

    if (!productId || !reviewerName || !comment) {
      return res.status(400).json({ success: false, error: 'Product, your name, and review comment are required.' });
    }

    // Check store settings for moderation mode & reward coupon
    let moderationMode = 'smart_auto';
    let rewardCouponCode = '';
    let isVerifiedBuyer = false;
    let resolvedProductName = sanitizeText(body.product_name || '', 120);
    let resolvedProductSlug = sanitizeText(body.product_slug || '', 120);

    if (supabase) {
      const { data: genData } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'general')
        .maybeSingle();

      if (genData?.value) {
        if (genData.value.reviews_enabled === false) {
          return res.status(403).json({ success: false, error: 'Product reviews are currently disabled.' });
        }
        moderationMode = genData.value.reviews_moderation_mode || 'smart_auto';
        rewardCouponCode = genData.value.reviews_reward_coupon_code || '';
      }

      if (!resolvedProductName || !resolvedProductSlug) {
        try {
          const { data: prodRow } = await supabase
            .from('products')
            .select('name, slug')
            .eq('id', productId)
            .maybeSingle();
          if (prodRow) {
            if (!resolvedProductName) resolvedProductName = prodRow.name || '';
            if (!resolvedProductSlug) resolvedProductSlug = prodRow.slug || '';
          }
        } catch (e) {}
      }

      // Automatic Verified Buyer check against real orders
      if (orderNumber || reviewerEmail) {
        try {
          let orderMatch = null;
          if (orderNumber) {
            const { data } = await supabase
              .from('orders')
              .select('id, payment_status')
              .ilike('order_number', orderNumber)
              .maybeSingle();
            if (data && data.payment_status !== 'failed' && data.payment_status !== 'refunded') {
              orderMatch = data;
            }
          }
          if (!orderMatch && reviewerEmail) {
            const { data } = await supabase
              .from('orders')
              .select('id, payment_status')
              .ilike('customer_email', reviewerEmail)
              .eq('payment_status', 'paid')
              .limit(1);
            orderMatch = Array.isArray(data) && data.length > 0 ? data[0] : null;
          }
          if (orderMatch) {
            isVerifiedBuyer = true;
          }
        } catch (e) {}
      }
    }

    let status = 'pending';
    if (moderationMode === 'auto_all') {
      status = 'approved';
    } else if (moderationMode === 'smart_auto') {
      status = isVerifiedBuyer || rating >= 4 ? 'approved' : 'pending';
    }

    const newReview = {
      id: `rev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      product_id: productId,
      product_name: resolvedProductName,
      product_slug: resolvedProductSlug,
      reviewer_name: reviewerName,
      reviewer_email: reviewerEmail,
      order_number: orderNumber,
      rating,
      title,
      comment,
      longevity_rating: longevityRating,
      sillage_rating: sillageRating,
      photos,
      is_verified_buyer: isVerifiedBuyer,
      status,
      featured_on_home: false,
      helpful_count: 0,
      created_at: new Date().toISOString(),
    };

    const existing = await getStoredReviews();
    const updated = [newReview, ...existing];
    await saveStoredReviews(updated);

    if (status === 'approved') {
      await syncProductRatingStats(productId, updated);
    }

    return res.json({
      success: true,
      review: sanitizePublicReview(newReview),
      autoApproved: status === 'approved',
      rewardCouponCode: photos.length > 0 && rewardCouponCode ? rewardCouponCode : '',
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || 'Failed to submit review' });
  }
});

app.post('/api/reviews/:id/helpful', reviewLimiter, async (req, res) => {
  try {
    const { id } = req.params;
    const all = await getStoredReviews();
    const idx = all.findIndex((r) => r.id === id);
    if (idx === -1) return res.status(404).json({ success: false, error: 'Review not found' });

    all[idx] = {
      ...all[idx],
      helpful_count: (Number(all[idx].helpful_count) || 0) + 1,
    };
    await saveStoredReviews(all);
    return res.json({ success: true, helpful_count: all[idx].helpful_count });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/reviews', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const all = await getStoredReviews();
    all.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return res.json({ success: true, reviews: all });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/reviews', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { review } = req.body || {};
    if (!review || !review.product_id || !review.reviewer_name || !review.comment) {
      return res.status(400).json({ success: false, error: 'Product, reviewer name, and comment are required.' });
    }

    const all = await getStoredReviews();
    const idx = review.id ? all.findIndex((r) => r.id === review.id) : -1;

    const savedItem = {
      ...(idx >= 0 ? all[idx] : {}),
      id: review.id || `rev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      product_id: String(review.product_id),
      product_name: review.product_name || (idx >= 0 ? all[idx].product_name : ''),
      product_slug: review.product_slug || (idx >= 0 ? all[idx].product_slug : ''),
      reviewer_name: sanitizeText(review.reviewer_name, 80),
      reviewer_email: review.reviewer_email ? sanitizeEmail(review.reviewer_email) : (idx >= 0 ? all[idx].reviewer_email : ''),
      order_number: review.order_number ? sanitizeText(review.order_number, 40) : (idx >= 0 ? all[idx].order_number : ''),
      rating: Math.min(5, Math.max(1, Number(review.rating) || 5)),
      title: review.title ? sanitizeText(review.title, 120) : '',
      comment: sanitizeMultiline(review.comment, 1500),
      longevity_rating: review.longevity_rating ? Math.min(5, Math.max(1, Number(review.longevity_rating))) : undefined,
      sillage_rating: review.sillage_rating ? Math.min(5, Math.max(1, Number(review.sillage_rating))) : undefined,
      photos: Array.isArray(review.photos) ? review.photos.slice(0, 3) : [],
      is_verified_buyer: review.is_verified_buyer !== undefined ? !!review.is_verified_buyer : true,
      status: review.status || 'approved',
      featured_on_home: !!review.featured_on_home,
      helpful_count: Number(review.helpful_count ?? (idx >= 0 ? all[idx].helpful_count : 0)) || 0,
      admin_reply: review.admin_reply !== undefined ? sanitizeMultiline(review.admin_reply, 800) : (idx >= 0 ? all[idx].admin_reply : ''),
      admin_replied_at:
        review.admin_reply !== undefined
          ? (review.admin_reply ? new Date().toISOString() : '')
          : (idx >= 0 ? all[idx].admin_replied_at : undefined),
      created_at: review.created_at || (idx >= 0 ? all[idx].created_at : new Date().toISOString()),
    };

    if (idx >= 0) {
      all[idx] = savedItem;
    } else {
      all.unshift(savedItem);
    }

    await saveStoredReviews(all);
    await syncProductRatingStats(savedItem.product_id, all);
    return res.json({ success: true, review: savedItem });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/reviews/:id', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const all = await getStoredReviews();
    const target = all.find((r) => r.id === id);
    const filtered = all.filter((r) => r.id !== id);
    await saveStoredReviews(filtered);
    if (target?.product_id) {
      await syncProductRatingStats(target.product_id, filtered);
    }
    return res.json({ success: true, id });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// --- 7. SHIPROCKET LOGISTICS & DELIVERY APIS ---

// Test Shiprocket API Connection (uses server env vars; optional credentials evaluated in memory only)
app.post('/api/shipping/shiprocket/test-connection', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const authResult = await getShiprocketToken(
      email && password ? { email, password } : {}
    );
    if (authResult.token) {
      return res.json({ success: true, message: 'Connected to Shiprocket successfully!' });
    }
    return res.status(400).json({
      success: false,
      isMock: authResult.isMock,
      error: authResult.error || 'Shiprocket server credentials (SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD) are not configured.',
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Calculate Live Courier Shipping Rates by Delivery Pincode
app.get('/api/shipping/calculate-rates', async (req, res) => {
  try {
    const { pincode, weight } = req.query;
    if (!pincode || !/^\d{6}$/.test(String(pincode).trim())) {
      return res.status(400).json({ success: false, error: 'A valid 6-digit delivery pincode is required.' });
    }

    let pickupPincode = process.env.SHIPROCKET_PICKUP_PINCODE || '608306';

    if (supabase) {
      const { data: generalSettings } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'general')
        .maybeSingle();

      const val = generalSettings?.value || {};
      if (val.shiprocket_pickup_pincode || val.pickup_pincode) {
        pickupPincode = val.shiprocket_pickup_pincode || val.pickup_pincode;
      }
    }

    const rates = await calculateShiprocketRates({
      pickupPincode,
      deliveryPincode: String(pincode).trim(),
      weight: Number(weight) || 0.45,
    });

    return res.json(rates);
  } catch (err) {
    console.error('Shiprocket rates endpoint error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Create Shiprocket Order / Allocate Courier
app.post('/api/shipping/shiprocket/create-order', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { order, credentials } = req.body;
    if (!order || !order.order_number) {
      return res.status(400).json({ error: 'Order details are required.' });
    }

    const safeOpts = { pickupLocation: credentials?.pickupLocation || process.env.SHIPROCKET_PICKUP_LOCATION || 'Primary' };
    const shipmentResult = await createShiprocketOrder(order, safeOpts);
    if (!shipmentResult.success) {
      return res.status(400).json({ error: shipmentResult.error || 'Failed to dispatch shipment.' });
    }

    // Persist AWB & shipment info if database is active
    if (supabase && shipmentResult.awb_code) {
      const { error: shipUpdateErr } = await supabase
        .from('orders')
        .update({
          order_status: 'shipped',
          awb_code: shipmentResult.awb_code,
          courier_name: shipmentResult.courier_name,
          tracking_url: shipmentResult.tracking_url,
          shiprocket_order_id: shipmentResult.order_id,
          shiprocket_shipment_id: shipmentResult.shipment_id,
        })
        .eq('order_number', order.order_number);
      if (shipUpdateErr) {
        console.warn('Supabase AWB update notice:', shipUpdateErr.message);
      }
    }

    return res.json({
      success: true,
      data: shipmentResult,
    });
  } catch (err) {
    console.error('Shiprocket order creation API error:', err);
    return res.status(500).json({ error: err.message || 'Error creating Shiprocket order.' });
  }
});

// Generate Shipping Label PDF
app.post('/api/shipping/shiprocket/generate-label', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { shipmentId } = req.body;
    if (!shipmentId) {
      return res.status(400).json({ error: 'Shipment ID is required.' });
    }

    const labelResult = await generateShippingLabel(shipmentId, {});
    return res.json(labelResult);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Track Shipment by AWB
app.get('/api/shipping/shiprocket/track/:awbCode', async (req, res) => {
  try {
    const { awbCode } = req.params;
    if (!awbCode) {
      return res.status(400).json({ error: 'AWB code is required.' });
    }

    const trackResult = await trackShipment(awbCode);
    return res.json(trackResult);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// --- 8. AUTOMATED WHATSAPP NOTIFICATION & ABANDONED CART APIS ---
const abandonedCartsMap = new Map();

// Record Abandoned Cart Lead (persisted to Supabase store_settings for serverless reliability)
app.post('/api/whatsapp/record-abandoned-cart', async (req, res) => {
  try {
    const { name, phone, email, items, total } = req.body;
    const cleanPhone = sanitizePhone(phone || '');
    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
      return res.status(400).json({ error: 'Valid phone number required' });
    }

    const lead = {
      id: `cart_${Date.now()}`,
      name: sanitizeText(name || 'Valued Client', 60),
      phone: cleanPhone,
      email: sanitizeEmail(email || ''),
      items: Array.isArray(items) ? items.slice(0, 20) : [],
      total: Number(total) || 0,
      updated_at: new Date().toISOString(),
    };

    abandonedCartsMap.set(cleanPhone, lead);

    if (supabase) {
      try {
        const { data: existing } = await supabase
          .from('store_settings')
          .select('value')
          .eq('key', 'abandoned_carts')
          .maybeSingle();
        const list = Array.isArray(existing?.value) ? existing.value : [];
        const filtered = list.filter((l) => l && l.phone !== cleanPhone);
        const updatedList = [lead, ...filtered].slice(0, 100);
        await supabase
          .from('store_settings')
          .upsert({ key: 'abandoned_carts', value: updatedList, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      } catch (dbErr) {
        console.warn('[AbandonedCart] DB persist warning:', dbErr.message);
      }
    }

    return res.json({ success: true, lead });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// List Abandoned Carts (Admin only)
app.get('/api/whatsapp/abandoned-carts', adminLimiter, requireAdmin, async (req, res) => {
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from('store_settings')
        .select('value')
        .eq('key', 'abandoned_carts')
        .maybeSingle();
      if (!error && Array.isArray(data?.value)) {
        return res.json({ success: true, leads: data.value });
      }
    }
    const leads = Array.from(abandonedCartsMap.values()).reverse();
    return res.json({ success: true, leads });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Send WhatsApp Notification (Manual or System trigger)
app.post('/api/whatsapp/send', adminLimiter, requireAdmin, async (req, res) => {
  try {
    const { type, payload } = req.body;
    if (!type || !payload) {
      return res.status(400).json({ error: 'Notification type and payload are required.' });
    }

    const result = await sendWhatsAppNotification(type, payload, {});
    return res.json(result);
  } catch (err) {
    console.error('[WhatsApp API Error]:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Serve frontend build in production
const distPath = path.resolve(__dirname, '../dist');
app.use(express.static(distPath));

// --- CENTRALIZED SECURE ERROR HANDLER ---
app.use((err, req, res, next) => {
  if (err.message && err.message.includes('CORS')) {
    return res.status(403).json({ error: 'CORS Access Denied: Origin unauthorized.' });
  }

  // Handle JSON parsing errors
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Malformed JSON payload.' });
  }

  console.error('[API Error]', err);
  const isProd = process.env.NODE_ENV === 'production';
  return res.status(err.status || 500).json({
    error: isProd ? 'Internal server error occurred.' : (err.message || 'Internal error'),
  });
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'API route not found' });
  }
  res.sendFile(path.join(distPath, 'index.html'), (err) => {
    if (err) {
      res.status(200).send('Aleez Perfumes Backend API is active. Run Vite for frontend in dev.');
    }
  });
});

// Only start server listener if executed directly (not in Vercel serverless environment)
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`✨ Aleez Perfumes Server running on http://localhost:${PORT}`);
    console.log(`🔒 PhonePe Business Gateway: ${initialPhonePeConfig.isMock ? 'Simulation / Dev Mode' : `Live (${initialPhonePeConfig.mode.toUpperCase()} / ${initialPhonePeConfig.env})`}`);
    console.log(`🗄️ Supabase status: ${supabase ? 'Live Connected' : 'Local Fallback Active'}`);
  });
}

export default app;
