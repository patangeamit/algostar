import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "../api/client";
import { useAuth } from "./AuthContext";
import type { SystemDesignArticleDetail, SystemDesignTreeNode } from "../types/api";

interface SystemDesignContextValue {
  tree: SystemDesignTreeNode[];
  treeLoading: boolean;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  expandedIds: Set<number>;
  toggleExpanded: (id: number) => void;
  ensureExpanded: (ids: number[]) => void;
  getCachedArticle: (slug: string) => SystemDesignArticleDetail | undefined;
  setCachedArticle: (slug: string, article: SystemDesignArticleDetail) => void;
  refreshSystemDesign: () => Promise<void>;
}

const SystemDesignContext = createContext<SystemDesignContextValue | null>(null);

export function collectParentIds(nodes: SystemDesignTreeNode[]): Set<number> {
  const ids = new Set<number>();
  const walk = (items: SystemDesignTreeNode[]) => {
    for (const item of items) {
      if (item.children.length > 0) {
        ids.add(item.id);
        walk(item.children);
      }
    }
  };
  walk(nodes);
  return ids;
}

export function SystemDesignProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const isPremium = user?.isPremium;

  const [tree, setTree] = useState<SystemDesignTreeNode[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());

  const hasLoadedTreeRef = useRef(false);
  const prevIsPremiumRef = useRef<boolean | undefined>(undefined);
  const articleCacheRef = useRef<Map<string, SystemDesignArticleDetail>>(new Map());

  const fetchTree = useCallback(async () => {
    if (!isAuthenticated) return;
    if (!hasLoadedTreeRef.current) {
      setTreeLoading(true);
    }
    try {
      const data = await api.getSystemDesignTree();
      setTree(data);
      if (!hasLoadedTreeRef.current) {
        setExpandedIds(collectParentIds(data));
        hasLoadedTreeRef.current = true;
      }
    } catch {
      // Keep existing tree on transient errors
    } finally {
      setTreeLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setTree([]);
      setTreeLoading(false);
      setExpandedIds(new Set());
      hasLoadedTreeRef.current = false;
      prevIsPremiumRef.current = undefined;
      articleCacheRef.current.clear();
      return;
    }

    const prevPremium = prevIsPremiumRef.current;
    prevIsPremiumRef.current = isPremium;

    if (!hasLoadedTreeRef.current) {
      void fetchTree();
    } else if (prevPremium !== undefined && isPremium !== undefined && prevPremium !== isPremium) {
      articleCacheRef.current.clear();
      void fetchTree();
    }
  }, [isAuthenticated, isPremium, fetchTree]);

  const toggleExpanded = useCallback((id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const ensureExpanded = useCallback((ids: number[]) => {
    if (ids.length === 0) return;
    setExpandedIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of ids) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const getCachedArticle = useCallback(
    (slug: string) => articleCacheRef.current.get(slug),
    [],
  );

  const setCachedArticle = useCallback(
    (slug: string, article: SystemDesignArticleDetail) => {
      articleCacheRef.current.set(slug, article);
    },
    [],
  );

  const refreshSystemDesign = useCallback(async () => {
    articleCacheRef.current.clear();
    await fetchTree();
  }, [fetchTree]);

  const value = useMemo<SystemDesignContextValue>(
    () => ({
      tree,
      treeLoading,
      sidebarCollapsed,
      setSidebarCollapsed,
      expandedIds,
      toggleExpanded,
      ensureExpanded,
      getCachedArticle,
      setCachedArticle,
      refreshSystemDesign,
    }),
    [
      tree,
      treeLoading,
      sidebarCollapsed,
      expandedIds,
      toggleExpanded,
      ensureExpanded,
      getCachedArticle,
      setCachedArticle,
      refreshSystemDesign,
    ],
  );

  return (
    <SystemDesignContext.Provider value={value}>
      {children}
    </SystemDesignContext.Provider>
  );
}

export function useOptionalSystemDesign(): SystemDesignContextValue | null {
  return useContext(SystemDesignContext);
}
