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
            'bg-gradient-to-br from-white via-white to-[#F2F8FF] border border-[#D6E8FF] rounded-[22px] shadow-card-blue p-4 flex items-center justify-between gap-3',
            className
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="Chanab Attend App Icon"
              className="w-10 h-10 rounded-xl border border-[#D6E8FF] shrink-0 object-cover"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0F172A] truncate">Install Chanab Attend</div>
              <div className="text-xs text-[#64748B] truncate">
                {isIOS ? 'Add to your iPhone Home Screen' : 'Open as a standalone mobile app'}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={installing}
            onClick={handleAction}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0369A1] text-white text-xs font-semibold rounded-xl hover:bg-[#075985] transition-colors shrink-0 cursor-pointer disabled:opacity-60"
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
            'w-full flex items-center justify-center gap-2 px-3 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60',
            className
          )}
        >
          <Download className="w-3.5 h-3.5" />
          <span>{installing ? 'Installing...' : 'Install Chanab Attend'}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={installing}
          onClick={handleAction}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0369A1] text-white rounded-xl hover:bg-[#075985] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-xs',
            className
          )}
          title="Install Chanab Attend App"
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-[22px] bg-white border border-[#D6E8FF] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Chanab Attend"
                  className="w-11 h-11 rounded-xl border border-[#D6E8FF] shrink-0"
                />
                <div>
                  <h3 id="ios-install-title" className="text-base font-bold text-[#0F172A]">
                    Install Chanab Attend
                  </h3>
                  <p className="text-xs text-[#64748B]">Add to iPhone / iPad Home Screen</p>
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
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                You appear to be using another iOS browser. Open this link in{' '}
                <strong>Safari</strong> first to install Chanab Attend to your Home Screen.
              </div>
            )}

            <ol className="space-y-3 text-sm text-slate-700">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#0369A1] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <div className="leading-snug">
                  Tap the{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
                    Share <Share className="w-3.5 h-3.5 text-[#0284C7]" />
                  </span>{' '}
                  button in Safari&apos;s toolbar.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#0369A1] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <div className="leading-snug">
                  Scroll down and tap{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
                    Add to Home Screen <PlusSquare className="w-3.5 h-3.5 text-[#0369A1]" />
                  </span>
                  .
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#0369A1] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <div className="leading-snug">
                  Tap <strong>Add</strong> in the top-right corner to launch{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
                    Chanab Attend <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                  </span>{' '}
                  in full-screen app mode.
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 bg-[#0369A1] text-white text-sm font-semibold rounded-xl hover:bg-[#075985] transition-colors cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
