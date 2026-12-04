"use client";

import { CheckCircle2 } from "lucide-react";
import { launchKit } from "@/config/launch-kit";
import { site } from "@/config/site";
import BrandLogo from "../ui/BrandLogo";
import { AppLink } from "../ui/links";
import { Eyebrow } from "../ui/Layout";
import LaunchKitPrintButton from "../LaunchKitPrintButton";

export type LaunchKitGroup = { title: string; items: readonly string[] };

export default function LaunchKitDownloadPage({ groups }: { groups: readonly LaunchKitGroup[] }) {
  return (
    <main style={{ minHeight: "100vh", padding: "32px 16px 56px" }}>
      <div
        className="rs-card rs-card-pad"
        style={{
          maxWidth: 880,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          gap: 28,
        }}
      >
        <header style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="no-print">
            <BrandLogo />
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: "1 1 320px" }}>
              <Eyebrow>{site.name}</Eyebrow>
              <h1 className="rs-h2">{launchKit.name}</h1>
              <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14.5 }}>
                A production checklist for launching {site.name} with Brevo or Amazon SES, authenticated sender domains,
                webhook events, and safe rollback coverage.
              </p>
            </div>
            <LaunchKitPrintButton />
          </div>
          <p className="no-print" style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>
            Bought the kit? Save this page as a PDF for your deployment runbook. Previewing first is fine too; the paid
            checkout is an optional way to support the project.
          </p>
        </header>

        <div style={{ height: 1, background: "var(--border-subtle)" }} />

        {groups.map((group) => (
          <section key={group.title} style={{ display: "flex", flexDirection: "column", gap: 12, breakInside: "avoid" }}>
            <h2 className="rs-h3">{group.title}</h2>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
              {group.items.map((item) => (
                <li key={item} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <span
                    aria-hidden="true"
                    style={{
                      flexShrink: 0,
                      width: 18,
                      height: 18,
                      marginTop: 2,
                      borderRadius: 4,
                      border: "1.5px solid var(--border-strong)",
                    }}
                  />
                  <span style={{ color: "var(--text-secondary)", fontSize: 14 }}>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: 20,
            borderRadius: 12,
            background: "var(--accent-emerald-bg)",
            border: "1px solid var(--accent-emerald-border)",
            breakInside: "avoid",
          }}
        >
          <h2 className="rs-h3" style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--accent-emerald)" }}>
            <CheckCircle2 size={18} aria-hidden="true" />
            Launch complete when
          </h2>
          <p style={{ margin: 0, color: "var(--text-primary)", fontSize: 14 }}>
            Production applications can send through {site.name}, authenticated headers pass, delivery events are
            logged, and rollback steps are documented for every migrated sender.
          </p>
        </section>

        <footer className="no-print" style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", fontSize: 13.5 }}>
          <AppLink href={launchKit.productUrl}>Back to launch kit</AppLink>
          <AppLink href={launchKit.checkoutUrl} target="_blank">
            Buy the optional supporter kit
          </AppLink>
        </footer>
      </div>
    </main>
  );
}
