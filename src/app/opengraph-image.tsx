import { ImageResponse } from "next/og";
import { site } from "@/config/site";

export const alt = `${site.name} — Transactional Email API, Inbound Webmail & Branded Templates`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PILLS = [
  "Free 3,000 emails/mo",
  "OpenAPI 3.0.3 & Swagger",
  "Inbound Domain Inboxes",
  "Branded Templates",
];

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
          fontFamily: "sans-serif",
        }}
      >
        {/* Top brand bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 12,
                background: "#ffffff",
                color: "#09090b",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 30,
                fontWeight: 800,
                marginRight: 16,
              }}
            >
              B
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 28, fontWeight: 700, color: "#ffffff" }}>
                {site.name}
              </div>
              <div style={{ display: "flex", fontSize: 16, color: "#a1a1aa" }}>
                {`by ${site.company}`}
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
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
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 980 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 60,
              fontWeight: 800,
              lineHeight: 1.1,
              marginBottom: 20,
            }}
          >
            <div style={{ display: "flex", color: "#ffffff" }}>Email for developers.</div>
            <div style={{ display: "flex", color: "#94a3b8" }}>Transactional email, your domain.</div>
          </div>
          <div style={{ display: "flex", fontSize: 24, lineHeight: 1.45, color: "#cbd5e1" }}>
            REST API, SMTP relay, automated SPF/DKIM/DMARC, domain-linked inbound webmail, branded templates, and signed webhooks.
          </div>
        </div>

        {/* Bottom feature pills */}
        <div style={{ display: "flex", flexWrap: "wrap" }}>
          {PILLS.map((label) => (
            <div
              key={label}
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: 10,
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
                fontSize: 18,
                color: "#e4e4e7",
                fontWeight: 500,
                marginRight: 14,
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    size
  );
}
