import React, { useState, useEffect } from 'react';
import {
  Award,
  Save,
  CheckCircle,
  ExternalLink,
  Upload,
  Plus,
  Trash2,
  Search,
  ArrowUp,
  ArrowDown,
  X,
  RotateCcw,
} from 'lucide-react';
import { dbService } from '../lib/supabase';
import { initialHomepageContent } from '../lib/initialData';
import { Product } from '../types';
import { SignatureFragrancesConfig } from '../components/ui/SignatureFragrances';

export const AdminSignature: React.FC = () => {
  const [sig, setSig] = useState<SignatureFragrancesConfig>(
    initialHomepageContent.signature_fragrances!
  );
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [selectedHotspotIdx, setSelectedHotspotIdx] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const loadData = async () => {
      try {
        const [homeData, prodData] = await Promise.all([
          dbService.getHomepageContent(),
          dbService.getProducts(),
        ]);
        if (homeData?.signature_fragrances) {
          setSig(homeData.signature_fragrances);
        }
        setProducts(prodData);
      } catch (err) {
        console.error('Failed to load signature fragrances data:', err);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  const updateSig = (patch: Partial<SignatureFragrancesConfig>) => {
    setHasUnsavedChanges(true);
    setSig((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const updated = await dbService.saveHomepageContent({ signature_fragrances: sig });
      if (updated?.signature_fragrances) {
        setSig(updated.signature_fragrances);
      }
      setHasUnsavedChanges(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 3500);
    } catch (err) {
      console.error('Failed to save signature fragrances settings:', err);
      alert('Could not save Signature Perfumes changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    if (window.confirm('Restore Signature Fragrances to original defaults? Unsaved changes will be lost.')) {
      setSig(initialHomepageContent.signature_fragrances!);
      setHasUnsavedChanges(true);
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploadedUrl = await dbService.uploadImage(file);
      updateSig({ banner_image_url: uploadedUrl });
    } catch (err: any) {
      alert('Photo upload failed: ' + (err?.message || 'Please try another photo.'));
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const hotspots = sig.hotspots || [];
  const selectedHotspot = hotspots[selectedHotspotIdx] || hotspots[0];
  const carouselIds = sig.carousel_product_ids || [];
  const selectedProducts = carouselIds
    .map((id) => products.find((p) => p.id === id))
    .filter(Boolean) as Product[];

  const handleBannerClickToPlace = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!hotspots.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.round(Math.max(2, Math.min(98, ((e.clientY - rect.top) / rect.height) * 100)));
    const targetIdx = Math.min(selectedHotspotIdx, hotspots.length - 1);
    const nextHotspots = [...hotspots];
    nextHotspots[targetIdx] = { ...nextHotspots[targetIdx], x, y };
    updateSig({ hotspots: nextHotspots });
  };

  const handleAddHotspot = () => {
    const fallbackProd = products[hotspots.length % Math.max(1, products.length)] || products[0];
    const newPin = {
      id: `hs-${Date.now()}`,
      product_id: fallbackProd?.id || '',
      x: 50,
      y: 50,
    };
    const next = [...hotspots, newPin];
    updateSig({ hotspots: next });
    setSelectedHotspotIdx(next.length - 1);
  };

  const handleRemoveHotspot = (idx: number) => {
    if (hotspots.length <= 1) return;
    const next = hotspots.filter((_, i) => i !== idx);
    updateSig({ hotspots: next });
    setSelectedHotspotIdx(Math.max(0, Math.min(idx, next.length - 1)));
  };

  const handleToggleCarouselProduct = (productId: string) => {
    const exists = carouselIds.includes(productId);
    const nextIds = exists
      ? carouselIds.filter((id) => id !== productId)
      : [...carouselIds, productId];
    updateSig({ carousel_product_ids: nextIds });
  };

  const handleMoveSelected = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= carouselIds.length) return;
    const copy = [...carouselIds];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, item);
    updateSig({ carousel_product_ids: copy });
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-xs text-neutral-500">
        Loading Signature Fragrances configuration...
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-20">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-200 pb-6">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-black tracking-tight flex items-center gap-2.5">
            <Award className="w-6 h-6 text-black" />
            <span>Signature Perfumes</span>
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 mt-1">
            Curate the Signature Fragrances row, arrange bottle order, upload the lookbook photo, and position clickable bottle pins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasUnsavedChanges && (
            <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-sm">
              Unsaved changes
            </span>
          )}
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-neutral-300 hover:border-black text-black text-xs font-medium rounded-sm transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Preview Store</span>
          </a>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-neutral-300 hover:border-black text-neutral-700 text-xs font-medium rounded-sm transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-wider font-semibold rounded-sm transition-colors disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {saved && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2 rounded-sm">
          <CheckCircle className="w-4 h-4 text-emerald-600" />
          <span>Signature Fragrances saved and synced to the live storefront.</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-8">
        {/* 1. Visibility, Headings & Layout Mode */}
        <div className="bg-white border border-neutral-200 rounded-sm p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-neutral-200 gap-3">
            <div>
              <h2 className="font-serif text-lg text-black font-medium">
                Section Display &amp; Headlines
              </h2>
              <p className="text-xs text-neutral-500 font-light mt-0.5">
                Customize visibility, display layout, heading copy, and View All button destination.
              </p>
            </div>

            <label className="flex items-center space-x-2 cursor-pointer bg-neutral-50 border border-neutral-200 px-3 py-1.5 rounded-sm">
              <input
                type="checkbox"
                checked={sig.enabled !== false}
                onChange={(e) => updateSig({ enabled: e.target.checked })}
                className="rounded text-black focus:ring-black w-4 h-4"
              />
              <span className="text-xs uppercase tracking-wider font-semibold text-black">
                Section Visible
              </span>
            </label>
          </div>

          <div className="space-y-2">
            <label className="block text-xs uppercase tracking-wider text-neutral-700 font-medium">
              Display Style on Homepage
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'both', title: 'Both Sections (Recommended)', desc: '4-Card Signature Row + Shop-the-Look Hotspot Showcase' },
                { id: 'lookbook_only', title: 'Shop-the-Look Hotspots Only', desc: 'Interactive multi-bottle photo with clickable white pins' },
                { id: 'carousel_only', title: '4-Card Carousel Only', desc: 'Clean 4-column signature cards with + quick-add' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSig({ layout_mode: opt.id as any })}
                  className={`p-3.5 text-left rounded-sm border transition-all ${
                    (sig.layout_mode || 'both') === opt.id
                      ? 'border-black bg-neutral-50 ring-1 ring-black'
                      : 'border-neutral-200 bg-white hover:border-black'
                  }`}
                >
                  <span className="text-xs font-semibold text-black block">{opt.title}</span>
                  <span className="text-[11px] text-neutral-500 font-light block mt-0.5">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2 border-t border-neutral-200">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                Eyebrow Label
              </label>
              <input
                type="text"
                value={sig.eyebrow || ''}
                onChange={(e) => updateSig({ eyebrow: e.target.value })}
                placeholder="ALEEZ ATELIER"
                className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black focus:outline-none focus:border-black"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                Main Heading
              </label>
              <input
                type="text"
                value={sig.title || ''}
                onChange={(e) => updateSig({ title: e.target.value })}
                placeholder="Signature Fragrances"
                className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black focus:outline-none focus:border-black"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                Subtitle (Optional)
              </label>
              <input
                type="text"
                value={sig.subtitle || ''}
                onChange={(e) => updateSig({ subtitle: e.target.value })}
                placeholder="Optional short tagline"
                className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black focus:outline-none focus:border-black"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                CTA Button Text
              </label>
              <input
                type="text"
                value={sig.cta_text || ''}
                onChange={(e) => updateSig({ cta_text: e.target.value })}
                placeholder="View All"
                className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black focus:outline-none focus:border-black"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                CTA Link
              </label>
              <input
                type="text"
                value={sig.cta_link || ''}
                onChange={(e) => updateSig({ cta_link: e.target.value })}
                placeholder="/shop"
                className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black font-mono focus:outline-none focus:border-black"
              />
            </div>
          </div>
        </div>

        {/* 2. Signature 4-Card Carousel Products & Order */}
        <div className="bg-white border border-neutral-200 rounded-sm p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-neutral-200 gap-3">
            <div>
              <h2 className="font-serif text-lg text-black font-medium">
                Signature Carousel Perfumes ({selectedProducts.length} Selected)
              </h2>
              <p className="text-xs text-neutral-500 font-light mt-0.5">
                Pick which perfumes appear in the Signature Fragrances showcase and reorder them below.
              </p>
            </div>
            {selectedProducts.length > 0 && (
              <button
                type="button"
                onClick={() => updateSig({ carousel_product_ids: [] })}
                className="text-xs text-neutral-500 hover:text-red-600 font-medium"
              >
                Clear Selection
              </button>
            )}
          </div>

          {/* Active Ordered Strip */}
          {selectedProducts.length > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-neutral-600 block">
                Active Display Order (1 → {selectedProducts.length})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {selectedProducts.map((p, idx) => (
                  <div
                    key={p.id}
                    className="p-2.5 bg-neutral-50 border border-neutral-200 rounded-sm flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-black text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <img
                        src={p.images?.[0]?.image_url || 'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=100&q=80'}
                        alt={p.name}
                        className="w-8 h-9 object-cover rounded-xs shrink-0 bg-white border border-neutral-200"
                      />
                      <span className="text-xs font-medium text-black truncate">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveSelected(idx, -1)}
                        className="p-1 text-neutral-500 hover:text-black disabled:opacity-30"
                        title="Move Earlier"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === selectedProducts.length - 1}
                        onClick={() => handleMoveSelected(idx, 1)}
                        className="p-1 text-neutral-500 hover:text-black disabled:opacity-30"
                        title="Move Later"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleCarouselProduct(p.id)}
                        className="p-1 text-neutral-400 hover:text-red-600"
                        title="Remove"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Product Catalog Selector */}
          <div className="space-y-3 pt-2 border-t border-neutral-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-black uppercase tracking-wider">
                Tap Perfumes to Add or Remove
              </span>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search perfume name..."
                  className="w-full bg-neutral-50 border border-neutral-200 rounded-sm pl-8 pr-3 py-1.5 text-xs text-black focus:outline-none focus:border-black"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto pr-1">
              {products
                .filter((p) =>
                  !searchQuery.trim()
                    ? true
                    : p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      (p.inspired_by || '').toLowerCase().includes(searchQuery.toLowerCase())
                )
                .map((p) => {
                  const isIncluded = carouselIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleToggleCarouselProduct(p.id)}
                      className={`p-2.5 rounded-sm border text-left flex items-center justify-between gap-2 transition-all ${
                        isIncluded
                          ? 'border-black bg-neutral-900 text-white'
                          : 'border-neutral-200 bg-white text-black hover:border-black'
                      }`}
                    >
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <img
                          src={p.images?.[0]?.image_url || 'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=100&q=80'}
                          alt={p.name}
                          className="w-9 h-10 object-cover rounded-xs flex-shrink-0 bg-neutral-100"
                        />
                        <div className="min-w-0">
                          <span className="text-xs font-medium block truncate">{p.name}</span>
                          <span className={`text-[10px] font-mono block ${isIncluded ? 'text-neutral-300' : 'text-neutral-500'}`}>
                            ₹{p.sale_price || p.price}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] uppercase font-semibold rounded-xs flex-shrink-0 ${
                          isIncluded ? 'bg-white text-black' : 'bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {isIncluded ? 'Selected' : 'Add'}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>

        {/* 3. Interactive Group Photo & Hotspot Pin Editor */}
        <div className="bg-white border border-neutral-200 rounded-sm p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-neutral-200 gap-3">
            <div>
              <h2 className="font-serif text-lg text-black font-medium">
                Shop-the-Look Banner &amp; Bottle Pins
              </h2>
              <p className="text-xs text-neutral-500 font-light mt-0.5">
                1) Pick a pin on the right → 2) Click directly on that bottle in the photo below to set its exact dot coordinates.
              </p>
            </div>

            <div className="relative inline-flex items-center">
              <button
                type="button"
                disabled={uploadingImage}
                className="px-3.5 py-2 text-xs bg-white border border-neutral-300 hover:border-black text-black rounded-sm flex items-center space-x-1.5 font-semibold"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingImage ? 'Uploading...' : 'Upload Group Photo'}</span>
              </button>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingImage}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                onChange={handleBannerUpload}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
              Or Paste Banner Image URL
            </label>
            <input
              type="text"
              value={sig.banner_image_url || ''}
              onChange={(e) => updateSig({ banner_image_url: e.target.value })}
              placeholder="/images/signature-collection.jpg"
              className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black font-mono focus:outline-none focus:border-black"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-2.5">
              <div
                onClick={handleBannerClickToPlace}
                title="Click anywhere on the image to place the currently selected pin"
                className="relative w-full overflow-hidden border border-neutral-300 bg-[#EFE7DF] cursor-crosshair select-none shadow-sm"
              >
                <img
                  src={sig.banner_image_url || '/images/signature-collection.jpg'}
                  alt="Signature group banner"
                  className="w-full h-auto block pointer-events-none"
                />
                {hotspots.map((hs, idx) => {
                  const isSelected = idx === selectedHotspotIdx;
                  return (
                    <button
                      key={hs.id || idx}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedHotspotIdx(idx);
                      }}
                      style={{ left: `${hs.x}%`, top: `${hs.y}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold font-mono transition-transform shadow-lg ${
                        isSelected
                          ? 'bg-black text-white ring-4 ring-white scale-125 z-20'
                          : 'bg-white text-black ring-2 ring-black/40 hover:scale-110 z-10'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-neutral-500">
                Moving: <strong className="text-black">Pin #{selectedHotspotIdx + 1}</strong>{' '}
                {selectedHotspot ? `(${selectedHotspot.x}%, ${selectedHotspot.y}%)` : ''} — click on the photo above to move it.
              </p>
            </div>

            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-black">
                  Bottle Pins ({hotspots.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddHotspot}
                  className="px-3 py-1.5 bg-black text-white hover:bg-neutral-800 text-xs font-semibold rounded-sm flex items-center space-x-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Pin</span>
                </button>
              </div>

              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {hotspots.map((hs, idx) => {
                  const isSelected = idx === selectedHotspotIdx;
                  return (
                    <div
                      key={hs.id || idx}
                      onClick={() => setSelectedHotspotIdx(idx)}
                      className={`p-3 rounded-sm border cursor-pointer transition-all space-y-2 ${
                        isSelected
                          ? 'border-black bg-neutral-50 ring-1 ring-black'
                          : 'border-neutral-200 bg-white hover:border-neutral-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold font-mono ${
                              isSelected ? 'bg-black text-white' : 'bg-neutral-200 text-black'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-black">Pin #{idx + 1}</span>
                          <span className="text-[10px] font-mono text-neutral-500">
                            X:{hs.x}% Y:{hs.y}%
                          </span>
                        </div>
                        {hotspots.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveHotspot(idx);
                            }}
                            className="text-neutral-400 hover:text-red-600 p-1"
                            title="Remove Pin"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <select
                        value={hs.product_id}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const next = [...hotspots];
                          next[idx] = { ...next[idx], product_id: e.target.value };
                          updateSig({ hotspots: next });
                        }}
                        className="w-full bg-white border border-neutral-300 rounded-sm px-2.5 py-1.5 text-xs text-black focus:outline-none focus:border-black"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — ₹{p.sale_price || p.price}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
