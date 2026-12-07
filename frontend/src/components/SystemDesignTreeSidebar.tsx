import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import {
  collectParentIds,
  useOptionalSystemDesign,
} from "../context/SystemDesignContext";
import type { SystemDesignCategory, SystemDesignTreeNode } from "../types/api";
import { SYSTEM_DESIGN_CATEGORIES } from "../utils/systemDesign";

interface SystemDesignTreeSidebarProps {
  activeSlug?: string;
}

function findAncestorIds(
  nodes: SystemDesignTreeNode[],
  targetSlug: string,
  trail: number[] = [],
): number[] | null {
  for (const node of nodes) {
    if (node.slug === targetSlug) {
      return trail;
    }
    if (node.children.length > 0) {
      const found = findAncestorIds(node.children, targetSlug, [...trail, node.id]);
      if (found) return found;
    }
  }
  return null;
}

function TreeNodeItem({
  node,
  depth,
  activeSlug,
  expandedIds,
  onToggleExpand,
}: {
  node: SystemDesignTreeNode;
  depth: number;
  activeSlug?: string;
  expandedIds: Set<number>;
  onToggleExpand: (id: number) => void;
}) {
  const hasChildren = node.children.length > 0;
  const isExpanded = expandedIds.has(node.id);
  const isActive = activeSlug === node.slug;
  const isRoot = depth === 0;

  return (
    <li className={`sd-tree__item ${isRoot ? "sd-tree__item--root" : ""}`}>
      <div
        className={`sd-tree__row ${isRoot ? "sd-tree__row--root" : ""} ${
          isActive ? "sd-tree__row--active" : ""
        }`}
      >
        {hasChildren ? (
          <button
            type="button"
            className="sd-tree__caret"
            aria-expanded={isExpanded}
            aria-label={`Toggle ${node.title}`}
            onClick={() => onToggleExpand(node.id)}
          >
            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <span className="sd-tree__caret-spacer" />
        )}

        <Link to={`/system-design/${node.slug}`} className="sd-tree__link">
          <span className="sd-tree__title">{node.title}</span>
          {node.is_locked && (
            <Lock
              size={13}
              className="sd-tree__lock"
              aria-label="Locked"
            />
          )}
        </Link>
      </div>

      {hasChildren && isExpanded && (
        <ul className="sd-tree__list sd-tree__list--nested">
          {node.children.map((child) => (
            <TreeNodeItem
              key={child.id}
              node={child}
              depth={depth + 1}
              activeSlug={activeSlug}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function SystemDesignTreeSidebar({
  activeSlug,
}: SystemDesignTreeSidebarProps) {
  const shared = useOptionalSystemDesign();

  // Fallback state when rendered standalone in unit tests without SystemDesignProvider
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const [localNodes, setLocalNodes] = useState<SystemDesignTreeNode[]>([]);
  const [localExpandedIds, setLocalExpandedIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [localLoading, setLocalLoading] = useState(!shared);

  useEffect(() => {
    if (shared) return;
    let cancelled = false;
    setLocalLoading(true);
    api
      .getSystemDesignTree()
      .then((tree) => {
        if (cancelled) return;
        setLocalNodes(tree);
        setLocalExpandedIds(collectParentIds(tree));
      })
      .catch(() => {
        if (!cancelled) setLocalNodes([]);
      })
      .finally(() => {
        if (!cancelled) setLocalLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shared]);

  const nodes = shared ? shared.tree : localNodes;
  const loading = shared ? shared.treeLoading : localLoading;
  const collapsed = shared ? shared.sidebarCollapsed : localCollapsed;
  const expandedIds = shared ? shared.expandedIds : localExpandedIds;
  const ensureExpanded = shared?.ensureExpanded;

  useEffect(() => {
    if (!activeSlug || nodes.length === 0) return;
    const ancestors = findAncestorIds(nodes, activeSlug);
    if (!ancestors || ancestors.length === 0) return;

    if (ensureExpanded) {
      ensureExpanded(ancestors);
    } else {
      setLocalExpandedIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const id of ancestors) {
          if (!next.has(id)) {
            next.add(id);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [activeSlug, nodes, ensureExpanded]);

  const setCollapsed = (next: boolean) => {
    if (shared) {
      shared.setSidebarCollapsed(next);
    } else {
      setLocalCollapsed(next);
    }
  };

  const handleToggleExpand = (id: number) => {
    if (shared) {
      shared.toggleExpanded(id);
    } else {
      setLocalExpandedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
    }
  };

  if (collapsed) {
    return (
      <aside
        className="sd-sidebar sd-sidebar--collapsed"
        aria-label="System Design Topics"
      >
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => setCollapsed(false)}
          aria-label="Expand topics sidebar"
          title="Show topics tree"
        >
          <PanelLeftOpen size={15} />
        </button>
      </aside>
    );
  }

  return (
    <aside className="sd-sidebar" aria-label="System Design Topics">
      <div className="sd-sidebar__header">
        <span className="sd-sidebar__title">Topics</span>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          style={{ padding: "4px 6px" }}
          onClick={() => setCollapsed(true)}
          aria-label="Collapse topics sidebar"
          title="Collapse sidebar"
        >
          <PanelLeftClose size={15} />
        </button>
      </div>

      <nav className="sd-sidebar__body" aria-label="System design hierarchy">
        {loading && nodes.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: 12.5, padding: 8 }}>
            Loading topics...
          </div>
        ) : nodes.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: 12.5, padding: 8 }}>
            No topics available.
          </div>
        ) : (
          <>
            {SYSTEM_DESIGN_CATEGORIES.map((category) => {
              const groupNodes = nodes.filter(
                (node) => node.category === category.value,
              );
              if (groupNodes.length === 0) return null;
              return (
                <section key={category.value} className="sd-tree__group">
                  <h3 className="sd-tree__group-title">{category.label}</h3>
                  <ul className="sd-tree__list">
                    {groupNodes.map((node) => (
                      <TreeNodeItem
                        key={node.id}
                        node={node}
                        depth={0}
                        activeSlug={activeSlug}
                        expandedIds={expandedIds}
                        onToggleExpand={handleToggleExpand}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
            {(() => {
              const known = new Set<SystemDesignCategory>(
                SYSTEM_DESIGN_CATEGORIES.map((c) => c.value),
              );
              const extraNodes = nodes.filter((node) => !known.has(node.category));
              if (extraNodes.length === 0) return null;
              return (
                <ul className="sd-tree__list">
                  {extraNodes.map((node) => (
                    <TreeNodeItem
                      key={node.id}
                      node={node}
                      depth={0}
                      activeSlug={activeSlug}
                      expandedIds={expandedIds}
                      onToggleExpand={handleToggleExpand}
                    />
                  ))}
                </ul>
              );
            })()}
          </>
        )}
      </nav>
    </aside>
  );
}
