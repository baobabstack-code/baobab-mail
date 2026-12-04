/** @jest-environment node */

import {
  convertSecretKeyToSmtpPassword,
  createSmtpCredentials,
  validateSmtpCredentials,
} from "../smtp";

describe("SES SMTP credential derivation", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.SES_SMTP_USERNAME;
    delete process.env.SES_SMTP_PASSWORD;
    delete process.env.SES_SMTP_HOST;
    delete process.env.SES_SMTP_PORT;
    delete process.env.SES_SMTP_PER_DOMAIN_IAM;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it("derives a deterministic AWS SigV4 SES SMTP password", () => {
    const password = convertSecretKeyToSmtpPassword("wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "us-east-1");
    // 1 version byte (0x04) + 32-byte SHA-256 HMAC = 33 bytes -> 44 base64 chars starting with 'B'
    expect(password).toHaveLength(44);
    expect(password.startsWith("B")).toBe(true);
    expect(
      convertSecretKeyToSmtpPassword("wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "us-east-1")
    ).toBe(password);
    // Different region yields a different derived password
    expect(
      convertSecretKeyToSmtpPassword("wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "eu-west-1")
    ).not.toBe(password);
  });

  it("derives SMTP credentials without calling iam:CreateUser by default", async () => {
    process.env.AWS_REGION = "us-east-1";
    process.env.AWS_ACCESS_KEY_ID = "AKIAIOSFODNN7EXAMPLE";
    process.env.AWS_SECRET_ACCESS_KEY = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";

    const creds = await createSmtpCredentials("pianolingo.online");

    expect(validateSmtpCredentials(creds)).toBe(true);
    expect(creds).toEqual({
      username: "AKIAIOSFODNN7EXAMPLE",
      password: convertSecretKeyToSmtpPassword(
        "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        "us-east-1"
      ),
      server: "email-smtp.us-east-1.amazonaws.com",
      port: 587,
      domain: "pianolingo.online",
      shared: true,
    });
  });

  it("prefers explicit SES_SMTP_USERNAME and SES_SMTP_PASSWORD when configured", async () => {
    process.env.AWS_REGION = "eu-west-1";
    process.env.SES_SMTP_USERNAME = "explicit-user";
    process.env.SES_SMTP_PASSWORD = "explicit-password";

    const creds = await createSmtpCredentials("pianolingo.online");

    expect(creds).toEqual({
      username: "explicit-user",
      password: "explicit-password",
      server: "email-smtp.eu-west-1.amazonaws.com",
      port: 587,
      domain: "pianolingo.online",
      shared: true,
    });
  });

  it("throws a clean error when no SMTP or AWS credentials are configured", async () => {
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.AWS_SECRET_ACCESS_KEY;

    await expect(createSmtpCredentials("pianolingo.online")).rejects.toThrow(
      /not configured/i
    );
  });
});
