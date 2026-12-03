import React, { useState } from 'react';

interface SplashScreenProps {
  visible: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ visible }) => {
  const [iconFallback, setIconFallback] = useState(false);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#0B1F3A] text-white flex flex-col items-center justify-center p-6 select-none transition-opacity duration-300"
      role="status"
      aria-label="Launching SmartAttend"
    >
      <div className="flex flex-col items-center text-center max-w-xs">
        <div className="w-24 h-24 rounded-3xl bg-[#08213F] border border-white/15 shadow-2xl flex items-center justify-center overflow-hidden mb-5">
          {!iconFallback ? (
            <img
              src="/pwa-192x192.png"
              alt="SmartAttend Logo"
              onError={() => setIconFallback(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <img src="/icon.svg" alt="SmartAttend Logo" className="w-full h-full object-cover" />
          )}
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-white">SmartAttend</h1>
        <p className="text-xs text-slate-300 mt-1 tracking-wide">
          School Attendance Management
        </p>

        <div className="mt-7 w-36 h-1 bg-white/15 rounded-full overflow-hidden">
          <div className="h-full w-1/2 bg-emerald-400 rounded-full animate-pulse" />
        </div>
      </div>
    </div>
  );
};
