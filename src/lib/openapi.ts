import { site } from "@/config/site";

type JsonObject = Record<string, unknown>;

const bearerAuth = [{ BearerAuth: [] }];
const cronAuth = [{ CronSecret: [] }];

function jsonContent(schemaRefOrObj: JsonObject, example?: unknown): JsonObject {
  const media: JsonObject = { schema: schemaRefOrObj };
  if (example !== undefined) media.example = example;
  return { "application/json": media };
}

function okResponse(description: string, schema?: JsonObject, example?: unknown): JsonObject {
  const res: JsonObject = { description };
  if (schema) res.content = jsonContent(schema, example);
  return res;
}

function errRef(description: string): JsonObject {
  return {
    description,
    content: jsonContent({ $ref: "#/components/schemas/ErrorResponse" }),
  };
}

function idParam(name = "id", description = "Resource UUID"): JsonObject {
  return {
    name,
    in: "path",
    required: true,
    description,
    schema: { type: "string" },
  };
}

/**
 * Generates the complete OpenAPI 3.0.3 specification for Baobab Mail.
 * Served publicly at `GET /api/openapi.json` and rendered interactively at `/docs/swagger`.
 */
export function getOpenApiSpec(serverOrigin?: string): JsonObject {
  const primaryServer = (serverOrigin || site.url).replace(/\/$/, "");

  const servers: JsonObject[] = [{ url: primaryServer, description: "Primary API Server" }];
  if (primaryServer !== site.url) {
    servers.push({ url: site.url, description: "Production (Baobab Mail)" });
  }
  if (!primaryServer.includes("localhost")) {
    servers.push({ url: "http://localhost:3000", description: "Local Development" });
  }

  return {
    openapi: "3.0.3",
    info: {
      title: `${site.name} API`,
      version: "1.0.0",
      description: [
        `**${site.name}** by ${site.company} — modern developer email SaaS, domain-linked inbound webmail, branded template generator, and Name.com domain reseller platform.`,
        "",
        "### Authentication",
        "- **API Keys (`bm_...`)**: Pass `Authorization: Bearer bm_your_api_key` on programmatic endpoints (supports both Full Access and domain-scoped Sending Access keys).",
        "- **Workspace JWT**: Dashboard sessions authenticate with `Authorization: Bearer <jwt>` obtained from `POST /api/auth/login`.",
        "- **Base URL**: Set `BAOBAB_MAIL_API_URL=" + site.url + "/api` in your backend environment.",
      ].join("\n"),
      contact: {
        name: site.company,
        url: site.companyUrl,
        email: site.contactEmail,
      },
      license: {
        name: "MIT",
        url: "https://opensource.org/licenses/MIT",
      },
    },
    servers,
    tags: [
      { name: "Emails", description: "Single, batch, scheduled, and templated transactional email sending." },
      { name: "Inboxes", description: "Domain-linked inbound mailboxes, catch-all routing, auto-forwarding, auto-replies, and inline SES replies." },
      { name: "Domains & DNS", description: "Sending domain verification, SPF/DKIM/DMARC/MX DNS checks, provider auto-DNS, Entri Connect, and SMTP relay credentials." },
      { name: "Domain Reseller (Beta)", description: "Live ICANN domain search, ICANN contacts, checkout orders, domain management, and admin TLD pricing powered by Name.com." },
      { name: "Templates", description: "Reusable HTML/text email templates with automatic `{{variable}}` interpolation." },
      { name: "Audiences & Contacts", description: "Subscriber audiences, contact CRUD, and RFC 4180 CSV bulk import." },
      { name: "Broadcasts", description: "Bulk email campaigns with audience targeting and RFC 8058 one-click unsubscribe headers." },
      { name: "Suppressions & Unsubscribe", description: "Hard bounce, complaint, unsubscribe, and manual suppression enforcement." },
      { name: "Webhooks", description: "Svix-compatible HMAC-SHA256 outbound webhooks and inbound provider/payment webhook receivers." },
      { name: "API Keys & Team", description: "Scoped API key lifecycle (`bm_...`) and workspace team member roles." },
      { name: "Authentication", description: "Registration, login, JWT profile, email verification, and password reset." },
      { name: "Billing", description: "SaaS plan quotas, usage summary, Stripe Checkout, and Customer Portal." },
      { name: "Analytics & Logs", description: "HTTP API request/response logs, deliverability metrics, and dashboard summary stats." },
      { name: "Tools & System", description: "Public email DNS checker, health checks, cron workers, and OpenAPI schema." },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "API Key (bm_...) or JWT",
          description: "Enter a Baobab Mail API key (`bm_...`) or workspace JWT token.",
        },
        CronSecret: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "CRON_SECRET",
          description: "Bearer token matching the server `CRON_SECRET` environment variable.",
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          properties: {
            error: { type: "string", example: "Validation failed" },
            message: { type: "string" },
            code: { type: "string" },
          },
        },
        EmailAttachment: {
          type: "object",
          required: ["filename", "content"],
          properties: {
            filename: { type: "string", example: "invoice.pdf" },
            content: { type: "string", description: "Base64-encoded file content" },
            content_type: { type: "string", example: "application/pdf" },
          },
        },
        EmailTag: {
          type: "object",
          required: ["name", "value"],
          properties: {
            name: { type: "string", example: "category" },
            value: { type: "string", example: "onboarding" },
          },
        },
        SendEmailRequest: {
          type: "object",
          required: ["from", "to"],
          properties: {
            from: { type: "string", example: "Hello <hello@yourdomain.com>" },
            to: {
              oneOf: [
                { type: "string", format: "email" },
                { type: "array", items: { type: "string", format: "email" } },
              ],
              example: ["customer@example.com"],
            },
            cc: { type: "array", items: { type: "string", format: "email" } },
            bcc: { type: "array", items: { type: "string", format: "email" } },
            reply_to: {
              oneOf: [
                { type: "string", format: "email" },
                { type: "array", items: { type: "string", format: "email" } },
              ],
            },
            subject: { type: "string", example: "Welcome to Baobab Mail" },
            html: { type: "string", example: "<h1>Welcome!</h1><p>Your account is ready.</p>" },
            text: { type: "string", example: "Welcome! Your account is ready." },
            template_id: { type: "string", description: "Optional saved template UUID" },
            variables: { type: "object", additionalProperties: { type: "string" } },
            inbox_id: { type: "string", format: "uuid", description: "Optional inbox UUID to record a Sent copy in Inboxes" },
            scheduled_at: { type: "string", format: "date-time", description: "Optional ISO-8601 timestamp for delayed sending" },
            headers: { type: "object", additionalProperties: { type: "string" } },
            tags: { type: "array", items: { $ref: "#/components/schemas/EmailTag" } },
            attachments: { type: "array", items: { $ref: "#/components/schemas/EmailAttachment" } },
          },
        },
        SendEmailResponse: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            from: { type: "string" },
            to: { type: "array", items: { type: "string" } },
            scheduled_at: { type: "string", format: "date-time", nullable: true },
            created_at: { type: "string", format: "date-time" },
          },
        },
        Domain: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            domain: { type: "string", example: "baobabstack.co.zw" },
            status: { type: "string", enum: ["pending", "verified", "failed"] },
            region: { type: "string", example: "us-east-1" },
            open_tracking: { type: "boolean" },
            click_tracking: { type: "boolean" },
            tls_mode: { type: "string", enum: ["opportunistic", "enforced"] },
            dkim_tokens: { type: "array", items: { type: "string" } },
            created_at: { type: "string", format: "date-time" },
          },
        },
        Inbox: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            domain_id: { type: "string", format: "uuid" },
            domain_name: { type: "string", example: "baobabstack.co.zw" },
            local_part: { type: "string", example: "*", description: "`*` for catch-all or mailbox prefix such as `support`" },
            address: { type: "string", example: "*@baobabstack.co.zw" },
            display_name: { type: "string", example: "Catch-All Inbox" },
            forward_to: { type: "string", nullable: true },
            keep_copy: { type: "boolean" },
            auto_reply_enabled: { type: "boolean" },
            auto_reply_subject: { type: "string", nullable: true },
            auto_reply_body: { type: "string", nullable: true },
            is_active: { type: "boolean" },
            unread_count: { type: "integer" },
            total_count: { type: "integer" },
          },
        },
        InboundMessage: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            inbox_id: { type: "string", format: "uuid" },
            from_address: { type: "string", example: "client@example.com" },
            from_name: { type: "string", nullable: true },
            to_addresses: { type: "array", items: { type: "string" } },
            subject: { type: "string" },
            text_body: { type: "string", nullable: true },
            html_body: { type: "string", nullable: true },
            is_read: { type: "boolean" },
            is_starred: { type: "boolean" },
            folder: { type: "string", enum: ["inbox", "archived", "spam", "trash"] },
            received_at: { type: "string", format: "date-time" },
          },
        },
        Template: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string", example: "Welcome Email" },
            subject: { type: "string", example: "Welcome {{first_name}}!" },
            html_content: { type: "string" },
            text_content: { type: "string", nullable: true },
            status: { type: "string", enum: ["draft", "published"] },
            variables: { type: "array", items: { type: "string" } },
          },
        },
        Audience: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string", example: "Newsletter Subscribers" },
            description: { type: "string", nullable: true },
            contact_count: { type: "integer" },
            created_at: { type: "string", format: "date-time" },
          },
        },
        Contact: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            audience_id: { type: "string", format: "uuid" },
            email: { type: "string", format: "email" },
            first_name: { type: "string", nullable: true },
            last_name: { type: "string", nullable: true },
            unsubscribed: { type: "boolean" },
          },
        },
        Broadcast: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string" },
            audience_id: { type: "string", format: "uuid" },
            from_email: { type: "string" },
            subject: { type: "string" },
            html_content: { type: "string" },
            status: { type: "string", enum: ["draft", "sending", "sent", "failed"] },
          },
        },
        Webhook: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            endpoint_url: { type: "string", format: "uri" },
            events: {
              type: "array",
              items: {
                type: "string",
                enum: ["email.sent", "email.delivered", "email.bounced", "email.complained", "email.opened", "email.clicked"],
              },
            },
            signing_secret: { type: "string", example: "whsec_..." },
            enabled: { type: "boolean" },
          },
        },
        Suppression: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            email: { type: "string", format: "email" },
            reason: { type: "string", enum: ["hard_bounce", "complaint", "unsubscribe", "manual"] },
            note: { type: "string", nullable: true },
            created_at: { type: "string", format: "date-time" },
          },
        },
        ApiKey: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string", example: "Production Backend" },
            key_prefix: { type: "string", example: "bm_a1b2c3d4" },
            permission: { type: "string", enum: ["full_access", "sending_access"] },
            domain_id: { type: "string", format: "uuid", nullable: true },
            last_used_at: { type: "string", format: "date-time", nullable: true },
          },
        },
        DomainSearchResult: {
          type: "object",
          properties: {
            domainName: { type: "string", example: "baobabcloud.com" },
            tld: { type: "string", example: ".com" },
            status: { type: "string", enum: ["AVAILABLE", "NOTAVAILABLE", "UNKNOWN", "INVALIDDOMAINNAME"] },
            available: { type: "boolean" },
            isPremium: { type: "boolean" },
            isDocumentRequired: { type: "boolean" },
            registerPrice: { type: "number", example: 14.99 },
            renewPrice: { type: "number", example: 15.99 },
            transferPrice: { type: "number", example: 14.99 },
            currency: { type: "string", example: "USD" },
            minYears: { type: "integer", example: 1 },
            maxYears: { type: "integer", example: 10 },
            isPrivacyAvailable: { type: "boolean" },
          },
        },
        RegistrantContact: {
          type: "object",
          required: ["first_name", "last_name", "email", "phone_country_code", "phone", "address1", "city", "state", "postal_code", "country"],
          properties: {
            id: { type: "string", format: "uuid" },
            first_name: { type: "string", example: "Nyasha" },
            last_name: { type: "string", example: "Moyo" },
            organization: { type: "string", example: "Baobab Stack Pvt Ltd" },
            email: { type: "string", format: "email" },
            phone_country_code: { type: "string", example: "263", description: "Digits only" },
            phone: { type: "string", example: "771234567", description: "Digits only" },
            address1: { type: "string" },
            city: { type: "string" },
            state: { type: "string" },
            postal_code: { type: "string" },
            country: { type: "string", example: "ZW", description: "ISO-3166 alpha-2 country code" },
          },
        },
        TldPricing: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            tld: { type: "string", example: ".com" },
            wholesale_cost: { type: "number", example: 11.99 },
            retail_register_price: { type: "number", example: 14.99 },
            retail_renew_price: { type: "number", example: 15.99 },
            retail_transfer_price: { type: "number", example: 14.99 },
            min_years: { type: "integer", example: 1 },
            max_years: { type: "integer", example: 10 },
            is_privacy_available: { type: "boolean" },
            is_active: { type: "boolean" },
          },
        },
      },
    },
    paths: {
      // ===================== EMAILS =====================
      "/api/emails": {
        get: {
          tags: ["Emails"],
          summary: "List sent and scheduled emails",
          security: bearerAuth,
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 100 } },
            { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
            { name: "status", in: "query", schema: { type: "string" } },
          ],
          responses: {
            "200": okResponse("Paginated list of emails", { type: "object" }),
            "401": errRef("Unauthorized"),
          },
        },
        post: {
          tags: ["Emails"],
          summary: "Send or schedule an email",
          description: "Transactional email sending endpoint. Supports attachments, templates, custom headers, tags, `scheduled_at`, and `Idempotency-Key` header.",
          security: bearerAuth,
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              required: false,
              description: "Unique key to prevent duplicate sends across retries",
              schema: { type: "string" },
            },
          ],
          requestBody: {
            required: true,
            content: jsonContent({ $ref: "#/components/schemas/SendEmailRequest" }),
          },
          responses: {
            "200": okResponse("Email sent or scheduled", { $ref: "#/components/schemas/SendEmailResponse" }),
            "400": errRef("Validation error or unverified sender domain"),
            "401": errRef("Unauthorized"),
            "429": errRef("Monthly/daily plan quota exceeded"),
          },
        },
      },
      "/api/emails/batch": {
        post: {
          tags: ["Emails"],
          summary: "Send batch emails (up to 100)",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "array",
              maxItems: 100,
              items: { $ref: "#/components/schemas/SendEmailRequest" },
            }),
          },
          responses: {
            "200": okResponse("Batch send result", { type: "object", properties: { data: { type: "array", items: { type: "object" } } } }),
            "400": errRef("Invalid batch payload"),
            "401": errRef("Unauthorized"),
          },
        },
      },
      "/api/emails/{id}": {
        get: {
          tags: ["Emails"],
          summary: "Get email details & delivery timeline",
          security: bearerAuth,
          parameters: [idParam("id", "Email UUID")],
          responses: {
            "200": okResponse("Email record and event timeline", { type: "object" }),
            "404": errRef("Email not found"),
          },
        },
        patch: {
          tags: ["Emails"],
          summary: "Reschedule a scheduled email",
          security: bearerAuth,
          parameters: [idParam("id", "Email UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["scheduled_at"],
              properties: { scheduled_at: { type: "string", format: "date-time" } },
            }),
          },
          responses: {
            "200": okResponse("Email rescheduled", { type: "object" }),
            "400": errRef("Cannot reschedule email"),
          },
        },
      },
      "/api/emails/{id}/cancel": {
        post: {
          tags: ["Emails"],
          summary: "Cancel a scheduled email",
          security: bearerAuth,
          parameters: [idParam("id", "Scheduled email UUID")],
          responses: {
            "200": okResponse("Scheduled email cancelled", { type: "object" }),
            "404": errRef("Email not found or already sent"),
          },
        },
      },
      "/api/emails/logs": {
        get: {
          tags: ["Emails"],
          summary: "List email delivery logs",
          security: bearerAuth,
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
            { name: "status", in: "query", schema: { type: "string" } },
          ],
          responses: {
            "200": okResponse("Email delivery log entries", { type: "object" }),
          },
        },
      },

      // ===================== INBOXES =====================
      "/api/inboxes": {
        get: {
          tags: ["Inboxes"],
          summary: "List domain-linked inboxes (auto-provisions catch-all)",
          security: bearerAuth,
          responses: {
            "200": okResponse("Workspace inboxes with unread/total counts", {
              type: "object",
              properties: { inboxes: { type: "array", items: { $ref: "#/components/schemas/Inbox" } } },
            }),
          },
        },
        post: {
          tags: ["Inboxes"],
          summary: "Create a dedicated mailbox or catch-all rule",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["domain_id", "local_part"],
              properties: {
                domain_id: { type: "string", format: "uuid" },
                local_part: { type: "string", example: "support", description: "Use `*` for catch-all" },
                display_name: { type: "string", example: "Support Desk" },
                forward_to: { type: "string", format: "email" },
                keep_copy: { type: "boolean", default: true },
                auto_reply_enabled: { type: "boolean", default: false },
                auto_reply_subject: { type: "string" },
                auto_reply_body: { type: "string" },
              },
            }),
          },
          responses: {
            "201": okResponse("Inbox created", { $ref: "#/components/schemas/Inbox" }),
            "409": errRef("Mailbox already exists on this domain"),
          },
        },
      },
      "/api/inboxes/{id}": {
        patch: {
          tags: ["Inboxes"],
          summary: "Update inbox forwarding, auto-reply, or active state",
          security: bearerAuth,
          parameters: [idParam("id", "Inbox UUID")],
          requestBody: {
            required: true,
            content: jsonContent({ $ref: "#/components/schemas/Inbox" }),
          },
          responses: {
            "200": okResponse("Inbox updated", { $ref: "#/components/schemas/Inbox" }),
          },
        },
        delete: {
          tags: ["Inboxes"],
          summary: "Delete an inbox and its stored messages",
          security: bearerAuth,
          parameters: [idParam("id", "Inbox UUID")],
          responses: {
            "200": okResponse("Inbox deleted", { type: "object" }),
          },
        },
      },
      "/api/inboxes/messages": {
        get: {
          tags: ["Inboxes"],
          summary: "List received inbound messages",
          security: bearerAuth,
          parameters: [
            { name: "inbox_id", in: "query", schema: { type: "string" } },
            { name: "folder", in: "query", schema: { type: "string", enum: ["inbox", "archived", "spam", "trash"], default: "inbox" } },
            { name: "search", in: "query", schema: { type: "string" } },
            { name: "starred", in: "query", schema: { type: "boolean" } },
            { name: "unread", in: "query", schema: { type: "boolean" } },
          ],
          responses: {
            "200": okResponse("Inbound message list", {
              type: "object",
              properties: { messages: { type: "array", items: { $ref: "#/components/schemas/InboundMessage" } } },
            }),
          },
        },
        post: {
          tags: ["Inboxes"],
          summary: "Simulate or inject a test inbound message",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["to", "from", "subject"],
              properties: {
                to: { type: "string", example: "hello@baobabstack.co.zw" },
                from: { type: "string", example: "tester@example.com" },
                subject: { type: "string" },
                text: { type: "string" },
                html: { type: "string" },
              },
            }),
          },
          responses: {
            "201": okResponse("Message stored", { $ref: "#/components/schemas/InboundMessage" }),
          },
        },
      },
      "/api/inboxes/messages/{id}": {
        get: {
          tags: ["Inboxes"],
          summary: "Get full inbound message body & headers",
          security: bearerAuth,
          parameters: [idParam("id", "Inbound message UUID")],
          responses: {
            "200": okResponse("Full inbound message", { $ref: "#/components/schemas/InboundMessage" }),
          },
        },
        patch: {
          tags: ["Inboxes"],
          summary: "Mark read/unread, star/unstar, or move folder",
          security: bearerAuth,
          parameters: [idParam("id", "Inbound message UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                is_read: { type: "boolean" },
                is_starred: { type: "boolean" },
                folder: { type: "string", enum: ["inbox", "archived", "spam", "trash"] },
              },
            }),
          },
          responses: {
            "200": okResponse("Message updated", { $ref: "#/components/schemas/InboundMessage" }),
          },
        },
        delete: {
          tags: ["Inboxes"],
          summary: "Permanently delete an inbound message",
          security: bearerAuth,
          parameters: [idParam("id", "Inbound message UUID")],
          responses: {
            "200": okResponse("Message deleted", { type: "object" }),
          },
        },
      },
      "/api/inboxes/messages/{id}/reply": {
        post: {
          tags: ["Inboxes"],
          summary: "Reply directly to an inbound email via Amazon SES",
          security: bearerAuth,
          parameters: [idParam("id", "Inbound message UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["body"],
              properties: {
                from: { type: "string", description: "Optional verified sender address on the domain" },
                subject: { type: "string" },
                body: { type: "string", description: "Reply text or HTML content" },
              },
            }),
          },
          responses: {
            "200": okResponse("Reply sent via SES", { type: "object" }),
          },
        },
      },

      // ===================== DOMAINS & DNS =====================
      "/api/domains": {
        get: {
          tags: ["Domains & DNS"],
          summary: "List sending domains",
          security: bearerAuth,
          responses: {
            "200": okResponse("List of domains", { type: "object", properties: { domains: { type: "array", items: { $ref: "#/components/schemas/Domain" } } } }),
          },
        },
        post: {
          tags: ["Domains & DNS"],
          summary: "Add a sending domain (provisions SES DKIM, SNS tracking & Catch-All inbox)",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["domain"],
              properties: {
                domain: { type: "string", example: "yourdomain.com" },
                region: { type: "string", default: "us-east-1" },
              },
            }),
          },
          responses: {
            "201": okResponse("Domain created with DNS records", { $ref: "#/components/schemas/Domain" }),
          },
        },
      },
      "/api/domains/{id}": {
        get: {
          tags: ["Domains & DNS"],
          summary: "Get domain details and required DNS records",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("Domain record", { $ref: "#/components/schemas/Domain" }) },
        },
        patch: {
          tags: ["Domains & DNS"],
          summary: "Update domain tracking & TLS settings",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                open_tracking: { type: "boolean" },
                click_tracking: { type: "boolean" },
                tls_mode: { type: "string", enum: ["opportunistic", "enforced"] },
              },
            }),
          },
          responses: { "200": okResponse("Domain settings updated", { $ref: "#/components/schemas/Domain" }) },
        },
        delete: {
          tags: ["Domains & DNS"],
          summary: "Delete a domain and clean up its SES identity",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("Domain deleted", { type: "object" }) },
        },
      },
      "/api/domains/{id}/verify": {
        post: {
          tags: ["Domains & DNS"],
          summary: "Trigger live SES verification check",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("Verification status", { type: "object" }) },
        },
      },
      "/api/domains/{id}/dns-status": {
        get: {
          tags: ["Domains & DNS"],
          summary: "Live per-record DNS propagation & provider detection",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("Per-record DNS check results and detected DNS host", { type: "object" }) },
        },
      },
      "/api/domains/{id}/auto-dns": {
        post: {
          tags: ["Domains & DNS"],
          summary: "Push DNS records via provider API token (Cloudflare, Vercel, Hostinger, Route 53)",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["provider"],
              properties: {
                provider: { type: "string", enum: ["cloudflare", "vercel", "hostinger", "route53"] },
                apiToken: { type: "string" },
                teamId: { type: "string" },
              },
            }),
          },
          responses: { "200": okResponse("DNS records pushed", { type: "object" }) },
        },
      },
      "/api/domains/{id}/retry-dns": {
        post: {
          tags: ["Domains & DNS"],
          summary: "Re-sync or regenerate domain DNS records from SES",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("DNS records refreshed", { type: "object" }) },
        },
      },
      "/api/domains/{id}/entri-token": {
        post: {
          tags: ["Domains & DNS"],
          summary: "Issue short-lived Entri Connect JWT for 1-click OAuth DNS configuration",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: {
            "200": okResponse("Entri Connect session token and DNS payload", { type: "object" }),
            "503": errRef("Entri Connect not configured"),
          },
        },
      },
      "/api/domains/{id}/smtp": {
        post: {
          tags: ["Domains & DNS"],
          summary: "Generate SMTP relay credentials (port 587 STARTTLS) for a domain",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("SMTP host, port, username, and password", { type: "object" }) },
        },
        delete: {
          tags: ["Domains & DNS"],
          summary: "Revoke domain SMTP relay credentials",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("SMTP credentials revoked", { type: "object" }) },
        },
      },
      "/api/domains/bulk": {
        post: {
          tags: ["Domains & DNS"],
          summary: "Bulk import up to 50 domains from JSON array, CSV, or newline list",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                domains: { type: "array", items: { type: "string" }, example: ["pianolingo.online", "scholaris.co.zw"] },
                csv: { type: "string", example: "domain,brand_name,product_description,primary_color,theme\npianolingo.online,PianoLingo,Interactive piano learning,#6366f1,dark" },
              },
            }),
          },
          responses: { "201": okResponse("Bulk domain import summary", { type: "object" }) },
        },
      },
      "/api/domains/{id}/brand": {
        get: {
          tags: ["Domains & DNS"],
          summary: "Get a domain's Brand Kit (colors, logo, theme, product description)",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("Normalized domain brand profile", { type: "object" }) },
        },
        patch: {
          tags: ["Domains & DNS"],
          summary: "Update a domain's Brand Kit colors, theme, logo, and product description",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                brand_name: { type: "string", example: "PianoLingo" },
                product_description: { type: "string", example: "Interactive piano lessons and ear training online." },
                primary_color: { type: "string", example: "#6366f1" },
                accent_color: { type: "string", example: "#10b981" },
                logo_url: { type: "string", format: "uri" },
                theme: { type: "string", enum: ["light", "dark", "minimal", "bold"] },
              },
            }),
          },
          responses: { "200": okResponse("Brand profile saved", { type: "object" }) },
        },
      },
      "/api/domains/{id}/brand/extract": {
        post: {
          tags: ["Domains & DNS"],
          summary: "Scan live website (https://<domain>) to auto-extract brand colors, logo, theme & description",
          security: bearerAuth,
          parameters: [idParam("id", "Domain UUID")],
          responses: { "200": okResponse("Extracted brand profile and scan notes", { type: "object" }) },
        },
      },
      "/api/inboxes/bulk": {
        post: {
          tags: ["Inboxes"],
          summary: "Bulk create up to 100 domain-linked mailboxes from CSV or JSON",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                csv: { type: "string", example: "address,display_name,forward_to\nhello@pianolingo.online,Hello,team@baobabstack.co.zw" },
                inboxes: { type: "array", items: { type: "object" } },
              },
            }),
          },
          responses: { "201": okResponse("Bulk mailbox import summary", { type: "object" }) },
        },
      },
      "/api/templates/generate": {
        post: {
          tags: ["Templates"],
          summary: "Generate brand-matched responsive email templates across 1 or more domains in bulk",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["domain_ids", "categories"],
              properties: {
                domain_ids: { type: "array", items: { type: "string", format: "uuid" } },
                categories: {
                  type: "array",
                  items: {
                    type: "string",
                    enum: ["welcome", "verification", "password_reset", "invoice_receipt", "newsletter", "reminder", "support_reply"],
                  },
                },
                auto_scan_missing: { type: "boolean", default: true },
                overwrite_existing: { type: "boolean", default: false },
                status: { type: "string", enum: ["draft", "published"], default: "published" },
                brand_override: { type: "object" },
              },
            }),
          },
          responses: { "201": okResponse("Generated branded templates and per-domain summary", { type: "object" }) },
        },
      },
      "/api/templates/bulk": {
        post: {
          tags: ["Templates"],
          summary: "Bulk import up to 100 email templates from CSV or JSON array",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                csv: { type: "string" },
                templates: { type: "array", items: { $ref: "#/components/schemas/Template" } },
              },
            }),
          },
          responses: { "201": okResponse("Bulk template import summary", { type: "object" }) },
        },
      },
      "/api/audiences/bulk": {
        post: {
          tags: ["Audiences & Contacts"],
          summary: "Bulk create up to 100 audiences from newline list, CSV, or JSON array",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                text: { type: "string", example: "PianoLingo Students\nScholaris Parents\nFarmerFlow Growers" },
                audiences: { type: "array", items: { type: "string" } },
              },
            }),
          },
          responses: { "201": okResponse("Bulk audience creation summary", { type: "object" }) },
        },
      },
      "/api/suppressions/bulk": {
        post: {
          tags: ["Suppressions & Unsubscribe"],
          summary: "Bulk import up to 500 suppressed email addresses from CSV, newline list, or JSON",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                csv: { type: "string", example: "email,reason,note\nbounced@example.com,hard_bounce,Migrated from Brevo" },
                default_reason: { type: "string", enum: ["hard_bounce", "complaint", "unsubscribe", "manual"], default: "manual" },
              },
            }),
          },
          responses: { "201": okResponse("Bulk suppression import summary", { type: "object" }) },
        },
      },

      // ===================== DOMAIN RESELLER (BETA) =====================
      "/api/domains/search": {
        get: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Search live domain availability & pricing across active TLDs",
          description: "Public endpoint backed by Name.com Core API (production or dev sandbox) or Mock sandbox.",
          parameters: [
            {
              name: "q",
              in: "query",
              required: true,
              description: "Domain label or full domain name (e.g. `baobabcloud` or `acme.io`)",
              schema: { type: "string", example: "baobabcloud" },
            },
          ],
          responses: {
            "200": okResponse("Availability & retail pricing across active TLDs", {
              type: "object",
              properties: {
                success: { type: "boolean" },
                data: {
                  type: "object",
                  properties: {
                    query: { type: "string" },
                    provider: { type: "string", enum: ["dna", "mock"] },
                    mode: { type: "string", enum: ["live", "ote", "mock"] },
                    results: { type: "array", items: { $ref: "#/components/schemas/DomainSearchResult" } },
                  },
                },
              },
            }),
            "400": errRef("Invalid domain query"),
          },
        },
      },
      "/api/reseller/contacts": {
        get: {
          tags: ["Domain Reseller (Beta)"],
          summary: "List saved ICANN registrant contacts",
          security: bearerAuth,
          responses: { "200": okResponse("Saved registrant contacts", { type: "object" }) },
        },
        post: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Create or update an ICANN registrant contact profile",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({ $ref: "#/components/schemas/RegistrantContact" }),
          },
          responses: { "201": okResponse("Registrant contact saved", { type: "object" }) },
        },
      },
      "/api/reseller/orders": {
        get: {
          tags: ["Domain Reseller (Beta)"],
          summary: "List domain reseller orders and item provisioning states",
          security: bearerAuth,
          responses: { "200": okResponse("Order history", { type: "object" }) },
        },
        post: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Create a pending domain registration/renewal order",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["items"],
              properties: {
                registrantContactId: { type: "string", format: "uuid" },
                items: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["domainName"],
                    properties: {
                      domainName: { type: "string", example: "mybrand.com" },
                      action: { type: "string", enum: ["register", "renew", "transfer"], default: "register" },
                      years: { type: "integer", minimum: 1, maximum: 10, default: 1 },
                    },
                  },
                },
              },
            }),
          },
          responses: { "201": okResponse("Pending order created (with optional Stripe Checkout URL)", { type: "object" }) },
        },
      },
      "/api/reseller/domains": {
        get: {
          tags: ["Domain Reseller (Beta)"],
          summary: "List domains registered via the reseller storefront",
          security: bearerAuth,
          responses: { "200": okResponse("Registered domains", { type: "object" }) },
        },
      },
      "/api/reseller/domains/{id}": {
        get: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Get live registrar state for a registered domain",
          security: bearerAuth,
          parameters: [idParam("id", "Registered domain UUID")],
          responses: { "200": okResponse("Registered domain detail", { type: "object" }) },
        },
        patch: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Update nameservers, WHOIS privacy, auto-renew, or transfer lock",
          security: bearerAuth,
          parameters: [idParam("id", "Registered domain UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                nameservers: { type: "array", items: { type: "string" }, example: ["ns1.vercel-dns.com", "ns2.vercel-dns.com"] },
                whois_privacy: { type: "boolean" },
                auto_renew: { type: "boolean" },
                transfer_lock: { type: "boolean" },
              },
            }),
          },
          responses: { "200": okResponse("Registrar settings updated", { type: "object" }) },
        },
      },
      "/api/reseller/domains/{id}/renew": {
        post: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Check renewability and create a domain renewal order",
          security: bearerAuth,
          parameters: [idParam("id", "Registered domain UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: { years: { type: "integer", minimum: 1, maximum: 10, default: 1 } },
            }),
          },
          responses: { "200": okResponse("Renewal check / order response", { type: "object" }) },
        },
      },
      "/api/admin/costs": {
        get: {
          tags: ["System & Metrics"],
          summary: "Super Admin: live platform operating costs, AWS SES unit rates, and plan margin analytics",
          security: bearerAuth,
          responses: {
            "200": okResponse("Operating costs snapshot and plan unit economics", { type: "object" }),
            "403": errRef("Super Admin access required"),
          },
        },
      },
      "/api/admin/overview": {
        get: {
          tags: ["System & Metrics"],
          summary: "Super Admin: platform-wide KPIs, recent signups, and recent Pesepay payments",
          security: bearerAuth,
          responses: { "200": okResponse("Admin overview", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/users": {
        get: {
          tags: ["System & Metrics"],
          summary: "Super Admin: search and list all platform users, usage, plans, and assigned admin roles",
          security: bearerAuth,
          responses: { "200": okResponse("User directory", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/users/{id}": {
        patch: {
          tags: ["System & Metrics"],
          summary: "Super Admin: update user plan, verification status, or assigned admin roles",
          security: bearerAuth,
          parameters: [idParam("id", "User UUID")],
          responses: { "200": okResponse("User updated", { type: "object" }), "403": errRef("Forbidden") },
        },
        delete: {
          tags: ["System & Metrics"],
          summary: "Owner Super Admin: permanently delete a non-super-admin user account",
          security: bearerAuth,
          parameters: [idParam("id", "User UUID")],
          responses: { "200": okResponse("User deleted", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/users/{id}/diagnostics": {
        get: {
          tags: ["System & Metrics"],
          summary: "Super Admin: 360° user diagnostics (domains, inboxes, API keys, recent emails, API/inbound logs, webhooks, payments)",
          security: bearerAuth,
          parameters: [idParam("id", "User UUID")],
          responses: { "200": okResponse("User diagnostics", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/troubleshoot": {
        get: {
          tags: ["System & Metrics"],
          summary: "Super Admin: live platform health checks, unverified domains queue, failed emails, and API/inbound error logs",
          security: bearerAuth,
          responses: { "200": okResponse("Troubleshooting diagnostics", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/troubleshoot/action": {
        post: {
          tags: ["System & Metrics"],
          summary: "Super Admin: run a support action (verify_domain, check_dns, send_password_reset, verify_user_email, unsuspend_user)",
          security: bearerAuth,
          responses: {
            "200": okResponse("Action result", { type: "object" }),
            "400": errRef("Invalid action payload"),
            "403": errRef("Forbidden"),
          },
        },
      },
      "/api/admin/impersonate": {
        post: {
          tags: ["System & Metrics"],
          summary: "Super Admin: issue a session token to impersonate a target user workspace (audit-logged)",
          security: bearerAuth,
          responses: { "200": okResponse("Impersonation token issued", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/roles": {
        get: {
          tags: ["System & Metrics"],
          summary: "Super Admin: list all system and custom RBAC roles and available permissions",
          security: bearerAuth,
          responses: { "200": okResponse("Roles list", { type: "object" }), "403": errRef("Forbidden") },
        },
        post: {
          tags: ["System & Metrics"],
          summary: "Super Admin: create a custom RBAC role with granular permissions",
          security: bearerAuth,
          responses: { "201": okResponse("Role created", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/roles/{id}": {
        patch: {
          tags: ["System & Metrics"],
          summary: "Super Admin: update a custom role name, description, or permissions",
          security: bearerAuth,
          parameters: [idParam("id", "Role UUID")],
          responses: { "200": okResponse("Role updated", { type: "object" }), "403": errRef("Forbidden") },
        },
        delete: {
          tags: ["System & Metrics"],
          summary: "Super Admin: delete a custom RBAC role",
          security: bearerAuth,
          parameters: [idParam("id", "Role UUID")],
          responses: { "200": okResponse("Role deleted", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/settings": {
        get: {
          tags: ["System & Metrics"],
          summary: "Super Admin: read live platform feature flags and runtime settings",
          security: bearerAuth,
          responses: { "200": okResponse("Platform settings", { type: "object" }), "403": errRef("Forbidden") },
        },
        patch: {
          tags: ["System & Metrics"],
          summary: "Super Admin: update live platform feature flags, maintenance banner, and quota defaults",
          security: bearerAuth,
          responses: { "200": okResponse("Platform settings saved", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/audit": {
        get: {
          tags: ["System & Metrics"],
          summary: "Super Admin: view immutable security audit log of all admin actions",
          security: bearerAuth,
          responses: { "200": okResponse("Audit logs", { type: "object" }), "403": errRef("Forbidden") },
        },
      },
      "/api/admin/tlds": {
        get: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Admin: list TLD wholesale/retail pricing and recent reseller orders",
          security: bearerAuth,
          responses: {
            "200": okResponse("TLD pricing table and recent orders", { type: "object" }),
            "403": errRef("Admin access required"),
          },
        },
        post: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Admin: create/update TLD pricing or sync wholesale catalogue from Name.com",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                action: { type: "string", enum: ["sync_catalogue"], description: "Pass `sync_catalogue` to pull live wholesale costs from DNA" },
                markupMultiplier: { type: "number", example: 1.25 },
                tld: { type: "string", example: ".co.zw" },
                wholesale_cost: { type: "number" },
                retail_register_price: { type: "number" },
                retail_renew_price: { type: "number" },
                retail_transfer_price: { type: "number" },
              },
            }),
          },
          responses: { "201": okResponse("TLD saved or catalogue synced", { type: "object" }) },
        },
      },
      "/api/admin/tlds/{id}": {
        patch: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Admin: update a single TLD's retail pricing or active status",
          security: bearerAuth,
          parameters: [idParam("id", "TLD Pricing UUID")],
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/TldPricing" }) },
          responses: { "200": okResponse("TLD updated", { type: "object" }) },
        },
        delete: {
          tags: ["Domain Reseller (Beta)"],
          summary: "Admin: delete a TLD from the storefront catalogue",
          security: bearerAuth,
          parameters: [idParam("id", "TLD Pricing UUID")],
          responses: { "200": okResponse("TLD removed", { type: "object" }) },
        },
      },

      // ===================== TEMPLATES =====================
      "/api/templates": {
        get: {
          tags: ["Templates"],
          summary: "List reusable email templates",
          security: bearerAuth,
          responses: { "200": okResponse("Template list", { type: "object" }) },
        },
        post: {
          tags: ["Templates"],
          summary: "Create a reusable HTML/text template",
          security: bearerAuth,
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Template" }) },
          responses: { "201": okResponse("Template created", { $ref: "#/components/schemas/Template" }) },
        },
      },
      "/api/templates/{id}": {
        get: {
          tags: ["Templates"],
          summary: "Get a template by ID",
          security: bearerAuth,
          parameters: [idParam("id", "Template UUID")],
          responses: { "200": okResponse("Template", { $ref: "#/components/schemas/Template" }) },
        },
        patch: {
          tags: ["Templates"],
          summary: "Update a template",
          security: bearerAuth,
          parameters: [idParam("id", "Template UUID")],
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Template" }) },
          responses: { "200": okResponse("Template updated", { $ref: "#/components/schemas/Template" }) },
        },
        delete: {
          tags: ["Templates"],
          summary: "Delete a template",
          security: bearerAuth,
          parameters: [idParam("id", "Template UUID")],
          responses: { "200": okResponse("Template deleted", { type: "object" }) },
        },
      },

      // ===================== AUDIENCES & CONTACTS =====================
      "/api/audiences": {
        get: {
          tags: ["Audiences & Contacts"],
          summary: "List subscriber audiences",
          security: bearerAuth,
          responses: { "200": okResponse("Audience list", { type: "object" }) },
        },
        post: {
          tags: ["Audiences & Contacts"],
          summary: "Create a subscriber audience",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["name"],
              properties: { name: { type: "string" }, description: { type: "string" } },
            }),
          },
          responses: { "201": okResponse("Audience created", { $ref: "#/components/schemas/Audience" }) },
        },
      },
      "/api/audiences/{id}": {
        get: {
          tags: ["Audiences & Contacts"],
          summary: "Get audience details",
          security: bearerAuth,
          parameters: [idParam("id", "Audience UUID")],
          responses: { "200": okResponse("Audience", { $ref: "#/components/schemas/Audience" }) },
        },
        patch: {
          tags: ["Audiences & Contacts"],
          summary: "Rename or update an audience",
          security: bearerAuth,
          parameters: [idParam("id", "Audience UUID")],
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Audience" }) },
          responses: { "200": okResponse("Audience updated", { $ref: "#/components/schemas/Audience" }) },
        },
        delete: {
          tags: ["Audiences & Contacts"],
          summary: "Delete an audience and its contacts",
          security: bearerAuth,
          parameters: [idParam("id", "Audience UUID")],
          responses: { "200": okResponse("Audience deleted", { type: "object" }) },
        },
      },
      "/api/audiences/{id}/contacts": {
        get: {
          tags: ["Audiences & Contacts"],
          summary: "List contacts in an audience",
          security: bearerAuth,
          parameters: [idParam("id", "Audience UUID")],
          responses: { "200": okResponse("Contact list", { type: "object" }) },
        },
        post: {
          tags: ["Audiences & Contacts"],
          summary: "Add or upsert a contact into an audience",
          security: bearerAuth,
          parameters: [idParam("id", "Audience UUID")],
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Contact" }) },
          responses: { "201": okResponse("Contact saved", { $ref: "#/components/schemas/Contact" }) },
        },
      },
      "/api/audiences/{id}/contacts/import": {
        post: {
          tags: ["Audiences & Contacts"],
          summary: "Bulk import contacts from CSV or JSON array",
          security: bearerAuth,
          parameters: [idParam("id", "Audience UUID")],
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                csv: { type: "string", example: "email,first_name,last_name\nalice@example.com,Alice,Moyo" },
                contacts: { type: "array", items: { $ref: "#/components/schemas/Contact" } },
              },
            }),
          },
          responses: { "200": okResponse("Import summary", { type: "object" }) },
        },
      },
      "/api/audiences/{id}/contacts/{contactId}": {
        patch: {
          tags: ["Audiences & Contacts"],
          summary: "Update a contact's attributes or unsubscribed flag",
          security: bearerAuth,
          parameters: [idParam("id", "Audience UUID"), idParam("contactId", "Contact UUID")],
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Contact" }) },
          responses: { "200": okResponse("Contact updated", { $ref: "#/components/schemas/Contact" }) },
        },
        delete: {
          tags: ["Audiences & Contacts"],
          summary: "Remove a contact from an audience",
          security: bearerAuth,
          parameters: [idParam("id", "Audience UUID"), idParam("contactId", "Contact UUID")],
          responses: { "200": okResponse("Contact deleted", { type: "object" }) },
        },
      },

      // ===================== BROADCASTS =====================
      "/api/broadcasts": {
        get: {
          tags: ["Broadcasts"],
          summary: "List email broadcasts",
          security: bearerAuth,
          responses: { "200": okResponse("Broadcast list", { type: "object" }) },
        },
        post: {
          tags: ["Broadcasts"],
          summary: "Create a draft broadcast campaign",
          security: bearerAuth,
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Broadcast" }) },
          responses: { "201": okResponse("Broadcast created", { $ref: "#/components/schemas/Broadcast" }) },
        },
      },
      "/api/broadcasts/{id}": {
        get: {
          tags: ["Broadcasts"],
          summary: "Get broadcast details",
          security: bearerAuth,
          parameters: [idParam("id", "Broadcast UUID")],
          responses: { "200": okResponse("Broadcast", { $ref: "#/components/schemas/Broadcast" }) },
        },
        patch: {
          tags: ["Broadcasts"],
          summary: "Update a draft broadcast",
          security: bearerAuth,
          parameters: [idParam("id", "Broadcast UUID")],
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Broadcast" }) },
          responses: { "200": okResponse("Broadcast updated", { $ref: "#/components/schemas/Broadcast" }) },
        },
        delete: {
          tags: ["Broadcasts"],
          summary: "Delete a broadcast",
          security: bearerAuth,
          parameters: [idParam("id", "Broadcast UUID")],
          responses: { "200": okResponse("Broadcast deleted", { type: "object" }) },
        },
      },
      "/api/broadcasts/{id}/send": {
        post: {
          tags: ["Broadcasts"],
          summary: "Send a campaign / broadcast to all subscribed contacts in its audience",
          description: "Automatically personalizes `{{first_name}}` / `{{email}}`, skips suppressed addresses, and injects RFC 8058 one-click `List-Unsubscribe` headers.",
          security: bearerAuth,
          parameters: [idParam("id", "Campaign / Broadcast UUID")],
          responses: { "200": okResponse("Campaign dispatch summary", { type: "object" }) },
        },
      },
      "/api/broadcasts/{id}/test": {
        post: {
          tags: ["Broadcasts"],
          summary: "Send a preview test email for a campaign",
          description: "Renders personalization variables with sample values and sends a `[TEST]` email without modifying campaign status.",
          security: bearerAuth,
          parameters: [idParam("id", "Campaign / Broadcast UUID")],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["to"],
                  properties: {
                    to: { type: "string", format: "email" },
                    first_name: { type: "string" },
                    last_name: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": okResponse("Test email sent", { type: "object" }) },
        },
      },

      // ===================== SUPPRESSIONS & UNSUBSCRIBE =====================
      "/api/suppressions": {
        get: {
          tags: ["Suppressions & Unsubscribe"],
          summary: "List suppressed email addresses",
          security: bearerAuth,
          responses: { "200": okResponse("Suppression list", { type: "object" }) },
        },
        post: {
          tags: ["Suppressions & Unsubscribe"],
          summary: "Add an email address to the suppression list",
          security: bearerAuth,
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Suppression" }) },
          responses: { "201": okResponse("Suppression created", { $ref: "#/components/schemas/Suppression" }) },
        },
      },
      "/api/suppressions/{id}": {
        delete: {
          tags: ["Suppressions & Unsubscribe"],
          summary: "Remove an email address from the suppression list",
          security: bearerAuth,
          parameters: [idParam("id", "Suppression UUID")],
          responses: { "200": okResponse("Suppression deleted", { type: "object" }) },
        },
      },
      "/api/unsubscribe": {
        post: {
          tags: ["Suppressions & Unsubscribe"],
          summary: "RFC 8058 One-Click Unsubscribe endpoint",
          description: "Public endpoint invoked by mail clients (`List-Unsubscribe-Post: List-Unsubscribe=One-Click`) or the `/unsubscribe/[token]` page.",
          requestBody: {
            required: false,
            content: jsonContent({
              type: "object",
              properties: { token: { type: "string" } },
            }),
          },
          responses: { "200": okResponse("Contact unsubscribed and suppressed", { type: "object" }) },
        },
      },

      // ===================== WEBHOOKS =====================
      "/api/webhooks": {
        get: {
          tags: ["Webhooks"],
          summary: "List outbound webhook endpoints",
          security: bearerAuth,
          responses: { "200": okResponse("Webhook list", { type: "object" }) },
        },
        post: {
          tags: ["Webhooks"],
          summary: "Create an HMAC-SHA256 signed outbound webhook",
          security: bearerAuth,
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Webhook" }) },
          responses: { "201": okResponse("Webhook created with signing_secret", { $ref: "#/components/schemas/Webhook" }) },
        },
      },
      "/api/webhooks/{id}": {
        get: {
          tags: ["Webhooks"],
          summary: "Get webhook endpoint details",
          security: bearerAuth,
          parameters: [idParam("id", "Webhook UUID")],
          responses: { "200": okResponse("Webhook", { $ref: "#/components/schemas/Webhook" }) },
        },
        patch: {
          tags: ["Webhooks"],
          summary: "Update webhook URL, subscribed events, or enabled flag",
          security: bearerAuth,
          parameters: [idParam("id", "Webhook UUID")],
          requestBody: { required: true, content: jsonContent({ $ref: "#/components/schemas/Webhook" }) },
          responses: { "200": okResponse("Webhook updated", { $ref: "#/components/schemas/Webhook" }) },
        },
        delete: {
          tags: ["Webhooks"],
          summary: "Delete a webhook endpoint",
          security: bearerAuth,
          parameters: [idParam("id", "Webhook UUID")],
          responses: { "200": okResponse("Webhook deleted", { type: "object" }) },
        },
      },
      "/api/webhooks/{id}/test": {
        post: {
          tags: ["Webhooks"],
          summary: "Dispatch a signed test event to a webhook endpoint",
          security: bearerAuth,
          parameters: [idParam("id", "Webhook UUID")],
          responses: { "200": okResponse("Test delivery attempt result", { type: "object" }) },
        },
      },
      "/api/webhooks/{id}/deliveries": {
        get: {
          tags: ["Webhooks"],
          summary: "Inspect recent delivery attempts and HTTP status codes for a webhook",
          security: bearerAuth,
          parameters: [idParam("id", "Webhook UUID")],
          responses: { "200": okResponse("Delivery attempt history", { type: "object" }) },
        },
      },
      "/api/webhooks/ses": {
        post: {
          tags: ["Webhooks"],
          summary: "AWS SES → SNS delivery/bounce/complaint/open/click receiver",
          description: "Handles SNS `SubscriptionConfirmation` automatically and processes SES event notifications, updating email statuses, suppression lists, and outbound user webhooks.",
          responses: { "200": okResponse("SNS event processed", { type: "object" }) },
        },
      },
      "/api/webhooks/brevo": {
        post: {
          tags: ["Webhooks"],
          summary: "Brevo transactional event webhook receiver",
          responses: { "200": okResponse("Brevo event processed", { type: "object" }) },
        },
      },
      "/api/webhooks/inbound": {
        post: {
          tags: ["Webhooks"],
          summary: "Inbound email webhook (AWS SES → SNS & Cloudflare Email Workers)",
          description: "Parses raw RFC 5322 MIME emails, routes to matching dedicated or catch-all domain inboxes, and executes loop-safe forwarding and auto-replies.",
          responses: { "200": okResponse("Inbound email processed", { type: "object" }) },
        },
      },
      "/api/webhooks/stripe": {
        post: {
          tags: ["Webhooks"],
          summary: "Stripe SaaS subscription billing webhook receiver",
          description: "Verifies `stripe-signature` HMAC and syncs workspace plan tiers (`free`, `pro`, `scale`).",
          responses: { "200": okResponse("Stripe event processed", { type: "object" }) },
        },
      },
      "/api/webhooks/payment": {
        post: {
          tags: ["Webhooks"],
          summary: "Domain reseller payment confirmation & idempotent provisioning webhook",
          description: "Verifies `stripe-signature` in live mode (or authenticated user ownership in Mock/OTE sandbox mode), locks the order row, provisions domains with Name.com, and flags failed items for refund. Primary live billing uses `/api/webhooks/pesepay`.",
          responses: {
            "200": okResponse("Order provisioned", { type: "object" }),
            "403": errRef("Live mode requires verified Stripe signature"),
          },
        },
      },

      // ===================== API KEYS & TEAM =====================
      "/api/api-keys": {
        get: {
          tags: ["API Keys & Team"],
          summary: "List workspace API keys (masked prefixes)",
          security: bearerAuth,
          responses: { "200": okResponse("API keys", { type: "object" }) },
        },
        post: {
          tags: ["API Keys & Team"],
          summary: "Create a new API key (`bm_...`)",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["name"],
              properties: {
                name: { type: "string", example: "Production Server" },
                permission: { type: "string", enum: ["full_access", "sending_access"], default: "full_access" },
                domain_id: { type: "string", format: "uuid", nullable: true },
              },
            }),
          },
          responses: { "201": okResponse("Plaintext API key returned once", { type: "object" }) },
        },
      },
      "/api/api-keys/{id}": {
        put: {
          tags: ["API Keys & Team"],
          summary: "Update an API key's name or active status",
          security: bearerAuth,
          parameters: [idParam("id", "API Key UUID")],
          responses: { "200": okResponse("API key updated", { type: "object" }) },
        },
        delete: {
          tags: ["API Keys & Team"],
          summary: "Revoke and delete an API key",
          security: bearerAuth,
          parameters: [idParam("id", "API Key UUID")],
          responses: { "200": okResponse("API key revoked", { type: "object" }) },
        },
      },
      "/api/team": {
        get: {
          tags: ["API Keys & Team"],
          summary: "List workspace team members and invites",
          security: bearerAuth,
          responses: { "200": okResponse("Team members", { type: "object" }) },
        },
        post: {
          tags: ["API Keys & Team"],
          summary: "Invite a team member to the workspace",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["email", "role"],
              properties: {
                email: { type: "string", format: "email" },
                role: { type: "string", enum: ["admin", "developer", "viewer"] },
              },
            }),
          },
          responses: { "201": okResponse("Team invite created", { type: "object" }) },
        },
      },
      "/api/team/{id}": {
        delete: {
          tags: ["API Keys & Team"],
          summary: "Remove a team member or revoke an invitation",
          security: bearerAuth,
          parameters: [idParam("id", "Team member UUID")],
          responses: { "200": okResponse("Team member removed", { type: "object" }) },
        },
      },

      // ===================== AUTHENTICATION =====================
      "/api/auth/register": {
        post: {
          tags: ["Authentication"],
          summary: "Register a new workspace account",
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["email", "password", "name"],
              properties: {
                name: { type: "string", example: "Nyasha Moyo" },
                email: { type: "string", format: "email" },
                password: { type: "string", format: "password", minLength: 8 },
              },
            }),
          },
          responses: { "201": okResponse("Account created with JWT token", { type: "object" }) },
        },
      },
      "/api/auth/login": {
        post: {
          tags: ["Authentication"],
          summary: "Sign in and obtain a workspace JWT",
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["email", "password"],
              properties: {
                email: { type: "string", format: "email" },
                password: { type: "string", format: "password" },
              },
            }),
          },
          responses: {
            "200": okResponse("Authenticated session token and user profile", { type: "object" }),
            "401": errRef("Invalid email or password"),
          },
        },
      },
      "/api/t/o/{id}": {
        get: {
          tags: ["Emails"],
          summary: "Signed 1x1 open-tracking pixel for outbound emails",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "t", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "1x1 transparent GIF" },
          },
        },
      },
      "/api/t/c/{id}": {
        get: {
          tags: ["Emails"],
          summary: "Signed click-tracking redirect for outbound emails",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "u", in: "query", required: true, schema: { type: "string" } },
            { name: "t", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: {
            "302": { description: "Redirects to original destination URL" },
          },
        },
      },
      "/api/team/accept": {
        post: {
          tags: ["Team & Billing"],
          summary: "Accept a signed workspace team invitation link",
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["id", "token"],
              properties: {
                id: { type: "string" },
                token: { type: "string" },
              },
            }),
          },
          responses: {
            "200": okResponse("Invitation activated", { type: "object" }),
          },
        },
      },
      "/api/payments/pesepay/initiate": {
        get: {
          tags: ["Team & Billing"],
          summary: "Check whether Pesepay Embedded & Seamless checkout is configured",
          responses: {
            "200": okResponse("Pesepay availability status", { type: "object" }),
          },
        },
        post: {
          tags: ["Team & Billing"],
          summary: "Initiate a Pesepay Embedded Checkout or Seamless Mobile Money payment for a plan upgrade or domain order",
          security: bearerAuth,
          responses: {
            "200": okResponse("Pesepay referenceNumber and checkout payload", { type: "object" }),
          },
        },
      },
      "/api/payments/pesepay/status": {
        get: {
          tags: ["Team & Billing"],
          summary: "Poll Pesepay payment status and reconcile fulfillment server-to-server",
          security: bearerAuth,
          parameters: [
            { name: "referenceNumber", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": okResponse("Verified transaction status", { type: "object" }),
          },
        },
      },
      "/api/webhooks/pesepay": {
        post: {
          tags: ["Webhooks"],
          summary: "Pesepay resultUrl callback webhook (verifies authorization header and confirms status server-to-server)",
          responses: {
            "200": okResponse("Callback reconciled", { type: "object" }),
          },
        },
      },
      "/api/auth/providers": {
        get: {
          tags: ["Authentication"],
          summary: "List enabled social OAuth providers (GitHub, Google)",
          responses: {
            "200": okResponse("Enabled OAuth provider flags", { type: "object" }),
          },
        },
      },
      "/api/auth/oauth/{provider}": {
        get: {
          tags: ["Authentication"],
          summary: "Initiate GitHub or Google OAuth 2.0 sign-in redirect",
          parameters: [
            { name: "provider", in: "path", required: true, schema: { type: "string", enum: ["github", "google"] } },
          ],
          responses: {
            "302": { description: "Redirects to the OAuth provider consent screen" },
          },
        },
      },
      "/api/auth/oauth/{provider}/callback": {
        get: {
          tags: ["Authentication"],
          summary: "Handle GitHub or Google OAuth 2.0 callback and issue session token",
          parameters: [
            { name: "provider", in: "path", required: true, schema: { type: "string", enum: ["github", "google"] } },
            { name: "code", in: "query", required: true, schema: { type: "string" } },
            { name: "state", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: {
            "302": { description: "Redirects to /login with signed session token or error" },
          },
        },
      },
      "/api/auth/me": {
        get: {
          tags: ["Authentication"],
          summary: "Get the currently authenticated user profile",
          security: bearerAuth,
          responses: { "200": okResponse("Current user", { type: "object" }) },
        },
      },
      "/api/auth/profile": {
        patch: {
          tags: ["Authentication"],
          summary: "Update display name or account password",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              properties: {
                name: { type: "string" },
                currentPassword: { type: "string" },
                newPassword: { type: "string" },
              },
            }),
          },
          responses: { "200": okResponse("Profile updated", { type: "object" }) },
        },
      },
      "/api/auth/verify-email": {
        post: {
          tags: ["Authentication"],
          summary: "Verify account email address with verification token",
          requestBody: {
            required: true,
            content: jsonContent({ type: "object", required: ["token"], properties: { token: { type: "string" } } }),
          },
          responses: { "200": okResponse("Email verified", { type: "object" }) },
        },
      },
      "/api/auth/resend-verification": {
        post: {
          tags: ["Authentication"],
          summary: "Resend account verification email",
          security: bearerAuth,
          responses: { "200": okResponse("Verification email dispatched", { type: "object" }) },
        },
      },
      "/api/auth/forgot-password": {
        post: {
          tags: ["Authentication"],
          summary: "Request a password reset email",
          requestBody: {
            required: true,
            content: jsonContent({ type: "object", required: ["email"], properties: { email: { type: "string", format: "email" } } }),
          },
          responses: { "200": okResponse("Password reset email queued if account exists", { type: "object" }) },
        },
      },
      "/api/auth/reset-password": {
        post: {
          tags: ["Authentication"],
          summary: "Complete password reset using emailed token",
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["token", "password"],
              properties: {
                token: { type: "string" },
                password: { type: "string", minLength: 8 },
              },
            }),
          },
          responses: { "200": okResponse("Password updated", { type: "object" }) },
        },
      },

      // ===================== BILLING =====================
      "/api/billing": {
        get: {
          tags: ["Billing"],
          summary: "Get current SaaS plan, monthly/daily quotas, and live usage",
          security: bearerAuth,
          responses: { "200": okResponse("Plan limits and usage metrics", { type: "object" }) },
        },
      },
      "/api/billing/checkout": {
        post: {
          tags: ["Billing"],
          summary: "Create a Stripe Checkout session to upgrade plan (`pro` or `scale`)",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["plan"],
              properties: { plan: { type: "string", enum: ["pro", "scale"] } },
            }),
          },
          responses: { "200": okResponse("Stripe Checkout redirect URL", { type: "object" }) },
        },
      },
      "/api/billing/portal": {
        post: {
          tags: ["Billing"],
          summary: "Create a Stripe Customer Portal session for managing subscription & invoices",
          security: bearerAuth,
          responses: { "200": okResponse("Stripe Customer Portal URL", { type: "object" }) },
        },
      },

      // ===================== ANALYTICS & LOGS =====================
      "/api/logs": {
        get: {
          tags: ["Analytics & Logs"],
          summary: "Inspect HTTP API request/response logs",
          security: bearerAuth,
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
            { name: "method", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": okResponse("API log records", { type: "object" }) },
        },
      },
      "/api/metrics": {
        get: {
          tags: ["Analytics & Logs"],
          summary: "Get deliverability time-series and per-domain health metrics",
          security: bearerAuth,
          parameters: [{ name: "days", in: "query", schema: { type: "integer", default: 30 } }],
          responses: { "200": okResponse("Deliverability metrics", { type: "object" }) },
        },
      },
      "/api/stats": {
        get: {
          tags: ["Analytics & Logs"],
          summary: "Get workspace overview KPI statistics",
          security: bearerAuth,
          responses: { "200": okResponse("Workspace summary counters", { type: "object" }) },
        },
      },

      // ===================== TOOLS & SYSTEM =====================
      "/api/tools/email-dns-checker": {
        post: {
          tags: ["Tools & System"],
          summary: "Public Email DNS Health Checker (SPF, DKIM, DMARC, MX)",
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["domain"],
              properties: { domain: { type: "string", example: "baobabstack.co.zw" } },
            }),
          },
          responses: { "200": okResponse("DNS deliverability audit report", { type: "object" }) },
        },
      },
      "/api/tools/email-html-checker": {
        post: {
          tags: ["Tools & System"],
          summary: "Public HTML Email Compatibility & Gmail 102 KB Clip Checker",
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["html"],
              properties: { html: { type: "string", example: "<table><tr><td>Hello</td></tr></table>" } },
            }),
          },
          responses: { "200": okResponse("HTML compatibility and clip report", { type: "object" }) },
        },
      },
      "/api/health": {
        get: {
          tags: ["Tools & System"],
          summary: "Health check (database connectivity & service status)",
          responses: { "200": okResponse("Healthy", { type: "object" }) },
        },
      },
      "/api/provider": {
        get: {
          tags: ["Tools & System"],
          summary: "Inspect active email transport provider (`ses` or `brevo`)",
          responses: { "200": okResponse("Active mail transport provider info", { type: "object" }) },
        },
      },
      "/api/setup": {
        post: {
          tags: ["Tools & System"],
          summary: "Initialize default admin account (requires CRON_SECRET or admin auth)",
          security: cronAuth,
          responses: {
            "200": okResponse("Setup status", { type: "object" }),
            "403": errRef("Forbidden"),
          },
        },
      },
      "/api/cron/process-scheduled": {
        get: {
          tags: ["Tools & System"],
          summary: "Cron worker: dispatch due scheduled emails (Vercel Cron)",
          security: cronAuth,
          responses: { "200": okResponse("Scheduled emails processed", { type: "object" }) },
        },
        post: {
          tags: ["Tools & System"],
          summary: "Trigger scheduled email worker manually",
          security: cronAuth,
          responses: { "200": okResponse("Scheduled emails processed", { type: "object" }) },
        },
      },
      "/api/cron/verify-domains": {
        get: {
          tags: ["Tools & System"],
          summary: "Cron worker: re-check pending domains against Amazon SES",
          security: cronAuth,
          responses: { "200": okResponse("Pending domains checked", { type: "object" }) },
        },
      },
      "/api/cron/report-stats": {
        post: {
          tags: ["Tools & System"],
          summary: "Cron worker: generate daily platform usage report",
          security: cronAuth,
          responses: { "200": okResponse("Stats reported", { type: "object" }) },
        },
      },
      "/api/openapi.json": {
        get: {
          tags: ["Tools & System"],
          summary: "Download OpenAPI 3.0.3 JSON specification",
          responses: {
            "200": okResponse("OpenAPI 3.0.3 JSON document", { type: "object" }),
          },
        },
      },
      "/api/mcp": {
        get: {
          tags: ["Tools & System"],
          summary: "MCP Server discovery metadata (Streamable HTTP)",
          responses: {
            "200": okResponse("MCP server capabilities, endpoint, auth, and tool list", {
              type: "object",
            }),
          },
        },
        post: {
          tags: ["Tools & System"],
          summary: "Model Context Protocol (MCP) Streamable HTTP JSON-RPC 2.0 endpoint",
          security: bearerAuth,
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["jsonrpc", "method"],
              properties: {
                jsonrpc: { type: "string", enum: ["2.0"] },
                id: { oneOf: [{ type: "string" }, { type: "number" }] },
                method: {
                  type: "string",
                  example: "tools/list",
                },
                params: { type: "object" },
              },
            }),
          },
          responses: {
            "200": okResponse("JSON-RPC 2.0 MCP response", { type: "object" }),
            "202": { description: "JSON-RPC notification accepted" },
          },
        },
      },
      "/api/plans": {
        get: {
          tags: ["Billing"],
          summary: "Get live platform plans, pricing, and limits from PostgreSQL",
          responses: {
            "200": okResponse("Live platform plans", { type: "object" }),
          },
        },
      },
      "/api/domains/tlds": {
        get: {
          tags: ["Domain Reseller"],
          summary: "List active domain TLDs and live retail prices from PostgreSQL",
          responses: {
            "200": okResponse("Active TLD catalogue", { type: "object" }),
          },
        },
      },
      "/api/events": {
        get: {
          tags: ["Automations"],
          summary: "List recent behavioral contact events",
          responses: { "200": okResponse("Contact events list", { type: "object" }) },
        },
        post: {
          tags: ["Automations"],
          summary: "Track a contact event and trigger matching active automations",
          requestBody: {
            required: true,
            content: jsonContent({
              type: "object",
              required: ["email", "event_name"],
              properties: {
                email: { type: "string", format: "email" },
                event_name: { type: "string", example: "user.signed_up" },
                properties: { type: "object" },
                attributes: { type: "object" },
                audience_id: { type: "string", format: "uuid" },
              },
            }),
          },
          responses: { "201": okResponse("Event recorded and enrolled", { type: "object" }) },
        },
      },
      "/api/automations": {
        get: {
          tags: ["Automations"],
          summary: "List automations and their ordered steps",
          responses: { "200": okResponse("Automations list", { type: "object" }) },
        },
        post: {
          tags: ["Automations"],
          summary: "Create an event-triggered email automation with ordered steps",
          responses: { "201": okResponse("Automation created", { type: "object" }) },
        },
      },
      "/api/automations/{id}": {
        get: {
          tags: ["Automations"],
          summary: "Get an automation, its steps, and recent enrollments",
          responses: { "200": okResponse("Automation details", { type: "object" }) },
        },
        patch: {
          tags: ["Automations"],
          summary: "Update automation settings, status, or step pipeline",
          responses: { "200": okResponse("Automation updated", { type: "object" }) },
        },
        delete: {
          tags: ["Automations"],
          summary: "Delete an automation and its enrollments",
          responses: { "200": okResponse("Automation deleted", { type: "object" }) },
        },
      },
      "/api/automations/{id}/trigger": {
        post: {
          tags: ["Automations"],
          summary: "Manually enroll and trigger an automation for a test email",
          responses: { "200": okResponse("Automation triggered", { type: "object" }) },
        },
      },
      "/api/segments": {
        get: {
          tags: ["Audiences"],
          summary: "List dynamic contact segments with live matched counts",
          responses: { "200": okResponse("Segments list", { type: "object" }) },
        },
        post: {
          tags: ["Audiences"],
          summary: "Create a dynamic rule-based contact segment",
          responses: { "201": okResponse("Segment created", { type: "object" }) },
        },
      },
      "/api/segments/{id}": {
        get: {
          tags: ["Audiences"],
          summary: "Get a segment and preview up to 100 matching contacts",
          responses: { "200": okResponse("Segment details", { type: "object" }) },
        },
        patch: {
          tags: ["Audiences"],
          summary: "Update a segment's rules or match type",
          responses: { "200": okResponse("Segment updated", { type: "object" }) },
        },
        delete: {
          tags: ["Audiences"],
          summary: "Delete a segment",
          responses: { "200": okResponse("Segment deleted", { type: "object" }) },
        },
      },
      "/api/broadcasts/{id}/ab-winner": {
        post: {
          tags: ["Broadcasts"],
          summary: "Pick the winning A/B test variant and send to remaining holdout recipients",
          responses: { "200": okResponse("A/B test completed", { type: "object" }) },
        },
      },
      "/api/analytics/lifecycle": {
        get: {
          tags: ["Automations"],
          summary: "Get per-automation conversion funnels and contact engagement tier rollups",
          responses: { "200": okResponse("Lifecycle analytics", { type: "object" }) },
        },
      },
      "/api/inboxes/rules": {
        get: {
          tags: ["Inboxes"],
          summary: "List smart inbound routing rules ordered by priority",
          responses: { "200": okResponse("Routing rules list", { type: "object" }) },
        },
        post: {
          tags: ["Inboxes"],
          summary: "Create a smart inbound routing rule (label, folder, assign, forward, or webhook)",
          responses: { "201": okResponse("Routing rule created", { type: "object" }) },
        },
      },
      "/api/inboxes/rules/{id}": {
        patch: {
          tags: ["Inboxes"],
          summary: "Update or toggle a smart inbound routing rule",
          responses: { "200": okResponse("Routing rule updated", { type: "object" }) },
        },
        delete: {
          tags: ["Inboxes"],
          summary: "Delete a smart inbound routing rule",
          responses: { "200": okResponse("Routing rule deleted", { type: "object" }) },
        },
      },
      "/api/inboxes/messages/{id}/notes": {
        get: {
          tags: ["Inboxes"],
          summary: "List internal team notes on an inbound message",
          responses: { "200": okResponse("Team notes list", { type: "object" }) },
        },
        post: {
          tags: ["Inboxes"],
          summary: "Add an internal team note to a shared inbox message",
          responses: { "201": okResponse("Team note added", { type: "object" }) },
        },
      },
    },
  };
}
