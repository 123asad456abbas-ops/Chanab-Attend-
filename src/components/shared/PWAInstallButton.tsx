import React, { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { cn } from '../../lib/utils';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card' | 'drawer';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  className,
}) => {
  const { isInstallable, isInstalled, isIOS, isIOSNonSafari, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  // Never show install prompts once running inside the installed standalone PWA
  if (isInstalled) {
    return null;
  }

  // Only render on browsers supporting native install prompt or iOS Safari Add to Home Screen
  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      setInstalling(true);
      try {
        await install();
      } finally {
        setInstalling(false);
      }
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div
          className={cn(
            'bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3',
            className
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="SmartAttend App Icon"
              className="w-10 h-10 rounded-lg border border-slate-200 shrink-0 object-cover"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">Install SmartAttend</div>
              <div className="text-xs text-slate-500 truncate">
                {isIOS ? 'Add to your iPhone Home Screen' : 'Open as a standalone mobile app'}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={installing}
            onClick={handleAction}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132E53] transition-colors shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{installing ? 'Installing...' : 'Install App'}</span>
          </button>
        </div>
      ) : variant === 'drawer' ? (
        <button
          type="button"
          disabled={installing}
          onClick={handleAction}
          className={cn(
            'w-full flex items-center justify-center gap-2 px-3 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60',
            className
          )}
        >
          <Download className="w-3.5 h-3.5" />
          <span>{installing ? 'Installing...' : 'Install SmartAttend'}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={installing}
          onClick={handleAction}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0B1F3A] text-white rounded-lg hover:bg-[#132E53] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60',
            className
          )}
          title="Install SmartAttend App"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {installing ? 'Installing...' : 'Install App'}
          </span>
          <span className="sm:hidden">{installing ? '...' : 'Install'}</span>
        </button>
      )}

      {/* iPhone / iPad Safari Add to Home Screen Modal */}
      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="SmartAttend"
                  className="w-11 h-11 rounded-xl border border-slate-200 shrink-0"
                />
                <div>
                  <h3 id="ios-install-title" className="text-base font-bold text-slate-900">
                    Install SmartAttend
                  </h3>
                  <p className="text-xs text-slate-500">Add to iPhone / iPad Home Screen</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Close installation guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOSNonSafari && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                You appear to be using another iOS browser. Open this link in{' '}
                <strong>Safari</strong> first to install SmartAttend to your Home Screen.
              </div>
            )}

            <ol className="space-y-3 text-sm text-slate-700">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div className="leading-snug">
                  Tap the{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    Share <Share className="w-3.5 h-3.5 text-blue-600" />
                  </span>{' '}
                  button in Safari&apos;s toolbar.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <div className="leading-snug">
                  Scroll down and tap{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    Add to Home Screen <PlusSquare className="w-3.5 h-3.5 text-[#0B1F3A]" />
                  </span>
                  .
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <div className="leading-snug">
                  Tap <strong>Add</strong> in the top-right corner to launch{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    SmartAttend <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                  </span>{' '}
                  in full-screen app mode.
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132E53] transition-colors cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
