import { create } from 'zustand';

interface ThemeState {
  isDarkMode: boolean;
  toggleTheme: () => void;
  setDarkMode: (isDark: boolean) => void;
}

if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem('hospital-theme-storage');
    document.documentElement.classList.remove('dark', 'dark-mode');
    document.body.classList.remove('dark', 'dark-mode');
  } catch {
    // ignore storage access errors
  }
}

/**
 * Khóa giao diện theo chuẩn Medical Sky Light của dự án (.agents/AGENTS.md).
 */
export const useThemeStore = create<ThemeState>()((set) => ({
  isDarkMode: false,
  toggleTheme: () => set({ isDarkMode: false }),
  setDarkMode: () => set({ isDarkMode: false }),
}));
