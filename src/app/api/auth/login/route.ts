import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateUser, AccountSuspendedError, generateJWT } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";

const loginSchema = z.object({
  email: z.string().email("Invalid email format"),
  password: z.string().min(1, "Password is required"),
});

function cors(response: NextResponse) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  return response;
}

export async function POST(request: NextRequest) {
  // Handle CORS preflight
  if (request.method === "OPTIONS") {
    return cors(new NextResponse(null, { status: 200 }));
  }

  const limited = enforceRateLimit(request, { bucket: "auth:login", limit: 15, windowMs: 15 * 60_000 });
  if (limited) return cors(limited);

  try {
    // Parse and validate request
    const body = await request.json();
    const validatedData = loginSchema.parse(body);
    const { email, password } = validatedData;

    const user = await authenticateUser(email, password);
    if (!user) {
      return cors(NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      ));
    }

    const token = generateJWT(user);

    return cors(NextResponse.json({
      success: true,
      data: {
        user,
        token,
      },
    }));
  } catch (error: unknown) {
    if (error instanceof AccountSuspendedError) {
      return cors(NextResponse.json(
        { error: error.message },
        { status: 403 }
      ));
    }
    const errorObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errorObj.issues || errorObj.errors) || errorObj.message?.includes('validation') || errorObj.message?.includes('parse')) {
      return cors(NextResponse.json(
        {
          error: "Invalid request data",
          details: (errorObj.issues || errorObj.errors) || errorObj.message,
        },
        { status: 400 }
      ));
    }

    console.error("API Error:", error);
    return cors(NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    ));
  }
}
