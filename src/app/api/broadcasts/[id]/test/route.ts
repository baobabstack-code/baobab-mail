import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { getEmailProvider } from "@/lib/email-provider";
import { parseAddress } from "@/lib/email-provider/brevo";
import { renderTemplateString } from "@/lib/template-engine";
import { enforceRateLimit } from "@/lib/rate-limit";

const testSendSchema = z.object({
  to: z.string().email("Please enter a valid test recipient email"),
  first_name: z.string().max(100).optional().default("Alex"),
  last_name: z.string().max(100).optional().default("Taylor"),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/** POST /api/broadcasts/:id/test — Send a preview test email for a campaign without altering its status. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  const limited = enforceRateLimit(request, {
    bucket: "campaign:test",
    limit: 15,
    windowMs: 10 * 60_000,
  });
  if (limited) {
    return cors(limited);
  }

  const { id } = await params;

  try {
    const body = testSendSchema.parse(await request.json());

    const bRes = await query("SELECT * FROM broadcasts WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (bRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Campaign not found" }, { status: 404 }));
    }
    const campaign = bRes.rows[0];
    if (!campaign.from_email || !campaign.subject || (!campaign.html_content && !campaign.text_content)) {
      return cors(
        NextResponse.json(
          { error: "Save a From address, subject, and email body before sending a test." },
          { status: 400 }
        )
      );
    }

    const fromDomain = parseAddress(campaign.from_email).email.split("@")[1]?.toLowerCase();
    const domRes = await query(
      "SELECT * FROM domains WHERE user_id = $1 AND LOWER(domain) = $2 AND status = 'verified' LIMIT 1",
      [auth.userId, fromDomain]
    );
    if (domRes.rows.length === 0) {
      return cors(
        NextResponse.json(
          { error: `Sending domain "${fromDomain}" must be verified before sending a test.` },
          { status: 400 }
        )
      );
    }

    const vars = {
      email: body.to,
      first_name: body.first_name,
      last_name: body.last_name,
      FIRST_NAME: body.first_name,
      LAST_NAME: body.last_name,
      unsubscribe_url: "#unsubscribe-preview",
    };

    const renderedSubject = `[TEST] ${renderTemplateString(campaign.subject, vars)}`;
    const renderedHtml = campaign.html_content
      ? renderTemplateString(campaign.html_content, vars, { escape: true })
      : undefined;
    const renderedText = campaign.text_content
      ? renderTemplateString(campaign.text_content, vars)
      : undefined;

    const provider = getEmailProvider();
    const messageId = await provider.sendEmail({
      from: campaign.from_email,
      to: [body.to],
      replyTo: campaign.reply_to ? [campaign.reply_to] : undefined,
      subject: renderedSubject,
      html: renderedHtml,
      text: renderedText,
    });

    return cors(NextResponse.json({ success: true, to: body.to, messageId }));
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json({ error: error.issues[0]?.message || "Invalid test email request" }, { status: 400 })
      );
    }
    console.error("POST /api/broadcasts/[id]/test error:", error);
    return cors(NextResponse.json({ error: "Failed to send test email" }, { status: 500 }));
  }
}
