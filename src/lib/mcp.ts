import { site } from "@/config/site";
import { getOpenApiSpec } from "./openapi";

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SUPPORTED_VERSIONS = ["2025-03-26", "2024-11-05"] as const;

export const MCP_SERVER_INFO = {
  name: "baobab-mail",
  title: `${site.name} MCP Server`,
  version: "1.2.0",
  websiteUrl: site.url,
} as const;

export interface McpToolDefinition {
  name: string;
  description: string;
  requiresAuth: boolean;
  annotations: {
    title: string;
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  inputSchema: {
    type: "object";
    properties: Record<string, Record<string, unknown>>;
    required?: string[];
  };
}

export const MCP_TOOLS: ReadonlyArray<McpToolDefinition> = [
  {
    name: "check_email_dns",
    description:
      "Public DNS readiness check (no API key required). Inspects live SPF, DKIM, DMARC, and MX records for any domain and returns actionable deliverability recommendations.",
    requiresAuth: false,
    annotations: {
      title: "Check Email DNS Readiness",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          description: "Domain name to audit (e.g. 'baobabmail.dev' or 'example.com').",
        },
        dkim_selector: {
          type: "string",
          description: "Optional DKIM selector to check (e.g. 'default', 'google', 's1').",
        },
      },
      required: ["domain"],
    },
  },
  {
    name: "search_domains",
    description:
      "Public domain search (no API key required). Checks live ICANN domain availability and registration pricing across active TLDs (.com, .dev, .io, .ai, .app, etc.).",
    requiresAuth: false,
    annotations: {
      title: "Search Domain Availability",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Brand keyword or full domain name to search (e.g. 'mybrand' or 'mybrand.dev').",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "send_email",
    description:
      "Send a transactional or template email from a verified Baobab Mail domain. Supports HTML, plain text, reusable template_id with {{variables}}, CC/BCC, reply-to, and scheduled_at ISO timestamps. Requires Bearer bm_... API key.",
    requiresAuth: true,
    annotations: {
      title: "Send Transactional Email",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        from: {
          type: "string",
          description: "Sender address on a verified domain (e.g. 'Acme <hello@yourdomain.com>').",
        },
        to: {
          type: "array",
          items: { type: "string" },
          description: "List of recipient email addresses.",
        },
        subject: {
          type: "string",
          description: "Email subject line (optional if using a template_id that defines a subject).",
        },
        html: {
          type: "string",
          description: "HTML email body.",
        },
        text: {
          type: "string",
          description: "Plain-text email body.",
        },
        template_id: {
          type: "string",
          description: "Optional UUID of a saved Baobab Mail template.",
        },
        variables: {
          type: "object",
          description: "Key/value map of {{variable}} replacements when using template_id or template strings.",
        },
        cc: {
          type: "array",
          items: { type: "string" },
          description: "Optional CC recipient email addresses.",
        },
        bcc: {
          type: "array",
          items: { type: "string" },
          description: "Optional BCC recipient email addresses.",
        },
        reply_to: {
          type: "array",
          items: { type: "string" },
          description: "Optional Reply-To email addresses.",
        },
        scheduled_at: {
          type: "string",
          description: "Optional ISO-8601 UTC timestamp to schedule delivery in the future.",
        },
        sandbox: {
          type: "boolean",
          description:
            "Set true to capture this email safely in Cloud Sandbox Mode without sending via AWS SES or consuming production quota.",
        },
      },
      required: ["from", "to"],
    },
  },
  {
    name: "list_emails",
    description:
      "List recent transactional, scheduled, and sandbox emails sent from your workspace along with delivery status. Filter with sandbox: true/false. Requires Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "List Sent Emails",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          description: "Maximum number of emails to return (1-100, default 20).",
        },
        sandbox: {
          type: "boolean",
          description: "Filter strictly to sandboxed (true) or production (false) emails.",
        },
      },
    },
  },
  {
    name: "list_domains",
    description:
      "List all sending domains in your Baobab Mail workspace, including verification status and required SPF/DKIM/DMARC/MX DNS records. Requires Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "List Sending Domains",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "add_domain",
    description:
      "Add a new sending domain to your workspace, automatically provisioning DKIM tokens, SPF/DMARC DNS records, and a default Catch-All inbox. Requires full-access Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "Add Sending Domain",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          description: "Domain name to add (e.g. 'yourdomain.com').",
        },
      },
      required: ["domain"],
    },
  },
  {
    name: "verify_domain",
    description:
      "Run live DNS and Amazon SES verification for a domain in your workspace by domain UUID. Returns verification state and per-record DNS check results. Requires Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "Verify Domain DNS",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        domain_id: {
          type: "string",
          description: "UUID of the domain to verify (obtained from list_domains or add_domain).",
        },
      },
      required: ["domain_id"],
    },
  },
  {
    name: "list_templates",
    description:
      "List reusable HTML/text email templates in your workspace along with extracted {{variables}}, aliases, and linked domains. Requires Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "List Email Templates",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        domain_id: {
          type: "string",
          description: "Optional domain UUID (or 'unassigned') to filter templates.",
        },
      },
    },
  },
  {
    name: "create_template",
    description:
      "Create a reusable HTML/text email template with automatic {{variable}} extraction for use in send_email, Inbox Compose, or Broadcasts. Requires Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "Create Email Template",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Template name (e.g. 'Welcome Onboarding').",
        },
        subject: {
          type: "string",
          description: "Subject line (supports {{variables}}).",
        },
        html_content: {
          type: "string",
          description: "HTML body (supports {{variables}}).",
        },
        text_content: {
          type: "string",
          description: "Optional plain-text fallback body.",
        },
        alias: {
          type: "string",
          description: "Optional short slug alias (e.g. 'welcome-email').",
        },
        domain_id: {
          type: "string",
          description: "Optional domain UUID to associate this template with.",
        },
        status: {
          type: "string",
          enum: ["draft", "published"],
          description: "Template status ('draft' or 'published', default 'published').",
        },
      },
      required: ["name", "subject", "html_content"],
    },
  },
  {
    name: "list_inboxes",
    description:
      "List all domain-linked inbound mailboxes (e.g. hello@yourdomain.com and catch-all *@yourdomain.com) with unread and total message counts. Requires Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "List Inbound Mailboxes",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "list_inbox_messages",
    description:
      "Read recent inbound or sent messages in your domain webmail inboxes. Supports filtering by folder, inbox_id, unread flag, and search query. Requires Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "List Inbox Messages",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        folder: {
          type: "string",
          enum: ["inbox", "sent", "archived", "trash", "all"],
          description: "Mailbox folder to inspect (default 'inbox').",
        },
        inbox_id: {
          type: "string",
          description: "Optional inbox UUID to filter messages.",
        },
        unread: {
          type: "boolean",
          description: "Set true to return only unread messages.",
        },
        query: {
          type: "string",
          description: "Optional search term matching sender, subject, or body.",
        },
      },
    },
  },
  {
    name: "get_inbox_message",
    description:
      "Read a single inbound message and its conversation thread safely for AI agents. Defaults mark_read to false, supports optional inbox_id scoping, and truncates oversized bodies (default 20,000 chars) and threads (40,000 chars, newest first). Requires full-access Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "Get Inbox Message & Thread",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        message_id: {
          type: "string",
          description: "UUID of the inbox message to inspect.",
        },
        inbox_id: {
          type: "string",
          description: "Optional inbox UUID to scope access (returns 403 if message belongs to another inbox).",
        },
        mark_read: {
          type: "boolean",
          description: "Set true to mark the message as read (defaults to false for safe inspection).",
        },
        max_body_length: {
          type: "integer",
          description: "Maximum characters returned per message body (default 20000, max 50000).",
        },
        max_thread_length: {
          type: "integer",
          description: "Maximum combined body characters across the thread, newest first (default 40000, max 100000).",
        },
      },
      required: ["message_id"],
    },
  },
  {
    name: "reply_to_inbox_message",
    description:
      "Reply to an inbound email thread from its linked domain inbox. Enforces optional inbox_id scoping, strips BCC recipients to prevent silent exfiltration, and supports sandbox: true for safe agent testing. Recommend human-in-the-loop approval before sending real replies. Requires full-access Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "Reply to Inbox Message",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        message_id: {
          type: "string",
          description: "UUID of the inbound message to reply to.",
        },
        inbox_id: {
          type: "string",
          description: "Optional inbox UUID to pin replies to one mailbox (returns 403 on mismatch).",
        },
        text: {
          type: "string",
          description: "Plain-text reply body.",
        },
        html: {
          type: "string",
          description: "Optional HTML reply body.",
        },
        subject: {
          type: "string",
          description: "Optional subject override (defaults to Re: original subject).",
        },
        to: {
          type: "string",
          description: "Optional recipient override (defaults to Reply-To or sender address).",
        },
        sandbox: {
          type: "boolean",
          description: "Set true to capture the reply inside the thread without delivering via AWS SES.",
        },
      },
      required: ["message_id", "text"],
    },
  },
  {
    name: "get_metrics",
    description:
      "Fetch workspace deliverability analytics (sent, delivered, bounced, complained, opened, clicked) over 24h, 7d, 30d, or 90d. Requires Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "Get Deliverability Metrics",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["24h", "7d", "30d", "90d"],
          description: "Time range window (default '7d').",
        },
        domain_id: {
          type: "string",
          description: "Optional domain UUID to scope metrics.",
        },
      },
    },
  },
  {
    name: "track_event",
    description:
      "Track a behavioral contact event (POST /api/events), merge optional custom contact attributes, convert matching goal exit automations, and trigger active event-driven email workflows. Requires Bearer bm_... API key.",
    requiresAuth: true,
    annotations: {
      title: "Track Contact Event",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        email: {
          type: "string",
          description: "Contact email address.",
        },
        event_name: {
          type: "string",
          description: "Event name (e.g. 'user.signed_up' or 'subscription.upgraded').",
        },
        properties: {
          type: "object",
          description: "Optional event payload properties available in templates as {{variables}}.",
        },
        attributes: {
          type: "object",
          description: "Optional custom contact attributes to merge onto the contact record.",
        },
        audience_id: {
          type: "string",
          description: "Optional audience UUID to upsert the contact into.",
        },
      },
      required: ["email", "event_name"],
    },
  },
  {
    name: "list_automations",
    description:
      "List event-triggered email automations and their ordered steps (send_email, delay, condition, call_webhook, ab_split). Requires full-access Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "List Automations",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "list_segments",
    description:
      "List dynamic rule-based contact segments with live matched contact counts. Requires full-access Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "List Dynamic Segments",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        audience_id: {
          type: "string",
          description: "Optional audience UUID to filter segments.",
        },
      },
    },
  },
  {
    name: "create_segment",
    description:
      "Create a dynamic rule-based contact segment inside an audience (supports attributes, engagement_score, engagement_tier, and top-level fields). Requires full-access Bearer API key.",
    requiresAuth: true,
    annotations: {
      title: "Create Dynamic Segment",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      properties: {
        audience_id: {
          type: "string",
          description: "Audience UUID that owns the segment.",
        },
        name: {
          type: "string",
          description: "Human-readable segment name.",
        },
        match_type: {
          type: "string",
          enum: ["all", "any"],
          description: "Match all rules (AND) or any rule (OR). Defaults to 'all'.",
        },
        rules: {
          type: "array",
          description: "Array of { field, operator, value } segment rules.",
        },
      },
      required: ["audience_id", "name", "rules"],
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: "baobab://docs/quickstart",
    name: "Baobab Mail Quickstart & MCP Guide",
    description: "Authentication, REST API base URL, SMTP settings, and MCP tool overview.",
    mimeType: "text/markdown",
  },
  {
    uri: "baobab://openapi",
    name: "Baobab Mail OpenAPI 3.0.3 Specification",
    description: "Complete machine-readable OpenAPI 3.0.3 JSON schema for all Baobab Mail REST endpoints.",
    mimeType: "application/json",
  },
] as const;

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolExecutionResult {
  ok: boolean;
  status: number;
  data: unknown;
}

export type McpToolExecutor = (
  toolName: string,
  args: Record<string, unknown>
) => Promise<McpToolExecutionResult>;

export function buildMcpDiscoveryMetadata(baseUrl = site.url) {
  const cleanBase = baseUrl.replace(/\/$/, "");
  return {
    name: MCP_SERVER_INFO.name,
    title: MCP_SERVER_INFO.title,
    version: MCP_SERVER_INFO.version,
    protocolVersion: MCP_PROTOCOL_VERSION,
    supportedProtocolVersions: MCP_SUPPORTED_VERSIONS,
    transport: "streamable-http",
    endpoint: `${cleanBase}/api/mcp`,
    docsUrl: `${cleanBase}/docs#mcp`,
    openapiUrl: `${cleanBase}/api/openapi.json`,
    authentication: {
      type: "bearer",
      header: "Authorization: Bearer bm_...",
      alternateHeader: "x-api-key: bm_...",
      publicTools: MCP_TOOLS.filter((t) => !t.requiresAuth).map((t) => t.name),
    },
    tools: MCP_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      requiresAuth: t.requiresAuth,
    })),
    resources: MCP_RESOURCES,
  };
}

function buildQuickstartMarkdown(): string {
  return [
    `# ${site.name} MCP Server & REST API Quickstart`,
    "",
    `- **MCP Endpoint (Streamable HTTP):** \`${site.url}/api/mcp\``,
    `- **REST API Base URL:** \`${site.url}/api\``,
    `- **Markdown Docs Index:** ${site.url}/docs.md`,
    `- **Interactive Swagger UI:** ${site.url}/docs/swagger`,
    `- **Free Email DNS Checker:** ${site.url}/tools/email-dns-checker`,
    `- **Free HTML Email Checker:** ${site.url}/tools/email-html-checker`,
    "",
    "## Authentication",
    "Create an API key (`bm_...`) in your Baobab Mail dashboard (`API Keys` tab) and pass it as:",
    "`Authorization: Bearer bm_your_api_key` (or `x-api-key: bm_your_api_key`).",
    "",
    "Two read-only tools (`check_email_dns` and `search_domains`) work immediately without an API key.",
    "Use `sandbox: true` on `send_email` / `reply_to_inbox_message` (or a Sandbox API key) to capture messages safely without touching AWS SES.",
    "",
    "## Agent Safety Guardrails",
    "Inbound emails come from untrusted external senders. Scope agents with `inbox_id`, keep `mark_read: false` during inspection, rely on body/thread truncation, and require human approval before sending real replies. BCC is stripped on agent replies.",
    "",
    "## Available MCP Tools",
    ...MCP_TOOLS.map(
      (t) => `- **\`${t.name}\`**${t.requiresAuth ? "" : " *(public)*"}: ${t.description}`
    ),
  ].join("\n");
}

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

/**
 * Handles a single JSON-RPC 2.0 MCP message.
 * Returns `null` for JSON-RPC notifications (no `id` field) that require HTTP 202 with empty body.
 */
export async function handleMcpMessage(
  raw: unknown,
  executeTool: McpToolExecutor
): Promise<JsonRpcResponse | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return jsonRpcError(null, -32600, "Invalid Request: expected a JSON-RPC 2.0 object.");
  }

  const msg = raw as JsonRpcRequest;
  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const id = hasId ? (msg.id ?? null) : null;

  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string" || !msg.method) {
    return jsonRpcError(id, -32600, "Invalid Request: missing jsonrpc '2.0' or method.");
  }

  // Notifications (no id) such as notifications/initialized or notifications/cancelled
  if (!hasId || msg.method.startsWith("notifications/")) {
    return null;
  }

  switch (msg.method) {
    case "initialize": {
      const requestedVersion =
        typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "";
      const negotiatedVersion = MCP_SUPPORTED_VERSIONS.includes(
        requestedVersion as (typeof MCP_SUPPORTED_VERSIONS)[number]
      )
        ? requestedVersion
        : MCP_PROTOCOL_VERSION;

      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: negotiatedVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: MCP_SERVER_INFO,
          instructions:
            "Use Baobab Mail tools to inspect email DNS (SPF/DKIM/DMARC/MX), search domains, manage verified domains & templates, read domain inbound webmail, and send transactional emails. Pass Authorization: Bearer bm_... for workspace tools.",
        },
      };
    }

    case "ping": {
      return { jsonrpc: "2.0", id, result: {} };
    }

    case "tools/list": {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOLS.map(({ name, description, inputSchema, annotations }) => ({
            name,
            description,
            inputSchema,
            annotations,
          })),
        },
      };
    }

    case "resources/list": {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          resources: MCP_RESOURCES,
        },
      };
    }

    case "resources/read": {
      const uri = typeof msg.params?.uri === "string" ? msg.params.uri : "";
      if (uri === "baobab://docs/quickstart") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: "text/markdown",
                text: buildQuickstartMarkdown(),
              },
            ],
          },
        };
      }
      if (uri === "baobab://openapi") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: "application/json",
                text: JSON.stringify(getOpenApiSpec(site.url), null, 2),
              },
            ],
          },
        };
      }
      return jsonRpcError(id, -32002, `Resource not found: ${uri || "(empty)"}`);
    }

    case "tools/call": {
      const toolName = typeof msg.params?.name === "string" ? msg.params.name : "";
      const toolDef = MCP_TOOLS.find((t) => t.name === toolName);
      if (!toolDef) {
        return jsonRpcError(id, -32602, `Unknown tool: ${toolName || "(missing)"}`);
      }

      const rawArgs = msg.params?.arguments;
      const args =
        rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
          ? (rawArgs as Record<string, unknown>)
          : {};

      try {
        const execResult = await executeTool(toolName, args);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(execResult.data, null, 2),
              },
            ],
            structuredContent:
              execResult.data && typeof execResult.data === "object"
                ? execResult.data
                : { value: execResult.data },
            isError: !execResult.ok,
          },
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Tool execution failed";
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify({ error: message }, null, 2) }],
            isError: true,
          },
        };
      }
    }

    default:
      return jsonRpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}
