import React from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ShieldCheck, Compass, ArrowRight } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';

export const AboutPage: React.FC = () => {
  const { settings } = useSettings();
  const principles =
    settings.about_principles && settings.about_principles.length >= 3
      ? settings.about_principles
      : [
          {
            title: 'Pure Concentrations',
            description:
              'Our formulations prioritize high-potency oil extracts and concentrated Eau de Parfum compositions engineered for natural projection and long-lasting sillage.',
          },
          {
            title: 'Artisanal Curation',
            description:
              'From rare Cambodian and Assam oud distillations to non-alcoholic floral attars, each creation is curated to meet exacting standards of olfactory harmony.',
          },
          {
            title: 'Direct & Transparent',
            description:
              'As an online-first fragrance house, we invest where it matters most: pristine ingredients, exquisite presentation, and direct customer care across India.',
          },
        ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-20 text-black">
      {/* Brand Ethos Hero */}
      <div className="text-center space-y-4 max-w-3xl mx-auto">
        <span className="text-xs uppercase tracking-[0.3em] text-neutral-500 font-semibold">
          {settings.about_hero_tag || 'The Craft of Aleez'}
        </span>
        <h1 className="font-serif text-4xl sm:text-6xl text-black font-medium leading-tight">
          {settings.about_title_line1 || 'Crafted For Every Moment.'} <br />
          <span className="italic text-neutral-600 font-light">
            {settings.about_title_line2 || 'Designed For Distinction.'}
          </span>
        </h1>
        <p className="text-sm sm:text-base text-neutral-600 font-light leading-relaxed pt-2">
          {settings.about_intro ||
            'Aleez Perfumes is an online fragrance atelier created out of a deep reverence for the artistry of perfume creation. We bring together rare botanical extracts, aged woods, and modern olfactory design to deliver scents that resonate intimately with the wearer.'}
        </p>
      </div>

      {/* Hero Visual */}
      <div className="relative aspect-[16/9] rounded-2xl overflow-hidden border border-neutral-200 shadow-lg">
        <img
          src={
            settings.about_banner_image ||
            'https://images.unsplash.com/photo-1615397349754-cfa2066a298e?auto=format&fit=crop&w=1600&q=85'
          }
          alt="Artisanal perfume ingredients and flacon"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
        <div className="absolute bottom-6 sm:bottom-10 left-6 sm:left-10 right-6 max-w-xl">
          <p className="font-serif text-xl sm:text-2xl text-white">
            {settings.about_quote ||
              '"Fragrance is the most intimate form of memory—an invisible aura that speaks before words are spoken."'}
          </p>
        </div>
      </div>

      {/* Core Principles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {principles.map((p, idx) => {
          const IconComp = idx === 0 ? Sparkles : idx === 1 ? Compass : ShieldCheck;
          return (
            <div key={idx} className="p-6 rounded-2xl bg-white border border-neutral-200 space-y-3 shadow-sm">
              <IconComp className="w-6 h-6 text-black" />
              <h3 className="font-serif text-xl text-black font-medium">{p.title}</h3>
              <p className="text-xs text-neutral-600 font-light leading-relaxed">{p.description}</p>
            </div>
          );
        })}
      </div>

      {/* Online Destination Positioning */}
      <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-8 sm:p-12 space-y-6 text-center shadow-sm">
        <span className="text-xs uppercase tracking-[0.25em] text-neutral-500 font-semibold">
          {settings.about_cta_tag || 'Online Fragrance Atelier'}
        </span>
        <h2 className="font-serif text-3xl sm:text-4xl text-black max-w-xl mx-auto font-medium">
          {settings.about_cta_title || 'Experience Fine Fragrances At Your Doorstep'}
        </h2>
        <p className="text-sm text-neutral-600 max-w-2xl mx-auto font-light leading-relaxed">
          {settings.about_cta_description ||
            'Without the overhead of traditional retail showrooms, Aleez Perfumes delivers exceptional quality, custom presentation packaging, and express pan-India insured shipping directly to your hands.'}
        </p>
        <div className="pt-2">
          <Link
            to="/shop"
            className="inline-flex items-center space-x-2 px-8 py-3.5 bg-black hover:bg-neutral-800 text-white text-xs uppercase tracking-[0.2em] font-semibold rounded-sm transition-all shadow-sm"
          >
            <span>Explore The Collection</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
};
