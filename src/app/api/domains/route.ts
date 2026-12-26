import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { addDomain, getUserDomains } from "@/lib/domains";
import { ensureDefaultInboxForDomain } from "@/lib/inboxes";
import { assertCanAddDomain, QuotaExceededError } from "@/lib/plans";
import { isBlockedAdultTld } from "@/lib/registrar";

const addDomainSchema = z.object({
  domain: z.string().min(1, "Domain is required"),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(
        NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 })
      );
    }

    const domains = await getUserDomains(auth.userId);

    return cors(
      NextResponse.json({
        success: true,
        data: { domains },
      })
    );
  } catch (error) {
    console.error("API Error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(
        NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 })
      );
    }

    if (
      auth.apiKey &&
      auth.apiKey.permission_level === "sending_access" &&
      !auth.apiKey.permissions.includes("full_access")
    ) {
      return cors(
        NextResponse.json(
          { error: "This API key is restricted to sending emails only" },
          { status: 403 }
        )
      );
    }

    const body = await request.json();
    const validatedData = addDomainSchema.parse(body);
    const { domain } = validatedData;

    if (isBlockedAdultTld(domain)) {
      return cors(
        NextResponse.json(
          { error: "Adult-content domains are not permitted on Baobab Mail." },
          { status: 400 }
        )
      );
    }

    try {
      await assertCanAddDomain(auth.userId, domain);
    } catch (qErr) {
      if (qErr instanceof QuotaExceededError) {
        return cors(NextResponse.json({ error: qErr.message }, { status: 403 }));
      }
      throw qErr;
    }

    const result = await addDomain(auth.userId, domain);

    if (result?.domain?.id && result?.domain?.domain) {
      await ensureDefaultInboxForDomain(auth.userId, result.domain.id, result.domain.domain);
    }

    return cors(
      NextResponse.json({
        success: true,
        data: result,
        message: "Domain added successfully with an automatic inbox. Please verify DNS records.",
      })
    );
  } catch (error: unknown) {
    const errorObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errorObj.issues || errorObj.errors) || errorObj.message?.includes("validation") || errorObj.message?.includes("parse")) {
      return cors(
        NextResponse.json(
          {
            error: "Invalid request data",
            details: (errorObj.issues || errorObj.errors) || errorObj.message,
          },
          { status: 400 }
        )
      );
    }

    console.error("API Error:", error);
    return cors(
      NextResponse.json(
        { error: errorObj.message || "Internal server error" },
        { status: 500 }
      )
    );
  }
}
