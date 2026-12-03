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
      aria-label="Launching Chanab Attend"
    >
      <div className="flex flex-col items-center text-center max-w-xs">
        <div className="w-28 h-28 rounded-3xl bg-white border border-white/20 shadow-2xl flex items-center justify-center overflow-hidden p-1.5 mb-5">
          {!iconFallback ? (
            <img
              src="/chanab-logo.jpg"
              alt="Chanab Attend Logo"
              onError={() => setIconFallback(true)}
              className="w-full h-full object-contain"
            />
          ) : (
            <img
              src="/pwa-192x192.png"
              alt="Chanab Attend Logo"
              className="w-full h-full object-contain"
            />
          )}
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-white">Chanab Attend</h1>
        <p className="text-xs text-slate-300 mt-1 tracking-wide">
          School Attendance Management
        </p>

        <div className="mt-7 w-36 h-1 bg-white/15 rounded-full overflow-hidden">
          <div className="h-full w-1/2 bg-sky-400 rounded-full animate-pulse" />
        </div>
      </div>
    </div>
  );
};
