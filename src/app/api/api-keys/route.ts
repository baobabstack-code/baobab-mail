import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { generateApiKey, getUserApiKeys } from "@/lib/api-keys";
import { getDomainById } from "@/lib/domains";

const createApiKeySchema = z.object({
  domainId: z.string().uuid("Invalid domain ID").nullable().optional(),
  domain_id: z.string().uuid("Invalid domain ID").nullable().optional(),
  keyName: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  permissions: z.array(z.string()).optional().default(["send"]),
  permissionLevel: z.enum(["full_access", "sending_access"]).optional(),
  permission: z.enum(["full_access", "sending_access"]).optional(),
  isSandbox: z.boolean().optional(),
  is_sandbox: z.boolean().optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const apiKeys = await getUserApiKeys(auth.userId);
    return cors(NextResponse.json({ success: true, data: { apiKeys } }));
  } catch (error) {
    console.error("API Error:", error);
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const body = await request.json();
    const parsed = createApiKeySchema.parse(body);

    const keyName = (parsed.keyName || parsed.name || "").trim();
    if (!keyName) {
      return cors(NextResponse.json({ error: "Key name is required" }, { status: 400 }));
    }

    const domainId = parsed.domainId ?? parsed.domain_id ?? null;
    const permissionLevel =
      parsed.permissionLevel ??
      parsed.permission ??
      (domainId ? "sending_access" : "full_access");
    const isSandbox = Boolean(parsed.isSandbox ?? parsed.is_sandbox ?? false);

    if (domainId) {
      const domain = await getDomainById(domainId);
      if (!domain || domain.user_id !== auth.userId) {
        return cors(NextResponse.json({ error: "Domain not found or unauthorized" }, { status: 404 }));
      }
      if (domain.status !== "verified" && !isSandbox) {
        return cors(
          NextResponse.json({ error: "Domain must be verified before creating domain-scoped API keys" }, { status: 400 })
        );
      }
    }

    const apiKey = await generateApiKey(
      auth.userId,
      domainId,
      keyName,
      parsed.permissions,
      permissionLevel,
      isSandbox
    );

    return cors(
      NextResponse.json({
        success: true,
        id: apiKey.id,
        token: apiKey.key,
        data: { apiKey },
        message: "API key created successfully. Save it securely - it will not be shown again.",
      })
    );
  } catch (error: unknown) {
    const errorObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errorObj.issues || errorObj.errors) || errorObj.message?.includes("validation") || errorObj.message?.includes("parse")) {
      return cors(
        NextResponse.json(
          { error: "Invalid request data", details: (errorObj.issues || errorObj.errors) || errorObj.message },
          { status: 400 }
        )
      );
    }
    console.error("API Error:", error);
    return cors(
      NextResponse.json({ error: errorObj.message || "Internal server error" }, { status: 500 })
    );
  }
}
