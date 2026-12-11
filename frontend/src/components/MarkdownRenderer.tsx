import { useEffect, useId, useState } from "react";
import mermaid from "mermaid";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useTheme } from "../context/ThemeContext";

function MermaidDiagram({ chart }: { chart: string }) {
  const { theme } = useTheme();
  const rawId = useId();
  const diagramId = `mermaid-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    const cleanupOrphanedNodes = () => {
      for (const orphanId of [`d${diagramId}`, diagramId]) {
        const node = document.getElementById(orphanId);
        if (node && node.parentElement === document.body) {
          node.remove();
        }
      }
    };

    mermaid.initialize({
      startOnLoad: false,
      theme: theme === "dark" ? "dark" : "default",
      securityLevel: "strict",
    });

    (async () => {
      try {
        if (typeof mermaid.parse === "function") {
          const parsed = await mermaid.parse(chart, { suppressErrors: true });
          if (parsed === false) {
            throw new Error("Invalid Mermaid diagram syntax");
          }
        }
        const { svg: rendered } = await mermaid.render(diagramId, chart);
        cleanupOrphanedNodes();
        if (!cancelled) {
          setSvg(rendered);
        }
      } catch {
        cleanupOrphanedNodes();
        if (!cancelled) {
          setSvg(null);
          setFailed(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      cleanupOrphanedNodes();
    };
  }, [chart, diagramId, theme]);

  if (failed) {
    return (
      <pre className="mermaid-fallback" data-testid="mermaid-diagram">
        <code>{chart}</code>
      </pre>
    );
  }

  if (svg === null) {
    return (
      <div className="mermaid-diagram mermaid-diagram--loading" data-testid="mermaid-diagram">
        <span>Rendering diagram...</span>
      </div>
    );
  }

  return (
    <div
      className="mermaid-diagram"
      data-testid="mermaid-diagram"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="guide-markdown">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const text = String(children).replace(/\n$/, "");
            if (match?.[1] === "mermaid") {
              return <MermaidDiagram chart={text} />;
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}
