import { useCallback, useEffect, useRef, useState } from 'react';

export type WakeLockState = 'inactive' | 'active' | 'unsupported' | 'failed';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

export function useWakeLock(enabled: boolean) {
  const [status, setStatus] = useState<WakeLockState>('inactive');
  const [message, setMessage] = useState<string>('');
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const requestLock = useCallback(async () => {
    if (!enabled) {
      setStatus('inactive');
      setMessage('');
      return;
    }

    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    }) : undefined;

    if (!nav?.wakeLock) {
      setStatus('unsupported');
      setMessage('此瀏覽器不支援螢幕恆亮 API');
      return;
    }

    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        setStatus('active');
        setMessage('');
        return;
      }
      const sentinel = await nav.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setStatus('active');
      setMessage('');
      sentinel.addEventListener('release', () => {
        if (document.visibilityState === 'visible') {
          setStatus('inactive');
        }
      });
    } catch {
      setStatus('failed');
      setMessage('恆亮未啟用（iPhone 低耗電模式可能限制恆亮）');
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      if (sentinelRef.current && !sentinelRef.current.released) {
        sentinelRef.current.release().catch(() => {});
      }
      sentinelRef.current = null;
      setStatus('inactive');
      setMessage('');
      return;
    }

    requestLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && enabled) {
        requestLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinelRef.current && !sentinelRef.current.released) {
        sentinelRef.current.release().catch(() => {});
      }
      sentinelRef.current = null;
    };
  }, [enabled, requestLock]);

  return { status, message, retry: requestLock };
}
