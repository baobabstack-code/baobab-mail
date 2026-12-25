import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { getEmailProvider } from "@/lib/email-provider";
import { assertDomainProvider } from "@/lib/domains";
import type { Domain } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * Generate or retrieve SMTP credentials for a verified domain
 * POST /api/domains/:id/smtp
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const auth = await resolveRequestAuth(req);
    if (!auth) {
      return cors(
        NextResponse.json(
          { error: "Missing or invalid authorization header" },
          { status: 401 }
        )
      );
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const domainResult = await query(
      "SELECT * FROM domains WHERE id = $1 AND user_id = $2",
      [id, auth.userId]
    );

    if (domainResult.rows.length === 0) {
      return cors(
        NextResponse.json({ error: "Domain not found" }, { status: 404 })
      );
    }

    const domain = domainResult.rows[0];

    if (domain.status !== "verified") {
      return cors(
        NextResponse.json(
          { error: "Domain must be verified before creating SMTP credentials" },
          { status: 400 }
        )
      );
    }

    const provider = getEmailProvider();
    try {
      assertDomainProvider(domain as Domain);
    } catch (e) {
      return cors(
        NextResponse.json({ error: (e as Error).message }, { status: 409 })
      );
    }

    // Account-wide SMTP login: return it without storing per domain
    if (provider.smtpMode === "shared") {
      const shared = provider.getSharedSmtpCredentials?.() ?? null;
      if (!shared) {
        return cors(
          NextResponse.json(
            { error: "SMTP relay is not configured for this workspace." },
            { status: 400 }
          )
        );
      }
      return cors(NextResponse.json({ success: true, credentials: shared }));
    }

    // Return existing per-domain SMTP credentials idempotently if already saved
    if (domain.smtp_credentials) {
      return cors(
        NextResponse.json({
          success: true,
          credentials: domain.smtp_credentials,
        })
      );
    }

    // Create or derive SMTP credentials
    const smtpCreds = await provider.createSmtpCredentials!(domain.domain);

    // Only persist per-domain credentials; shared/derived credentials are computed dynamically
    if (!smtpCreds.shared) {
      await query("UPDATE domains SET smtp_credentials = $1 WHERE id = $2", [
        JSON.stringify(smtpCreds),
        id,
      ]);
    }

    return cors(
      NextResponse.json({
        success: true,
        credentials: smtpCreds,
      })
    );
  } catch (error) {
    console.error("Error creating SMTP credentials:", error);
    return cors(
      NextResponse.json(
        {
          error: "Failed to load SMTP credentials",
          details: error instanceof Error ? error.message : String(error),
        },
        { status: 500 }
      )
    );
  }
}

/**
 * Delete per-domain SMTP credentials for a domain
 * DELETE /api/domains/:id/smtp
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const auth = await resolveRequestAuth(req);
    if (!auth) {
      return cors(
        NextResponse.json(
          { error: "Missing or invalid authorization header" },
          { status: 401 }
        )
      );
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const domainResult = await query(
      "SELECT * FROM domains WHERE id = $1 AND user_id = $2",
      [id, auth.userId]
    );

    if (domainResult.rows.length === 0) {
      return cors(
        NextResponse.json({ error: "Domain not found" }, { status: 404 })
      );
    }

    const domain = domainResult.rows[0];
    const provider = getEmailProvider();

    if (provider.smtpMode === "shared" || !domain.smtp_credentials) {
      return cors(
        NextResponse.json(
          {
            error: "Shared workspace SMTP credentials cannot be revoked per domain.",
          },
          { status: 400 }
        )
      );
    }

    await provider.deleteSmtpCredentials?.(domain.domain);

    await query("UPDATE domains SET smtp_credentials = NULL WHERE id = $1", [
      id,
    ]);

    return cors(
      NextResponse.json({
        success: true,
        message: "SMTP credentials deleted successfully",
      })
    );
  } catch (error) {
    console.error("Error deleting SMTP credentials:", error);
    return cors(
      NextResponse.json(
        {
          error: "Failed to delete SMTP credentials",
          details: error instanceof Error ? error.message : String(error),
        },
        { status: 500 }
      )
    );
  }
}
