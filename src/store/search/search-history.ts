import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';

interface SearchHistory {
  list: string[];
  createHistory: (keyword: string) => void;
  removeHistory: (keyword: string) => void;
  clearHistory: () => void;
}

/** 最多保留的搜索历史条数 */
const HISTORY_LIMIT = 10;

// 所有写操作都是整表替换，不需要 immer；devtools 仅开发环境挂载
const useSearchHistoryStore = create<SearchHistory>()(
  devtools(
    persist(
      set => ({
        list: [],

        createHistory: (keyword: string) => {
          set(state => ({
            list: [keyword, ...state.list.filter(t => t !== keyword)].slice(
              0,
              HISTORY_LIMIT
            )
          }));
        },
        removeHistory: (keyword: string) => {
          set(state => ({ list: state.list.filter(t => t !== keyword) }));
        },
        clearHistory: () => set({ list: [] })
      }),
      {
        name: 'qnya-search-history',
        // 结构变更时递增版本号，避免旧 localStorage 数据不兼容
        version: 1
      }
    ),
    { name: 'search-history', enabled: import.meta.env.DEV }
  )
);

export { useSearchHistoryStore };
