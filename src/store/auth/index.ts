import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { User } from '@/apis/auth';

interface AuthStore {
  isAuthenticated: boolean;
  isInitialized: boolean;
  user: User | null;
  setInitialized: (value: boolean) => void;
  setUser: (user: User | null) => void;
}

// 状态全是扁平原始值/整体替换，不需要 immer 的 draft 代理（也省掉整包 immer 体积）；
// devtools 只在开发环境挂载，生产构建不连 DevTools 扩展
const useAuthStore = create<AuthStore>()(
  devtools(
    set => ({
      isAuthenticated: false,
      isInitialized: false,
      user: null,
      setInitialized: value => set({ isInitialized: value }),
      setUser: user => set({ user, isAuthenticated: !!user })
    }),
    { name: 'auth', enabled: import.meta.env.DEV }
  )
);

export { useAuthStore };
