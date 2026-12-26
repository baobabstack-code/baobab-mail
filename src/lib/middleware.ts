import { NextRequest, NextResponse } from "next/server";

// Next.js 15 route context type
type RouteContext<T = Record<string, string>> = {
  params: Promise<T>;
};
import { verifyJWT } from "./auth";
import { verifyApiKey } from "./api-keys";
import type { AuthUser } from "./auth";
import { query, type ApiKey } from "./database";
import { isSendingOnlyApiKey } from "./rbac";
import { isSuperAdminEmail } from "./superadmin";
import { z } from "zod";

export interface AuthenticatedRequest extends NextRequest {
  user?: AuthUser;
  apiKey?: ApiKey;
}

/**
 * Checks whether a user account is suspended (ignoring configured Super Admins).
 * Fails open safely if the `is_suspended` column or query mock is unavailable.
 */
export async function isUserSuspended(userId: string): Promise<boolean> {
  try {
    const res = await query(
      "SELECT email, COALESCE(is_suspended, FALSE) AS is_suspended FROM users WHERE id = $1 LIMIT 1",
      [userId]
    );
    const row = res?.rows?.[0] as { email?: string; is_suspended?: boolean } | undefined;
    if (!row) return false;
    if (!row.is_suspended) return false;
    if (row.email && isSuperAdminEmail(row.email)) return false;
    return true;
  } catch {
    return false;
  }
}

export function withAuth<T = Record<string, string>>(
  handler: (req: AuthenticatedRequest, context?: RouteContext<T>) => Promise<NextResponse>
) {
  return async (req: NextRequest, context?: RouteContext<T>) => {
    const authHeader = req.headers.get("authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Missing or invalid authorization header" },
        { status: 401 }
      );
    }

    const token = authHeader.substring(7);
    const user = verifyJWT(token);

    if (!user) {
      return NextResponse.json(
        { error: "Invalid or expired token" },
        { status: 401 }
      );
    }

    if (await isUserSuspended(user.id)) {
      return NextResponse.json({ error: "Account is suspended" }, { status: 403 });
    }

    const authenticatedReq = req as AuthenticatedRequest;
    authenticatedReq.user = user;

    return handler(authenticatedReq, context);
  };
}

export function withApiKey<T = Record<string, string>>(
  handler: (req: AuthenticatedRequest, context?: RouteContext<T>) => Promise<NextResponse>
) {
  return async (req: NextRequest, context?: RouteContext<T>) => {
    const authHeader = req.headers.get("authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Missing authorization header" },
        { status: 401 }
      );
    }

    const apiKey = authHeader.substring(7);

    try {
      const verifiedKey = await verifyApiKey(apiKey);

      if (!verifiedKey) {
        return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
      }

      if (await isUserSuspended(verifiedKey.user_id)) {
        return NextResponse.json({ error: "Account is suspended" }, { status: 403 });
      }

      const authenticatedReq = req as AuthenticatedRequest;
      authenticatedReq.apiKey = verifiedKey;

      return handler(authenticatedReq, context);
    } catch (error) {
      console.error("API key verification error:", error);
      return NextResponse.json(
        { error: "Authentication failed" },
        { status: 500 }
      );
    }
  };
}

export interface ResolvedAuth {
  userId: string;
  user?: AuthUser;
  apiKey?: ApiKey;
}

/** Resolve authentication from either a Dashboard JWT or a Baobab Mail API key. */
export async function resolveRequestAuth(req: NextRequest): Promise<ResolvedAuth | null> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.substring(7).trim();
  if (!token) return null;

  if (token.startsWith("bm_") || token.startsWith("frs_")) {
    const verifiedKey = await verifyApiKey(token);
    if (!verifiedKey) return null;
    if (await isUserSuspended(verifiedKey.user_id)) return null;
    return {
      userId: verifiedKey.user_id,
      apiKey: verifiedKey,
    };
  }

  const user = verifyJWT(token);
  if (!user) return null;
  if (await isUserSuspended(user.id)) return null;
  return {
    userId: user.id,
    user,
  };
}

/** Returns a 403 CORS response if the request uses a sending-only API key. */
export function denyIfSendingOnlyKey(auth: ResolvedAuth): NextResponse | null {
  if (isSendingOnlyApiKey(auth.apiKey)) {
    return cors(
      NextResponse.json(
        {
          error:
            "This API key is restricted to sending emails only. Use a full_access API key or dashboard session.",
        },
        { status: 403 }
      )
    );
  }
  return null;
}

/** Returns a 401/403 CORS response unless authenticated with a dashboard JWT session. */
export function requireDashboardSession(auth: ResolvedAuth | null): NextResponse | null {
  if (!auth) {
    return cors(
      NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 })
    );
  }
  if (!auth.user) {
    return cors(
      NextResponse.json(
        { error: "This action requires a signed-in dashboard session, not an API key." },
        { status: 403 }
      )
    );
  }
  return null;
}

export function withAuthOrApiKey<T = Record<string, string>>(
  handler: (
    req: AuthenticatedRequest,
    auth: ResolvedAuth,
    context?: RouteContext<T>
  ) => Promise<NextResponse>,
  options: { requireFullAccessForApiKey?: boolean } = {}
) {
  return async (req: NextRequest, context?: RouteContext<T>) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      return cors(
        NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 })
      );
    }

    if (options.requireFullAccessForApiKey) {
      const denied = denyIfSendingOnlyKey(auth);
      if (denied) return denied;
    }

    const authenticatedReq = req as AuthenticatedRequest;
    authenticatedReq.user = auth.user;
    authenticatedReq.apiKey = auth.apiKey;
    return handler(authenticatedReq, auth, context);
  };
}

export function cors(response: NextResponse): NextResponse {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );
  response.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, Idempotency-Key"
  );
  return response;
}

export function withCors<T = Record<string, string>>(
  handler: (req: NextRequest, context?: { params: Promise<T> }) => Promise<NextResponse>
) {
  return async (req: NextRequest, context?: { params: Promise<T> } | undefined) => {
    // Handle preflight requests
    if (req.method === "OPTIONS") {
      return cors(new NextResponse(null, { status: 200 }));
    }

    const response = await handler(req, context);
    return cors(response);
  };
}

export function validateRequest<T, P = Record<string, string>>(schema: z.ZodSchema<T>) {
  return function (
    handler: (
      req: NextRequest,
      body: T,
      context?: { params: Promise<P> }
    ) => Promise<NextResponse>
  ) {
    return async (req: NextRequest, context?: { params: Promise<P> } | undefined) => {
      try {
        const body = await req.json();
        const validatedData = schema.parse(body);
        return handler(req, validatedData, context);
      } catch (error: unknown) {
        const errorObj = error as { issues?: unknown; errors?: unknown; message?: string };
        return NextResponse.json(
          {
            error: "Invalid request data",
            details: (errorObj.issues || errorObj.errors) || errorObj.message,
          },
          { status: 400 }
        );
      }
    };
  };
}

export function handleError(error: unknown): NextResponse {
  const errorObj = error as { message?: string };
  console.error("API Error:", error);

  if (errorObj.message?.includes("rate limit")) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  if (errorObj.message?.includes("not found")) {
    return NextResponse.json({ error: "Resource not found" }, { status: 404 });
  }

  if (
    errorObj.message?.includes("unauthorized") ||
    errorObj.message?.includes("permission")
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  return NextResponse.json(
    {
      error: "Internal server error",
      message:
        process.env.NODE_ENV === "development" ? errorObj.message : undefined,
    },
    { status: 500 }
  );
}
