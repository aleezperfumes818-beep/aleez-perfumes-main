export interface ProductImage {
  id: string;
  product_id?: string;
  image_url: string;
  alt_text?: string;
  display_order: number;
  is_primary: boolean;
}

export interface ProductSizeOption {
  size: string; // e.g. "200ml", "50ml", "100ml", "250g"
  label?: string; // e.g. "Luxury Jar", "Artisanal Flacon", "Best Value"
  price: number; // Catalog / regular price
  sale_price?: number | null; // Discounted price
  sublabel?: string; // e.g. "Deep daily hydration", "4–6 months wear"
  sprays_info?: string; // e.g. "200 ML / 6.7 FL. OZ.", "~500 Luxury Sprays"
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  category_id: string;
  category_name?: string;
  price: number;
  sale_price?: number | null;
  price_50ml?: number;
  sale_price_50ml?: number | null;
  price_100ml?: number;
  sale_price_100ml?: number | null;
  size_options?: ProductSizeOption[];
  size_selector_type?: 'standard_flacon' | 'single' | 'custom';
  volume_label?: string; // e.g. "200 ML", "50 ML", "250 G"
  description: string;
  fragrance_family?: string;
  inspired_by?: string;
  top_notes?: string;
  heart_notes?: string;
  base_notes?: string;
  sillage_fit?: 'intimate' | 'signature' | 'intense' | string;
  longevity_hours?: string;
  projection_level?: string;
  season?: string;
  gender?: 'Unisex' | 'Pour Homme' | 'Pour Femme' | string;
  volume_ml: number;
  stock_quantity: number;
  sku: string;
  is_bestseller: boolean;
  is_new_arrival: boolean;
  is_featured: boolean;
  is_active: boolean;
  rating: number;
  review_count: number;
  images: ProductImage[];
  created_at?: string;
  updated_at?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  image_url?: string;
  display_order: number;
  is_active: boolean;
  product_count?: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selected_size?: string;
  selected_price?: number;
}

export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export interface OrderItem {
  id?: string;
  order_id?: string;
  product_id: string;
  product_name: string;
  product_image?: string;
  unit_price: number;
  quantity: number;
  total_price: number;
  selected_size?: string;
}

export interface Coupon {
  id?: string;
  code: string;
  discount_type: 'percentage' | 'fixed' | 'free_shipping';
  discount_value: number; // e.g. 10 for 10%, 200 for ₹200
  min_order_amount?: number;
  description: string;
  is_active?: boolean;
  usage_count?: number;
  created_at?: string;
  visibility?: 'public' | 'private'; // 'public' for checkout offers, 'private' for individual store credit / VIP codes
  expires_at?: string; // ISO date string, e.g. 6 months validity
  customer_name?: string; // Optional customer name for private store credits
  customer_phone?: string; // Optional customer WhatsApp/mobile
  order_reference?: string; // Original order ID e.g. ALZ-123456
  original_amount?: number; // Original product value before deductions
  return_fee_deducted?: number; // Deduction e.g. ₹100
}

export interface Order {
  id: string;
  order_number: string;
  user_id?: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: string;
  shipping_city: string;
  shipping_state: string;
  shipping_pincode: string;
  subtotal: number;
  shipping_charge: number;
  discount_amount?: number;
  coupon_code?: string;
  total_amount: number;
  payment_method: 'razorpay';
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
  notes?: string;
  items: OrderItem[];
  created_at: string;
  updated_at?: string;
  shiprocket_order_id?: number | string;
  shiprocket_shipment_id?: number | string;
  awb_code?: string;
  courier_name?: string;
  tracking_url?: string;
  shipping_label_url?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone?: string;
  role: 'customer' | 'admin';
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  created_at?: string;
}

export interface AdminTeamMember {
  id: string;
  email: string;
  full_name: string;
  title: 'Super Admin' | 'Store Manager' | 'Order Dispatcher';
  phone?: string;
  is_primary?: boolean;
  created_at: string;
}

export interface StoreSettings {
  brand_name: string;
  tagline: string;
  description: string;
  phone: string;
  whatsapp: string;
  email: string;
  instagram: string;
  instagram_url: string;
  currency: string;
  currency_symbol: string;
  free_shipping_threshold: number;
  standard_shipping_fee: number;
  announcement_bar: string;
  is_store_open: boolean;
  shiprocket_email?: string;
  shiprocket_password?: string;
  shiprocket_pickup_location?: string;
  shiprocket_pickup_pincode?: string;
  shipping_fee_type?: 'free' | 'flat' | 'live_shiprocket';
  whatsapp_access_token?: string;
  whatsapp_phone_number_id?: string;
  whatsapp_bsp_api_key?: string;
  whatsapp_bsp_endpoint?: string;

  // Business, Footer & Contact Page Details
  legal_entity_name?: string;
  grievance_email?: string;
  operating_hours?: string;
  footer_description?: string;
  footer_copyright?: string;

  // Return, Exchange & Shipping Policy Rules
  return_window_days?: number;
  return_fee?: number;
  exchange_fee?: number;
  exchange_days_text?: string;
  store_credit_months?: number;
  shipping_dispatch_hours?: string;
  shipping_transit_days?: string;

  // Custom Fragrance Studio Pricing
  custom_scent_price_50ml?: number;
  custom_scent_price_100ml?: number;

  // About Us Page Content
  about_hero_tag?: string;
  about_title_line1?: string;
  about_title_line2?: string;
  about_intro?: string;
  about_banner_image?: string;
  about_quote?: string;
  about_principles?: Array<{
    title: string;
    description: string;
  }>;
  about_cta_tag?: string;
  about_cta_title?: string;
  about_cta_description?: string;

  // Customer Ratings & Reviews Settings
  reviews_enabled?: boolean;
  reviews_moderation_mode?: 'smart_auto' | 'manual_all' | 'auto_all';
  reviews_allow_photos?: boolean;
  reviews_show_scent_meters?: boolean;
  reviews_show_homepage_strip?: boolean;
  reviews_reward_coupon_code?: string;
}

export interface ProductReview {
  id: string;
  product_id: string;
  product_name?: string;
  product_slug?: string;
  reviewer_name: string;
  reviewer_email?: string;
  order_number?: string;
  rating: number; // 1 to 5
  title?: string;
  comment: string;
  longevity_rating?: number; // 1 to 5
  sillage_rating?: number; // 1 to 5
  photos?: string[];
  is_verified_buyer: boolean;
  status: 'approved' | 'pending' | 'hidden';
  featured_on_home?: boolean;
  helpful_count: number;
  admin_reply?: string;
  admin_replied_at?: string;
  created_at: string;
}

export interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image?: string;
  order_id: string;
  handler: (response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
  };
}

export interface HomepageContent {
  hero: {
    badge: string;
    title_line1: string;
    title_line2: string;
    subtitle: string;
    primary_btn_text: string;
    primary_btn_link: string;
    secondary_btn_text: string;
    secondary_btn_link: string;
    video_url: string;
    fallback_image_url: string;
    trust_badges?: string[];
  };
  spotlight: {
    enabled: boolean;
    badge?: string;
    title: string;
    subtitle: string;
    product_id?: string;
    custom_name?: string;
    custom_inspired_by?: string;
    custom_category?: string;
    custom_description?: string;
    custom_image_url?: string;
    custom_price?: number;
    custom_sale_price?: number | null;
    top_notes?: string;
    heart_notes?: string;
    base_notes?: string;
    concentration_text?: string;
    bottle_size_text?: string;
    button_text?: string;
  };
  specialties: {
    enabled?: boolean;
    badge: string;
    title: string;
    subtitle: string;
    cards: Array<{
      id: string;
      title: string;
      subtitle: string;
      description: string;
      image_url: string;
      link: string;
    }>;
  };
  masterclass_squircles?: {
    enabled: boolean;
    title: string;
    cards: Array<{
      id: string;
      title: string;
      link: string;
      is_ring_badge?: boolean;
    }>;
  };
  scented_delights?: {
    enabled: boolean;
    title: string;
    subtitle: string;
    cards: Array<{
      id: string;
      title: string;
      image_url: string;
      link: string;
    }>;
  };
  signature_fragrances?: {
    enabled: boolean;
    eyebrow: string;
    title: string;
    subtitle?: string;
    layout_mode: 'both' | 'carousel_only' | 'lookbook_only';
    cta_text: string;
    cta_link: string;
    banner_image_url: string;
    hotspots: Array<{
      id: string;
      product_id: string;
      x: number; // percentage 0..100
      y: number; // percentage 0..100
    }>;
    carousel_product_ids?: string[];
  };
  bestsellers_section: {
    badge: string;
    title: string;
    subtitle: string;
    cta_text: string;
  };
  bespoke_studio: {
    enabled: boolean;
    badge: string;
    title_line1: string;
    title_line2: string;
    description: string;
    button_text: string;
    whatsapp_consult_text: string;
    notes?: string[];
  };
  pillars: Array<{
    id: string;
    title: string;
    description: string;
    icon: string;
  }>;
  newsletter: {
    badge: string;
    title: string;
    subtitle: string;
    button_text?: string;
  };
}

declare global {
  interface Window {
    Razorpay: new (options: RazorpayOptions) => {
      open: () => void;
      on: (event: string, callback: (response: any) => void) => void;
    };
  }
}

