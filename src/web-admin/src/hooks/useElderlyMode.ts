import { useState, useEffect, useCallback } from 'react';
import { showToast } from '../utils/sweetAlert';

export const ELDERLY_MODE_STORAGE_KEY = 'dmedical_elderly_mode';
const ELDERLY_MODE_EVENT = 'dmedical_elderly_mode_change';

const readElderlyPreference = (): boolean => {
  try {
    return localStorage.getItem(ELDERLY_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
};

export const applyElderlyModeClasses = (active: boolean) => {
  if (typeof document === 'undefined') return;
  if (active) {
    document.documentElement.classList.add('elderly-mode');
    document.body.classList.add('elderly-mode');
  } else {
    document.documentElement.classList.remove('elderly-mode');
    document.body.classList.remove('elderly-mode');
  }
};

export const useElderlyMode = () => {
  const [isElderlyMode, setIsElderlyMode] = useState<boolean>(readElderlyPreference);

  useEffect(() => {
    applyElderlyModeClasses(isElderlyMode);
  }, [isElderlyMode]);

  useEffect(() => {
    const syncMode = () => {
      const active = readElderlyPreference();
      setIsElderlyMode(active);
      applyElderlyModeClasses(active);
    };
    window.addEventListener('storage', syncMode);
    window.addEventListener(ELDERLY_MODE_EVENT, syncMode as EventListener);
    return () => {
      window.removeEventListener('storage', syncMode);
      window.removeEventListener(ELDERLY_MODE_EVENT, syncMode as EventListener);
    };
  }, []);

  const toggleElderlyMode = useCallback(() => {
    const nextState = !readElderlyPreference();
    setIsElderlyMode(nextState);
    applyElderlyModeClasses(nextState);
    try {
      localStorage.setItem(ELDERLY_MODE_STORAGE_KEY, nextState ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
    if (nextState) {
      showToast('Đã BẬT Chế độ Chữ To & Dễ Đọc dành cho Người Cao Tuổi!', 'success');
    } else {
      showToast('Đã chuyển về Giao diện Tiêu chuẩn.', 'info');
    }
    window.dispatchEvent(new CustomEvent(ELDERLY_MODE_EVENT, { detail: nextState }));
  }, []);

  return { isElderlyMode, toggleElderlyMode };
};
