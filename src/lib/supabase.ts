import { createClient } from '@supabase/supabase-js';
import { Product, Category, Order, StoreSettings, UserProfile, OrderStatus, HomepageContent } from '../types';
import { initialCategories, initialProducts, initialSettings, initialOrders, initialHomepageContent } from './initialData';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// Detect if real Supabase keys are set (not mock placeholders)
const isLiveSupabase = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseAnonKey.includes('mock_') &&
  supabaseUrl.startsWith('https://') &&
  !supabaseUrl.includes('placeholder')
);

export const supabase = isLiveSupabase
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

// Local storage keys for persistent offline/development data
const STORAGE_KEYS = {
  PRODUCTS: 'aleez_products',
  CATEGORIES: 'aleez_categories',
  ORDERS: 'aleez_orders',
  SETTINGS: 'aleez_settings',
  HOMEPAGE: 'aleez_homepage_content',
  USERS: 'aleez_users',
  CURRENT_USER: 'aleez_current_user',
};

// Safe localStorage helper
const getFromStorage = <T>(key: string, fallback: T): T => {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : fallback;
  } catch (e) {
    console.warn(`Error reading ${key} from storage:`, e);
    return fallback;
  }
};

const saveToStorage = <T>(key: string, data: T): void => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.error(`Error saving ${key} to storage:`, e);
  }
};

// Safe timeout wrapper for external database queries (8s default to gracefully accommodate cold starts)
const withTimeout = <T>(promise: PromiseLike<T>, timeoutMs = 8000): Promise<T> => {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Supabase request timed out')), timeoutMs)
    ),
  ]);
};

// Lightweight in-memory TTL cache + in-flight deduplication to avoid duplicate fetches & stale flashes
const CACHE_TTL_MS = 30_000;
const memoryCache = new Map<string, { data: any; ts: number }>();
const inflightRequests = new Map<string, Promise<any>>();

const getMemoryCache = <T>(key: string): T | null => {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
};

const setMemoryCache = <T>(key: string, data: T): void => {
  memoryCache.set(key, { data, ts: Date.now() });
};

const invalidateMemoryCache = (key: string): void => {
  memoryCache.delete(key);
};

const dedupeInflight = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
  const existing = inflightRequests.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fn().finally(() => {
    inflightRequests.delete(key);
  });
  inflightRequests.set(key, promise);
  return promise;
};

const stripSettingSecrets = (raw: any): StoreSettings => {
  const merged: any = { ...initialSettings, ...(raw || {}) };
  delete merged.shiprocket_email;
  delete merged.shiprocket_password;
  delete merged.shiprocket;
  delete merged.whatsapp_access_token;
  delete merged.whatsapp_phone_number_id;
  delete merged.whatsapp_bsp_api_key;
  delete merged.whatsapp_bsp_endpoint;
  delete merged.razorpay_key_secret;
  delete merged.phonepe_client_secret;
  delete merged.phonepe_salt_key;
  return merged as StoreSettings;
};

const mergeHomepageWithDefaults = (raw: any): HomepageContent => {
  const merged: HomepageContent = {
    ...initialHomepageContent,
    ...(raw || {}),
    hero: {
      ...initialHomepageContent.hero,
      ...(raw?.hero || {}),
      trust_badges: raw?.hero?.trust_badges || initialHomepageContent.hero.trust_badges,
    },
    spotlight: { ...initialHomepageContent.spotlight, ...(raw?.spotlight || {}) },
    specialties: {
      ...initialHomepageContent.specialties,
      ...(raw?.specialties || {}),
      cards: raw?.specialties?.cards || initialHomepageContent.specialties.cards,
    },
    masterclass_squircles: {
      ...initialHomepageContent.masterclass_squircles!,
      ...(raw?.masterclass_squircles || {}),
      cards: raw?.masterclass_squircles?.cards || initialHomepageContent.masterclass_squircles!.cards,
    },
    scented_delights: {
      ...initialHomepageContent.scented_delights!,
      ...(raw?.scented_delights || {}),
      cards: raw?.scented_delights?.cards || initialHomepageContent.scented_delights!.cards,
    },
    signature_fragrances: {
      ...initialHomepageContent.signature_fragrances!,
      ...(raw?.signature_fragrances || {}),
      hotspots: raw?.signature_fragrances?.hotspots || initialHomepageContent.signature_fragrances!.hotspots,
      carousel_product_ids:
        raw?.signature_fragrances?.carousel_product_ids ||
        initialHomepageContent.signature_fragrances!.carousel_product_ids,
    },
    bestsellers_section: { ...initialHomepageContent.bestsellers_section, ...(raw?.bestsellers_section || {}) },
    bespoke_studio: {
      ...initialHomepageContent.bespoke_studio,
      ...(raw?.bespoke_studio || {}),
      notes: raw?.bespoke_studio?.notes || initialHomepageContent.bespoke_studio.notes,
    },
    pillars: raw?.pillars || initialHomepageContent.pillars,
    newsletter: { ...initialHomepageContent.newsletter, ...(raw?.newsletter || {}) },
  };
  if (merged.hero?.secondary_btn_text && /bespoke/i.test(merged.hero.secondary_btn_text)) {
    merged.hero.secondary_btn_text = 'Custom Fragrance';
  }
  return merged;
};

const mapProductRecord = (p: any): Product => {
  const parsed = parseSizeMetadata(p.description);
  const p50 = parsed.price_50ml ?? (p.price_50ml !== undefined && p.price_50ml !== null ? Number(p.price_50ml) : Number(p.price));
  const sp50 = parsed.sale_price_50ml !== undefined ? parsed.sale_price_50ml : (p.sale_price_50ml !== undefined && p.sale_price_50ml !== null ? Number(p.sale_price_50ml) : (p.sale_price ? Number(p.sale_price) : null));
  const p100 = parsed.price_100ml ?? (p.price_100ml !== undefined && p.price_100ml !== null ? Number(p.price_100ml) : Math.round(p50 * 1.6));
  const sp100 = parsed.sale_price_100ml !== undefined ? parsed.sale_price_100ml : (p.sale_price_100ml !== undefined && p.sale_price_100ml !== null ? Number(p.sale_price_100ml) : null);
  const rawImages = Array.isArray(p.product_images) ? p.product_images : Array.isArray(p.images) ? p.images : [];
  const seenUrls = new Set<string>();
  const images = rawImages.filter((img: any) => {
    const url = (img?.image_url || '').trim();
    if (!url || seenUrls.has(url)) return false;
    seenUrls.add(url);
    return true;
  });
  const joinedCategoryName =
    p.categories && typeof p.categories === 'object' && typeof p.categories.name === 'string'
      ? p.categories.name
      : undefined;
  return {
    ...p,
    category_name: joinedCategoryName || p.category_name || undefined,
    description: parsed.cleanDescription,
    price: p50,
    sale_price: sp50,
    price_50ml: p50,
    sale_price_50ml: sp50,
    price_100ml: p100,
    sale_price_100ml: sp100,
    size_options: parsed.size_options,
    size_selector_type: parsed.size_selector_type,
    volume_label: parsed.volume_label,
    images,
  };
};

// Helper to retrieve current session Authorization headers for admin API calls
export const getAuthHeaders = async (): Promise<Record<string, string>> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
    } catch (e) {
      // ignore
    }
  }
  return headers;
};

// Helper functions for dual 50ml, 100ml and custom/single size pricing persistence
export function parseSizeMetadata(description?: string): {
  cleanDescription: string;
  price_50ml?: number;
  sale_price_50ml?: number | null;
  price_100ml?: number;
  sale_price_100ml?: number | null;
  size_options?: import('../types').ProductSizeOption[];
  size_selector_type?: 'standard_flacon' | 'single' | 'custom';
  volume_label?: string;
} {
  if (!description) return { cleanDescription: '' };
  const match = description.match(/<!--sizes:(.*?)-->/);
  if (!match) return { cleanDescription: description };
  try {
    const meta = JSON.parse(match[1]);
    const clean = description.replace(/<!--sizes:(.*?)-->/g, '').trim();
    return {
      cleanDescription: clean,
      price_50ml: meta.p50 !== undefined && meta.p50 !== null && meta.p50 !== '' ? Number(meta.p50) : undefined,
      sale_price_50ml: meta.sp50 !== undefined && meta.sp50 !== null && meta.sp50 !== '' ? Number(meta.sp50) : null,
      price_100ml: meta.p100 !== undefined && meta.p100 !== null && meta.p100 !== '' ? Number(meta.p100) : undefined,
      sale_price_100ml: meta.sp100 !== undefined && meta.sp100 !== null && meta.sp100 !== '' ? Number(meta.sp100) : null,
      size_options: Array.isArray(meta.options) ? meta.options : undefined,
      size_selector_type: meta.selector_type || undefined,
      volume_label: meta.volume_label || meta.volume || undefined,
    };
  } catch {
    return { cleanDescription: description };
  }
}

export function encodeSizeMetadata(
  description: string,
  p50?: number,
  sp50?: number | null,
  p100?: number,
  sp100?: number | null,
  options?: import('../types').ProductSizeOption[],
  selector_type?: 'standard_flacon' | 'single' | 'custom',
  volume_label?: string
): string {
  const clean = (description || '').replace(/<!--sizes:(.*?)-->/g, '').trim();
  const metaObj: Record<string, any> = {
    p50: p50 !== undefined && p50 !== null && (p50 as any) !== '' ? Number(p50) : null,
    sp50: sp50 !== undefined && sp50 !== null && (sp50 as any) !== '' ? Number(sp50) : null,
    p100: p100 !== undefined && p100 !== null && (p100 as any) !== '' ? Number(p100) : null,
    sp100: sp100 !== undefined && sp100 !== null && (sp100 as any) !== '' ? Number(sp100) : null,
  };
  if (Array.isArray(options) && options.length > 0) {
    metaObj.options = options;
  }
  if (selector_type) {
    metaObj.selector_type = selector_type;
  }
  if (volume_label) {
    metaObj.volume_label = volume_label;
  }
  return `${clean}\n<!--sizes:${JSON.stringify(metaObj)}-->`;
}

// Database Service Layer
export const dbService = {
  // --- SYNCHRONOUS CACHE READERS (prevent flashing old hardcoded defaults) ---
  getCachedProducts(): Product[] {
    const mem = getMemoryCache<Product[]>('products');
    if (mem && mem.length > 0) return mem;
    const stored = getFromStorage<Product[]>(STORAGE_KEYS.PRODUCTS, []);
    if (Array.isArray(stored) && stored.length > 0) return stored.map(mapProductRecord);
    return initialProducts;
  },

  getCachedCategories(): Category[] {
    const mem = getMemoryCache<Category[]>('categories');
    if (mem && mem.length > 0) return mem;
    const stored = getFromStorage<Category[]>(STORAGE_KEYS.CATEGORIES, []);
    if (Array.isArray(stored) && stored.length > 0) return stored;
    return initialCategories;
  },

  getCachedSettings(): StoreSettings {
    const mem = getMemoryCache<StoreSettings>('settings');
    if (mem) return mem;
    const stored = getFromStorage<StoreSettings | null>(STORAGE_KEYS.SETTINGS, null);
    return stripSettingSecrets(stored);
  },

  getCachedHomepageContent(): HomepageContent {
    const mem = getMemoryCache<HomepageContent>('homepage');
    if (mem) return mem;
    const stored = getFromStorage<HomepageContent | null>(STORAGE_KEYS.HOMEPAGE, null);
    return mergeHomepageWithDefaults(stored);
  },

  // --- PRODUCTS ---
  async getProducts(force = false): Promise<Product[]> {
    if (!force) {
      const mem = getMemoryCache<Product[]>('products');
      if (mem) return mem;
    }

    return dedupeInflight('products', async () => {
      if (supabase) {
        try {
          const { data, error } = await withTimeout(
            supabase
              .from('products')
              .select('*, product_images(*), categories(name)')
              .order('created_at', { ascending: false })
          );

          if (!error && data && data.length > 0) {
            const mapped = data.map(mapProductRecord);
            // Trust live database as source of truth so deleted/renamed products never resurrect
            saveToStorage(STORAGE_KEYS.PRODUCTS, mapped);
            setMemoryCache('products', mapped);
            return mapped;
          }
        } catch (err) {
          console.warn('Supabase fetch products failed, falling back to local store', err);
        }
      }
      const local = getFromStorage<Product[]>(STORAGE_KEYS.PRODUCTS, initialProducts).map(mapProductRecord);
      setMemoryCache('products', local);
      return local;
    });
  },

  async getProductBySlug(slug: string): Promise<Product | null> {
    const products = await this.getProducts();
    return products.find((p) => p.slug === slug && p.is_active) || null;
  },

  async getProductById(id: string): Promise<Product | null> {
    const products = await this.getProducts();
    return products.find((p) => p.id === id) || null;
  },

  async saveProduct(product: Partial<Product>): Promise<Product> {
    const products = await this.getProducts();

    const isValidUUID = (id?: string) =>
      typeof id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    const generateUUID = () =>
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'b' + Math.random().toString(16).substring(2, 10) + '-0000-4000-8000-' + Math.random().toString(16).substring(2, 14);

    const productId = product.id && isValidUUID(product.id) ? product.id : generateUUID();
    const slug =
      product.slug ||
      (product.name
        ? product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
        : `product-${Date.now()}`);

    const p50 = product.price_50ml !== undefined && product.price_50ml !== null && (product.price_50ml as unknown) !== '' ? Number(product.price_50ml) : (Number(product.price) || 0);
    const sp50 = product.sale_price_50ml !== undefined && product.sale_price_50ml !== null && (product.sale_price_50ml as unknown) !== '' ? Number(product.sale_price_50ml) : null;
    const p100 = product.price_100ml !== undefined && product.price_100ml !== null && (product.price_100ml as unknown) !== '' ? Number(product.price_100ml) : Math.round(p50 * 1.6);
    const sp100 = product.sale_price_100ml !== undefined && product.sale_price_100ml !== null && (product.sale_price_100ml as unknown) !== '' ? Number(product.sale_price_100ml) : null;

    const rawDesc = product.description || '';
    const cleanDesc = rawDesc.replace(/<!--sizes:(.*?)-->/g, '').trim();
    const encodedDesc = encodeSizeMetadata(
      cleanDesc,
      p50,
      sp50,
      p100,
      sp100,
      product.size_options,
      product.size_selector_type,
      product.volume_label
    );

    let updatedProduct: Product = {
      id: productId,
      name: product.name || 'Untitled Fragrance',
      slug,
      category_id: product.category_id && isValidUUID(product.category_id) ? product.category_id : '',
      category_name: product.category_name,
      price: p50,
      sale_price: sp50,
      price_50ml: p50,
      sale_price_50ml: sp50,
      price_100ml: p100,
      sale_price_100ml: sp100,
      size_options: product.size_options,
      size_selector_type: product.size_selector_type,
      volume_label: product.volume_label,
      description: encodedDesc,
      fragrance_family: product.fragrance_family || '',
      inspired_by: product.inspired_by || '',
      top_notes: product.top_notes || '',
      heart_notes: product.heart_notes || '',
      base_notes: product.base_notes || '',
      sillage_fit: product.sillage_fit || 'signature',
      longevity_hours: product.longevity_hours || '12-16 Hours',
      projection_level: product.projection_level || 'Radiant (1-2m)',
      season: product.season || 'All-Season',
      gender: product.gender || 'Unisex',
      volume_ml: Number(product.volume_ml) || 50,
      stock_quantity: Number(product.stock_quantity) || 0,
      sku: product.sku || `ALZ-${Math.floor(1000 + Math.random() * 9000)}`,
      is_bestseller: !!product.is_bestseller,
      is_new_arrival: !!product.is_new_arrival,
      is_featured: !!product.is_featured,
      is_active: product.is_active !== undefined ? product.is_active : true,
      rating: product.rating || 4.9,
      review_count: product.review_count || 18,
      images: product.images && product.images.length > 0 ? product.images : [
        {
          id: `img-${Date.now()}`,
          image_url: 'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80',
          alt_text: product.name || 'Aleez Perfumes',
          display_order: 1,
          is_primary: true,
        },
      ],
      created_at: product.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    let savedToBackend = false;
    // 1. Sync via Backend API (uses Supabase service role, guarantees RLS bypass)
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ product: updatedProduct }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.product) {
          updatedProduct = {
            ...updatedProduct,
            ...json.product,
            images: json.product.images?.length > 0 ? json.product.images : updatedProduct.images,
          };
          savedToBackend = true;
        }
      } else {
        const errJson = await res.json().catch(() => ({}));
        console.warn('Backend product save endpoint returned status:', res.status, errJson);
      }
    } catch (apiErr) {
      console.warn('Backend product save endpoint unreachable, trying direct Supabase client save:', apiErr);
    }

    // 2. Direct Supabase Client fallback (if backend endpoint was unreachable or returned error)
    if (!savedToBackend && supabase) {
      try {
        const dbPayload: any = {
          id: updatedProduct.id,
          name: updatedProduct.name,
          slug: updatedProduct.slug,
          category_id: updatedProduct.category_id || null,
          price: p50,
          sale_price: sp50,
          description: encodedDesc,
          fragrance_family: updatedProduct.fragrance_family || null,
          inspired_by: updatedProduct.inspired_by || null,
          top_notes: updatedProduct.top_notes || null,
          heart_notes: updatedProduct.heart_notes || null,
          base_notes: updatedProduct.base_notes || null,
          volume_ml: updatedProduct.volume_ml,
          stock_quantity: updatedProduct.stock_quantity,
          sku: updatedProduct.sku,
          is_bestseller: updatedProduct.is_bestseller,
          is_new_arrival: updatedProduct.is_new_arrival,
          is_featured: updatedProduct.is_featured,
          is_active: updatedProduct.is_active,
        };

        const { data: dbData, error: dbErr } = await supabase
          .from('products')
          .upsert(dbPayload)
          .select()
          .single();

        if (!dbErr && dbData) {
          savedToBackend = true;
          if (updatedProduct.images && updatedProduct.images.length > 0) {
            const seenUrls = new Set<string>();
            const dedupedImgs = updatedProduct.images.filter((img) => {
              const url = (img?.image_url || '').trim();
              if (!url || seenUrls.has(url)) return false;
              seenUrls.add(url);
              return true;
            });
            await supabase.from('product_images').delete().eq('product_id', updatedProduct.id);
            await supabase.from('product_images').insert(
              dedupedImgs.map((img, idx) => ({
                product_id: updatedProduct.id,
                image_url: img.image_url.trim(),
                alt_text: img.alt_text || updatedProduct.name,
                display_order: idx + 1,
                is_primary: idx === 0,
              }))
            );
          }
        }
      } catch (directErr) {
        console.warn('Direct client Supabase product save failed:', directErr);
      }
    }

    // Ensure returned and cached product has clean description and explicit size prices
    updatedProduct = {
      ...updatedProduct,
      description: cleanDesc,
      price: p50,
      sale_price: sp50,
      price_50ml: p50,
      sale_price_50ml: sp50,
      price_100ml: p100,
      sale_price_100ml: sp100,
    };

    // 2. Update local storage & memory cache
    const nextProducts = [...products];
    const existingIdx = nextProducts.findIndex(
      (p) => p.id === updatedProduct.id || (product.id && p.id === product.id) || p.slug === updatedProduct.slug
    );
    if (existingIdx >= 0) {
      nextProducts[existingIdx] = updatedProduct;
    } else {
      nextProducts.unshift(updatedProduct);
    }
    saveToStorage(STORAGE_KEYS.PRODUCTS, nextProducts);
    invalidateMemoryCache('products');
    setMemoryCache('products', nextProducts);

    return updatedProduct;
  },

  async deleteProduct(id: string): Promise<boolean> {
    let deletedRemotely = false;
    let backendUnreachable = false;

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/admin/products/${id}`, { method: 'DELETE', headers: authHeaders });
      if (res.ok) {
        deletedRemotely = true;
      } else {
        const errJson = await res.json().catch(() => ({}));
        if (res.status === 404) {
          backendUnreachable = true;
        } else {
          const apiErr: any = new Error(errJson.error || `Failed to delete product (HTTP ${res.status}).`);
          apiErr.isServerError = true;
          throw apiErr;
        }
      }
    } catch (err: any) {
      if (err?.isServerError) {
        throw err;
      }
      backendUnreachable = true;
      console.warn('Backend delete product unreachable, trying direct Supabase client:', err);
    }

    if (!deletedRemotely && backendUnreachable && supabase) {
      // product_images and wishlist cascade; order_items sets product_id to NULL
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) {
        throw new Error(error.message || 'Could not delete product from database.');
      }
      deletedRemotely = true;
    }

    const products = (await this.getProducts(false)).filter((p) => p.id !== id);
    saveToStorage(STORAGE_KEYS.PRODUCTS, products);
    setMemoryCache('products', products);
    invalidateMemoryCache('products');
    return deletedRemotely || !supabase;
  },

  async duplicateProduct(id: string): Promise<Product> {
    const original = await this.getProductById(id);
    if (!original) throw new Error('Original product not found');

    const duplicate: Partial<Product> = {
      ...original,
      id: undefined,
      name: `${original.name} (Copy)`,
      slug: `${original.slug}-copy-${Date.now().toString().slice(-4)}`,
      sku: `${original.sku}-CPY`,
      is_active: false, // Start as inactive so admin can edit first
    };

    return this.saveProduct(duplicate);
  },

  // --- CATEGORIES ---
  async getCategories(force = false): Promise<Category[]> {
    if (!force) {
      const mem = getMemoryCache<Category[]>('categories');
      if (mem) return mem;
    }

    return dedupeInflight('categories', async () => {
      if (supabase) {
        try {
          const { data, error } = await withTimeout(
            supabase
              .from('categories')
              .select('*')
              .order('display_order', { ascending: true })
          );

          if (!error && data && data.length > 0) {
            saveToStorage(STORAGE_KEYS.CATEGORIES, data);
            setMemoryCache('categories', data);
            return data;
          }
        } catch (err) {
          console.warn('Supabase fetch categories failed, falling back', err);
        }
      }
      const fallback = getFromStorage<Category[]>(STORAGE_KEYS.CATEGORIES, initialCategories);
      setMemoryCache('categories', fallback);
      return fallback;
    });
  },

  async saveCategory(category: Partial<Category>): Promise<Category> {
    const categories = await this.getCategories();

    const isValidUUID = (id?: string) =>
      typeof id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    const generateUUID = () =>
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'c' + Math.random().toString(16).substring(2, 10) + '-0000-4000-8000-' + Math.random().toString(16).substring(2, 14);

    const catId = category.id && isValidUUID(category.id) ? category.id : generateUUID();
    const slug =
      category.slug ||
      (category.name
        ? category.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
        : `category-${Date.now()}`);

    let updatedCategory: Category = {
      id: catId,
      name: category.name || 'New Category',
      slug,
      description: category.description || '',
      image_url:
        category.image_url ||
        'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80',
      display_order: Number(category.display_order) || categories.length + 1,
      is_active: category.is_active !== undefined ? category.is_active : true,
    };

    let savedCatToBackend = false;
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ category: updatedCategory }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.category) {
          updatedCategory = { ...updatedCategory, ...json.category };
          savedCatToBackend = true;
        }
      }
    } catch (err) {
      console.warn('Backend category save endpoint unreachable:', err);
    }

    if (!savedCatToBackend && supabase) {
      try {
        const { data: dbCat, error: dbCatErr } = await supabase
          .from('categories')
          .upsert({
            id: updatedCategory.id,
            name: updatedCategory.name,
            slug: updatedCategory.slug,
            description: updatedCategory.description || '',
            image_url: updatedCategory.image_url || '',
            display_order: updatedCategory.display_order,
            is_active: updatedCategory.is_active,
          })
          .select('*')
          .single();

        if (!dbCatErr && dbCat) {
          updatedCategory = { ...updatedCategory, ...dbCat };
        }
      } catch (directCatErr) {
        console.warn('Direct Supabase category upsert fallback failed:', directCatErr);
      }
    }

    const nextCategories = [...categories];
    const existingIdx = nextCategories.findIndex(
      (c) => c.id === updatedCategory.id || (category.id && c.id === category.id) || c.slug === updatedCategory.slug
    );
    if (existingIdx >= 0) {
      nextCategories[existingIdx] = updatedCategory;
    } else {
      nextCategories.push(updatedCategory);
    }
    saveToStorage(STORAGE_KEYS.CATEGORIES, nextCategories);
    setMemoryCache('categories', nextCategories);

    return updatedCategory;
  },

  async deleteCategory(id: string): Promise<boolean> {
    try {
      const authHeaders = await getAuthHeaders();
      await fetch(`/api/admin/categories/${id}`, { method: 'DELETE', headers: authHeaders });
    } catch (err) {
      console.warn('Backend delete category unreachable:', err);
    }

    const categories = (await this.getCategories(true)).filter((c) => c.id !== id);
    saveToStorage(STORAGE_KEYS.CATEGORIES, categories);
    setMemoryCache('categories', categories);

    if (supabase) {
      try {
        await supabase.from('categories').delete().eq('id', id);
      } catch (err) {
        console.warn('Could not delete category in Supabase:', err);
      }
    }
    invalidateMemoryCache('categories');
    return true;
  },

  // --- ORDERS ---
  async getOrders(): Promise<Order[]> {
    if (supabase) {
      try {
        const { data, error } = await withTimeout(
          supabase
            .from('orders')
            .select('*, order_items(*)')
            .order('created_at', { ascending: false })
        );

        if (!error && data && data.length > 0) {
          return data.map((o) => ({
            ...o,
            items: o.order_items || [],
          }));
        }
      } catch (err) {
        console.warn('Supabase fetch orders failed, falling back', err);
      }
    }
    return getFromStorage<Order[]>(STORAGE_KEYS.ORDERS, initialOrders);
  },

  async getOrderById(id: string): Promise<Order | null> {
    const orders = await this.getOrders();
    return orders.find((o) => o.id === id || o.order_number === id) || null;
  },

  async getOrdersByUser(emailOrUserId: string): Promise<Order[]> {
    if (supabase) {
      try {
        // Query filtered directly at DB level respecting RLS
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(emailOrUserId);
        let query = supabase
          .from('orders')
          .select('*, order_items(*)')
          .order('created_at', { ascending: false });

        if (isUUID) {
          query = query.or(`user_id.eq.${emailOrUserId},customer_email.eq.${emailOrUserId}`);
        } else {
          query = query.eq('customer_email', emailOrUserId);
        }

        const { data, error } = await withTimeout(query);
        if (!error && data) {
          return data.map((o) => ({
            ...o,
            items: o.order_items || [],
          }));
        }
      } catch (err) {
        console.warn('Supabase fetch user orders failed:', err);
      }
    }
    const orders = await this.getOrders();
    return orders.filter(
      (o) => o.customer_email.toLowerCase() === emailOrUserId.toLowerCase() || o.user_id === emailOrUserId
    );
  },

  async saveOrder(order: Order): Promise<Order> {
    const orders = await this.getOrders();
    const existingIndex = orders.findIndex((o) => o.order_number === order.order_number || o.id === order.id);

    if (existingIndex >= 0) {
      orders[existingIndex] = order;
    } else {
      orders.unshift(order);
    }
    saveToStorage(STORAGE_KEYS.ORDERS, orders);

    if (supabase && order.id) {
      try {
        await supabase
          .from('orders')
          .update({
            order_status: order.order_status,
            payment_status: order.payment_status,
            awb_code: order.awb_code || null,
            courier_name: order.courier_name || null,
            tracking_url: order.tracking_url || null,
            notes: order.notes || null,
          })
          .eq('id', order.id);
      } catch (err) {
        console.warn('Could not sync updated order fields to Supabase:', err);
      }
    }

    return order;
  },

  async updateOrderStatus(orderId: string, status: OrderStatus): Promise<Order> {
    const orders = await this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === orderId || o.order_number === orderId);
    if (orderIndex === -1) throw new Error('Order not found');

    orders[orderIndex].order_status = status;
    orders[orderIndex].updated_at = new Date().toISOString();
    saveToStorage(STORAGE_KEYS.ORDERS, orders);

    if (supabase) {
      try {
        await supabase
          .from('orders')
          .update({ order_status: status })
          .eq('id', orderId);
      } catch (err) {
        console.warn('Could not update order in Supabase:', err);
      }
    }

    return orders[orderIndex];
  },

  // Stock deduction helper
  async deductStock(items: { product_id: string; quantity: number }[]): Promise<void> {
    const products = await this.getProducts();
    for (const item of items) {
      const idx = products.findIndex((p) => p.id === item.product_id);
      if (idx !== -1) {
        products[idx].stock_quantity = Math.max(0, products[idx].stock_quantity - item.quantity);
      }
    }
    saveToStorage(STORAGE_KEYS.PRODUCTS, products);
  },

  // --- SETTINGS ---
  async getSettings(force = false): Promise<StoreSettings> {
    if (!force) {
      const mem = getMemoryCache<StoreSettings>('settings');
      if (mem) return mem;
    }

    return dedupeInflight('settings', async () => {
      if (supabase) {
        try {
          const { data, error } = await withTimeout(
            supabase
              .from('store_settings')
              .select('value')
              .eq('key', 'general')
              .single()
          );

          if (!error && data && data.value) {
            const clean = stripSettingSecrets(data.value);
            saveToStorage(STORAGE_KEYS.SETTINGS, clean);
            setMemoryCache('settings', clean);
            return clean;
          }
        } catch (err) {
          console.warn('Supabase fetch settings failed, using stored/default', err);
        }
      }
      const fallback = stripSettingSecrets(getFromStorage<StoreSettings>(STORAGE_KEYS.SETTINGS, initialSettings));
      setMemoryCache('settings', fallback);
      return fallback;
    });
  },

  async saveSettings(settings: Partial<StoreSettings>): Promise<StoreSettings> {
    const current = await this.getSettings();
    const updated = stripSettingSecrets({ ...current, ...settings });
    saveToStorage(STORAGE_KEYS.SETTINGS, updated);
    setMemoryCache('settings', updated);

    let savedRemote = false;
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ settings: updated }),
      });
      if (res.ok) {
        savedRemote = true;
      }
    } catch (err) {
      // Fallback below
    }

    if (!savedRemote && supabase) {
      try {
        await supabase
          .from('store_settings')
          .upsert({ key: 'general', value: updated });
      } catch (err) {
        console.warn('Could not sync settings with Supabase:', err);
      }
    }
    return updated;
  },

  // --- HOMEPAGE CONTENT ---
  async getHomepageContent(force = false): Promise<HomepageContent> {
    if (!force) {
      const mem = getMemoryCache<HomepageContent>('homepage');
      if (mem) return mem;
    }

    return dedupeInflight('homepage', async () => {
      if (supabase) {
        try {
          const { data, error } = await withTimeout(
            supabase
              .from('store_settings')
              .select('value')
              .eq('key', 'homepage')
              .single()
          );

          if (!error && data && data.value) {
            const merged = mergeHomepageWithDefaults(data.value);
            saveToStorage(STORAGE_KEYS.HOMEPAGE, merged);
            setMemoryCache('homepage', merged);
            return merged;
          }
        } catch (err) {
          console.warn('Supabase fetch homepage content failed, using local/default:', err);
        }
      }
      const fallback = mergeHomepageWithDefaults(getFromStorage<HomepageContent>(STORAGE_KEYS.HOMEPAGE, initialHomepageContent));
      setMemoryCache('homepage', fallback);
      return fallback;
    });
  },

  async saveHomepageContent(content: Partial<HomepageContent>): Promise<HomepageContent> {
    const current = await this.getHomepageContent();
      const updated: HomepageContent = {
      ...initialHomepageContent,
      ...current,
      ...content,
      hero: { ...initialHomepageContent.hero, ...current.hero, ...(content.hero || {}) },
      spotlight: { ...initialHomepageContent.spotlight, ...current.spotlight, ...(content.spotlight || {}) },
      specialties: {
        ...initialHomepageContent.specialties,
        ...current.specialties,
        ...(content.specialties || {}),
        cards: content.specialties?.cards || current.specialties.cards || initialHomepageContent.specialties.cards,
      },
      masterclass_squircles: {
        ...initialHomepageContent.masterclass_squircles!,
        ...(current.masterclass_squircles || {}),
        ...(content.masterclass_squircles || {}),
        cards: content.masterclass_squircles?.cards || current.masterclass_squircles?.cards || initialHomepageContent.masterclass_squircles!.cards,
      },
      scented_delights: {
        ...initialHomepageContent.scented_delights!,
        ...(current.scented_delights || {}),
        ...(content.scented_delights || {}),
        cards: content.scented_delights?.cards || current.scented_delights?.cards || initialHomepageContent.scented_delights!.cards,
      },
      signature_fragrances: {
        ...initialHomepageContent.signature_fragrances!,
        ...(current.signature_fragrances || {}),
        ...(content.signature_fragrances || {}),
        hotspots:
          content.signature_fragrances?.hotspots ||
          current.signature_fragrances?.hotspots ||
          initialHomepageContent.signature_fragrances!.hotspots,
        carousel_product_ids:
          content.signature_fragrances?.carousel_product_ids ||
          current.signature_fragrances?.carousel_product_ids ||
          initialHomepageContent.signature_fragrances!.carousel_product_ids,
      },
      bestsellers_section: { ...initialHomepageContent.bestsellers_section, ...current.bestsellers_section, ...(content.bestsellers_section || {}) },
      bespoke_studio: { ...initialHomepageContent.bespoke_studio, ...current.bespoke_studio, ...(content.bespoke_studio || {}) },
      pillars: content.pillars || current.pillars || initialHomepageContent.pillars,
      newsletter: { ...initialHomepageContent.newsletter, ...current.newsletter, ...(content.newsletter || {}) },
    };
    saveToStorage(STORAGE_KEYS.HOMEPAGE, updated);
    setMemoryCache('homepage', updated);

    // Call backend API if running
    try {
      const authHeaders = await getAuthHeaders();
      await fetch('/api/admin/homepage', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ content: updated }),
      });
    } catch (err) {
      // Offline fallback is already written to storage
    }

    if (supabase) {
      try {
        await supabase
          .from('store_settings')
          .upsert({ key: 'homepage', value: updated });
      } catch (err) {
        console.warn('Could not sync homepage settings with Supabase:', err);
      }
    }
    return updated;
  },

  // --- IMAGE UPLOAD HELPER ---
  async uploadImage(file: File): Promise<string> {
    // 1. Client-side image optimization (downscales large 12-48MP mobile photos to crisp fast-loading resolution ~80-180KB)
    const { base64Data, contentType } = await this.optimizeImageForUpload(file, 1200, 0.82);
    if (!base64Data) {
      throw new Error('Could not process selected image.');
    }

    const cleanFileName = file.name ? file.name.replace(/\.[^/.]+$/, '') + '.jpg' : `photo_${Date.now()}.jpg`;

    // 2. Upload to Supabase Storage CDN via backend API (service role bypasses RLS)
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          fileData: base64Data,
          fileName: cleanFileName,
          contentType: contentType || 'image/jpeg',
        }),
      });

      if (res.ok) {
        const json = await res.json();
        if (json.url) {
          return json.url;
        }
      }
    } catch (err) {
      console.warn('Backend image upload endpoint unreachable, trying direct CDN:', err);
    }

    // 3. Direct Supabase Storage CDN upload fallback using logged-in admin session
    if (supabase) {
      try {
        const resp = await fetch(base64Data);
        const blob = await resp.blob();
        const ext = contentType === 'image/svg+xml' ? 'svg' : 'jpg';
        const filePath = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('product-images')
          .upload(filePath, blob, {
            contentType: contentType || 'image/jpeg',
            upsert: true,
          });
        if (!uploadErr) {
          const { data: pubData } = supabase.storage.from('product-images').getPublicUrl(filePath);
          if (pubData?.publicUrl) {
            return pubData.publicUrl;
          }
        }
      } catch (directErr) {
        console.warn('Direct Supabase storage upload fallback failed:', directErr);
      }
    }

    // 4. Final fallback: optimized Base64 Data URL for offline local preview
    return base64Data;
  },

  // --- VIDEO UPLOAD HELPER (DIRECT TO SUPABASE STORAGE CDN) ---
  async uploadVideo(file: File): Promise<string> {
    if (!file.type.startsWith('video/')) {
      throw new Error('Please choose a valid video file (.mp4 or .webm).');
    }
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('Video must be under 25MB for fast storefront loading.');
    }
    if (!supabase) {
      throw new Error('Storage is offline. Please paste a hosted .mp4 URL instead.');
    }

    const rawExt = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeExt = ['mp4', 'webm', 'mov'].includes(rawExt) ? rawExt : 'mp4';
    const filePath = `videos/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${safeExt}`;

    const { error } = await supabase.storage
      .from('product-images')
      .upload(filePath, file, {
        contentType: file.type || 'video/mp4',
        upsert: true,
      });

    if (error) {
      throw new Error(error.message || 'Video upload rejected by storage.');
    }

    const { data: pubData } = supabase.storage.from('product-images').getPublicUrl(filePath);
    if (!pubData?.publicUrl) {
      throw new Error('Could not resolve public CDN URL for uploaded video.');
    }
    return pubData.publicUrl;
  },

  async optimizeImageForUpload(file: File, maxDim = 1400, quality = 0.85): Promise<{ base64Data: string; contentType: string }> {
    // If it's SVG, just read as data URL directly
    if (file.type === 'image/svg+xml') {
      const base64Data: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      return { base64Data, contentType: file.type };
    }

    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let width = img.width;
          let height = img.height;

          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            resolve({ base64Data: dataUrl, contentType: 'image/jpeg' });
            return;
          }
          resolve({ base64Data: e.target?.result as string, contentType: file.type || 'image/jpeg' });
        };
        img.onerror = () => {
          resolve({ base64Data: e.target?.result as string, contentType: file.type || 'image/jpeg' });
        };
        img.src = e.target?.result as string;
      };
      reader.onerror = () => {
        resolve({ base64Data: '', contentType: 'image/jpeg' });
      };
      reader.readAsDataURL(file);
    });
  },
};
