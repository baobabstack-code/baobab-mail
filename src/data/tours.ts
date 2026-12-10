import { site } from "@/config/site";

export type TourPlacement = "auto" | "top" | "bottom" | "left" | "right";

export type TourIconKey =
  | "sparkles"
  | "globe"
  | "key"
  | "mail"
  | "inbox"
  | "template"
  | "campaign"
  | "webhook"
  | "metrics"
  | "search"
  | "shield"
  | "store";

export interface TourStep {
  id: string;
  stepNumber: number;
  route: string;
  selector: string;
  fallbackSelector?: string;
  placement?: TourPlacement;
  section: string;
  title: string;
  body: string;
  highlights?: string[];
  tip?: string;
  actionLabel?: string;
  actionFocusSelector?: string;
  copySnippet?: {
    label: string;
    code: string;
  };
  icon: TourIconKey;
}

export interface TourDefinition {
  id: string;
  name: string;
  description: string;
  steps: TourStep[];
}

export const ONBOARDING_TOUR: TourDefinition = {
  id: "onboarding",
  name: `${site.name} Workspace Tour`,
  description: "A 60-second interactive walkthrough across domains, API keys, webmail, campaigns, and deliverability.",
  steps: [
    {
      id: "overview",
      stepNumber: 1,
      route: "/?tab=overview",
      selector: '[data-tour="overview-send"]',
      fallbackSelector: '[data-tour="nav-overview"]',
      placement: "auto",
      section: "Dashboard",
      title: `Welcome to ${site.name}`,
      body: "Your command center surfaces 30-day delivery health, unread inbox threads, verified domains, and 1-click actions right at the top.",
      highlights: [
        "Monitor 14-day send & delivery trends at a glance",
        "Jump straight into Send Email, Branded Templates, or Webmail",
      ],
      tip: "Use ← and → arrow keys to step through this tour, or Esc to exit anytime.",
      actionLabel: "Send an email now",
      icon: "sparkles",
    },
    {
      id: "domains",
      stepNumber: 2,
      route: "/?tab=domains",
      selector: '[data-tour="domains-add"]',
      fallbackSelector: '[data-tour="nav-domains"]',
      placement: "auto",
      section: "Domains & DNS",
      title: "Add & Verify Your Sending Domain",
      body: "Type your domain here to generate SPF, DKIM, and DMARC records automatically—or connect Cloudflare, Name.com, or GoDaddy in 1 click.",
      highlights: [
        "Auto-DNS configures records without manual copy-paste",
        "Extract a Brand Kit & grab SMTP port 587 relay credentials per domain",
      ],
      tip: "Have multiple domains? Use Bulk import domains right next to Add domain.",
      actionLabel: "Type a domain now",
      actionFocusSelector: "#new-domain-input",
      icon: "globe",
    },
    {
      id: "apikeys",
      stepNumber: 3,
      route: "/?tab=apikeys",
      selector: '[data-tour="apikeys-create"]',
      fallbackSelector: '[data-tour="nav-apikeys"]',
      placement: "auto",
      section: "API & SDKs",
      title: "Generate Scoped API Keys",
      body: "Create Full Access keys for complete automation, or Sending Access keys locked strictly to a single verified domain for microservices.",
      highlights: [
        "Works with our official Node.js & Python SDKs or plain REST",
        "Revoke or rotate keys anytime with zero downtime",
      ],
      tip: "Copy the ready-to-run cURL snippet below and drop in your new bm_... key.",
      actionLabel: "Create API Key now",
      copySnippet: {
        label: "Copy cURL",
        code: `curl -X POST ${site.url}/api/emails \\\n  -H "Authorization: Bearer bm_YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"hello@yourdomain.com","to":"user@example.com","subject":"Hello","html":"<p>It works!</p>"}'`,
      },
      icon: "key",
    },
    {
      id: "emails",
      stepNumber: 4,
      route: "/?tab=emails",
      selector: '[data-tour="emails-send"]',
      fallbackSelector: '[data-tour="nav-emails"]',
      placement: "auto",
      section: "Transactional Mail",
      title: "Send, Schedule & Inspect Emails",
      body: "Compose live HTML or template-backed emails, schedule future deliveries, and inspect full delivery timelines, opens, and clicks.",
      highlights: [
        "Switch between Write & Live Preview before sending",
        "Click any sent email row to inspect headers, HTML, or re-send",
      ],
      tip: "Failed sends and hard bounces are automatically logged and protected via Suppressions.",
      actionLabel: "Open Email Composer",
      icon: "mail",
    },
    {
      id: "inboxes",
      stepNumber: 5,
      route: "/?tab=inboxes",
      selector: '[data-tour="inboxes-compose"]',
      fallbackSelector: '[data-tour="nav-inboxes"]',
      placement: "right",
      section: "Domain Webmail",
      title: "3-Pane Custom Domain Inboxes",
      body: "Receive, read, reply, and forward real emails on custom mailboxes like sales@ or support@yourdomain.com in a full-height Gmail-style workspace.",
      highlights: [
        "Reply or forward using your saved Branded Templates",
        "Switch mailboxes, star threads, archive, or bulk-manage folders",
      ],
      tip: "Power shortcuts inside Inboxes: C Compose · R Reply · E Archive · S Star · J/K Next/Prev.",
      actionLabel: "Compose a message",
      icon: "inbox",
    },
    {
      id: "templates",
      stepNumber: 6,
      route: "/?tab=templates",
      selector: '[data-tour="templates-create"]',
      fallbackSelector: '[data-tour="nav-templates"]',
      placement: "auto",
      section: "Templates",
      title: "Generate Branded Reusable Templates",
      body: "Auto-generate on-brand welcome, invoice, OTP, and newsletter templates from your domain's Brand Kit—with {{variable}} support and live mobile preview.",
      highlights: [
        "Variables like {{first_name}} are auto-detected as you type",
        "Trigger any template via API using its template_id",
      ],
      tip: "Click Generate by domain to create a matching template in seconds.",
      actionLabel: "Generate a template",
      icon: "template",
    },
    {
      id: "broadcasts",
      stepNumber: 7,
      route: "/?tab=broadcasts",
      selector: '[data-tour="broadcasts-create"]',
      fallbackSelector: '[data-tour="nav-broadcasts"]',
      placement: "auto",
      section: "Campaigns & Audiences",
      title: "Launch Targeted Campaigns",
      body: "Import subscribers via CSV under Audiences, then send personalized product updates, announcements, or newsletters to an entire audience here.",
      highlights: [
        "Automatic unsubscribe links & suppression filtering built in",
        "Track opens, clicks, and delivery rates per campaign",
      ],
      tip: "Send yourself a test email first before launching to your full audience.",
      actionLabel: "New campaign",
      icon: "campaign",
    },
    {
      id: "webhooks",
      stepNumber: 8,
      route: "/?tab=webhooks",
      selector: '[data-tour="webhooks-create"]',
      fallbackSelector: '[data-tour="nav-webhooks"]',
      placement: "auto",
      section: "Webhooks & Logs",
      title: "Real-Time Signed Webhooks",
      body: "Stream HMAC-SHA256 signed events (delivered, bounced, opened, clicked, complained) straight to your backend and verify with 1-click test deliveries.",
      highlights: [
        "Every payload is cryptographically signed for verification",
        "Inspect full HTTP request/response JSON in the Logs tab",
      ],
      tip: "Start by adding your staging endpoint and firing a test event.",
      actionLabel: "Add a webhook",
      icon: "webhook",
    },
    {
      id: "metrics",
      stepNumber: 9,
      route: "/?tab=metrics",
      selector: '[data-tour="metrics-range"]',
      fallbackSelector: '[data-tour="nav-metrics"]',
      placement: "auto",
      section: "Deliverability",
      title: "Track Deliverability & Reputation",
      body: "Filter by domain and time window (24h, 7d, 30d, 90d) to keep bounce and complaint rates safely inside healthy inbox thresholds.",
      highlights: [
        "Per-domain delivery, open, click, and bounce breakdowns",
        "Hard bounces & complaints are auto-blocked in Suppressions",
      ],
      tip: "Keep bounce rates under 5% and complaints under 0.1% for top inbox placement.",
      icon: "metrics",
    },
    {
      id: "quick-jump",
      stepNumber: 10,
      route: "/?tab=overview",
      selector: '[data-tour="topbar-cmd"]',
      fallbackSelector: '[data-tour="nav-overview"]',
      placement: "bottom",
      section: "Power Shortcut",
      title: "Jump Anywhere with Quick Jump (⌘K)",
      body: "Press Ctrl+K (or ⌘K on Mac) from any screen to jump to any tab, open API Docs, or toggle Light / Dark theme without touching your mouse.",
      highlights: [
        "Search any dashboard section in milliseconds",
        "Replay this walkthrough anytime from the Tour button next to ⌘K",
      ],
      tip: "Try clicking the button below to test the Command Palette right now.",
      actionLabel: "Try ⌘K now",
      icon: "search",
    },
  ],
};

export const FEATURE_TOURS: Record<string, TourDefinition> = {
  onboarding: ONBOARDING_TOUR,
  "inboxes-tour": {
    id: "inboxes-tour",
    name: "3-Pane Custom Domain Inboxes",
    description: "Walk through receiving, replying, and managing custom domain mailboxes.",
    steps: [
      {
        id: "inboxes-compose",
        stepNumber: 1,
        route: "/?tab=inboxes",
        selector: '[data-tour="inboxes-compose"]',
        fallbackSelector: '[data-tour="nav-inboxes"]',
        placement: "right",
        section: "Inboxes",
        title: "Full-Height 3-Pane Webmail",
        body: "Compose, reply, and forward emails directly from your custom domain addresses with full HTML scrolling and branded template support.",
        highlights: [
          "Supports Base64 & S3 (>150 KB) inbound corporate emails",
          "Keyboard shortcuts: C Compose · R Reply · E Archive · S Star",
        ],
        actionLabel: "Compose now",
        icon: "inbox",
      },
      {
        id: "inboxes-logs",
        stepNumber: 2,
        route: "/?tab=logs",
        selector: '[data-tour="nav-logs"]',
        placement: "right",
        section: "Inbound Diagnostics",
        title: "Inspect Inbound Receipt Logs",
        body: "Every incoming email hitting /api/webhooks/inbound is logged here with matched mailboxes or exact unmatched recipient reasons.",
        highlights: [
          "Filter 4xx to immediately spot unmatched mailbox addresses",
          "Verify AWS SES SNS & S3 delivery payloads in real time",
        ],
        icon: "metrics",
      },
    ],
  },
  "campaigns-tour": {
    id: "campaigns-tour",
    name: "Campaigns & Audiences",
    description: "Import contacts and launch personalized broadcast campaigns.",
    steps: [
      {
        id: "campaigns-create",
        stepNumber: 1,
        route: "/?tab=broadcasts",
        selector: '[data-tour="broadcasts-create"]',
        fallbackSelector: '[data-tour="nav-broadcasts"]',
        placement: "auto",
        section: "Campaigns",
        title: "Design & Schedule Campaigns",
        body: "Build campaigns with split-pane Desktop/Mobile preview, send yourself a test email, or schedule automatic cron delivery.",
        highlights: [
          "Automatic List-Unsubscribe headers & suppression filtering",
          "Live open, click, and delivery funnel analytics",
        ],
        actionLabel: "New campaign",
        icon: "campaign",
      },
      {
        id: "campaigns-audiences",
        stepNumber: 2,
        route: "/?tab=audiences",
        selector: '[data-tour="nav-audiences"]',
        placement: "right",
        section: "Audiences",
        title: "Manage Subscriber Lists",
        body: "Organize contacts into Audiences, import via CSV in seconds, and personalize every campaign with {{first_name}} variables.",
        icon: "sparkles",
      },
    ],
  },
  "domains-tour": {
    id: "domains-tour",
    name: "Domains, Auto-DNS & Reseller Store",
    description: "Register domains and configure SPF/DKIM/DMARC automatically.",
    steps: [
      {
        id: "domains-verify",
        stepNumber: 1,
        route: "/?tab=domains",
        selector: '[data-tour="domains-add"]',
        fallbackSelector: '[data-tour="nav-domains"]',
        placement: "auto",
        section: "Sending Domains",
        title: "1-Click Auto-DNS & Brand Kits",
        body: "Add any domain to generate SPF, DKIM, and DMARC records, auto-push them to Name.com or Cloudflare, and extract a Brand Kit.",
        actionLabel: "Type a domain now",
        actionFocusSelector: "#new-domain-input",
        icon: "globe",
      },
      {
        id: "domains-storefront",
        stepNumber: 2,
        route: "/domains-beta",
        selector: "main input, main form",
        placement: "bottom",
        section: "Domain Store",
        title: "Register Global & African Domains",
        body: "Search live ICANN & African ccTLD availability (.com, .dev, .io, .co.zw, .co.za) powered by Name.com Core API v1.",
        tip: "Domains registered here can be verified for sending in a single click.",
        icon: "store",
      },
    ],
  },
  "developer-tour": {
    id: "developer-tour",
    name: "API Keys, SDKs & Signed Webhooks",
    description: "Connect your backend with official SDKs and real-time webhook events.",
    steps: [
      {
        id: "dev-apikeys",
        stepNumber: 1,
        route: "/?tab=apikeys",
        selector: '[data-tour="apikeys-create"]',
        fallbackSelector: '[data-tour="nav-apikeys"]',
        placement: "auto",
        section: "API Keys",
        title: "Create Scoped Keys & Use Official SDKs",
        body: "Install our zero-dependency Node.js or Python SDKs, or call REST directly with a domain-scoped bm_... key.",
        actionLabel: "Create API Key now",
        copySnippet: {
          label: "Copy cURL",
          code: `curl -X POST ${site.url}/api/emails \\\n  -H "Authorization: Bearer bm_YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"hello@yourdomain.com","to":"user@example.com","subject":"Hello","html":"<p>It works!</p>"}'`,
        },
        icon: "key",
      },
      {
        id: "dev-webhooks",
        stepNumber: 2,
        route: "/?tab=webhooks",
        selector: '[data-tour="webhooks-create"]',
        fallbackSelector: '[data-tour="nav-webhooks"]',
        placement: "auto",
        section: "Signed Webhooks",
        title: "Verify Real-Time Delivery Events",
        body: "Receive HMAC-SHA256 signed notifications for delivered, opened, clicked, bounced, and complained events.",
        actionLabel: "Add a webhook",
        icon: "webhook",
      },
    ],
  },
};

export function getTourById(tourId: string): TourDefinition | undefined {
  return FEATURE_TOURS[tourId];
}
