import crypto from "crypto";

const MAX_S3_MIME_BYTES = 15 * 1024 * 1024; // 15 MB safety cap
const S3_BUCKET_RE = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const AWS_REGION_RE = /^[a-z]{2}-[a-z]+-\d$/;

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function encodeS3Key(key: string): string {
  return key
    .replace(/^\/+/, "")
    .split("/")
    .map((seg) =>
      encodeURIComponent(seg).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    )
    .join("/");
}

/**
 * Decodes raw MIME content from an AWS SES → SNS notification.
 * Supports explicit `encoding: "Base64"` as well as auto-detecting Base64-encoded MIME payloads.
 */
export function decodeInboundMimeContent(content: string, encoding?: string | null): string {
  const trimmed = content.trim();
  if (!trimmed) return "";

  const isExplicitBase64 = (encoding || "").trim().toLowerCase() === "base64";
  if (isExplicitBase64) {
    try {
      return Buffer.from(trimmed.replace(/\s+/g, ""), "base64").toString("utf8");
    } catch {
      return content;
    }
  }

  // Auto-detect Base64 raw MIME (no RFC 5322 header colon in the opening chunk + valid Base64 alphabet)
  const head = trimmed.slice(0, 400);
  if (!head.includes(":") && /^[A-Za-z0-9+/\r\n=]+$/.test(trimmed)) {
    try {
      const decoded = Buffer.from(trimmed.replace(/\s+/g, ""), "base64").toString("utf8");
      if (/^(Received|Return-Path|Delivered-To|From|To|Subject|Date|MIME-Version|Message-ID):/im.test(decoded)) {
        return decoded;
      }
    } catch {
      // Fall through to raw content
    }
  }

  return content;
}

export interface SignedS3Request {
  url: string;
  headers: Record<string, string>;
}

/**
 * Builds an AWS Signature Version 4 signed GET request for an S3 object.
 * Pure & deterministic when `now` is provided for unit testing.
 */
export function buildS3SignedGetRequest(params: {
  bucketName: string;
  objectKey: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  now?: Date;
}): SignedS3Request {
  const { bucketName, objectKey, region, accessKeyId, secretAccessKey, sessionToken } = params;
  if (!S3_BUCKET_RE.test(bucketName)) {
    throw new Error("Invalid S3 bucket name");
  }
  if (!AWS_REGION_RE.test(region)) {
    throw new Error("Invalid AWS region");
  }
  const cleanKey = objectKey.replace(/^\/+/, "");
  if (!cleanKey) {
    throw new Error("Invalid S3 object key");
  }

  const now = params.now || new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const host = `${bucketName}.s3.${region}.amazonaws.com`;
  const canonicalUri = `/${encodeS3Key(cleanKey)}`;
  const payloadHash = sha256Hex("");

  const headerEntries: Array<[string, string]> = [
    ["host", host],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ];
  if (sessionToken) {
    headerEntries.push(["x-amz-security-token", sessionToken]);
  }
  headerEntries.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v.trim()}\n`).join("");
  const signedHeaders = headerEntries.map(([k]) => k).join(";");

  const canonicalRequest = [
    "GET",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Host: host,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
    Authorization: authorization,
  };
  if (sessionToken) {
    headers["x-amz-security-token"] = sessionToken;
  }

  return {
    url: `https://${host}${canonicalUri}`,
    headers,
  };
}

/**
 * Fetches a raw MIME email stored by an Amazon SES Receipt Rule S3 action (>150 KB emails).
 */
export async function fetchRawMimeFromS3(params: {
  bucketName: string;
  objectKey: string;
  region?: string | null;
}): Promise<{ ok: true; rawMime: string; bytes: number } | { ok: false; error: string }> {
  const accessKeyId = (process.env.AWS_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || "").trim();
  const sessionToken = (process.env.AWS_SESSION_TOKEN || "").trim() || undefined;
  const region = (
    params.region ||
    process.env.AWS_S3_INBOUND_REGION ||
    process.env.AWS_REGION ||
    "us-east-1"
  ).trim();

  if (!accessKeyId || !secretAccessKey) {
    return { ok: false, error: "AWS credentials not configured for S3 inbound email fetch" };
  }

  try {
    const signed = buildS3SignedGetRequest({
      bucketName: params.bucketName.trim(),
      objectKey: params.objectKey.trim(),
      region,
      accessKeyId,
      secretAccessKey,
      sessionToken,
    });

    const res = await fetch(signed.url, {
      method: "GET",
      headers: signed.headers,
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      return { ok: false, error: `S3 GET failed with HTTP ${res.status}` };
    }

    const contentLength = Number(res.headers.get("content-length") || 0);
    if (contentLength > MAX_S3_MIME_BYTES) {
      return { ok: false, error: `S3 email exceeds ${MAX_S3_MIME_BYTES} byte limit` };
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_S3_MIME_BYTES) {
      return { ok: false, error: `S3 email exceeds ${MAX_S3_MIME_BYTES} byte limit` };
    }

    return { ok: true, rawMime: buf.toString("utf8"), bytes: buf.byteLength };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to fetch raw MIME from S3",
    };
  }
}
