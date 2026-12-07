import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Crown,
  Loader2,
  Lock,
  RefreshCw,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { SystemDesignCategoryBadge } from "../components/SystemDesignCategoryBadge";
import { SystemDesignTreeSidebar } from "../components/SystemDesignTreeSidebar";
import { useAuth } from "../context/AuthContext";
import { useOptionalSystemDesign } from "../context/SystemDesignContext";
import type { SystemDesignArticleDetail } from "../types/api";
import { getSystemDesignCategoryShortLabel } from "../utils/systemDesign";

export function SystemDesignPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { refreshProfile } = useAuth();
  const shared = useOptionalSystemDesign();
  const getCachedArticle = shared?.getCachedArticle;
  const setCachedArticle = shared?.setCachedArticle;
  const refreshSystemDesign = shared?.refreshSystemDesign;

  const [article, setArticle] = useState<SystemDesignArticleDetail | null>(
    () => getCachedArticle?.(slug) ?? null,
  );
  const [loading, setLoading] = useState(() => !getCachedArticle?.(slug));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(false);

  const loadArticle = useCallback(
    async ({ force = false } = {}) => {
      const cached = !force ? getCachedArticle?.(slug) : undefined;
      if (cached) {
        setArticle(cached);
        setLoading(false);
        setRefreshing(false);
        setError(null);
        return;
      }

      setError(null);
      setArticle((current) => {
        if (current) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
        return current;
      });

      try {
        const data = await api.getSystemDesignArticle(slug);
        setCachedArticle?.(slug, data);
        setArticle(data);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : "Failed to load system design article.",
        );
        setArticle(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [slug, getCachedArticle, setCachedArticle],
  );

  useEffect(() => {
    void loadArticle();
  }, [loadArticle]);

  const handleRefreshAccess = async () => {
    setCheckingAccess(true);
    try {
      await refreshProfile();
      await refreshSystemDesign?.();
      await loadArticle({ force: true });
    } finally {
      setCheckingAccess(false);
    }
  };

  return (
    <main className="sd-frame">
      <SystemDesignTreeSidebar activeSlug={slug} />

      <div className="sd-content">
        <div
          className={`sd-content__reader ${
            refreshing ? "is-refreshing" : ""
          }`}
        >
          {loading && !article ? (
            <div className="empty-state">
              <Loader2 size={26} className="spin" />
              <span>Loading system design guide...</span>
            </div>
          ) : error || !article ? (
            <>
              <div className="alert alert--danger" role="alert">
                <AlertCircle size={16} />
                <span>{error || "Article not found."}</span>
              </div>
              <div style={{ marginTop: 12 }}>
                <Link to="/?tab=system-design" className="btn btn--secondary btn--sm">
                  <ArrowLeft size={14} />
                  Back to System Design
                </Link>
              </div>
            </>
          ) : (
            <>
              <div
                style={{
                  marginBottom: 16,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Link to="/?tab=system-design" className="btn btn--ghost btn--sm">
                  <ArrowLeft size={14} />
                  All System Design Topics
                </Link>
                {refreshing && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 12,
                      color: "var(--text-muted)",
                    }}
                  >
                    <Loader2 size={13} className="spin" />
                    Loading...
                  </span>
                )}
              </div>

              <article className="sd-reader-card">
                <header className="sd-reader-header">
                  <div className="problem-meta">
                    <SystemDesignCategoryBadge category={article.category} />

                    {article.is_premium ? (
                      <span className="badge badge--warning">
                        <Crown size={12} />
                        Pro
                      </span>
                    ) : (
                      <span className="badge badge--success">Free</span>
                    )}

                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        color: "var(--text-muted)",
                        fontSize: 12.5,
                      }}
                    >
                      <Clock size={13} />
                      {article.estimated_read_minutes} min read
                    </span>
                  </div>

                  <h1 className="sd-reader-title">{article.title}</h1>
                  <p className="sd-reader-summary">{article.summary}</p>

                  {article.tags.length > 0 && (
                    <div className="tags-row">
                      {article.tags.map((tag) => (
                        <span
                          key={tag}
                          className="tag-chip"
                          style={{ cursor: "default" }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </header>

                {!article.is_locked && article.content ? (
                  <MarkdownRenderer content={article.content} />
                ) : (
                  <div className="paywall-section">
                    {article.preview_markdown && (
                      <div className="paywall-preview">
                        <MarkdownRenderer content={article.preview_markdown} />
                      </div>
                    )}

                    <div className="paywall-card" role="region" aria-label="Paywall">
                      <div className="paywall-card__icon">
                        <Lock size={22} />
                      </div>
                      <h2 className="paywall-card__title">Unlock with AlgoStar Pro</h2>
                      <p className="paywall-card__copy">
                        This{" "}
                        {getSystemDesignCategoryShortLabel(article.category).toLowerCase()}{" "}
                        is part of AlgoStar Pro.
                        Upgrade your account to read the complete architecture deep-dive,
                        trade-off tables, and system diagrams.
                      </p>
                      <div className="paywall-card__actions">
                        <button
                          type="button"
                          className="btn btn--primary"
                          onClick={() => void handleRefreshAccess()}
                          disabled={checkingAccess}
                        >
                          {checkingAccess ? (
                            <Loader2 size={14} className="spin" />
                          ) : (
                            <RefreshCw size={14} />
                          )}
                          {checkingAccess ? "Checking Access..." : "Check Pro Access"}
                        </button>
                        <Link to="/?tab=system-design" className="btn btn--secondary">
                          Browse Free Guides
                        </Link>
                      </div>
                      <p className="paywall-card__hint">
                        Pro entitlements are managed server-side (checkout coming soon;
                        admins can grant access via Django Admin or{" "}
                        <code>manage.py set_premium</code>).
                      </p>
                    </div>
                  </div>
                )}
              </article>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
