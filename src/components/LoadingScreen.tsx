import React, { useState, useEffect } from 'react';

interface LoadingScreenProps {
  onFinish?: () => void;
  minDuration?: number;
}

const INTRO_SEEN_KEY = 'aleez_intro_seen';

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  onFinish,
  minDuration = 650,
}) => {
  const [shouldShow] = useState(() => {
    try {
      return sessionStorage.getItem(INTRO_SEEN_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [progress, setProgress] = useState(0);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [isRemoved, setIsRemoved] = useState(!shouldShow);

  useEffect(() => {
    if (!shouldShow) return;
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, '1');
    } catch {
      // ignore storage errors
    }

    const startTime = Date.now();

    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const currentProgress = Math.min(100, Math.floor((elapsed / minDuration) * 100));
      setProgress(currentProgress);

      if (elapsed >= minDuration) {
        clearInterval(interval);
        setIsFadingOut(true);
        setTimeout(() => {
          setIsRemoved(true);
          if (onFinish) onFinish();
        }, 350);
      }
    }, 25);

    return () => clearInterval(interval);
  }, [shouldShow, minDuration, onFinish]);

  if (isRemoved) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-black text-white transition-all duration-700 select-none ${
        isFadingOut
          ? 'opacity-0 scale-[1.02] pointer-events-none'
          : 'opacity-100 scale-100'
      }`}
      aria-hidden="true"
    >
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-md mx-auto space-y-7 animate-fade-in">
        {/* Brand Typography */}
        <div className="space-y-1.5 text-center">
          <h1 className="font-serif text-3xl sm:text-4xl tracking-[0.32em] font-light text-white uppercase">
            ALEEZ
          </h1>
          <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.5em] text-neutral-400 font-light">
            Haute Parfumerie
          </p>
        </div>

        {/* Minimalist Hairline Progress Bar */}
        <div className="w-48 sm:w-56 space-y-2.5 pt-2">
          <div className="h-[1.5px] w-full bg-neutral-800 rounded-full overflow-hidden relative">
            <div
              className="h-full bg-white transition-all duration-150 ease-out shadow-[0_0_8px_rgba(255,255,255,0.8)]"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex justify-between items-center text-[9px] font-mono text-neutral-500 uppercase tracking-widest px-0.5">
            <span>Essence</span>
            <span>{progress}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
