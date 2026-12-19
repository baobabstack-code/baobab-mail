import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { cors } from "@/lib/middleware";
import { getPlatformSettings, requireAdminActor } from "@/lib/admin-portal";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request, "users:read");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  try {
    const dbStart = Date.now();
    await query("SELECT 1");
    const dbLatencyMs = Date.now() - dbStart;

    const [settings, unverifiedDomainsRes, failedEmailsRes, apiErrorsRes] = await Promise.all([
      getPlatformSettings(),
      query(
        `SELECT d.id, d.domain, d.status, d.created_at, d.user_id,
                u.email AS user_email, u.plan AS user_plan
           FROM domains d
           LEFT JOIN users u ON u.id = d.user_id
          WHERE COALESCE(d.status, 'pending') <> 'verified'
          ORDER BY d.created_at DESC
          LIMIT 50`
      ),
      query(
        `SELECT el.id, el.from_email, el.to_emails, el.subject, el.status,
                el.error_message, el.created_at, d.domain AS domain_name,
                u.id AS user_id, u.email AS user_email
           FROM email_logs el
           LEFT JOIN domains d ON d.id = el.domain_id
           LEFT JOIN users u ON u.id = d.user_id
          WHERE el.status IN ('failed', 'bounced', 'complained')
          ORDER BY el.created_at DESC
          LIMIT 40`
      ),
      query(
        `SELECT l.id, l.user_id, u.email AS user_email, l.method, l.endpoint,
                l.status_code, l.duration_ms, l.request_body, l.response_body, l.created_at
           FROM api_request_logs l
           LEFT JOIN users u ON u.id = l.user_id
          WHERE l.status_code >= 400 OR l.endpoint = '/api/webhooks/inbound'
          ORDER BY l.created_at DESC
          LIMIT 40`
      ),
    ]);

    const emailProvider = (process.env.EMAIL_PROVIDER || "ses").toLowerCase();
    const healthChecks = [
      {
        id: "database",
        label: "PostgreSQL Database",
        status: dbLatencyMs < 1500 ? "ok" : "warn",
        detail: `Connected (${dbLatencyMs} ms)`,
      },
      {
        id: "email_provider",
        label: `Email Transport (${emailProvider.toUpperCase()})`,
        status:
          emailProvider === "ses"
            ? process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
              ? "ok"
              : "error"
            : process.env.BREVO_API_KEY
              ? "ok"
              : "error",
        detail:
          emailProvider === "ses"
            ? process.env.AWS_ACCESS_KEY_ID
              ? `Region ${process.env.AWS_REGION || "us-east-1"} · SNS ${process.env.AWS_SNS_INBOUND_TOPIC_ARN ? "Inbound+Events" : "Events only"}`
              : "Missing AWS credentials"
            : process.env.BREVO_API_KEY
              ? "Brevo API key configured"
              : "Missing BREVO_API_KEY",
      },
      {
        id: "registrar",
        label: "Domain Registrar",
        status:
          process.env.NAMECOM_USERNAME && process.env.NAMECOM_API_TOKEN
            ? "ok"
            : process.env.DOMAINNAMEAPI_USERNAME
              ? "warn"
              : "warn",
        detail:
          process.env.NAMECOM_USERNAME && process.env.NAMECOM_API_TOKEN
            ? "Name.com Core API v1 (Live)"
            : process.env.DOMAINNAMEAPI_USERNAME
              ? "DomainNameAPI fallback"
              : "Mock / No live registrar credentials",
      },
      {
        id: "payments",
        label: "Payments (Pesepay / Stripe)",
        status:
          process.env.PESEPAY_INTEGRATION_KEY && process.env.PESEPAY_ENCRYPTION_KEY
            ? "ok"
            : process.env.STRIPE_SECRET_KEY
              ? "ok"
              : "warn",
        detail: [
          process.env.PESEPAY_INTEGRATION_KEY ? "Pesepay live" : null,
          process.env.STRIPE_SECRET_KEY ? "Stripe live" : null,
        ]
          .filter(Boolean)
          .join(" · ") || "No live payment gateway keys",
      },
      {
        id: "oauth",
        label: "Social Login (OAuth)",
        status:
          process.env.GITHUB_CLIENT_ID || process.env.GOOGLE_CLIENT_ID ? "ok" : "warn",
        detail: [
          process.env.GITHUB_CLIENT_ID ? "GitHub" : null,
          process.env.GOOGLE_CLIENT_ID ? "Google" : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Email/Password only",
      },
      {
        id: "cron",
        label: "Scheduled Cron Auth",
        status: process.env.CRON_SECRET ? "ok" : "warn",
        detail: process.env.CRON_SECRET ? "CRON_SECRET configured" : "CRON_SECRET missing",
      },
    ];

    return cors(
      NextResponse.json({
        success: true,
        data: {
          health: {
            dbLatencyMs,
            maintenanceMode: settings.maintenance_mode,
            signupsEnabled: settings.signups_enabled,
            checks: healthChecks,
          },
          unverifiedDomains: unverifiedDomainsRes.rows,
          failedEmails: failedEmailsRes.rows,
          apiErrors: apiErrorsRes.rows,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/admin/troubleshoot error:", error);
    return cors(NextResponse.json({ error: "Failed to load troubleshooting diagnostics" }, { status: 500 }));
  }
}
