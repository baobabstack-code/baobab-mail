export interface HomepageFaqItem {
  q: string;
  a: string;
}

export const HOMEPAGE_FAQS: ReadonlyArray<HomepageFaqItem> = [
  {
    q: "Is the Free plan really permanent, or a trial?",
    a: "It is a permanent $0/month plan with 3,500 emails/month (150/day), 5 verified domains, 5 custom domain inboxes, 1,000 audience contacts, and 30-day log retention. There is no forced footer branding and no credit card required to start.",
  },
  {
    q: "How can I pay from Zimbabwe, South Africa, or internationally?",
    a: "In-app checkout is powered by Pesepay and accepts EcoCash, InnBucks, O'mari, Zimswitch, Visa, and Mastercard. Every payment generates an itemized receipt and invoice emailed to you automatically.",
  },
  {
    q: "Can AI agents like Claude or Cursor send emails through Baobab Mail?",
    a: "Yes. Baobab Mail ships a native Streamable HTTP MCP server at https://baobabmail.dev/api/mcp. Authenticate with any scoped bm_... Bearer token to send email, inspect domains, verify DNS, and manage templates directly from AI tools.",
  },
  {
    q: "How do custom domain inboxes work?",
    a: "Create dedicated hello@ or support@ mailboxes, or enable a catch-all, on any verified domain. Read and reply inside the 3-pane webmail UI, set auto-forwarding or auto-replies, or follow the built-in setup steps for Gmail, Apple Mail, and Outlook.",
  },
  {
    q: "Can I buy a domain and start sending email from one place?",
    a: "Yes. Search and register across 76 clean global and African ICANN TLDs including .co.za, .com, .io, .dev, .ai, and .app. Once registered, click Use for Email to connect the domain to Baobab Mail with guided SPF, 2048-bit DKIM, DMARC, and Custom MAIL FROM records.",
  },
  {
    q: "How fast is setup and how does Baobab Mail protect deliverability?",
    a: "Most teams send their first API email in under 5 minutes using our single-key REST API, zero-dependency Node.js/TypeScript and Python SDKs, or SMTP Port 587 relay. Automatic bounce and complaint suppressions, RFC 8058 one-click unsubscribe headers, and reputation guardrails protect your sender domain.",
  },
];
