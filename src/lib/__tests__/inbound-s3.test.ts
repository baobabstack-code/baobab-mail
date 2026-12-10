import { buildS3SignedGetRequest, decodeInboundMimeContent } from "../inbound-s3";

describe("Inbound S3 & Base64 MIME helpers", () => {
  const sampleMime =
    "From: Dun & Bradstreet <noreply@dnb.com>\r\nTo: support@baobabstack.co.zw\r\nSubject: Verify your login\r\nMIME-Version: 1.0\r\n\r\nWelcome!";

  test("passes plain UTF-8 MIME content through unchanged", () => {
    expect(decodeInboundMimeContent(sampleMime, "UTF-8")).toBe(sampleMime);
  });

  test("decodes explicit Base64 SES SNS content", () => {
    const encoded = Buffer.from(sampleMime, "utf8").toString("base64");
    expect(decodeInboundMimeContent(encoded, "Base64")).toBe(sampleMime);
  });

  test("auto-detects and decodes Base64 MIME when encoding header is omitted", () => {
    const encoded = Buffer.from(sampleMime, "utf8").toString("base64");
    expect(decodeInboundMimeContent(encoded)).toBe(sampleMime);
  });

  test("builds a valid AWS SigV4 signed S3 GET request", () => {
    const req = buildS3SignedGetRequest({
      bucketName: "baobab-mail-inbound",
      objectKey: "inbound/2026/msg id+1.eml",
      region: "us-east-1",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      now: new Date("2026-12-10T08:00:00.000Z"),
    });

    expect(req.url).toBe("https://baobab-mail-inbound.s3.us-east-1.amazonaws.com/inbound/2026/msg%20id%2B1.eml");
    expect(req.headers.Host).toBe("baobab-mail-inbound.s3.us-east-1.amazonaws.com");
    expect(req.headers["x-amz-date"]).toBe("20261210T080000Z");
    expect(req.headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20261210\/us-east-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/
    );
  });

  test("rejects invalid S3 bucket names and regions to prevent SSRF", () => {
    expect(() =>
      buildS3SignedGetRequest({
        bucketName: "evil.com/path?x=1",
        objectKey: "msg",
        region: "us-east-1",
        accessKeyId: "AKIA123",
        secretAccessKey: "SECRET",
      })
    ).toThrow("Invalid S3 bucket name");

    expect(() =>
      buildS3SignedGetRequest({
        bucketName: "valid-bucket-name",
        objectKey: "msg",
        region: "us-east-1@evil.com",
        accessKeyId: "AKIA123",
        secretAccessKey: "SECRET",
      })
    ).toThrow("Invalid AWS region");
  });
});
