export type ReleaseCategory = "Feature" | "Improvement" | "Fix" | "Upcoming";
export type ReleaseStatus = "shipped" | "upcoming";

export interface ReleaseEntry {
  id: string;
  version: string;
  date: string;
  status: ReleaseStatus;
  category: ReleaseCategory;
  tag: string;
  title: string;
  summary: string;
  highlights: string[];
  /** Optional tour to launch directly from the What's New drawer */
  tourId?: string;
  /** Optional specific step ID inside `tourId` */
  tourStepId?: string;
  /** Optional direct link (e.g., /admin, /domains-beta, /docs) */
  ctaHref?: string;
  ctaLabel?: string;
}

/**
 * Single source of truth for both the in-app "What's New" drawer and the public /changelog page.
 * To announce a new release or roadmap item, simply prepend an entry here.
 */
export const RELEASES: ReleaseEntry[] = [
  // ── SHIPPED RELEASES ("What's New") ──────────────────────────────────────────
  {
    id: "v3.0.0-sandbox-ai-sdk-html-checker",
    version: "v3.0.0",
    date: "December 31, 2026",
    status: "shipped",
    category: "Feature",
    tag: "Sandbox, AI Agents & HTML Check",
    title: "Cloud Sandbox Mode, Agent-Safe MCP v1.2.0, Vercel AI SDK & HTML Compatibility Checker",
    summary:
      "Test staging and CI emails safely with zero SES sends or quota usage, equip AI agents with scoped read/reply tools and prompt-injection guardrails, catch Gmail 102 KB clipping & Outlook CSS issues live, and read full docs at /docs.md.",
    highlights: [
      "Cloud Email Sandbox Mode: pass sandbox: true on POST /api/emails or create a Sandbox API key to capture emails safely as sandboxed without calling AWS SES, firing production webhooks, or consuming sending quota.",
      "MCP Server v1.2.0 (18 tools) + official Vercel AI SDK package (baobabmail-ai-sdk-1.0.0.tgz): added get_inbox_message and reply_to_inbox_message with inbox_id pinning, body/thread truncation, no-BCC reply protection, and human-approval docs.",
      "HTML Email Compatibility & Gmail 102 KB Clip Checker built into the Visual Email Builder and launched as a free public tool at /tools/email-html-checker, plus dynamic Markdown docs at /docs.md.",
    ],
    ctaHref: "/tools/email-html-checker",
    ctaLabel: "Try HTML Checker",
  },
  {
    id: "v2.9.0-inbound-rules-shared-inboxes-sandbox",
    version: "v2.9.0",
    date: "December 26, 2026",
    status: "shipped",
    category: "Feature",
    tag: "Shared Inboxes & Launch Sandbox",
    title: "Smart Inbound Routing Rules, Team Shared Inboxes & Live Homepage Sandbox",
    summary:
      "Automate incoming email triage with priority routing rules, custom labels, teammate assignment, and internal notes — plus explore a no-signup Visual Builder, Automations Flow, and DNS Check sandbox right on the homepage.",
    highlights: [
      "Smart Inbound Routing Rules (from/to/subject/body with ReDoS-safe regex) to auto-label, archive/trash, assign teammates, forward, or notify HTTPS webhooks.",
      "Team Shared Inboxes with message labels, label filtering, teammate assignment, and internal team notes stored with full PostgreSQL Row-Level Security (28/28 RLS tables).",
      "No-signup Homepage Live Sandbox featuring the interactive Visual Email Builder, Event Automations Flow explorer, and real live DNS Readiness Checker.",
    ],
  },
  {
    id: "v2.8.0-visual-builder-phase2-sdks",
    version: "v2.8.0",
    date: "December 26, 2026",
    status: "shipped",
    category: "Feature",
    tag: "Visual Builder & Phase 2 Lifecycle",
    title: "Visual Email Builder, Phase 2 Automations, Engagement Scoring & SDKs v1.1.0",
    summary:
      "Design responsive emails visually with Brand Kit sync, add goal exit events, webhooks, and A/B split steps to automations, score contact engagement with automated sunset policies, and ship SDKs & MCP v1.1.0.",
    highlights: [
      "Visual drag-and-drop Email Builder inside Templates and Campaigns with 9 responsive blocks, Brand Kit sync, merge-tag inspector, and Light/Dark preview.",
      "Phase 2 Automations with exit/goal event conversion tracking, SSRF-guarded call_webhook steps, inline ab_split steps, Visual Flow view, and /api/analytics/lifecycle funnels.",
      "Contact Engagement Scoring (0–100 score + Engaged/Cooling/Inactive/New tiers), automated audience Sunset Policies, Node & Python SDKs v1.1.0, and 16-tool MCP Server.",
    ],
  },
  {
    id: "v2.7.0-automations-segments-ab",
    version: "v2.7.0",
    date: "December 26, 2026",
    status: "shipped",
    category: "Feature",
    tag: "Lifecycle & Growth",
    title: "Event-Triggered Automations, Dynamic Segments & Broadcast A/B Testing",
    summary:
      "Run multi-step drip workflows, segment audiences with custom JSON attributes, and A/B test campaign subject lines and content directly on your existing stack.",
    highlights: [
      "Event-triggered Automations with POST /api/events, ordered send_email, delay, and condition steps, duplicate re-entry guards, and automatic cron processing.",
      "Custom contact JSON attributes merged into template variables plus Dynamic Segments with rule evaluation across email, names, and nested attributes.",
      "Broadcast A/B Testing with random sample splits, Variant A vs. B analytics scorecards, automatic holdout winner selection via cron, and manual Send Winner Now controls.",
    ],
  },
  {
    id: "v2.6.0-tour-whats-new",
    version: "v2.6.0",
    date: "December 10, 2026",
    status: "shipped",
    category: "Feature",
    tag: "Onboarding & Releases",
    title: "Routing-Aware Product Tours, What's New Hub & Consolidated Sidebar",
    summary:
      "Interactive tours now navigate across routes automatically, spotlight real in-page buttons, and launch directly from the new What's New drawer.",
    highlights: [
      "Routing-aware tour controller synced to URL tabs and standalone pages with collision-free spotlight positioning and reload persistence.",
      "New What's New sidebar hub with unread release badges, shipped vs. upcoming filters, and 1-click Feature Tour launchers.",
      "Consolidated sidebar footer into a clean Tools & Resources menu so navigation stays spacious and scannable.",
    ],
    tourId: "onboarding",
  },
  {
    id: "v2.5.0-inboxes-s3-inbound",
    version: "v2.5.0",
    date: "December 10, 2026",
    status: "shipped",
    category: "Improvement",
    tag: "Domain Webmail",
    title: "Full-Height 3-Pane Inboxes, S3 (>150 KB) Inbound & Receipt Diagnostics",
    summary:
      "Upgraded Inboxes into a full-viewport Gmail/Outlook 3-pane mail client with S3 large-email retrieval, Base64 MIME decoding, and live inbound Logs.",
    highlights: [
      "Fixed flexbox email clipping so long HTML receipts and newsletters scroll smoothly inside a full-height 3-pane layout.",
      "Added automatic Base64 MIME decoding and zero-dependency AWS SigV4 S3 fetching for >150 KB corporate inbound emails.",
      "Every incoming hit on /api/webhooks/inbound now logs matched mailboxes and unmatched recipient reasons directly in Dashboard → Logs.",
    ],
    tourId: "inboxes-tour",
  },
  {
    id: "v2.4.0-namecom-reseller",
    version: "v2.4.0",
    date: "December 9, 2026",
    status: "shipped",
    category: "Feature",
    tag: "Domains & Auto-DNS",
    title: "Live Name.com Reseller API, 1-Click Auto-DNS & 100% PostgreSQL Pricing",
    summary:
      "Connected Name.com Core API v1 for live domain search & registration alongside 1-click Auto-DNS and database-backed plan/TLD catalogs.",
    highlights: [
      "Integrated Name.com Core API v1 for live availability search, registration, renewals, and 1-click SPF/DKIM/DMARC Auto-DNS.",
      "Removed hardcoded/seeded catalog data—plans, TLD pricing, and roles are now 100% PostgreSQL-backed via /api/plans and /api/domains/tlds.",
      "Added instant Super Admin email alerts whenever a customer completes a payment.",
    ],
    tourId: "domains-tour",
    ctaHref: "/domains",
    ctaLabel: "Open Domain Store",
  },
  {
    id: "v2.3.0-super-admin",
    version: "v2.3.0",
    date: "December 9, 2026",
    status: "shipped",
    category: "Feature",
    tag: "Super Admin & Governance",
    title: "Dedicated Super Admin Control Center, Impersonation & Custom RBAC",
    summary:
      "Full-screen /admin portal to manage users, plans, custom quotas, RBAC roles, feature flags, payments, and live operating margins.",
    highlights: [
      "Launched the dedicated full-screen Super Admin portal (/admin) with Cards/Table view toggles across Users, Roles, Payments, and Audit Logs.",
      "Added 1-click User Impersonation with a persistent crimson return banner and immutable audit trail.",
      "Added Custom Roles & Permissions (RBAC) with 9 granular capabilities and live Free/Pro/Scale pricing overrides.",
    ],
    ctaHref: "/admin",
    ctaLabel: "Open Super Admin",
  },
  {
    id: "v2.2.0-campaigns-studio",
    version: "v2.2.0",
    date: "December 9, 2026",
    status: "shipped",
    category: "Feature",
    tag: "Campaigns & Onboarding",
    title: "Campaigns Studio, Branded Welcome Emails & Custom Brand Identity",
    summary:
      "Launch personalized email campaigns with live Desktop/Mobile preview, test sends, scheduled cron dispatch, and funnel analytics.",
    highlights: [
      "Upgraded Campaigns with a 4-KPI dashboard, split-pane preview, test sends (/api/broadcasts/[id]/test), scheduled dispatch, and funnel analytics.",
      "Added automated branded Welcome & Quickstart onboarding emails for password and GitHub/Google OAuth signups.",
      "Shipped the custom Baobab Mail brand mark, favicon suite, and dynamic OpenGraph + Twitter social cards.",
    ],
    tourId: "campaigns-tour",
  },
  {
    id: "v2.1.0-pesepay-security",
    version: "v2.1.0",
    date: "December 9, 2026",
    status: "shipped",
    category: "Fix",
    tag: "Payments & Security",
    title: "Embedded Pesepay Checkout, Automated Invoices & SNS X.509 Hardening",
    summary:
      "High-contrast dark/light embedded Pesepay checkout with automated payment invoices and hardened webhook/cron security.",
    highlights: [
      "Embedded Pesepay checkout supporting EcoCash, O'mari, InnBucks, Visa, Mastercard, and Zimswitch with gateway timeout recovery.",
      "Automated itemized HTML + plain-text payment invoice and thank-you emails sent on verified payment completion.",
      "Hardened AWS SNS X.509 signature verification, atomic scheduled-email locking (FOR UPDATE SKIP LOCKED), and fail-closed cron auth.",
    ],
  },
  {
    id: "v2.0.0-sdks-mcp",
    version: "v2.0.0",
    date: "December 8, 2026",
    status: "shipped",
    category: "Feature",
    tag: "SDKs, MCP & OAuth",
    title: "Official Node & Python SDKs, MCP Server (/api/mcp) & GitHub/Google OAuth",
    summary:
      "Zero-dependency Node.js & Python SDKs hosted directly on baobabmail.dev, a 12-tool AI MCP server, and social OAuth login.",
    highlights: [
      "Hosted official Python wheel/PEP 503 index (/pypi/baobabmail) and Node.js tarball (/sdk/baobabmail-1.0.0.tgz) directly on Vercel.",
      "Shipped Streamable HTTP JSON-RPC 2.0 MCP Server (/api/mcp) with 12 tools for Claude, Cursor, and AI coding agents.",
      "Added GitHub & Google OAuth 2.0 login plus Interactive Send Email Playground inside /docs.",
    ],
    tourId: "developer-tour",
    ctaHref: "/docs",
    ctaLabel: "Open API Docs",
  },

  // ── UPCOMING ROADMAP ("What's Coming") ───────────────────────────────────────
  {
    id: "upcoming-multi-channel-push",
    version: "Next",
    date: "Planned · Q1 2027",
    status: "upcoming",
    category: "Upcoming",
    tag: "Lifecycle & Channels",
    title: "Web Push & In-App Notification Steps in Automations",
    summary:
      "Trigger browser push notifications and in-app banners alongside email sequences from the same event-driven automation workflow.",
    highlights: [
      "Native Web Push step type powered by VAPID keys with zero third-party vendor fees.",
      "Unified delivery and conversion tracking inside /api/analytics/lifecycle.",
    ],
  },
  {
    id: "upcoming-dedicated-ips",
    version: "Next",
    date: "Planned · Q2 2027",
    status: "upcoming",
    category: "Upcoming",
    tag: "Deliverability",
    title: "Managed Dedicated IP Pools & Automated Warm-Up Schedules",
    summary:
      "Isolate transactional and marketing reputation with dedicated AWS SES IP pools and automated daily warm-up ramp caps.",
    highlights: [
      "Per-domain IP pool assignment with automated warm-up pacing.",
      "Real-time blacklist & Postmaster reputation alerts.",
    ],
  },
];

export const SHIPPED_RELEASES = RELEASES.filter((r) => r.status === "shipped");
export const UPCOMING_RELEASES = RELEASES.filter((r) => r.status === "upcoming");
export const LATEST_SHIPPED_RELEASE_ID = SHIPPED_RELEASES[0]?.id ?? "";

export function getUnreadReleaseCount(lastSeenReleaseId: string | null): number {
  if (SHIPPED_RELEASES.length === 0) return 0;
  if (!lastSeenReleaseId) return Math.min(3, SHIPPED_RELEASES.length);
  const idx = SHIPPED_RELEASES.findIndex((r) => r.id === lastSeenReleaseId);
  if (idx === -1) return Math.min(3, SHIPPED_RELEASES.length);
  return idx;
}
