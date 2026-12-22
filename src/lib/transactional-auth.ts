import crypto from "crypto";
import { query } from "./database";
import { getEmailProvider } from "./email-provider";
import { site } from "@/config/site";
import { getConfiguredSuperAdminEmails } from "./superadmin";

/**
 * Resolve a verified sender address for system auth emails (password reset,
 * email verification). Uses AUTH_FROM_EMAIL if configured, otherwise picks
 * the earliest verified sending domain in the workspace.
 */
async function resolveSystemFromAddress(): Promise<string | null> {
  if (process.env.AUTH_FROM_EMAIL) {
    return process.env.AUTH_FROM_EMAIL;
  }
  if (process.env.FROM_EMAIL) {
    return process.env.FROM_EMAIL.includes("<")
      ? process.env.FROM_EMAIL
      : `${site.name} <${process.env.FROM_EMAIL}>`;
  }
  try {
    const res = await query(
      `SELECT domain FROM domains
        WHERE status = 'verified'
        ORDER BY (LOWER(domain) = 'baobabmail.dev') DESC, (LOWER(domain) = 'baobabstack.co.zw') DESC, created_at ASC
        LIMIT 1`
    );
    if (res.rows[0]?.domain) {
      return `${site.name} <noreply@${res.rows[0].domain}>`;
    }
  } catch {
    // Ignore DB lookup errors
  }
  return null;
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendPasswordResetEmail(toEmail: string, resetUrl: string): Promise<boolean> {
  const from = await resolveSystemFromAddress();
  if (!from) {
    console.warn("No verified domain or AUTH_FROM_EMAIL configured to deliver password reset email.");
    return false;
  }

  const safeSiteName = escapeHtml(site.name);
  const safeResetUrl = escapeHtml(resetUrl);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: [toEmail],
      subject: `Reset your ${site.name} password`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#111113;">
          <h1 style="font-size:20px;margin:0 0 12px;">Reset your ${safeSiteName} password</h1>
          <p style="font-size:14px;line-height:1.6;color:#3f3f46;margin:0 0 20px;">
            We received a request to reset your password. Click the button below to choose a new password. This link expires in 1 hour.
          </p>
          <a href="${safeResetUrl}" style="display:inline-block;background:#09090b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:500;font-size:14px;">
            Reset password &rarr;
          </a>
          <p style="font-size:12px;color:#71717a;margin-top:24px;">
            If you didn&apos;t request this, you can safely ignore this email.
          </p>
        </div>
      `,
      text: `Reset your ${site.name} password: ${resetUrl}\n\nThis link expires in 1 hour.`,
    });
    return true;
  } catch (err) {
    console.error("Failed to send password reset email:", err);
    return false;
  }
}

export async function sendEmailVerificationEmail(toEmail: string, verifyUrl: string): Promise<boolean> {
  const from = await resolveSystemFromAddress();
  if (!from) return false;

  const safeSiteName = escapeHtml(site.name);
  const safeVerifyUrl = escapeHtml(verifyUrl);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: [toEmail],
      subject: `Verify your ${site.name} email address`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#111113;">
          <h1 style="font-size:20px;margin:0 0 12px;">Verify your email address</h1>
          <p style="font-size:14px;line-height:1.6;color:#3f3f46;margin:0 0 20px;">
            Welcome to ${safeSiteName}! Click the button below to verify your workspace email address.
          </p>
          <a href="${safeVerifyUrl}" style="display:inline-block;background:#09090b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:500;font-size:14px;">
            Verify email &rarr;
          </a>
        </div>
      `,
      text: `Verify your ${site.name} email address: ${verifyUrl}`,
    });
    return true;
  } catch (err) {
    console.error("Failed to send verification email:", err);
    return false;
  }
}

function getInviteSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXTAUTH_SECRET or JWT_SECRET must be configured in production");
  }
  return "baobab-invite-dev-secret";
}

export function signTeamInviteToken(memberId: string, email: string): string {
  return crypto
    .createHmac("sha256", getInviteSecret())
    .update(`team-invite:${memberId}:${email.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 40);
}

export function verifyTeamInviteToken(memberId: string, email: string, token: string): boolean {
  if (!memberId || !email || !token) return false;
  const expected = signTeamInviteToken(memberId, email);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function sendTeamInviteEmail(
  toEmail: string,
  inviterName: string,
  role: string,
  acceptUrl: string
): Promise<boolean> {
  const from = await resolveSystemFromAddress();
  if (!from) return false;

  const safeInviter = escapeHtml(inviterName);
  const safeRole = escapeHtml(role);
  const safeSiteName = escapeHtml(site.name);
  const safeAcceptUrl = escapeHtml(acceptUrl);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: [toEmail],
      subject: `${inviterName.replace(/[\r\n]+/g, " ")} invited you to join ${site.name}`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#111113;">
          <h1 style="font-size:20px;margin:0 0 12px;">You&apos;re invited to ${safeSiteName}</h1>
          <p style="font-size:14px;line-height:1.6;color:#3f3f46;margin:0 0 20px;">
            <strong>${safeInviter}</strong> invited you to collaborate on their ${safeSiteName} workspace as a <strong>${safeRole}</strong>.
          </p>
          <a href="${safeAcceptUrl}" style="display:inline-block;background:#09090b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:500;font-size:14px;">
            Accept invitation &rarr;
          </a>
          <p style="font-size:12px;color:#71717a;margin-top:24px;">
            If you weren&apos;t expecting this invitation, you can safely ignore this email.
          </p>
        </div>
      `,
      text: `${inviterName} invited you to join ${site.name} as a ${role}.\n\nAccept invitation: ${acceptUrl}`,
    });
    return true;
  } catch (err) {
    console.error("Failed to send team invite email:", err);
    return false;
  }
}

export interface PaymentInvoiceItem {
  description: string;
  quantity?: number;
  unitAmount: number;
  totalAmount: number;
}

export interface PaymentInvoiceEmailParams {
  toEmail: string;
  customerName?: string | null;
  invoiceNumber: string;
  referenceNumber: string;
  paymentMethod?: string | null;
  currency: string;
  totalAmount: number;
  paidAt: Date | string;
  purpose: "plan_upgrade" | "domain_order";
  planName?: string | null;
  nextBillingDate?: string | null;
  items: PaymentInvoiceItem[];
}

function formatMoney(currency: string, amount: number): string {
  const code = (currency || "USD").toUpperCase();
  const formatted = Number.isFinite(amount) ? amount.toFixed(2) : "0.00";
  return code === "USD" ? `$${formatted} USD` : `${code} ${formatted}`;
}

export function buildPaymentInvoiceEmail(params: PaymentInvoiceEmailParams): {
  subject: string;
  html: string;
  text: string;
} {
  const paidDate = new Date(params.paidAt);
  const formattedDate = Number.isNaN(paidDate.getTime())
    ? new Date().toUTCString().slice(0, 16)
    : paidDate.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      });

  const baseUrl = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
  const ctaUrl =
    params.purpose === "domain_order"
      ? `${baseUrl}/domains`
      : `${baseUrl}/dashboard`;
  const ctaLabel =
    params.purpose === "domain_order" ? "Manage your domains" : "Open your dashboard";

  const greetingName = params.customerName?.trim() || "there";
  const safeGreetingName = escapeHtml(greetingName);
  const safeSiteName = escapeHtml(site.name);
  const safeInvoiceNumber = escapeHtml(params.invoiceNumber);
  const safeReferenceNumber = escapeHtml(params.referenceNumber);
  const safePaymentMethod = escapeHtml(params.paymentMethod || "Pesepay");
  const safeEmail = escapeHtml(params.toEmail);
  const safeDate = escapeHtml(formattedDate);
  const safeCtaUrl = escapeHtml(ctaUrl);
  const safeSupportEmail = escapeHtml(site.supportEmail);
  const totalFormatted = formatMoney(params.currency, params.totalAmount);
  const safeTotalFormatted = escapeHtml(totalFormatted);

  const summaryNote =
    params.purpose === "plan_upgrade"
      ? `Your ${params.planName || "upgraded"} plan is now active${
          params.nextBillingDate
            ? ` through ${new Date(params.nextBillingDate).toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric",
                timeZone: "UTC",
              })}`
            : ""
        }. You have immediate access to your new sending quotas, domains, and inboxes.`
      : "Thank you for registering with us! Your domain order has been paid and submitted for automated provisioning. You can monitor DNS and inbox setup right from your account.";

  const itemRowsHtml = params.items
    .map((item) => {
      const qty = item.quantity ?? 1;
      return `
        <tr>
          <td style="padding:12px 0;border-bottom:1px solid #e4e4e7;font-size:13.5px;color:#18181b;">
            ${escapeHtml(item.description)}
          </td>
          <td style="padding:12px 8px;border-bottom:1px solid #e4e4e7;font-size:13.5px;color:#52525b;text-align:center;">
            ${qty}
          </td>
          <td style="padding:12px 0;border-bottom:1px solid #e4e4e7;font-size:13.5px;color:#18181b;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;">
            ${escapeHtml(formatMoney(params.currency, item.totalAmount))}
          </td>
        </tr>
      `;
    })
    .join("");

  const itemLinesText = params.items
    .map(
      (item) =>
        `  - ${item.description} (x${item.quantity ?? 1}): ${formatMoney(params.currency, item.totalAmount)}`
    )
    .join("\n");

  const subject = `Payment Receipt & Invoice ${params.invoiceNumber} — ${site.name}`;

  const html = `
    <div style="background:#f4f4f5;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111113;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
        <div style="background:#09090b;color:#ffffff;padding:24px 28px;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;">${safeSiteName}</div>
            <div style="font-size:12px;color:#a1a1aa;margin-top:2px;">Official Payment Receipt &amp; Invoice</div>
          </div>
          <span style="display:inline-block;background:#16a34a;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.06em;padding:5px 10px;border-radius:999px;text-transform:uppercase;">
            PAID
          </span>
        </div>

        <div style="padding:28px;">
          <h1 style="font-size:20px;font-weight:600;margin:0 0 10px;letter-spacing:-0.01em;">
            Thank you for your payment, ${safeGreetingName}!
          </h1>
          <p style="font-size:14px;line-height:1.6;color:#3f3f46;margin:0 0 22px;">
            ${escapeHtml(summaryNote)}
          </p>

          <table width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;border:1px solid #e4e4e7;border-radius:8px;margin-bottom:22px;">
            <tr>
              <td style="padding:14px 16px;font-size:12.5px;color:#71717a;width:50%;vertical-align:top;">
                <div style="margin-bottom:8px;">
                  <span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#a1a1aa;">Invoice Number</span>
                  <strong style="color:#18181b;font-size:13.5px;">${safeInvoiceNumber}</strong>
                </div>
                <div>
                  <span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#a1a1aa;">Date Paid</span>
                  <strong style="color:#18181b;font-size:13.5px;">${safeDate}</strong>
                </div>
              </td>
              <td style="padding:14px 16px;font-size:12.5px;color:#71717a;width:50%;vertical-align:top;">
                <div style="margin-bottom:8px;">
                  <span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#a1a1aa;">Payment Method</span>
                  <strong style="color:#18181b;font-size:13.5px;">${safePaymentMethod}</strong>
                </div>
                <div>
                  <span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#a1a1aa;">Reference</span>
                  <strong style="color:#18181b;font-size:13.5px;font-family:monospace;">${safeReferenceNumber}</strong>
                </div>
              </td>
            </tr>
            <tr>
              <td colspan="2" style="padding:0 16px 14px;font-size:12.5px;color:#71717a;">
                <span style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#a1a1aa;">Billed To</span>
                <strong style="color:#18181b;font-size:13.5px;">${safeEmail}</strong>
              </td>
            </tr>
          </table>

          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:16px;">
            <thead>
              <tr>
                <th align="left" style="padding:8px 0;border-bottom:2px solid #18181b;font-size:11.5px;text-transform:uppercase;letter-spacing:0.05em;color:#71717a;">Description</th>
                <th align="center" style="padding:8px;border-bottom:2px solid #18181b;font-size:11.5px;text-transform:uppercase;letter-spacing:0.05em;color:#71717a;">Qty</th>
                <th align="right" style="padding:8px 0;border-bottom:2px solid #18181b;font-size:11.5px;text-transform:uppercase;letter-spacing:0.05em;color:#71717a;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${itemRowsHtml}
              <tr>
                <td colspan="2" style="padding:14px 0 4px;font-size:14px;font-weight:700;color:#09090b;text-align:right;padding-right:12px;">
                  Total Paid
                </td>
                <td style="padding:14px 0 4px;font-size:16px;font-weight:700;color:#09090b;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;">
                  ${safeTotalFormatted}
                </td>
              </tr>
            </tbody>
          </table>

          <div style="margin-top:24px;">
            <a href="${safeCtaUrl}" style="display:inline-block;background:#09090b;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">
              ${escapeHtml(ctaLabel)} &rarr;
            </a>
          </div>

          <p style="font-size:12px;line-height:1.6;color:#71717a;margin-top:28px;border-top:1px solid #f4f4f5;padding-top:16px;">
            Keep this email as your official receipt for accounting and tax records. Questions about your invoice? Reply directly to this email or contact us at
            <a href="mailto:${safeSupportEmail}" style="color:#18181b;text-decoration:underline;">${safeSupportEmail}</a>.
          </p>
        </div>
      </div>
      <div style="max-width:600px;margin:14px auto 0;text-align:center;font-size:11.5px;color:#71717a;">
        ${safeSiteName} by ${escapeHtml(site.company)} &middot; ${escapeHtml(site.url)}
      </div>
    </div>
  `;

  const text = [
    `Thank you for your payment, ${greetingName}!`,
    "",
    summaryNote,
    "",
    `Invoice Number: ${params.invoiceNumber}`,
    `Date Paid: ${formattedDate}`,
    `Payment Method: ${params.paymentMethod || "Pesepay"}`,
    `Reference: ${params.referenceNumber}`,
    `Billed To: ${params.toEmail}`,
    `Status: PAID`,
    "",
    "Items:",
    itemLinesText,
    "",
    `Total Paid: ${totalFormatted}`,
    "",
    `${ctaLabel.replace(" →", "")}: ${ctaUrl}`,
    "",
    `Questions? Contact ${site.supportEmail}`,
    `${site.name} by ${site.company}`,
  ].join("\n");

  return { subject, html, text };
}

export async function sendPaymentInvoiceEmail(
  params: PaymentInvoiceEmailParams
): Promise<boolean> {
  const from = await resolveSystemFromAddress();
  if (!from) {
    console.warn("No verified domain or AUTH_FROM_EMAIL configured to send payment invoice email.");
    return false;
  }

  const { subject, html, text } = buildPaymentInvoiceEmail(params);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: [params.toEmail],
      replyTo: [site.supportEmail],
      subject,
      html,
      text,
    });
    return true;
  } catch (err) {
    console.error("Failed to send payment invoice email:", err);
    return false;
  }
}

export interface WelcomeAccountEmailParams {
  toEmail: string;
  name?: string | null;
  verifyUrl?: string | null;
}

export function buildWelcomeAccountEmail(params: WelcomeAccountEmailParams): {
  subject: string;
  html: string;
  text: string;
} {
  const baseUrl = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
  const dashboardUrl = `${baseUrl}/dashboard`;
  const docsUrl = `${baseUrl}/docs`;
  const domainsTabUrl = `${baseUrl}/?tab=domains`;
  const registerDomainUrl = `${baseUrl}/domains`;
  const apiKeysTabUrl = `${baseUrl}/?tab=api-keys`;
  const inboxesTabUrl = `${baseUrl}/?tab=inboxes`;
  const emailsTabUrl = `${baseUrl}/?tab=emails`;
  const dnsCheckerUrl = `${baseUrl}/tools/email-dns-checker`;
  const pricingUrl = `${baseUrl}/pricing`;
  const primaryUrl = params.verifyUrl || dashboardUrl;
  const primaryLabel = params.verifyUrl
    ? "Verify email & open dashboard"
    : "Open your dashboard";

  const firstName = params.name?.trim().split(/\s+/)[0] || "there";
  const safeFirstName = escapeHtml(firstName);
  const safeSiteName = escapeHtml(site.name);
  const safePrimaryUrl = escapeHtml(primaryUrl);
  const safeDocsUrl = escapeHtml(docsUrl);
  const safeDomainsTabUrl = escapeHtml(domainsTabUrl);
  const safeRegisterDomainUrl = escapeHtml(registerDomainUrl);
  const safeApiKeysTabUrl = escapeHtml(apiKeysTabUrl);
  const safeInboxesTabUrl = escapeHtml(inboxesTabUrl);
  const safeEmailsTabUrl = escapeHtml(emailsTabUrl);
  const safeDnsCheckerUrl = escapeHtml(dnsCheckerUrl);
  const safePricingUrl = escapeHtml(pricingUrl);
  const safeSupportEmail = escapeHtml(site.supportEmail);

  const subject = `Welcome to ${site.name} — thank you for joining!`;

  const html = `
    <div style="background:#f4f4f5;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111113;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px;overflow:hidden;">
        <div style="background:#09090b;color:#ffffff;padding:26px 28px;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:19px;font-weight:700;letter-spacing:-0.02em;">${safeSiteName}</div>
            <div style="font-size:12px;color:#a1a1aa;margin-top:2px;">Modern Email Infrastructure &amp; Inboxes</div>
          </div>
          <span style="display:inline-block;border:1px solid rgba(255,255,255,0.2);color:#e4e4e7;background:rgba(255,255,255,0.08);font-size:11px;font-weight:700;letter-spacing:0.06em;padding:5px 10px;border-radius:999px;text-transform:uppercase;">
            WELCOME
          </span>
        </div>

        <div style="padding:28px;">
          <h1 style="font-size:22px;font-weight:600;margin:0 0 10px;letter-spacing:-0.02em;">
            Thank you for joining ${safeSiteName}, ${safeFirstName}!
          </h1>
          <p style="font-size:14.5px;line-height:1.65;color:#3f3f46;margin:0 0 22px;">
            We&apos;re glad to have you on board. Your workspace is live on our <strong>Free plan</strong> with
            <strong>3,500 emails/month</strong>, <strong>5 custom sending domains</strong>, <strong>5 custom inboxes</strong>,
            and <strong>1,000 audience contacts</strong> &mdash; no credit card required.
          </p>

          <div style="margin:0 0 24px;">
            <a href="${safePrimaryUrl}" style="display:inline-block;background:#09090b;color:#ffffff;padding:12px 22px;border-radius:9px;text-decoration:none;font-weight:600;font-size:14px;">
              ${escapeHtml(primaryLabel)} &rarr;
            </a>
          </div>

          <div style="background:#fafafa;border:1px solid #e4e4e7;border-radius:10px;padding:18px 20px;margin-bottom:22px;">
            <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#71717a;margin-bottom:12px;">
              4 Steps to Get Started
            </div>
            <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
              <tr>
                <td style="padding:6px 0;vertical-align:top;width:26px;font-weight:700;color:#09090b;font-size:13.5px;">1.</td>
                <td style="padding:6px 0;font-size:13.5px;line-height:1.5;color:#27272a;">
                  <a href="${safeDomainsTabUrl}" style="color:#09090b;font-weight:600;text-decoration:underline;">Add</a> or <a href="${safeRegisterDomainUrl}" style="color:#09090b;font-weight:600;text-decoration:underline;">register a domain</a> &mdash; automated SPF, DKIM, DMARC &amp; Custom MAIL FROM across <code style="background:#f4f4f5;padding:1px 4px;border-radius:4px;">.co.za</code>, <code style="background:#f4f4f5;padding:1px 4px;border-radius:4px;">.com</code>, <code style="background:#f4f4f5;padding:1px 4px;border-radius:4px;">.io</code>, <code style="background:#f4f4f5;padding:1px 4px;border-radius:4px;">.dev</code>, <code style="background:#f4f4f5;padding:1px 4px;border-radius:4px;">.ai</code> &amp; 70+ auto-registered TLDs.
                </td>
              </tr>
              <tr>
                <td style="padding:6px 0;vertical-align:top;width:26px;font-weight:700;color:#09090b;font-size:13.5px;">2.</td>
                <td style="padding:6px 0;font-size:13.5px;line-height:1.5;color:#27272a;">
                  <a href="${safeApiKeysTabUrl}" style="color:#09090b;font-weight:600;text-decoration:underline;">Create an API key</a> &mdash; send via REST API, zero-dependency Node.js/Python SDKs, SMTP, or our native MCP server.
                </td>
              </tr>
              <tr>
                <td style="padding:6px 0;vertical-align:top;width:26px;font-weight:700;color:#09090b;font-size:13.5px;">3.</td>
                <td style="padding:6px 0;font-size:13.5px;line-height:1.5;color:#27272a;">
                  <a href="${safeInboxesTabUrl}" style="color:#09090b;font-weight:600;text-decoration:underline;">Set up a custom domain inbox</a> &mdash; catch-all or dedicated <code style="background:#f4f4f5;padding:1px 4px;border-radius:4px;">support@</code> / <code style="background:#f4f4f5;padding:1px 4px;border-radius:4px;">hello@</code> 3-pane webmail.
                </td>
              </tr>
              <tr>
                <td style="padding:6px 0;vertical-align:top;width:26px;font-weight:700;color:#09090b;font-size:13.5px;">4.</td>
                <td style="padding:6px 0;font-size:13.5px;line-height:1.5;color:#27272a;">
                  <a href="${safeEmailsTabUrl}" style="color:#09090b;font-weight:600;text-decoration:underline;">Send your first email or campaign</a> &mdash; track live delivery logs, opens, clicks &amp; signed webhooks.
                </td>
              </tr>
            </table>
          </div>

          <p style="font-size:13px;line-height:1.6;color:#52525b;margin:0 0 20px;">
            <strong>Quick links:</strong>
            <a href="${safeDocsUrl}" style="color:#09090b;font-weight:600;text-decoration:underline;">API Docs &amp; Playground</a> &middot;
            <a href="${safeDnsCheckerUrl}" style="color:#09090b;font-weight:600;text-decoration:underline;">Free Email DNS Checker</a> &middot;
            <a href="${safePricingUrl}" style="color:#09090b;font-weight:600;text-decoration:underline;">Pricing</a>
          </p>

          <p style="font-size:12px;line-height:1.6;color:#71717a;margin:0;border-top:1px solid #f4f4f5;padding-top:16px;">
            Need a hand setting up DNS or migrating? Just reply to this email or write to
            <a href="mailto:${safeSupportEmail}" style="color:#18181b;text-decoration:underline;">${safeSupportEmail}</a> &mdash; we&apos;re happy to help.
          </p>
        </div>
      </div>
      <div style="max-width:600px;margin:14px auto 0;text-align:center;font-size:11.5px;color:#71717a;">
        ${safeSiteName} by ${escapeHtml(site.company)} &middot; ${escapeHtml(site.url)}
      </div>
    </div>
  `;

  const text = [
    `Thank you for joining ${site.name}, ${firstName}!`,
    "",
    "We're glad to have you on board. Your workspace is live on our Free plan: 3,500 emails/month, 5 custom sending domains, 5 custom inboxes, and 1,000 audience contacts — no credit card required.",
    "",
    `${primaryLabel.replace(" →", "")}: ${primaryUrl}`,
    "",
    "4 Steps to Get Started:",
    `1. Add (${domainsTabUrl}) or register a domain (${registerDomainUrl}) — automated SPF, DKIM, DMARC & Custom MAIL FROM across .co.za, .com, .io, .dev, .ai & 70+ auto-registered TLDs.`,
    `2. Create an API key (${apiKeysTabUrl}) — send via REST API, Node.js/Python SDKs, SMTP, or our native MCP server.`,
    `3. Set up a custom domain inbox (${inboxesTabUrl}) — catch-all or dedicated support@ / hello@ 3-pane webmail.`,
    `4. Send your first email or campaign (${emailsTabUrl}) — track live delivery logs, opens, clicks & signed webhooks.`,
    "",
    `API Docs & Playground: ${docsUrl}`,
    `Free Email DNS Checker: ${dnsCheckerUrl}`,
    `Pricing: ${pricingUrl}`,
    `Need help? Reply to this email or contact ${site.supportEmail}.`,
    "",
    `${site.name} by ${site.company}`,
  ].join("\n");

  return { subject, html, text };
}

export async function sendWelcomeAccountEmail(
  params: WelcomeAccountEmailParams
): Promise<boolean> {
  const from = await resolveSystemFromAddress();
  if (!from) {
    console.warn("No verified domain or AUTH_FROM_EMAIL configured to send welcome email.");
    return false;
  }

  const { subject, html, text } = buildWelcomeAccountEmail(params);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: [params.toEmail],
      replyTo: [site.supportEmail],
      subject,
      html,
      text,
    });
    return true;
  } catch (err) {
    console.error("Failed to send welcome account email:", err);
    return false;
  }
}

export interface AdminPaymentNotificationParams {
  customerEmail: string;
  customerName?: string | null;
  invoiceNumber: string;
  referenceNumber: string;
  paymentMethod: string;
  currency: string;
  totalAmount: number;
  paidAt: Date;
  purpose: "plan_upgrade" | "domain_order";
  planName?: string | null;
  items: PaymentInvoiceItem[];
}

export function buildAdminPaymentNotificationEmail(params: AdminPaymentNotificationParams): {
  subject: string;
  html: string;
  text: string;
} {
  const baseUrl = (process.env.NEXTAUTH_URL || site.url).replace(/\/+$/, "");
  const adminUrl = `${baseUrl}/admin`;
  const amountFormatted = `$${params.totalAmount.toFixed(2)} ${params.currency}`;
  const purposeLabel =
    params.purpose === "plan_upgrade"
      ? `Plan Upgrade${params.planName ? ` (${params.planName})` : ""}`
      : "Domain Order";
  const paidDateStr = params.paidAt.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });

  const subject = `New Payment Received: ${amountFormatted} — ${purposeLabel} (${params.invoiceNumber})`;

  const itemRowsHtml = params.items
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;font-size:13px;color:#18181b;">${escapeHtml(item.description)}</td>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;font-size:13px;color:#52525b;text-align:center;">${item.quantity}</td>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;font-size:13px;color:#18181b;text-align:right;font-weight:600;">$${item.totalAmount.toFixed(2)}</td>
      </tr>`
    )
    .join("");

  const html = `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
    <div style="background:#09090b;color:#fafafa;padding:20px 24px;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#34d399;font-weight:700;">Payment Alert</div>
        <h1 style="margin:4px 0 0;font-size:22px;font-weight:700;color:#ffffff;">${escapeHtml(amountFormatted)} Received</h1>
      </div>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;font-size:14px;color:#3f3f46;line-height:1.6;">
        A verified payment has just been completed on <strong>${escapeHtml(site.name)}</strong>.
      </p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-size:13px;">
        <tr><td style="padding:5px 0;color:#71717a;">Customer</td><td style="padding:5px 0;text-align:right;font-weight:600;">${escapeHtml(params.customerName ? `${params.customerName} (${params.customerEmail})` : params.customerEmail)}</td></tr>
        <tr><td style="padding:5px 0;color:#71717a;">Purpose</td><td style="padding:5px 0;text-align:right;font-weight:600;">${escapeHtml(purposeLabel)}</td></tr>
        <tr><td style="padding:5px 0;color:#71717a;">Payment Method</td><td style="padding:5px 0;text-align:right;">${escapeHtml(params.paymentMethod)}</td></tr>
        <tr><td style="padding:5px 0;color:#71717a;">Invoice #</td><td style="padding:5px 0;text-align:right;font-family:monospace;">${escapeHtml(params.invoiceNumber)}</td></tr>
        <tr><td style="padding:5px 0;color:#71717a;">Reference</td><td style="padding:5px 0;text-align:right;font-family:monospace;">${escapeHtml(params.referenceNumber)}</td></tr>
        <tr><td style="padding:5px 0;color:#71717a;">Paid At</td><td style="padding:5px 0;text-align:right;">${escapeHtml(paidDateStr)}</td></tr>
      </table>

      <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
        <thead>
          <tr>
            <th style="text-align:left;padding:6px 0;border-bottom:2px solid #18181b;font-size:12px;color:#52525b;">Item</th>
            <th style="text-align:center;padding:6px 0;border-bottom:2px solid #18181b;font-size:12px;color:#52525b;">Qty</th>
            <th style="text-align:right;padding:6px 0;border-bottom:2px solid #18181b;font-size:12px;color:#52525b;">Total</th>
          </tr>
        </thead>
        <tbody>${itemRowsHtml}</tbody>
      </table>

      <a href="${escapeHtml(adminUrl)}" style="display:inline-block;background:#09090b;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:13.5px;font-weight:600;">
        View in Super Admin Portal &rarr;
      </a>
    </div>
  </div>
</body>
</html>`.trim();

  const text = [
    `New Payment Received on ${site.name}`,
    `Amount: ${amountFormatted}`,
    `Customer: ${params.customerName ? `${params.customerName} (${params.customerEmail})` : params.customerEmail}`,
    `Purpose: ${purposeLabel}`,
    `Payment Method: ${params.paymentMethod}`,
    `Invoice #: ${params.invoiceNumber}`,
    `Reference: ${params.referenceNumber}`,
    `Paid At: ${paidDateStr}`,
    "",
    "Items:",
    ...params.items.map((i) => `- ${i.description} (x${i.quantity}): $${i.totalAmount.toFixed(2)}`),
    "",
    `Super Admin Portal: ${adminUrl}`,
  ].join("\n");

  return { subject, html, text };
}

export async function sendAdminPaymentNotificationEmail(
  params: AdminPaymentNotificationParams
): Promise<boolean> {
  const recipients = getConfiguredSuperAdminEmails();
  if (recipients.length === 0) return false;

  const from = await resolveSystemFromAddress();
  if (!from) {
    console.warn("No verified domain or AUTH_FROM_EMAIL configured to send admin payment alert.");
    return false;
  }

  const { subject, html, text } = buildAdminPaymentNotificationEmail(params);

  try {
    await getEmailProvider().sendEmail({
      from,
      to: recipients,
      replyTo: [params.customerEmail],
      subject,
      html,
      text,
    });
    return true;
  } catch (err) {
    console.error("Failed to send admin payment notification email:", err);
    return false;
  }
}
