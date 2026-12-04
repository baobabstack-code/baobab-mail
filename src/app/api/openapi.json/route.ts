import { NextRequest, NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { getOpenApiSpec } from "@/lib/openapi";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * GET /api/openapi.json
 * Serves the live OpenAPI 3.0.3 JSON specification for Swagger UI, Postman, Insomnia, and SDK generators.
 */
export async function GET(request: NextRequest) {
  const host = request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
  const origin = host ? `${proto}://${host}` : undefined;

  const spec = getOpenApiSpec(origin);
  const response = NextResponse.json(spec, {
    status: 200,
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  });
  return cors(response);
}
