import fs from "fs";
import path from "path";
import { ImageResponse } from "next/og";
import { site } from "@/config/site";

export const runtime = "nodejs";
export const alt = `${site.name} — Email API, Custom Inboxes, Campaigns & African/Global Domains`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PILLS = [
  "Free 3,500 emails/mo",
  "5 Domains & 5 Inboxes",
  "Campaigns & MCP Server",
  "EcoCash · InnBucks · Cards",
];

function getLogoDataUri(): string | null {
  try {
    const logoPath = path.join(process.cwd(), "public", "brand", "baobab-mark.png");
    const buf = fs.readFileSync(logoPath);
    return `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export default function OpenGraphImage() {
  const logoSrc = getLogoDataUri();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 68px",
          background:
            "radial-gradient(circle at 88% 22%, rgba(16, 185, 129, 0.22) 0%, rgba(9, 9, 11, 0) 48%), linear-gradient(135deg, #050507 0%, #09090b 55%, #061410 100%)",
          color: "#fafafa",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top brand bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {logoSrc ? (
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 14,
                  overflow: "hidden",
                  border: "1px solid rgba(255,255,255,0.18)",
                  display: "flex",
                  marginRight: 16,
                  background: "#09090b",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoSrc} alt="" width={60} height={60} style={{ width: 60, height: 60 }} />
              </div>
            ) : (
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 14,
                  background: "#ffffff",
                  color: "#09090b",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 32,
                  fontWeight: 800,
                  marginRight: 16,
                }}
              >
                B
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#ffffff" }}>
                {site.name}
              </div>
              <div style={{ display: "flex", fontSize: 17, color: "#a1a1aa" }}>
                {`by ${site.company}`}
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 20px",
              borderRadius: 999,
              border: "1px solid rgba(16, 185, 129, 0.45)",
              background: "rgba(16, 185, 129, 0.14)",
              color: "#34d399",
              fontSize: 19,
              fontWeight: 600,
            }}
          >
            baobabmail.dev
          </div>
        </div>

        {/* Main value proposition */}
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 1020 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 62,
              fontWeight: 800,
              lineHeight: 1.08,
              marginBottom: 20,
              letterSpacing: "-0.02em",
            }}
          >
            <div style={{ display: "flex", color: "#ffffff" }}>Email for developers.</div>
            <div style={{ display: "flex", color: "#94a3b8" }}>Transactional email, your domain.</div>
          </div>
          <div style={{ display: "flex", fontSize: 24, lineHeight: 1.45, color: "#d4d4d8" }}>
            REST API, JS &amp; Python SDKs, SMTP, MCP for AI Agents, custom domain inboxes, scheduled campaigns, and African &amp; global domains.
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
                border: "1px solid rgba(255,255,255,0.14)",
                fontSize: 18,
                color: "#f4f4f5",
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
