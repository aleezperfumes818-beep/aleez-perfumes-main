import React, { useState, useEffect, useMemo } from 'react';
import {
  Star,
  Plus,
  Search,
  Check,
  X,
  Trash2,
  ShieldCheck,
  MessageSquare,
  Sparkles,
  Home,
  Settings,
  ImagePlus,
  Loader2,
  AlertCircle,
  EyeOff,
  CheckCircle2,
} from 'lucide-react';
import { Product, ProductReview, StoreSettings } from '../types';
import { dbService } from '../lib/supabase';
import { reviewService } from '../lib/reviewService';
import { useSettings } from '../context/SettingsContext';
import { StarRatingDisplay } from '../components/ProductReviewsSection';

type StatusTab = 'all' | 'pending' | 'approved' | 'hidden' | 'featured';

export const AdminReviews: React.FC = () => {
  const { settings, updateSettings } = useSettings();

  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const [activeTab, setActiveTab] = useState<StatusTab>('all');
  const [selectedProductId, setSelectedProductId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline reply drafting per review id
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Rules & Settings panel
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const [rulesDraft, setRulesDraft] = useState({
    reviews_enabled: settings.reviews_enabled !== false,
    reviews_moderation_mode: (settings.reviews_moderation_mode || 'smart_auto') as NonNullable<
      StoreSettings['reviews_moderation_mode']
    >,
    reviews_allow_photos: settings.reviews_allow_photos !== false,
    reviews_show_scent_meters: settings.reviews_show_scent_meters !== false,
    reviews_show_homepage_strip: settings.reviews_show_homepage_strip !== false,
    reviews_reward_coupon_code: settings.reviews_reward_coupon_code || '',
  });
  const [isSavingRules, setIsSavingRules] = useState(false);

  // Add / Import review modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    product_id: '',
    reviewer_name: '',
    reviewer_email: '',
    order_number: '',
    is_verified_buyer: true,
    rating: 5,
    longevity_rating: 5,
    sillage_rating: 4,
    title: '',
    comment: '',
    photos: [] as string[],
    status: 'approved' as 'approved' | 'pending' | 'hidden',
    featured_on_home: true,
    admin_reply: '',
  });
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    setRulesDraft({
      reviews_enabled: settings.reviews_enabled !== false,
      reviews_moderation_mode: (settings.reviews_moderation_mode || 'smart_auto') as NonNullable<
        StoreSettings['reviews_moderation_mode']
      >,
      reviews_allow_photos: settings.reviews_allow_photos !== false,
      reviews_show_scent_meters: settings.reviews_show_scent_meters !== false,
      reviews_show_homepage_strip: settings.reviews_show_homepage_strip !== false,
      reviews_reward_coupon_code: settings.reviews_reward_coupon_code || '',
    });
  }, [settings]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  const loadData = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const [allReviews, allProducts] = await Promise.all([
        reviewService.getAdminReviews(),
        dbService.getProducts(),
      ]);
      setReviews(allReviews);
      setProducts(allProducts);
      if (allProducts.length > 0 && !newForm.product_id) {
        setNewForm((prev) => ({ ...prev, product_id: allProducts[0].id }));
      }
      const drafts: Record<string, string> = {};
      allReviews.forEach((r) => {
        drafts[r.id] = r.admin_reply || '';
      });
      setReplyDrafts(drafts);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load reviews');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const kpis = useMemo(() => {
    const total = reviews.length;
    const pending = reviews.filter((r) => r.status === 'pending').length;
    const approved = reviews.filter((r) => r.status === 'approved');
    const avg =
      approved.length > 0
        ? approved.reduce((sum, r) => sum + Number(r.rating || 5), 0) / approved.length
        : 0;
    const verified = reviews.filter((r) => r.is_verified_buyer).length;
    return { total, pending, avg, verified };
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      if (activeTab === 'pending' && r.status !== 'pending') return false;
      if (activeTab === 'approved' && r.status !== 'approved') return false;
      if (activeTab === 'hidden' && r.status !== 'hidden') return false;
      if (activeTab === 'featured' && !r.featured_on_home) return false;
      if (selectedProductId !== 'all' && r.product_id !== selectedProductId) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          (r.reviewer_name || '').toLowerCase().includes(q) ||
          (r.product_name || '').toLowerCase().includes(q) ||
          (r.title || '').toLowerCase().includes(q) ||
          (r.comment || '').toLowerCase().includes(q) ||
          (r.order_number || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [reviews, activeTab, selectedProductId, searchQuery]);

  const handleUpdateReview = async (review: ProductReview, patch: Partial<ProductReview>, toastText: string) => {
    setSavingId(review.id);
    try {
      const saved = await reviewService.saveAdminReview({
        ...review,
        ...patch,
        id: review.id,
      });
      setReviews((prev) => prev.map((r) => (r.id === review.id ? saved : r)));
      showToast(toastText);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update review');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteReview = async (id: string) => {
    if (!window.confirm('Delete this review permanently? Product rating totals will automatically recalculate.')) {
      return;
    }
    setSavingId(id);
    try {
      await reviewService.deleteAdminReview(id);
      setReviews((prev) => prev.filter((r) => r.id !== id));
      showToast('Review deleted and rating stats updated');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete review');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingRules(true);
    try {
      await updateSettings({
        reviews_enabled: rulesDraft.reviews_enabled,
        reviews_moderation_mode: rulesDraft.reviews_moderation_mode,
        reviews_allow_photos: rulesDraft.reviews_allow_photos,
        reviews_show_scent_meters: rulesDraft.reviews_show_scent_meters,
        reviews_show_homepage_strip: rulesDraft.reviews_show_homepage_strip,
        reviews_reward_coupon_code: rulesDraft.reviews_reward_coupon_code.trim().toUpperCase(),
      });
      showToast('Review rules saved across store');
      setShowSettingsPanel(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save review rules');
    } finally {
      setIsSavingRules(false);
    }
  };

  const handleModalPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingPhoto(true);
    try {
      const url = await reviewService.uploadReviewPhoto(file);
      setNewForm((prev) => ({ ...prev, photos: [...prev.photos, url].slice(0, 3) }));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Photo upload failed');
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.product_id || !newForm.reviewer_name.trim() || !newForm.comment.trim()) {
      setErrorMsg('Please select a perfume, enter customer name, and enter the review text.');
      return;
    }
    const targetProduct = products.find((p) => p.id === newForm.product_id);
    setIsCreating(true);
    try {
      const created = await reviewService.saveAdminReview({
        product_id: newForm.product_id,
        product_name: targetProduct?.name || '',
        product_slug: targetProduct?.slug || '',
        reviewer_name: newForm.reviewer_name.trim(),
        reviewer_email: newForm.reviewer_email.trim() || undefined,
        order_number: newForm.order_number.trim() || undefined,
        is_verified_buyer: newForm.is_verified_buyer,
        rating: newForm.rating,
        longevity_rating: newForm.longevity_rating,
        sillage_rating: newForm.sillage_rating,
        title: newForm.title.trim() || undefined,
        comment: newForm.comment.trim(),
        photos: newForm.photos,
        status: newForm.status,
        featured_on_home: newForm.featured_on_home,
        admin_reply: newForm.admin_reply.trim() || undefined,
        admin_replied_at: newForm.admin_reply.trim() ? new Date().toISOString() : undefined,
      });
      setReviews((prev) => [created, ...prev]);
      setReplyDrafts((prev) => ({ ...prev, [created.id]: created.admin_reply || '' }));
      setIsModalOpen(false);
      setNewForm({
        product_id: products[0]?.id || '',
        reviewer_name: '',
        reviewer_email: '',
        order_number: '',
        is_verified_buyer: true,
        rating: 5,
        longevity_rating: 5,
        sillage_rating: 4,
        title: '',
        comment: '',
        photos: [],
        status: 'approved',
        featured_on_home: true,
        admin_reply: '',
      });
      showToast('Review added and synced to storefront');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to add review');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 pb-5">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-black tracking-tight">
            Reviews & Scent Ratings
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 mt-1">
            Moderate client testimonials, feature reviews on your homepage, reply publicly, and configure auto-approval rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowSettingsPanel(!showSettingsPanel)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-neutral-300 hover:border-black text-black text-xs uppercase tracking-wider font-semibold transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Review Rules</span>
          </button>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-wider font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Import / Add Review</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {toastMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {toastMsg}
          </span>
          <button onClick={() => setToastMsg('')} className="text-emerald-700 hover:text-black">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            {errorMsg}
          </span>
          <button onClick={() => setErrorMsg('')} className="text-red-700 hover:text-black">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Rules & Storefront Configuration Drawer */}
      {showSettingsPanel && (
        <form
          onSubmit={handleSaveRules}
          className="bg-white border border-neutral-200 p-5 sm:p-6 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <div>
              <h2 className="font-serif text-lg text-black">Storefront Review Rules</h2>
              <p className="text-xs text-neutral-500">
                Changes here take effect immediately across product pages and the homepage strip.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSettingsPanel(false)}
              className="text-neutral-400 hover:text-black"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 text-xs">
            <label className="flex items-start gap-3 p-3.5 border border-neutral-200 bg-neutral-50/50 cursor-pointer">
              <input
                type="checkbox"
                checked={rulesDraft.reviews_enabled}
                onChange={(e) => setRulesDraft((prev) => ({ ...prev, reviews_enabled: e.target.checked }))}
                className="mt-0.5 accent-black"
              />
              <div>
                <p className="font-semibold text-black">Enable Customer Reviews</p>
                <p className="text-neutral-500 mt-0.5">Show ratings & review forms on product pages and cards.</p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3.5 border border-neutral-200 bg-neutral-50/50 cursor-pointer">
              <input
                type="checkbox"
                checked={rulesDraft.reviews_show_homepage_strip}
                onChange={(e) =>
                  setRulesDraft((prev) => ({ ...prev, reviews_show_homepage_strip: e.target.checked }))
                }
                className="mt-0.5 accent-black"
              />
              <div>
                <p className="font-semibold text-black">Show Homepage Review Strip</p>
                <p className="text-neutral-500 mt-0.5">Display verified client impressions near the newsletter.</p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3.5 border border-neutral-200 bg-neutral-50/50 cursor-pointer">
              <input
                type="checkbox"
                checked={rulesDraft.reviews_allow_photos}
                onChange={(e) => setRulesDraft((prev) => ({ ...prev, reviews_allow_photos: e.target.checked }))}
                className="mt-0.5 accent-black"
              />
              <div>
                <p className="font-semibold text-black">Allow Photo Uploads</p>
                <p className="text-neutral-500 mt-0.5">Let clients attach up to 3 bottle / unboxing photos.</p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3.5 border border-neutral-200 bg-neutral-50/50 cursor-pointer">
              <input
                type="checkbox"
                checked={rulesDraft.reviews_show_scent_meters}
                onChange={(e) =>
                  setRulesDraft((prev) => ({ ...prev, reviews_show_scent_meters: e.target.checked }))
                }
                className="mt-0.5 accent-black"
              />
              <div>
                <p className="font-semibold text-black">Show Longevity & Sillage Meters</p>
                <p className="text-neutral-500 mt-0.5">Collect perfume-specific wear time & projection scores.</p>
              </div>
            </label>

            <div className="space-y-1.5">
              <label className="block font-semibold text-black uppercase tracking-wider text-[11px]">
                Moderation Mode
              </label>
              <select
                value={rulesDraft.reviews_moderation_mode}
                onChange={(e) =>
                  setRulesDraft((prev) => ({
                    ...prev,
                    reviews_moderation_mode: e.target.value as any,
                  }))
                }
                className="w-full px-3 py-2.5 bg-white border border-neutral-300 text-xs text-black focus:outline-none focus:border-black"
              >
                <option value="smart_auto">Smart Auto (Auto-publish 4-5★ & Verified Buyers)</option>
                <option value="manual_all">Manual Approval (Hold all reviews first)</option>
                <option value="auto_all">Instant Auto-Publish (Publish all reviews)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block font-semibold text-black uppercase tracking-wider text-[11px]">
                Photo Review Reward Coupon (Optional)
              </label>
              <input
                type="text"
                value={rulesDraft.reviews_reward_coupon_code}
                onChange={(e) =>
                  setRulesDraft((prev) => ({ ...prev, reviews_reward_coupon_code: e.target.value }))
                }
                placeholder="e.g. REVIEW10"
                className="w-full px-3 py-2.5 bg-white border border-neutral-300 text-xs text-black uppercase focus:outline-none focus:border-black"
              />
              <p className="text-[11px] text-neutral-500">Shown automatically after a customer submits a photo review.</p>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowSettingsPanel(false)}
              className="px-4 py-2 border border-neutral-300 text-xs font-medium text-neutral-700 hover:border-black"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingRules}
              className="px-5 py-2 bg-black text-white text-xs font-semibold uppercase tracking-wider hover:bg-neutral-800 disabled:opacity-50"
            >
              {isSavingRules ? 'Saving...' : 'Save Rules'}
            </button>
          </div>
        </form>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-neutral-200 p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500 font-medium">Total Reviews</p>
          <p className="font-serif text-2xl text-black mt-1">{kpis.total}</p>
        </div>
        <div className="bg-white border border-neutral-200 p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500 font-medium">Pending Approval</p>
          <p className={`font-serif text-2xl mt-1 ${kpis.pending > 0 ? 'text-amber-600' : 'text-black'}`}>
            {kpis.pending}
          </p>
        </div>
        <div className="bg-white border border-neutral-200 p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500 font-medium">Store Average</p>
          <div className="flex items-center gap-2 mt-1">
            <span className="font-serif text-2xl text-black">{kpis.avg > 0 ? kpis.avg.toFixed(1) : '—'}</span>
            {kpis.avg > 0 && <StarRatingDisplay rating={kpis.avg} size="sm" />}
          </div>
        </div>
        <div className="bg-white border border-neutral-200 p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500 font-medium">Verified Buyers</p>
          <p className="font-serif text-2xl text-emerald-700 mt-1">{kpis.verified}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-neutral-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All (${reviews.length})` },
              { id: 'pending', label: `Pending (${kpis.pending})` },
              { id: 'approved', label: `Approved (${reviews.filter((r) => r.status === 'approved').length})` },
              { id: 'hidden', label: `Hidden (${reviews.filter((r) => r.status === 'hidden').length})` },
              { id: 'featured', label: `Homepage (${reviews.filter((r) => r.featured_on_home).length})` },
            ] as { id: StatusTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                activeTab === tab.id
                  ? 'bg-black text-white border-black'
                  : 'bg-white text-neutral-700 border-neutral-200 hover:border-black'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            className="px-3 py-2 bg-white border border-neutral-300 text-xs text-black focus:outline-none focus:border-black"
          >
            <option value="all">All Perfumes</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reviewer, text, order #..."
              className="pl-8 pr-3 py-2 bg-white border border-neutral-300 text-xs text-black w-full sm:w-56 focus:outline-none focus:border-black"
            />
          </div>
        </div>
      </div>

      {/* Review List */}
      {isLoading ? (
        <div className="bg-white border border-neutral-200 p-12 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-black mx-auto mb-2" />
          <p className="text-xs text-neutral-500">Loading reviews...</p>
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="bg-white border border-neutral-200 p-12 text-center space-y-3">
          <Star className="w-8 h-8 text-neutral-300 mx-auto" />
          <p className="font-serif text-lg text-black">No matching reviews yet</p>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            Click &ldquo;Import / Add Review&rdquo; to publish WhatsApp testimonials or wait for clients to submit reviews on your product pages.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReviews.map((rev) => {
            const isBusy = savingId === rev.id;
            return (
              <div
                key={rev.id}
                className="bg-white border border-neutral-200 p-5 space-y-4 transition-colors"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StarRatingDisplay rating={rev.rating} size="sm" />
                      <span className="text-xs font-semibold text-black">{rev.reviewer_name}</span>
                      {rev.is_verified_buyer && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold uppercase tracking-wider">
                          <ShieldCheck className="w-3 h-3" />
                          Verified Buyer {rev.order_number ? `(${rev.order_number})` : ''}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border ${
                          rev.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : rev.status === 'pending'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-neutral-100 text-neutral-600 border-neutral-300'
                        }`}
                      >
                        {rev.status}
                      </span>
                      {rev.featured_on_home && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-black text-white text-[10px] font-semibold uppercase tracking-wider">
                          <Home className="w-2.5 h-2.5" />
                          Homepage
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-neutral-500">
                      Product:{' '}
                      <span className="font-semibold text-black">
                        {rev.product_name || rev.product_id}
                      </span>{' '}
                      •{' '}
                      {new Date(rev.created_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                      {(rev.longevity_rating || rev.sillage_rating) && (
                        <span className="ml-2 text-neutral-600">
                          • Longevity {rev.longevity_rating || '-'}/5 • Projection {rev.sillage_rating || '-'}/5
                        </span>
                      )}
                    </div>

                    {rev.title && (
                      <h3 className="font-serif text-base text-black font-medium">
                        {rev.title}
                      </h3>
                    )}
                    <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
                      {rev.comment}
                    </p>

                    {rev.photos && rev.photos.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {rev.photos.map((url, idx) => (
                          <a
                            key={`${rev.id}-p-${idx}`}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="block w-16 h-16 border border-neutral-200 overflow-hidden hover:border-black"
                          >
                            <img src={url} alt="Client photo" className="w-full h-full object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap md:flex-col items-stretch gap-2 md:w-44 flex-shrink-0">
                    {rev.status !== 'approved' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUpdateReview(rev, { status: 'approved' }, 'Review approved & published')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-black text-white text-xs font-medium hover:bg-neutral-800 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve & Publish</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUpdateReview(rev, { status: 'hidden' }, 'Review hidden from storefront')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-neutral-300 text-neutral-700 text-xs font-medium hover:border-black disabled:opacity-50"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide Review</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleUpdateReview(
                          rev,
                          { featured_on_home: !rev.featured_on_home },
                          !rev.featured_on_home ? 'Featured on Homepage' : 'Removed from Homepage'
                        )
                      }
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 border text-xs font-medium disabled:opacity-50 ${
                        rev.featured_on_home
                          ? 'bg-neutral-900 text-white border-neutral-900'
                          : 'bg-white text-black border-neutral-300 hover:border-black'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{rev.featured_on_home ? 'On Homepage' : 'Feature on Home'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteReview(rev.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {/* Store Owner Public Reply Box */}
                <div className="pt-3 border-t border-neutral-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="flex items-center gap-2 text-xs text-neutral-500 flex-shrink-0">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Public Store Reply:</span>
                  </div>
                  <input
                    type="text"
                    value={replyDrafts[rev.id] ?? ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                    placeholder="Write a gracious response shown below this review..."
                    className="flex-1 px-3 py-2 bg-neutral-50 border border-neutral-200 text-xs text-black focus:outline-none focus:bg-white focus:border-black"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      handleUpdateReview(
                        rev,
                        {
                          admin_reply: (replyDrafts[rev.id] || '').trim(),
                          admin_replied_at: (replyDrafts[rev.id] || '').trim()
                            ? new Date().toISOString()
                            : '',
                        },
                        (replyDrafts[rev.id] || '').trim() ? 'Store reply saved' : 'Store reply cleared'
                      )
                    }
                    className="px-4 py-2 bg-white border border-black text-black hover:bg-black hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors disabled:opacity-50"
                  >
                    Save Reply
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Import / Add Review Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-neutral-200 max-w-xl w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div>
                <h2 className="font-serif text-xl text-black">Import or Add Client Review</h2>
                <p className="text-xs text-neutral-500">
                  Add verified testimonials from WhatsApp, Instagram DMs, or offline buyers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-neutral-400 hover:text-black"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateReview} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700 mb-1">
                  Perfume / Product *
                </label>
                <select
                  required
                  value={newForm.product_id}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, product_id: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-neutral-300 bg-white text-black focus:outline-none focus:border-black"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700 mb-1">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newForm.reviewer_name}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, reviewer_name: e.target.value }))}
                    placeholder="e.g. Ayesha K."
                    className="w-full px-3 py-2.5 border border-neutral-300 text-black focus:outline-none focus:border-black"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700 mb-1">
                    Order # (Optional)
                  </label>
                  <input
                    type="text"
                    value={newForm.order_number}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, order_number: e.target.value }))}
                    placeholder="e.g. ALZ-1042"
                    className="w-full px-3 py-2.5 border border-neutral-300 text-black focus:outline-none focus:border-black"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700 mb-1">
                    Overall Stars
                  </label>
                  <select
                    value={newForm.rating}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, rating: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-neutral-300 bg-white text-black"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} Stars
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700 mb-1">
                    Longevity (1-5)
                  </label>
                  <select
                    value={newForm.longevity_rating}
                    onChange={(e) =>
                      setNewForm((prev) => ({ ...prev, longevity_rating: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 border border-neutral-300 bg-white text-black"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700 mb-1">
                    Projection (1-5)
                  </label>
                  <select
                    value={newForm.sillage_rating}
                    onChange={(e) =>
                      setNewForm((prev) => ({ ...prev, sillage_rating: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 border border-neutral-300 bg-white text-black"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700 mb-1">
                  Headline (Optional)
                </label>
                <input
                  type="text"
                  value={newForm.title}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g. Lasted 12+ hours in Chennai humidity!"
                  className="w-full px-3 py-2.5 border border-neutral-300 text-black focus:outline-none focus:border-black"
                />
              </div>

              <div>
                <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700 mb-1">
                  Review Text *
                </label>
                <textarea
                  required
                  rows={3}
                  value={newForm.comment}
                  onChange={(e) => setNewForm((prev) => ({ ...prev, comment: e.target.value }))}
                  placeholder="Paste the customer's testimonial..."
                  className="w-full px-3 py-2.5 border border-neutral-300 text-black focus:outline-none focus:border-black"
                />
              </div>

              {/* Optional Photo Upload */}
              <div className="space-y-2">
                <label className="block font-semibold uppercase tracking-wider text-[11px] text-neutral-700">
                  Client Photo / WhatsApp Screenshot (Optional, max 3)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {newForm.photos.map((url, idx) => (
                    <div key={url} className="relative w-14 h-14 border border-neutral-200">
                      <img src={url} alt="Upload" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setNewForm((prev) => ({
                            ...prev,
                            photos: prev.photos.filter((_, i) => i !== idx),
                          }))
                        }
                        className="absolute -top-1.5 -right-1.5 bg-black text-white rounded-full p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  {newForm.photos.length < 3 && (
                    <label className="w-14 h-14 border border-dashed border-neutral-300 flex items-center justify-center cursor-pointer hover:border-black">
                      {isUploadingPhoto ? (
                        <Loader2 className="w-4 h-4 animate-spin text-black" />
                      ) : (
                        <ImagePlus className="w-4 h-4 text-neutral-500" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleModalPhotoUpload}
                      />
                    </label>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newForm.is_verified_buyer}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, is_verified_buyer: e.target.checked }))}
                    className="accent-black"
                  />
                  <span className="font-medium text-black">Mark as Verified Buyer</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newForm.featured_on_home}
                    onChange={(e) => setNewForm((prev) => ({ ...prev, featured_on_home: e.target.checked }))}
                    className="accent-black"
                  />
                  <span className="font-medium text-black">Feature on Homepage</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 border border-neutral-300 text-neutral-700 hover:border-black font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-6 py-2.5 bg-black text-white font-semibold uppercase tracking-wider hover:bg-neutral-800 disabled:opacity-50"
                >
                  {isCreating ? 'Publishing...' : 'Publish Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
