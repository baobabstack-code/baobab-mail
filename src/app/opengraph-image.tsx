import { ImageResponse } from "next/og";
import { site } from "@/config/site";

export const runtime = "edge";
export const alt = `${site.name} — Transactional Email API, Inbound Webmail & Branded Templates`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #050507 0%, #0d1117 55%, #091a24 100%)",
          color: "#fafafa",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        }}
      >
        {/* Top brand bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                background: "#ffffff",
                color: "#09090b",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 28,
                fontWeight: 800,
              }}
            >
              B
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" }}>{site.name}</span>
              <span style={{ fontSize: 16, color: "#a1a1aa" }}>by {site.company}</span>
            </div>
          </div>

          <div
            style={{
              padding: "10px 20px",
              borderRadius: 999,
              border: "1px solid rgba(56, 189, 248, 0.45)",
              background: "rgba(56, 189, 248, 0.12)",
              color: "#38bdf8",
              fontSize: 18,
              fontWeight: 600,
            }}
          >
            mail.baobabstack.co.zw
          </div>
        </div>

        {/* Main value proposition */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 980 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
            }}
          >
            Email for developers.
            <br />
            <span style={{ color: "#94a3b8" }}>Transactional email, your domain.</span>
          </div>
          <div style={{ fontSize: 24, lineHeight: 1.45, color: "#cbd5e1" }}>
            REST API, SMTP relay, automated SPF/DKIM/DMARC, domain-linked inbound webmail, branded templates, and signed webhooks.
          </div>
        </div>

        {/* Bottom feature pills */}
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          {["Free 3,000 emails/mo", "OpenAPI 3.0.3 & Swagger", "Inbound Domain Inboxes", "Branded Templates"].map(
            (label) => (
              <div
                key={label}
                style={{
                  padding: "10px 18px",
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  fontSize: 18,
                  color: "#e4e4e7",
                  fontWeight: 500,
                }}
              >
                {label}
              </div>
            )
          )}
        </div>
      </div>
    ),
    size
  );
}
