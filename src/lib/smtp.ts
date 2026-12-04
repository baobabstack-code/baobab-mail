import {
  IAMClient,
  CreateUserCommand,
  CreateAccessKeyCommand,
  DeleteUserCommand,
  DeleteAccessKeyCommand,
  ListAccessKeysCommand,
  AttachUserPolicyCommand,
  DetachUserPolicyCommand,
} from "@aws-sdk/client-iam";
import * as crypto from "crypto";

const SES_SENDING_POLICY_ARN = "arn:aws:iam::aws:policy/AmazonSESFullAccess";

export interface SmtpCredentials {
  username: string;
  password: string;
  server: string;
  port: number;
  domain: string;
  shared?: boolean;
}

function getIamClient(): IAMClient {
  return new IAMClient({
    region: process.env.AWS_REGION || "us-east-1",
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
    },
  });
}

/**
 * Convert AWS Secret Access Key to an Amazon SES SMTP password.
 * AWS documentation: https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html
 */
export function convertSecretKeyToSmtpPassword(
  secretAccessKey: string,
  region: string
): string {
  const DATE = "11111111";
  const SERVICE = "ses";
  const MESSAGE = "SendRawEmail";
  const TERMINAL = "aws4_request";
  const VERSION = 0x04;

  const sign = (key: Buffer | string, msg: string): Buffer => {
    return crypto.createHmac("sha256", key).update(msg, "utf8").digest();
  };

  let signature = sign("AWS4" + secretAccessKey, DATE);
  signature = sign(signature, region);
  signature = sign(signature, SERVICE);
  signature = sign(signature, TERMINAL);
  signature = sign(signature, MESSAGE);

  const signatureAndVersion = Buffer.concat([Buffer.from([VERSION]), signature]);
  return signatureAndVersion.toString("base64");
}

/**
 * Get SMTP server endpoint for a region.
 */
export function getSmtpServer(region: string): string {
  return `email-smtp.${region}.amazonaws.com`;
}

/**
 * Return SMTP credentials from explicit SES_SMTP_* env vars or derived from
 * the configured AWS SES IAM credentials (no iam:CreateUser permission needed).
 */
export function getDerivedSesSmtpCredentials(domain: string): SmtpCredentials | null {
  const region = process.env.AWS_REGION || "us-east-1";
  const server = process.env.SES_SMTP_HOST || getSmtpServer(region);
  const port = Number(process.env.SES_SMTP_PORT || 587);

  const explicitUser = process.env.SES_SMTP_USERNAME;
  const explicitPass = process.env.SES_SMTP_PASSWORD;
  if (explicitUser && explicitPass) {
    return {
      username: explicitUser,
      password: explicitPass,
      server,
      port,
      domain,
      shared: true,
    };
  }

  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  if (accessKeyId && secretAccessKey) {
    return {
      username: accessKeyId,
      password: convertSecretKeyToSmtpPassword(secretAccessKey, region),
      server,
      port,
      domain,
      shared: true,
    };
  }

  return null;
}

function isIamAccessDenied(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: string; Code?: string; message?: string };
  const msg = (err.message || "").toLowerCase();
  return (
    err.name === "AccessDenied" ||
    err.name === "AccessDeniedException" ||
    err.Code === "AccessDenied" ||
    msg.includes("not authorized to perform: iam:") ||
    msg.includes("accessdenied")
  );
}

/**
 * Generate SMTP credentials for a verified domain.
 *
 * Uses explicit SES_SMTP_* credentials or derives SES SMTP credentials from the
 * configured AWS credentials via AWS's SigV4 HMAC-SHA256 algorithm (requiring
 * only SES sending permissions, not iam:CreateUser).
 *
 * Set SES_SMTP_PER_DOMAIN_IAM=true to create a dedicated IAM user per domain
 * (automatically falls back to derived credentials if IAM denies CreateUser).
 */
export async function createSmtpCredentials(domain: string): Promise<SmtpCredentials> {
  const region = process.env.AWS_REGION || "us-east-1";

  // Explicit SMTP credentials always take precedence.
  if (process.env.SES_SMTP_USERNAME && process.env.SES_SMTP_PASSWORD) {
    return getDerivedSesSmtpCredentials(domain)!;
  }

  // Default: derive SMTP credentials directly without creating IAM users.
  if (process.env.SES_SMTP_PER_DOMAIN_IAM !== "true") {
    const derived = getDerivedSesSmtpCredentials(domain);
    if (!derived) {
      throw new Error("SMTP credentials are not configured on this server.");
    }
    return derived;
  }

  const iamClient = getIamClient();
  const userName = `baobab-mail-smtp-${domain.replace(/\./g, "-")}`;

  try {
    await iamClient.send(
      new CreateUserCommand({
        UserName: userName,
        Tags: [
          { Key: "Domain", Value: domain },
          { Key: "Service", Value: "BaobabMail" },
          { Key: "Purpose", Value: "SMTP" },
        ],
      })
    );

    await iamClient.send(
      new AttachUserPolicyCommand({
        UserName: userName,
        PolicyArn: SES_SENDING_POLICY_ARN,
      })
    );

    const accessKeyResponse = await iamClient.send(
      new CreateAccessKeyCommand({
        UserName: userName,
      })
    );

    if (
      !accessKeyResponse.AccessKey?.AccessKeyId ||
      !accessKeyResponse.AccessKey?.SecretAccessKey
    ) {
      throw new Error("Failed to create access key");
    }

    const accessKeyId = accessKeyResponse.AccessKey.AccessKeyId;
    const secretAccessKey = accessKeyResponse.AccessKey.SecretAccessKey;
    const smtpPassword = convertSecretKeyToSmtpPassword(secretAccessKey, region);

    return {
      username: accessKeyId,
      password: smtpPassword,
      server: getSmtpServer(region),
      port: 587,
      domain,
    };
  } catch (error) {
    if (isIamAccessDenied(error)) {
      const fallback = getDerivedSesSmtpCredentials(domain);
      if (fallback) {
        return fallback;
      }
    }

    try {
      await deleteSmtpCredentials(domain);
    } catch {
      // Ignore cleanup errors
    }
    throw error;
  }
}

/**
 * Delete per-domain IAM user and SMTP credentials for a domain (if created).
 */
export async function deleteSmtpCredentials(domain: string): Promise<void> {
  if (process.env.SES_SMTP_PER_DOMAIN_IAM !== "true") {
    return;
  }

  const iamClient = getIamClient();
  const userName = `baobab-mail-smtp-${domain.replace(/\./g, "-")}`;

  try {
    const accessKeysResponse = await iamClient.send(
      new ListAccessKeysCommand({
        UserName: userName,
      })
    );

    if (accessKeysResponse.AccessKeyMetadata) {
      for (const key of accessKeysResponse.AccessKeyMetadata) {
        if (key.AccessKeyId) {
          await iamClient.send(
            new DeleteAccessKeyCommand({
              UserName: userName,
              AccessKeyId: key.AccessKeyId,
            })
          );
        }
      }
    }

    try {
      await iamClient.send(
        new DetachUserPolicyCommand({
          UserName: userName,
          PolicyArn: SES_SENDING_POLICY_ARN,
        })
      );
    } catch {
      // Policy might not be attached
    }

    await iamClient.send(
      new DeleteUserCommand({
        UserName: userName,
      })
    );
  } catch (error) {
    console.error("Error deleting SMTP credentials:", error);
  }
}

/**
 * Validate SMTP credentials format
 */
export function validateSmtpCredentials(credentials: unknown): credentials is SmtpCredentials {
  if (!credentials || typeof credentials !== "object") {
    return false;
  }

  const creds = credentials as Record<string, unknown>;
  return (
    typeof creds.username === "string" &&
    typeof creds.password === "string" &&
    typeof creds.server === "string" &&
    typeof creds.port === "number" &&
    typeof creds.domain === "string"
  );
}
