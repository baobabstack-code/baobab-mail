import { NextRequest, NextResponse } from "next/server";
import { analyzeEmailHtml } from "@/lib/html-check";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const MAX_HTML_INPUT_BYTES = 512 * 1024; // 512 KB cap to prevent abusive payloads

export async function POST(request: NextRequest) {
  const limited = enforceRateLimit(request, {
    bucket: "public:html-checker",
    limit: 30,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let body: { html?: unknown };
  try {
    body = (await request.json()) as { html?: unknown };
  } catch {
    return NextResponse.json({ error: "Send a JSON body with an html string." }, { status: 400 });
  }

  if (typeof body.html !== "string" || !body.html.trim()) {
    return NextResponse.json({ error: "HTML content is required." }, { status: 400 });
  }

  if (Buffer.byteLength(body.html, "utf8") > MAX_HTML_INPUT_BYTES) {
    return NextResponse.json(
      { error: "HTML payload exceeds the 512 KB checker limit." },
      { status: 413 }
    );
  }

  return NextResponse.json(analyzeEmailHtml(body.html));
}
