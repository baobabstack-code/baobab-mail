"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, Download, ExternalLink, FileJson, Sparkles } from "lucide-react";
import { SiteShell } from "./ui/SiteChrome";
import { Container, Eyebrow } from "./ui/Layout";
import { Alert, Badge, Button, Spinner } from "./ui/primitives";
import { copyText } from "./ui/CopyField";
import { useNotify } from "./ui/toast";
import { site } from "@/config/site";

declare global {
  interface Window {
    SwaggerUIBundle?: (config: Record<string, unknown>) => unknown;
    SwaggerUIStandalonePreset?: unknown;
  }
}

const SWAGGER_CDN_BASES = [
  "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2",
  "https://unpkg.com/swagger-ui-dist@5.18.2",
];

function loadStylesheet(href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`link[data-swagger-css="${href}"]`);
    if (existing) {
      resolve();
      return;
    }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.swaggerCss = href;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error(`Failed to load ${href}`));
    document.head.appendChild(link);
  });
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-swagger-js="${src}"]`);
    if (existing && window.SwaggerUIBundle) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.swaggerJs = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.body.appendChild(script);
  });
}

async function ensureSwaggerLoaded(): Promise<void> {
  if (typeof window === "undefined") return;
  if (window.SwaggerUIBundle) return;

  let lastError: unknown;
  for (const base of SWAGGER_CDN_BASES) {
    try {
      await Promise.all([
        loadStylesheet(`${base}/swagger-ui.css`),
        loadScript(`${base}/swagger-ui-bundle.js`),
      ]);
      if (window.SwaggerUIBundle) return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("Could not load Swagger UI assets.");
}

export default function SwaggerUiBody() {
  const notify = useNotify();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>("");
  const [copiedSpec, setCopiedSpec] = useState(false);

  const specPath = "/api/openapi.json";
  const specUrl = `${site.url}${specPath}`;

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        await ensureSwaggerLoaded();
        if (cancelled || !mountRef.current || !window.SwaggerUIBundle) return;

        window.SwaggerUIBundle({
          url: specPath,
          domNode: mountRef.current,
          deepLinking: true,
          filter: true,
          tryItOutEnabled: true,
          persistAuthorization: true,
          displayRequestDuration: true,
          defaultModelsExpandDepth: 1,
          defaultModelExpandDepth: 1,
          docExpansion: "list",
          syntaxHighlight: {
            activate: true,
            theme: "monokai",
          },
        });
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to initialize Swagger UI.");
          setLoading(false);
        }
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopySpecUrl = async () => {
    if (await copyText(specUrl)) {
      setCopiedSpec(true);
      notify.success("OpenAPI spec URL copied");
      setTimeout(() => setCopiedSpec(false), 1800);
    }
  };

  return (
    <SiteShell>
      <section
        style={{
          padding: "44px 0 28px",
          background: "var(--bg-hero)",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <Container fluid>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 18,
            }}
          >
            <div style={{ maxWidth: 700, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Eyebrow>
                  <Sparkles size={13} /> OpenAPI 3.0.3 · Swagger UI
                </Eyebrow>
                <Badge tone="success" dot>
                  Interactive · Try It Out
                </Badge>
              </div>
              <h1 className="rs-h1" style={{ fontSize: "clamp(28px, 4vw, 40px)" }}>
                {site.name} Swagger API Explorer
              </h1>
              <p className="rs-lead" style={{ margin: 0, fontSize: 15 }}>
                Explore and test every REST endpoint live. Click <strong>Authorize</strong> below and paste your{" "}
                <code className="rs-mono">bm_...</code> API key or workspace JWT to execute real requests.
              </p>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Link href="/docs" className="rs-btn rs-btn-secondary rs-btn-sm" style={{ textDecoration: "none" }}>
                <ArrowLeft size={14} /> API Guides
              </Link>
              <Button variant="secondary" size="sm" onClick={handleCopySpecUrl}>
                {copiedSpec ? <Check size={14} /> : <Copy size={14} />}
                {copiedSpec ? "Copied URL" : "Copy Spec URL"}
              </Button>
              <a
                href={specPath}
                download="baobab-mail-openapi.json"
                className="rs-btn rs-btn-secondary rs-btn-sm"
                style={{ textDecoration: "none" }}
              >
                <Download size={14} /> OpenAPI JSON
              </a>
              <a
                href={specPath}
                target="_blank"
                rel="noopener noreferrer"
                className="rs-btn rs-btn-ghost rs-btn-sm"
                style={{ textDecoration: "none" }}
              >
                <FileJson size={14} /> Raw Spec <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </Container>
      </section>

      <section style={{ padding: "28px 0 80px" }}>
        <Container fluid>
          {error ? (
            <div style={{ marginBottom: 16 }}>
              <Alert intent="error" title="Could not load Swagger UI">
                {error} You can still view or import the raw OpenAPI specification directly at{" "}
                <a href={specPath} style={{ color: "inherit", textDecoration: "underline" }}>
                  {specPath}
                </a>
                .
              </Alert>
            </div>
          ) : null}

          <div className="rs-swagger-shell">
            {loading ? (
              <div style={{ padding: "64px 24px", display: "flex", justifyContent: "center" }}>
                <Spinner label="Loading Swagger UI & OpenAPI 3.0.3 schema…" />
              </div>
            ) : null}
            <div ref={mountRef} />
          </div>
        </Container>
      </section>
    </SiteShell>
  );
}
