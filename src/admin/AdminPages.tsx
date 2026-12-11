import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Save,
  CheckCircle,
  RefreshCw,
  Upload,
  ExternalLink,
  RotateCcw,
  Sparkles,
  Building2,
  Users,
  Copy,
  Check,
  Download,
} from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { dbService, getAuthHeaders } from '../lib/supabase';
import { initialSettings } from '../lib/initialData';

export const AdminPages: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const [activeTab, setActiveTab] = useState<'about' | 'policies' | 'business' | 'subscribers'>('about');

  const [formData, setFormData] = useState({
    // About Us
    about_hero_tag: settings.about_hero_tag || initialSettings.about_hero_tag || '',
    about_title_line1: settings.about_title_line1 || initialSettings.about_title_line1 || '',
    about_title_line2: settings.about_title_line2 || initialSettings.about_title_line2 || '',
    about_intro: settings.about_intro || initialSettings.about_intro || '',
    about_banner_image: settings.about_banner_image || initialSettings.about_banner_image || '',
    about_quote: settings.about_quote || initialSettings.about_quote || '',
    about_principles:
      settings.about_principles && settings.about_principles.length >= 3
        ? settings.about_principles
        : initialSettings.about_principles!,
    about_cta_tag: settings.about_cta_tag || initialSettings.about_cta_tag || '',
    about_cta_title: settings.about_cta_title || initialSettings.about_cta_title || '',
    about_cta_description: settings.about_cta_description || initialSettings.about_cta_description || '',

    // Return, Exchange & Shipping Rules
    return_window_days: settings.return_window_days ?? 3,
    return_fee: settings.return_fee ?? 100,
    exchange_fee: settings.exchange_fee ?? 250,
    exchange_days_text: settings.exchange_days_text || '10-12 business days',
    store_credit_months: settings.store_credit_months ?? 6,
    shipping_dispatch_hours: settings.shipping_dispatch_hours || '24-48 hours',
    shipping_transit_days: settings.shipping_transit_days || '2-4 business days',

    // Contact, Footer & Custom Studio
    legal_entity_name: settings.legal_entity_name || settings.brand_name || 'Aleez Perfumes',
    grievance_email: settings.grievance_email || settings.email || 'aleez.perfumes818@gmail.com',
    operating_hours: settings.operating_hours || 'Open 24 Hours • 24/7 Online Store',
    footer_description: settings.footer_description || initialSettings.footer_description || '',
    footer_copyright: settings.footer_copyright || initialSettings.footer_copyright || '',
    custom_scent_price_50ml: settings.custom_scent_price_50ml ?? 2499,
    custom_scent_price_100ml: settings.custom_scent_price_100ml ?? 3499,
  });

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Subscribers State
  const [subscribers, setSubscribers] = useState<any[]>([]);
  const [loadingSubscribers, setLoadingSubscribers] = useState(false);
  const [copiedEmails, setCopiedEmails] = useState(false);

  // Sync form when async settings finish loading
  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      about_hero_tag: settings.about_hero_tag || initialSettings.about_hero_tag || prev.about_hero_tag,
      about_title_line1: settings.about_title_line1 || initialSettings.about_title_line1 || prev.about_title_line1,
      about_title_line2: settings.about_title_line2 || initialSettings.about_title_line2 || prev.about_title_line2,
      about_intro: settings.about_intro || initialSettings.about_intro || prev.about_intro,
      about_banner_image: settings.about_banner_image || initialSettings.about_banner_image || prev.about_banner_image,
      about_quote: settings.about_quote || initialSettings.about_quote || prev.about_quote,
      about_principles:
        settings.about_principles && settings.about_principles.length >= 3
          ? settings.about_principles
          : initialSettings.about_principles!,
      about_cta_tag: settings.about_cta_tag || initialSettings.about_cta_tag || prev.about_cta_tag,
      about_cta_title: settings.about_cta_title || initialSettings.about_cta_title || prev.about_cta_title,
      about_cta_description: settings.about_cta_description || initialSettings.about_cta_description || prev.about_cta_description,
      return_window_days: settings.return_window_days ?? 3,
      return_fee: settings.return_fee ?? 100,
      exchange_fee: settings.exchange_fee ?? 250,
      exchange_days_text: settings.exchange_days_text || '10-12 business days',
      store_credit_months: settings.store_credit_months ?? 6,
      shipping_dispatch_hours: settings.shipping_dispatch_hours || '24-48 hours',
      shipping_transit_days: settings.shipping_transit_days || '2-4 business days',
      legal_entity_name: settings.legal_entity_name || settings.brand_name || 'Aleez Perfumes',
      grievance_email: settings.grievance_email || settings.email || 'aleez.perfumes818@gmail.com',
      operating_hours: settings.operating_hours || 'Open 24 Hours • 24/7 Online Store',
      footer_description: settings.footer_description || initialSettings.footer_description || prev.footer_description,
      footer_copyright: settings.footer_copyright || initialSettings.footer_copyright || prev.footer_copyright,
      custom_scent_price_50ml: settings.custom_scent_price_50ml ?? 2499,
      custom_scent_price_100ml: settings.custom_scent_price_100ml ?? 3499,
    }));
  }, [settings]);

  useEffect(() => {
    if (activeTab === 'subscribers') {
      setLoadingSubscribers(true);
      getAuthHeaders()
        .then((headers) => fetch('/api/admin/subscribers', { headers }))
        .then((r) => r.json())
        .then((data) => {
          if (Array.isArray(data?.subscribers)) {
            setSubscribers(data.subscribers);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingSubscribers(false));
    }
  }, [activeTab]);

  const handleAboutImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const url = await dbService.uploadImage(file);
      setFormData((prev) => ({ ...prev, about_banner_image: url }));
    } catch (err: any) {
      alert('Photo upload failed: ' + (err?.message || 'Please try another photo.'));
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      await updateSettings({
        ...formData,
        return_window_days: Number(formData.return_window_days) || 3,
        return_fee: Number(formData.return_fee) || 0,
        exchange_fee: Number(formData.exchange_fee) || 0,
        store_credit_months: Number(formData.store_credit_months) || 6,
        custom_scent_price_50ml: Number(formData.custom_scent_price_50ml) || 2499,
        custom_scent_price_100ml: Number(formData.custom_scent_price_100ml) || 3499,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3500);
    } catch (err) {
      alert('Failed to save page changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const activeSubscribers = subscribers.filter((s) =>
    typeof s === 'string' ? true : s?.status !== 'unsubscribed'
  );

  const handleCopyAllEmails = () => {
    const emails = activeSubscribers
      .map((s) => (typeof s === 'string' ? s : s.email))
      .filter(Boolean)
      .join(', ');
    navigator.clipboard.writeText(emails);
    setCopiedEmails(true);
    setTimeout(() => setCopiedEmails(false), 2500);
  };

  const handleExportSubscribersCSV = () => {
    if (activeSubscribers.length === 0) return;
    const rows = [
      ['Email', 'Status', 'Joined At'].join(','),
      ...activeSubscribers.map((s) => {
        const email = typeof s === 'string' ? s : s.email;
        const status = typeof s === 'string' ? 'subscribed' : s.status || 'subscribed';
        const date = typeof s === 'object' && s.subscribed_at ? s.subscribed_at : '';
        return [email, status, date].join(',');
      }),
    ];
    const encoded = encodeURI('data:text/csv;charset=utf-8,' + rows.join('\n'));
    const link = document.createElement('a');
    link.setAttribute('href', encoded);
    link.setAttribute('download', `aleez_subscribers_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="max-w-5xl space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-neutral-200 gap-4">
        <div>
          <span className="text-[11px] uppercase tracking-[0.25em] text-neutral-500 font-semibold">
            Storefront Content &amp; Policies
          </span>
          <h1 className="font-serif text-2xl sm:text-3xl text-black mt-1">
            Pages, Policies &amp; Studio Pricing
          </h1>
          <p className="text-xs text-neutral-500 font-light mt-0.5">
            Easily edit your About Us story, Return &amp; Exchange fees, Footer details, Custom Perfume pricing, and Circle subscribers.
          </p>
        </div>

        {activeTab !== 'subscribers' && (
          <button
            type="button"
            onClick={() => handleSave()}
            disabled={saving}
            className="px-5 py-2.5 bg-black hover:bg-neutral-800 text-white rounded-sm text-xs uppercase tracking-widest font-semibold flex items-center space-x-2 transition-all shadow-sm disabled:opacity-50"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        )}
      </div>

      {saved && (
        <div className="p-4 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2 shadow-sm">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Changes published! Your website pages now show the updated text and pricing.</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-neutral-200 overflow-x-auto space-x-1 scrollbar-none">
        {[
          { id: 'about', label: '1. About Us Page', icon: FileText },
          { id: 'policies', label: '2. Return, Exchange & Shipping', icon: RotateCcw },
          { id: 'business', label: '3. Footer, Legal & Custom Studio', icon: Building2 },
          { id: 'subscribers', label: '4. VIP Newsletter List', icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center space-x-2 px-4 py-3 text-xs uppercase tracking-wider font-semibold whitespace-nowrap border-b-2 transition-all ${
                isActive
                  ? 'border-black text-black bg-white'
                  : 'border-transparent text-neutral-500 hover:text-black hover:bg-neutral-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* TAB 1: ABOUT US PAGE */}
        {activeTab === 'about' && (
          <div className="bg-white border border-neutral-200 rounded-sm p-6 sm:p-8 space-y-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-4">
              <div>
                <h2 className="font-serif text-lg text-black font-medium">About Us Page Editor</h2>
                <p className="text-xs text-neutral-500 font-light">
                  Everything displayed on your <code className="text-black">/about</code> story page.
                </p>
              </div>
              <Link
                to="/about"
                target="_blank"
                className="text-xs text-black hover:underline flex items-center space-x-1 font-medium"
              >
                <span>Preview About Page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                  Top Eyebrow Label
                </label>
                <input
                  type="text"
                  value={formData.about_hero_tag}
                  onChange={(e) => setFormData({ ...formData, about_hero_tag: e.target.value })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                  Headline Line 1
                </label>
                <input
                  type="text"
                  value={formData.about_title_line1}
                  onChange={(e) => setFormData({ ...formData, about_title_line1: e.target.value })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                  Headline Line 2 (Italic)
                </label>
                <input
                  type="text"
                  value={formData.about_title_line2}
                  onChange={(e) => setFormData({ ...formData, about_title_line2: e.target.value })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black focus:outline-none italic"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                Brand Story Introduction
              </label>
              <textarea
                rows={3}
                value={formData.about_intro}
                onChange={(e) => setFormData({ ...formData, about_intro: e.target.value })}
                className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black focus:outline-none leading-relaxed"
              />
            </div>

            {/* Banner Image & Quote */}
            <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-sm space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-black">
                  Story Banner Image &amp; Quote
                </span>
                <div className="relative inline-flex items-center">
                  <button
                    type="button"
                    disabled={uploadingImage}
                    className="px-3 py-1.5 text-xs bg-white border border-neutral-300 hover:border-black text-black rounded-sm flex items-center space-x-1.5 font-medium"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingImage ? 'Uploading...' : 'Upload New Photo'}</span>
                  </button>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingImage}
                    onChange={handleAboutImageUpload}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                </div>
              </div>

              {formData.about_banner_image && (
                <div className="h-44 rounded-sm overflow-hidden border border-neutral-300 bg-white">
                  <img
                    src={formData.about_banner_image}
                    alt="About banner preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                  Quote Overlay on Banner
                </label>
                <input
                  type="text"
                  value={formData.about_quote}
                  onChange={(e) => setFormData({ ...formData, about_quote: e.target.value })}
                  className="w-full bg-white border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black focus:outline-none"
                />
              </div>
            </div>

            {/* 3 Core Principles Cards */}
            <div className="space-y-3">
              <label className="block text-xs uppercase tracking-wider font-semibold text-black">
                3 Brand Value Cards
              </label>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {formData.about_principles.map((pr, idx) => (
                  <div key={idx} className="p-3.5 bg-neutral-50 border border-neutral-200 rounded-sm space-y-2.5">
                    <span className="text-[10px] font-mono uppercase text-neutral-500 font-bold">
                      Card #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={pr.title}
                      onChange={(e) => {
                        const copy = [...formData.about_principles];
                        copy[idx] = { ...copy[idx], title: e.target.value };
                        setFormData({ ...formData, about_principles: copy });
                      }}
                      className="w-full bg-white border border-neutral-200 rounded-sm px-2.5 py-1.5 text-xs font-semibold text-black"
                    />
                    <textarea
                      rows={3}
                      value={pr.description}
                      onChange={(e) => {
                        const copy = [...formData.about_principles];
                        copy[idx] = { ...copy[idx], description: e.target.value };
                        setFormData({ ...formData, about_principles: copy });
                      }}
                      className="w-full bg-white border border-neutral-200 rounded-sm px-2.5 py-1.5 text-xs text-neutral-700 leading-relaxed"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom CTA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-200">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                  Bottom Box Title
                </label>
                <input
                  type="text"
                  value={formData.about_cta_title}
                  onChange={(e) => setFormData({ ...formData, about_cta_title: e.target.value })}
                  className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                  Bottom Box Tag
                </label>
                <input
                  type="text"
                  value={formData.about_cta_tag}
                  onChange={(e) => setFormData({ ...formData, about_cta_tag: e.target.value })}
                  className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] uppercase tracking-wider text-neutral-600 mb-1 font-medium">
                  Bottom Box Description
                </label>
                <textarea
                  rows={2}
                  value={formData.about_cta_description}
                  onChange={(e) => setFormData({ ...formData, about_cta_description: e.target.value })}
                  className="w-full bg-neutral-50 border border-neutral-200 rounded-sm px-3 py-2 text-xs text-black"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: RETURN, EXCHANGE & SHIPPING POLICIES */}
        {activeTab === 'policies' && (
          <div className="bg-white border border-neutral-200 rounded-sm p-6 sm:p-8 space-y-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-neutral-200 pb-4 gap-2">
              <div>
                <h2 className="font-serif text-lg text-black font-medium">Return, Exchange &amp; Shipping Rules</h2>
                <p className="text-xs text-neutral-500 font-light">
                  Change the exact numbers shown on your Refund Policy, Shipping Policy, and Return Store Credit defaults.
                </p>
              </div>
              <div className="flex items-center space-x-3 text-xs">
                <Link to="/refund" target="_blank" className="text-black hover:underline flex items-center space-x-1">
                  <span>View Refund Policy</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
                <Link to="/shipping" target="_blank" className="text-black hover:underline flex items-center space-x-1">
                  <span>View Shipping Policy</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Return Window (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  value={formData.return_window_days}
                  onChange={(e) => setFormData({ ...formData, return_window_days: Number(e.target.value) })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs font-mono text-black font-semibold"
                />
                <p className="text-[10px] text-neutral-400 mt-1">Default: 3 days after delivery</p>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Return Fee Deducted (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={formData.return_fee}
                  onChange={(e) => setFormData({ ...formData, return_fee: Number(e.target.value) })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs font-mono text-black font-semibold"
                />
                <p className="text-[10px] text-neutral-400 mt-1">Default: ₹100 deducted from store credit</p>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Exchange Charge (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={formData.exchange_fee}
                  onChange={(e) => setFormData({ ...formData, exchange_fee: Number(e.target.value) })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs font-mono text-black font-semibold"
                />
                <p className="text-[10px] text-neutral-400 mt-1">Default: ₹250 flat exchange charge</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-200">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Store Credit Validity (Months)
                </label>
                <input
                  type="number"
                  min={1}
                  value={formData.store_credit_months}
                  onChange={(e) => setFormData({ ...formData, store_credit_months: Number(e.target.value) })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs font-mono text-black font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Exchange Processing Timeline Text
                </label>
                <input
                  type="text"
                  value={formData.exchange_days_text}
                  onChange={(e) => setFormData({ ...formData, exchange_days_text: e.target.value })}
                  placeholder="10-12 business days"
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Dispatch Timeframe
                </label>
                <input
                  type="text"
                  value={formData.shipping_dispatch_hours}
                  onChange={(e) => setFormData({ ...formData, shipping_dispatch_hours: e.target.value })}
                  placeholder="24-48 hours"
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Metro Delivery Timeframe
                </label>
                <input
                  type="text"
                  value={formData.shipping_transit_days}
                  onChange={(e) => setFormData({ ...formData, shipping_transit_days: e.target.value })}
                  placeholder="2-4 business days"
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: BUSINESS, FOOTER & CUSTOM STUDIO PRICING */}
        {activeTab === 'business' && (
          <div className="space-y-6">
            <div className="bg-white border border-neutral-200 rounded-sm p-6 sm:p-8 space-y-5 shadow-sm">
              <div className="flex items-center space-x-2 border-b border-neutral-200 pb-3">
                <Sparkles className="w-5 h-5 text-black" />
                <div>
                  <h2 className="font-serif text-lg text-black font-medium">Custom Fragrance Studio Pricing</h2>
                  <p className="text-xs text-neutral-500 font-light">
                    Set prices for personalized perfumes created by customers on <code className="text-black">/create-your-fragrance</code>.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                    Custom Fragrance 50 ML Price (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formData.custom_scent_price_50ml}
                    onChange={(e) => setFormData({ ...formData, custom_scent_price_50ml: Number(e.target.value) })}
                    className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs font-mono font-bold text-black"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                    Custom Fragrance 100 ML Price (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formData.custom_scent_price_100ml}
                    onChange={(e) => setFormData({ ...formData, custom_scent_price_100ml: Number(e.target.value) })}
                    className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs font-mono font-bold text-black"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white border border-neutral-200 rounded-sm p-6 sm:p-8 space-y-5 shadow-sm">
              <div className="border-b border-neutral-200 pb-3">
                <h2 className="font-serif text-lg text-black font-medium">Footer, Contact &amp; Legal Info</h2>
                <p className="text-xs text-neutral-500 font-light">
                  Displayed on your website footer, Contact Us page, and Privacy/Terms pages.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                    Legal Business Name
                  </label>
                  <input
                    type="text"
                    value={formData.legal_entity_name}
                    onChange={(e) => setFormData({ ...formData, legal_entity_name: e.target.value })}
                    className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                    Support / Grievance Email
                  </label>
                  <input
                    type="email"
                    value={formData.grievance_email}
                    onChange={(e) => setFormData({ ...formData, grievance_email: e.target.value })}
                    className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                    Operating Hours Text
                  </label>
                  <input
                    type="text"
                    value={formData.operating_hours}
                    onChange={(e) => setFormData({ ...formData, operating_hours: e.target.value })}
                    className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Footer Brand Description
                </label>
                <textarea
                  rows={2}
                  value={formData.footer_description}
                  onChange={(e) => setFormData({ ...formData, footer_description: e.target.value })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-700 mb-1 font-medium">
                  Footer Copyright Line
                </label>
                <input
                  type="text"
                  value={formData.footer_copyright}
                  onChange={(e) => setFormData({ ...formData, footer_copyright: e.target.value })}
                  className="w-full bg-neutral-50 border border-neutral-200 focus:border-black rounded-sm px-3 py-2 text-xs text-black"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: VIP NEWSLETTER SUBSCRIBERS */}
        {activeTab === 'subscribers' && (
          <div className="bg-white border border-neutral-200 rounded-sm p-6 sm:p-8 space-y-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-neutral-200 pb-4 gap-3">
              <div>
                <h2 className="font-serif text-lg text-black font-medium">Aleez Parfums Circle Subscribers</h2>
                <p className="text-xs text-neutral-500 font-light">
                  {activeSubscribers.length} active VIP email subscribers registered on your homepage newsletter.
                </p>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleCopyAllEmails}
                  disabled={activeSubscribers.length === 0}
                  className="px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-black text-xs font-medium rounded-sm flex items-center space-x-1.5 disabled:opacity-50"
                >
                  {copiedEmails ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedEmails ? 'Copied All!' : 'Copy All Emails'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportSubscribersCSV}
                  disabled={activeSubscribers.length === 0}
                  className="px-3 py-1.5 bg-black hover:bg-neutral-800 text-white text-xs font-medium rounded-sm flex items-center space-x-1.5 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {loadingSubscribers ? (
              <div className="py-12 text-center">
                <div className="w-6 h-6 border-2 border-black border-t-transparent rounded-full animate-spin mx-auto" />
              </div>
            ) : activeSubscribers.length === 0 ? (
              <div className="py-12 text-center text-xs text-neutral-500">
                No VIP newsletter subscribers yet. When customers subscribe on the homepage, their emails appear here.
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-sm max-h-96 overflow-y-auto">
                {activeSubscribers.map((sub, idx) => {
                  const emailStr = typeof sub === 'string' ? sub : sub.email;
                  const joined = typeof sub === 'object' && sub.subscribed_at
                    ? new Date(sub.subscribed_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                    : 'Active';
                  return (
                    <div key={idx} className="px-4 py-3 flex items-center justify-between text-xs hover:bg-neutral-50">
                      <span className="font-mono text-black font-medium">{emailStr}</span>
                      <span className="text-[11px] text-neutral-500">{joined}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab !== 'subscribers' && (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-3 bg-black hover:bg-neutral-800 text-white rounded-sm text-xs uppercase tracking-widest font-semibold flex items-center space-x-2 transition-all shadow-sm disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
};
