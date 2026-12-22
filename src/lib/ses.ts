import dns from "dns/promises";
import {
  SESClient,
  SendEmailCommand,
  SendRawEmailCommand,
  VerifyDomainIdentityCommand,
  GetIdentityVerificationAttributesCommand,
  DeleteIdentityCommand,
  CreateConfigurationSetCommand,
  CreateConfigurationSetEventDestinationCommand,
  DescribeConfigurationSetCommand,
  ListConfigurationSetsCommand,
  VerifyDomainDkimCommand,
  GetIdentityDkimAttributesCommand,
  GetIdentityMailFromDomainAttributesCommand,
  SetIdentityMailFromDomainCommand,
} from "@aws-sdk/client-ses";

const sesClient = new SESClient({
  region: process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

export interface EmailAttachment {
  filename: string;
  content: string;
  contentType: string;
}

export interface SendEmailOptions {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html?: string;
  text?: string;
  attachments?: EmailAttachment[];
  replyTo?: string[];
  headers?: Record<string, string>;
  tags?: Record<string, string>;
  configurationSet?: string;
}

export interface SESVerificationResult {
  verificationToken: string;
  status: "Pending" | "Success" | "Failed" | "TemporaryFailure" | "NotStarted";
}

export async function sendEmail(options: SendEmailOptions): Promise<string> {
  const { from, to, cc, bcc, subject, html, text, replyTo, tags, headers, configurationSet } = options;

  const hasCustomHeaders = headers && Object.keys(headers).length > 0;
  if ((options.attachments && options.attachments.length > 0) || hasCustomHeaders) {
    // Use raw email when attachments or custom headers (e.g. List-Unsubscribe) are present
    return sendRawEmail(options);
  }

  const configSet = configurationSet || process.env.SES_CONFIGURATION_SET || undefined;

  const command = new SendEmailCommand({
    Source: from,
    Destination: {
      ToAddresses: to,
      CcAddresses: cc,
      BccAddresses: bcc,
    },
    Message: {
      Subject: {
        Data: subject,
        Charset: "UTF-8",
      },
      Body: {
        Html: html
          ? {
              Data: html,
              Charset: "UTF-8",
            }
          : undefined,
        Text: text
          ? {
              Data: text,
              Charset: "UTF-8",
            }
          : undefined,
      },
    },
    ReplyToAddresses: replyTo,
    ConfigurationSetName: configSet,
    Tags: tags
      ? Object.entries(tags).map(([Name, Value]) => ({ Name, Value }))
      : undefined,
  });

  const response = await sesClient.send(command);
  return response.MessageId!;
}

function encodeMimeHeaderValue(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ");
  if (/[^\x20-\x7E]/.test(clean)) {
    return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
  }
  return clean;
}

function wrapBase64Utf8(content: string): string {
  const b64 = Buffer.from(content, "utf8").toString("base64");
  return b64.replace(/.{1,76}/g, "$&\r\n").trimEnd();
}

export async function sendRawEmail(options: SendEmailOptions): Promise<string> {
  const {
    from,
    to,
    cc,
    bcc,
    subject,
    html,
    text,
    attachments = [],
    replyTo,
    headers,
    tags,
    configurationSet,
  } = options;

  // Build raw MIME email
  const boundary = `----=_NextPart_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const recipients = [...to, ...(cc || []), ...(bcc || [])];

  let rawMessage = "";

  // Standard headers
  rawMessage += `From: ${from}\r\n`;
  rawMessage += `To: ${to.join(", ")}\r\n`;
  if (cc && cc.length > 0) rawMessage += `Cc: ${cc.join(", ")}\r\n`;
  if (replyTo && replyTo.length > 0) rawMessage += `Reply-To: ${replyTo.join(", ")}\r\n`;
  rawMessage += `Subject: ${encodeMimeHeaderValue(subject)}\r\n`;
  rawMessage += `MIME-Version: 1.0\r\n`;

  // Custom headers (sanitized against header injection)
  if (headers) {
    for (const [k, v] of Object.entries(headers)) {
      const safeKey = k.replace(/[\r\n:]+/g, "").trim();
      const safeVal = String(v).replace(/[\r\n]+/g, " ").trim();
      if (safeKey && safeVal) {
        rawMessage += `${safeKey}: ${safeVal}\r\n`;
      }
    }
  }

  rawMessage += `Content-Type: multipart/mixed; boundary="${boundary}"\r\n\r\n`;

  // Body parts
  rawMessage += `--${boundary}\r\n`;
  rawMessage += `Content-Type: multipart/alternative; boundary="${boundary}-alt"\r\n\r\n`;

  if (text) {
    rawMessage += `--${boundary}-alt\r\n`;
    rawMessage += `Content-Type: text/plain; charset=UTF-8\r\n`;
    rawMessage += `Content-Transfer-Encoding: base64\r\n\r\n`;
    rawMessage += `${wrapBase64Utf8(text)}\r\n\r\n`;
  }

  if (html) {
    rawMessage += `--${boundary}-alt\r\n`;
    rawMessage += `Content-Type: text/html; charset=UTF-8\r\n`;
    rawMessage += `Content-Transfer-Encoding: base64\r\n\r\n`;
    rawMessage += `${wrapBase64Utf8(html)}\r\n\r\n`;
  }

  rawMessage += `--${boundary}-alt--\r\n`;

  // Attachments
  for (const attachment of attachments) {
    rawMessage += `--${boundary}\r\n`;
    rawMessage += `Content-Type: ${attachment.contentType}\r\n`;
    rawMessage += `Content-Disposition: attachment; filename="${attachment.filename}"\r\n`;
    rawMessage += `Content-Transfer-Encoding: base64\r\n\r\n`;
    rawMessage += `${attachment.content}\r\n`;
  }

  rawMessage += `--${boundary}--\r\n`;

  const configSet = configurationSet || process.env.SES_CONFIGURATION_SET || undefined;

  const command = new SendRawEmailCommand({
    Source: from,
    Destinations: recipients,
    ConfigurationSetName: configSet,
    Tags: tags
      ? Object.entries(tags).map(([Name, Value]) => ({ Name, Value }))
      : undefined,
    RawMessage: {
      Data: new TextEncoder().encode(rawMessage),
    },
  });

  const response = await sesClient.send(command);
  return response.MessageId!;
}

export async function verifyDomain(
  domain: string
): Promise<SESVerificationResult> {
  const command = new VerifyDomainIdentityCommand({
    Domain: domain,
  });

  const response = await sesClient.send(command);

  return {
    verificationToken: response.VerificationToken!,
    status: "Pending",
  };
}

export async function getDomainVerificationStatus(
  domain: string
): Promise<string> {
  const command = new GetIdentityVerificationAttributesCommand({
    Identities: [domain],
  });

  const response = await sesClient.send(command);
  const attributes = response.VerificationAttributes?.[domain];

  return attributes?.VerificationStatus || "NotStarted";
}

export async function enableDomainDkim(domain: string): Promise<string[]> {
  const command = new VerifyDomainDkimCommand({
    Domain: domain,
  });

  const response = await sesClient.send(command);
  return response.DkimTokens || [];
}

export async function getDomainDkimTokens(domain: string): Promise<string[]> {
  const command = new GetIdentityDkimAttributesCommand({
    Identities: [domain],
  });

  const response = await sesClient.send(command);
  const attributes = response.DkimAttributes?.[domain];

  return attributes?.DkimTokens || [];
}

export async function deleteDomainIdentity(domain: string): Promise<void> {
  const command = new DeleteIdentityCommand({
    Identity: domain,
  });

  await sesClient.send(command);
}

let cachedEventsTopicArn: string | null = null;

async function resolveEventsSnsTopicArn(): Promise<string | null> {
  const fromEnv = (process.env.AWS_SES_EVENTS_SNS_TOPIC_ARN || "").trim();
  if (fromEnv) return fromEnv;
  if (cachedEventsTopicArn) return cachedEventsTopicArn;

  try {
    const list = await sesClient.send(new ListConfigurationSetsCommand({ MaxItems: 25 }));
    for (const cs of list.ConfigurationSets || []) {
      if (!cs.Name) continue;
      const desc = await sesClient.send(
        new DescribeConfigurationSetCommand({
          ConfigurationSetName: cs.Name,
          ConfigurationSetAttributeNames: ["eventDestinations"],
        })
      );
      const snsDest = (desc.EventDestinations || []).find(
        (d) => d.Enabled && d.SNSDestination?.TopicARN
      );
      if (snsDest?.SNSDestination?.TopicARN) {
        cachedEventsTopicArn = snsDest.SNSDestination.TopicARN;
        return cachedEventsTopicArn;
      }
    }
  } catch {
    // Best-effort auto-discovery only
  }
  return null;
}

async function ensureSnsEventDestination(configSetName: string): Promise<void> {
  try {
    const topicArn = await resolveEventsSnsTopicArn();
    if (!topicArn) return;

    await sesClient.send(
      new CreateConfigurationSetEventDestinationCommand({
        ConfigurationSetName: configSetName,
        EventDestination: {
          Name: "baobab-mail-events-destination",
          Enabled: true,
          MatchingEventTypes: [
            "send",
            "reject",
            "bounce",
            "complaint",
            "delivery",
            "open",
            "click",
          ],
          SNSDestination: { TopicARN: topicArn },
        },
      })
    );
  } catch (err: unknown) {
    const awsErr = err as { name?: string; message?: string };
    if (
      awsErr.name === "EventDestinationAlreadyExistsException" ||
      awsErr.message?.includes("already exists")
    ) {
      return;
    }
    console.warn(`[SES] Could not auto-attach SNS destination to ${configSetName}:`, awsErr.message);
  }
}

export async function createConfigurationSet(domain: string): Promise<string> {
  const configSetName = `baobab-mail-${domain.replace(/\./g, "-")}`;

  try {
    const command = new CreateConfigurationSetCommand({
      ConfigurationSet: {
        Name: configSetName,
      },
    });

    await sesClient.send(command);
    await ensureSnsEventDestination(configSetName);

    return configSetName;
  } catch (error: unknown) {
    const awsError = error as { name?: string; message?: string; $metadata?: { httpStatusCode?: number } };
    // Handle various ways AWS might indicate the configuration set already exists
    if (
      awsError.name === "AlreadyExistsException" ||
      awsError.name === "ConfigurationSetAlreadyExistsException" ||
      awsError.message?.includes("already exists") ||
      awsError.message?.includes("Configuration set") ||
      awsError.$metadata?.httpStatusCode === 409
    ) {
      console.log(
        `Configuration set ${configSetName} already exists, continuing...`
      );
      await ensureSnsEventDestination(configSetName);
      return configSetName;
    }
    console.error("SES Configuration Set Error:", error);
    throw error;
  }
}

/**
 * Auto-recovers AWS SES Custom MAIL FROM (`mail.<domain>`) when live DNS already has the
 * required `feedback-smtp.<region>.amazonaws.com` MX record (e.g. after SES's 72-hour
 * Pending -> Failed timeout). Always sets `BehaviorOnMXFailure: "UseDefaultValue"`.
 * Never throws so domain verification always succeeds cleanly.
 */
export async function ensureCustomMailFrom(domain: string): Promise<{
  status: string;
  retried: boolean;
}> {
  const region = process.env.AWS_REGION || "us-east-1";
  const mailFromHost = `mail.${domain}`;
  const expectedMx = `feedback-smtp.${region}.amazonaws.com`;

  try {
    const attrRes = await sesClient.send(
      new GetIdentityMailFromDomainAttributesCommand({ Identities: [domain] })
    );
    const attrs = attrRes.MailFromDomainAttributes?.[domain];
    const currentStatus = attrs?.MailFromDomainStatus || "NotStarted";
    if (attrs?.MailFromDomain === mailFromHost && currentStatus === "Success") {
      return { status: "Success", retried: false };
    }

    // Verify live MX record is present before asking SES to re-verify
    let mxPresent = false;
    try {
      const mxRecords = await dns.resolveMx(mailFromHost);
      mxPresent = mxRecords.some(
        (r) => r.exchange.replace(/\.$/, "").toLowerCase() === expectedMx.toLowerCase()
      );
    } catch {
      mxPresent = false;
    }

    if (!mxPresent) {
      return { status: currentStatus, retried: false };
    }

    await sesClient.send(
      new SetIdentityMailFromDomainCommand({
        Identity: domain,
        MailFromDomain: mailFromHost,
        BehaviorOnMXFailure: "UseDefaultValue",
      })
    );
    return { status: "Pending", retried: true };
  } catch (err) {
    console.warn(
      `[SES] ensureCustomMailFrom skipped for ${domain}:`,
      err instanceof Error ? err.message : err
    );
    return { status: "Unknown", retried: false };
  }
}

export function generateDNSRecords(
  domain: string,
  verificationToken: string,
  dkimTokens: string[] = []
) {
  const region = process.env.AWS_REGION || "us-east-1";
  const records = [
    {
      type: "TXT",
      name: `_amazonses.${domain}`,
      value: verificationToken,
      ttl: 300,
      description: "Domain Verification",
    },
    {
      type: "MX",
      name: domain,
      value: `10 inbound-smtp.${region}.amazonaws.com.`,
      ttl: 300,
      description: "Inbound Mail (MX)",
    },
    {
      type: "TXT",
      name: domain,
      value: "v=spf1 include:amazonses.com ~all",
      ttl: 300,
      description: "SPF Record for SES",
    },
    {
      type: "MX",
      name: `mail.${domain}`,
      value: `10 feedback-smtp.${region}.amazonaws.com.`,
      ttl: 300,
      description: "Custom MAIL FROM (MX)",
    },
    {
      type: "TXT",
      name: `mail.${domain}`,
      value: "v=spf1 include:amazonses.com ~all",
      ttl: 300,
      description: "Custom MAIL FROM (SPF)",
    },
    {
      type: "TXT",
      name: `_dmarc.${domain}`,
      value: "v=DMARC1; p=quarantine; rua=mailto:dmarc@" + domain,
      ttl: 300,
      description: "DMARC Policy",
    },
  ];

  // Add DKIM CNAME records
  dkimTokens.forEach((token) => {
    records.push({
      type: "CNAME",
      name: `${token}._domainkey.${domain}`,
      value: `${token}.dkim.amazonses.com.`, // Trailing dot required
      ttl: 300,
      description: `DKIM Record (${token.substring(0, 8)}...)`,
    });
  });

  return records;
}
