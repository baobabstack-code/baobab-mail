import type { Metadata } from "next";
import { SiteShell } from "@/components/ui/SiteChrome";
import { Eyebrow, PageHeader, Section } from "@/components/ui/Layout";
import { Badge } from "@/components/ui/primitives";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";
import { absoluteUrl, site } from "@/config/site";
import { SHIPPED_RELEASES, UPCOMING_RELEASES } from "@/data/releases";

const title = "Changelog";
const description = `Latest product releases, API additions, SDK updates, and infrastructure improvements shipped on ${site.name}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/changelog") },
  openGraph: {
    title: `${title} · ${site.name}`,
    description,
    url: absoluteUrl("/changelog"),
    images: DEFAULT_OG_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} · ${site.name}`,
    description,
    images: [absoluteUrl("/opengraph-image")],
  },
};

export default function ChangelogPage() {
  return (
    <SiteShell>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Changelog", path: "/changelog" },
        ])}
      />
      <Section narrow>
        <div style={{ marginBottom: 10 }}>
          <Eyebrow>Changelog</Eyebrow>
        </div>
        <PageHeader
          title={`What's new in ${site.name}`}
          description="Every major product release, API improvement, SDK update, and upcoming roadmap milestone."
        />

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {SHIPPED_RELEASES.map((release) => (
            <article key={release.id} className="rs-card" style={{ padding: 24 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Badge tone="info">{release.tag}</Badge>
                  <Badge tone="neutral">{release.version}</Badge>
                </div>
                <time style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{release.date}</time>
              </div>
              <h2 className="rs-h3" style={{ fontSize: 18, marginBottom: 8 }}>
                {release.title}
              </h2>
              <p style={{ margin: "0 0 12px", fontSize: 14, color: "var(--text-secondary)", lineHeight: 1.6 }}>
                {release.summary}
              </p>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  fontSize: 14,
                  color: "var(--text-secondary)",
                  lineHeight: 1.65,
                }}
              >
                {release.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        {UPCOMING_RELEASES.length > 0 ? (
          <div style={{ marginTop: 40 }}>
            <Eyebrow>What&apos;s Coming</Eyebrow>
            <h2 className="rs-h2" style={{ fontSize: 22, margin: "8px 0 16px" }}>
              Public Roadmap
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {UPCOMING_RELEASES.map((item) => (
                <article key={item.id} className="rs-card" style={{ padding: 20, background: "var(--bg-subtle)" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <Badge tone="neutral">{item.tag}</Badge>
                    <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{item.date}</span>
                  </div>
                  <h3 className="rs-h3" style={{ fontSize: 16, marginBottom: 6 }}>
                    {item.title}
                  </h3>
                  <p style={{ margin: "0 0 10px", fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.6 }}>
                    {item.summary}
                  </p>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      fontSize: 13.5,
                      color: "var(--text-muted)",
                      lineHeight: 1.6,
                    }}
                  >
                    {item.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </Section>
    </SiteShell>
  );
}
