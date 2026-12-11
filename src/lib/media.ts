import React from 'react';

export const FALLBACK_PERFUME_IMAGE = '/images/signature-collection.jpg';
export const FALLBACK_HERO_VIDEO = '/videos/aleez-signature.mp4';

/**
 * Safely swaps any broken <img> URL to our crisp local fallback asset once,
 * preventing infinite error loops or ugly broken-image icons.
 */
export const onImageErrorFallback = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.dataset.fallbackApplied === '1') return;
  img.dataset.fallbackApplied = '1';
  img.src = FALLBACK_PERFUME_IMAGE;
};
