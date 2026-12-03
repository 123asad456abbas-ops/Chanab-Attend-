import { useEffect, useState, useCallback } from 'react';
import {
  detectStandaloneMode,
  getDeferredInstallPrompt,
  subscribePWAState,
  triggerNativeInstall,
} from '../lib/pwa';

export function usePWAInstall() {
  const [hasPrompt, setHasPrompt] = useState(() => Boolean(getDeferredInstallPrompt()));
  const [isInstalled, setIsInstalled] = useState(() => detectStandaloneMode());
  const [isIOS, setIsIOS] = useState(false);
  const [isIOSNonSafari, setIsIOSNonSafari] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const ua = window.navigator.userAgent.toLowerCase();
    const isAppleMobile =
      /iphone|ipad|ipod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIOS(isAppleMobile);
    setIsIOSNonSafari(isAppleMobile && /crios|fxios|edgios|opios/.test(ua));

    const sync = () => {
      setHasPrompt(Boolean(getDeferredInstallPrompt()));
      setIsInstalled(detectStandaloneMode());
    };
    sync();

    return subscribePWAState(sync);
  }, []);

  const install = useCallback(async () => {
    const outcome = await triggerNativeInstall();
    return outcome === 'accepted';
  }, []);

  return {
    isInstallable: hasPrompt && !isInstalled,
    isInstalled,
    isIOS,
    isIOSNonSafari,
    install,
  };
}
