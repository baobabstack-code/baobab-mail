import { Pool, PoolClient } from "pg";

// PostgreSQL connection pool
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
    ca: undefined,
  },
  max: 5, // Maximum number of clients in the pool (reduced from 20)
  idleTimeoutMillis: 10000, // Close idle clients after 10 seconds (reduced from 30s)
  connectionTimeoutMillis: 5000, // Return an error after 5 seconds if connection could not be established
});

// Export the pool for direct access if needed
export { pool as db };

// Helper function for single queries
export async function query(text: string, params?: unknown[]) {
  const client = await pool.connect();
  try {
    const result = await client.query(text, params);
    return result;
  } finally {
    client.release();
  }
}

// Helper function for transactions
export async function transaction<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Executes a callback inside a transaction scoped to the given tenant user ID
 * (`app.current_user_id`), activating PostgreSQL Row-Level Security policies on
 * all tenant-owned tables when connected under a non-superuser app role.
 */
export async function withTenantContext<T>(
  userId: string,
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  return transaction(async (client) => {
    await client.query("SELECT set_config('app.bypass_rls', 'false', true)");
    await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
    return callback(client);
  });
}

/**
 * Executes a callback inside a transaction with explicit platform-admin RLS
 * bypass (`app.bypass_rls = 'true'`). Use strictly inside verified Super Admin
 * or webhook/system workflows.
 */
export async function withAdminBypassContext<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  return transaction(async (client) => {
    await client.query("SELECT set_config('app.bypass_rls', 'true', true)");
    return callback(client);
  });
}

// Database types (kept from Supabase version)
export type PlanTier = "free" | "pro" | "scale" | "enterprise";

export interface User {
  id: string;
  email: string;
  password_hash: string;
  name?: string;
  plan?: PlanTier;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  subscription_status?: string | null;
  current_period_end?: string | null;
  email_verified?: boolean;
  verification_token?: string | null;
  reset_token?: string | null;
  reset_token_expires_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Domain {
  id: string;
  user_id: string;
  domain: string;
  status: "pending" | "verified" | "failed";
  ses_identity_arn?: string;
  verification_token?: string;
  ses_configuration_set?: string;
  do_domain_id?: string;
  dns_records: unknown[];
  /** Email provider the domain was registered with ("ses" | "brevo"). */
  provider?: string;
  region?: string;
  open_tracking?: boolean;
  click_tracking?: boolean;
  tls?: "opportunistic" | "enforced";
  smtp_credentials?: {
    username: string;
    password: string;
    server: string;
    port: number;
    domain?: string;
  };
  brand_profile?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface ApiKey {
  id: string;
  user_id: string;
  domain_id: string | null;
  key_name: string;
  key_hash: string;
  key_prefix: string;
  permissions: string[];
  permission_level?: "full_access" | "sending_access";
  is_sandbox?: boolean;
  last_used_at?: string;
  created_at: string;
  updated_at: string;
}

export interface EmailLog {
  id: string;
  api_key_id?: string;
  domain_id: string;
  message_id?: string;
  from_email: string;
  to_emails: string[];
  cc_emails: string[];
  bcc_emails: string[];
  reply_to?: string[];
  subject?: string;
  html_content?: string;
  text_content?: string;
  attachments: unknown[];
  headers?: Record<string, string>;
  tags?: Array<{ name: string; value: string }>;
  status:
    | "pending"
    | "scheduled"
    | "sent"
    | "sandboxed"
    | "failed"
    | "delivered"
    | "bounced"
    | "complained"
    | "cancelled";
  last_event?: string;
  ses_message_id?: string;
  provider?: string;
  is_sandbox?: boolean;
  error_message?: string;
  webhook_data?: unknown;
  scheduled_at?: string | null;
  cancelled_at?: string | null;
  idempotency_key?: string | null;
  template_id?: string | null;
  broadcast_id?: string | null;
  opened_at?: string | null;
  clicked_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookEvent {
  id: string;
  email_log_id: string;
  event_type: string;
  event_data: unknown;
  processed: boolean;
  created_at: string;
}

export interface Audience {
  id: string;
  user_id: string;
  name: string;
  contact_count?: number;
  unsubscribed_count?: number;
  engaged_count?: number;
  cooling_count?: number;
  inactive_count?: number;
  sunset_enabled?: boolean;
  sunset_after_days?: number;
  sunset_min_sends?: number;
  sunset_action?: "tag_inactive" | "unsubscribe";
  created_at: string;
  updated_at: string;
}

export type EngagementTier = "new" | "engaged" | "cooling" | "inactive";

export interface Contact {
  id: string;
  audience_id: string;
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  unsubscribed: boolean;
  attributes?: Record<string, unknown>;
  engagement_score?: number;
  engagement_tier?: EngagementTier;
  emails_sent_count?: number;
  opens_count?: number;
  clicks_count?: number;
  last_sent_at?: string | null;
  last_engaged_at?: string | null;
  sunset_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type SegmentOperator =
  | "equals"
  | "not_equals"
  | "contains"
  | "not_contains"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "exists"
  | "not_exists"
  | "in";

export interface SegmentRule {
  field: string;
  operator: SegmentOperator;
  value?: string | number | boolean | string[];
}

export interface Segment {
  id: string;
  user_id: string;
  audience_id: string;
  name: string;
  description?: string | null;
  match_type: "all" | "any";
  rules: SegmentRule[];
  matched_count?: number;
  created_at: string;
  updated_at: string;
}

export interface BroadcastAbConfig {
  variant_b_subject: string;
  variant_b_html_content?: string | null;
  variant_b_text_content?: string | null;
  test_percent: number; // 10..50
  winner_metric: "open_rate" | "click_rate";
  wait_hours: number; // 1..72
  phase?: "draft" | "testing" | "completed";
  sample_size?: number;
  test_sent_at?: string | null;
  winner_variant?: "A" | "B" | null;
  winner_selected_at?: string | null;
}

export interface ContactEvent {
  id: string;
  user_id: string;
  email: string;
  event_name: string;
  properties: Record<string, unknown>;
  created_at: string;
}

export interface Automation {
  id: string;
  user_id: string;
  name: string;
  description?: string | null;
  status: "draft" | "active" | "paused";
  trigger_type: "event" | "contact_created";
  trigger_event: string;
  exit_event?: string | null;
  goal_converted_count?: number;
  audience_id?: string | null;
  from_email: string;
  reply_to?: string | null;
  allow_reentry: boolean;
  enrolled_count: number;
  completed_count: number;
  steps?: AutomationStep[];
  created_at: string;
  updated_at: string;
}

export type AutomationStepType = "send_email" | "delay" | "condition" | "call_webhook" | "ab_split";

export interface AutomationStep {
  id?: string;
  automation_id?: string;
  step_order: number;
  step_type: AutomationStepType;
  config: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface AutomationEnrollment {
  id: string;
  user_id: string;
  automation_id: string;
  email: string;
  contact_id?: string | null;
  context_data: Record<string, unknown>;
  current_step_order: number;
  status: "active" | "completed" | "exited" | "failed";
  next_run_at: string;
  last_error?: string | null;
  exited_reason?: string | null;
  converted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TemplateVariable {
  key: string;
  fallback?: string;
  type?: "string" | "number";
}

export interface Template {
  id: string;
  user_id: string;
  domain_id?: string | null;
  domain_name?: string | null;
  brand_primary_color?: string | null;
  category?: string | null;
  name: string;
  alias?: string | null;
  subject: string;
  from_email?: string | null;
  html_content: string;
  text_content?: string | null;
  variables: TemplateVariable[];
  status: "draft" | "published";
  created_at: string;
  updated_at: string;
}

export interface Broadcast {
  id: string;
  user_id: string;
  audience_id: string | null;
  audience_name?: string | null;
  segment_id?: string | null;
  segment_name?: string | null;
  domain_id?: string | null;
  name: string;
  from_email: string;
  reply_to?: string | null;
  subject: string;
  preview_text?: string | null;
  html_content: string;
  text_content?: string | null;
  status: "draft" | "scheduled" | "testing" | "sending" | "sent" | "failed";
  ab_test_enabled?: boolean;
  ab_config?: BroadcastAbConfig | null;
  scheduled_at?: string | null;
  sent_at?: string | null;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  created_at: string;
  updated_at: string;
}

export interface OutboundWebhook {
  id: string;
  user_id: string;
  endpoint_url: string;
  signing_secret: string;
  events: string[];
  enabled: boolean;
  description?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookDelivery {
  id: string;
  webhook_id: string;
  event_type: string;
  payload: unknown;
  response_status?: number | null;
  response_body?: string | null;
  duration_ms?: number | null;
  success: boolean;
  created_at: string;
}

export interface ApiRequestLog {
  id: string;
  user_id?: string | null;
  api_key_id?: string | null;
  method: string;
  endpoint: string;
  status_code: number;
  request_body?: unknown;
  response_body?: unknown;
  user_agent?: string | null;
  ip_address?: string | null;
  duration_ms?: number | null;
  created_at: string;
}

export interface TeamMember {
  id: string;
  owner_user_id: string;
  email: string;
  role: "admin" | "developer" | "member";
  status: "active" | "invited";
  created_at: string;
  updated_at: string;
}

export type SuppressionReason = "hard_bounce" | "complaint" | "unsubscribe" | "manual";

export interface Suppression {
  id: string;
  user_id: string;
  email: string;
  reason: SuppressionReason;
  note?: string | null;
  created_at: string;
}

export interface WaitlistSignup {
  id: string;
  email: string;
  estimated_volume?: number;
  current_provider?: string;
  referral_source?: string;
  user_agent?: string;
  ip_address?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  created_at: string;
  updated_at: string;
}

// Test database connection
export async function testConnection(): Promise<boolean> {
  try {
    const result = await query("SELECT NOW() as current_time");
    console.log("Database connected successfully:", result.rows[0]);
    return true;
  } catch (error) {
    console.error("Database connection failed:", error);
    return false;
  }
}

// Graceful shutdown
export async function closeDatabase(): Promise<void> {
  await pool.end();
}

// Waitlist operations
export interface CreateWaitlistSignupData {
  email: string;
  estimated_volume?: number;
  current_provider?: string;
  referral_source?: string;
  user_agent?: string;
  ip_address?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

export interface WaitlistAnalytics {
  total_signups: number;
  signups_today: number;
  signups_this_week: number;
  signups_this_month: number;
  avg_estimated_volume: number;
  top_referral_sources: Array<{ source: string; count: number }>;
  top_utm_sources: Array<{ source: string; count: number }>;
}

export async function createWaitlistSignup(data: CreateWaitlistSignupData): Promise<WaitlistSignup> {
  const result = await query(
    `INSERT INTO waitlist_signups (
      email, estimated_volume, current_provider, referral_source, 
      user_agent, ip_address, utm_source, utm_medium, utm_campaign
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    RETURNING *`,
    [
      data.email,
      data.estimated_volume,
      data.current_provider,
      data.referral_source,
      data.user_agent,
      data.ip_address,
      data.utm_source,
      data.utm_medium,
      data.utm_campaign,
    ]
  );
  return result.rows[0];
}

export async function getWaitlistSignupByEmail(email: string): Promise<WaitlistSignup | null> {
  const result = await query(
    "SELECT * FROM waitlist_signups WHERE email = $1",
    [email]
  );
  return result.rows[0] || null;
}

export async function getAllWaitlistSignups(
  limit: number = 100,
  offset: number = 0
): Promise<WaitlistSignup[]> {
  const result = await query(
    "SELECT * FROM waitlist_signups ORDER BY created_at DESC LIMIT $1 OFFSET $2",
    [limit, offset]
  );
  return result.rows;
}

export async function getWaitlistAnalytics(): Promise<WaitlistAnalytics> {
  const [
    totalResult,
    todayResult,
    weekResult,
    monthResult,
    avgVolumeResult,
    referralSourcesResult,
    utmSourcesResult,
  ] = await Promise.all([
    // Total signups
    query("SELECT COUNT(*) as count FROM waitlist_signups"),
    
    // Signups today
    query(
      "SELECT COUNT(*) as count FROM waitlist_signups WHERE created_at >= CURRENT_DATE"
    ),
    
    // Signups this week
    query(
      "SELECT COUNT(*) as count FROM waitlist_signups WHERE created_at >= date_trunc('week', CURRENT_DATE)"
    ),
    
    // Signups this month
    query(
      "SELECT COUNT(*) as count FROM waitlist_signups WHERE created_at >= date_trunc('month', CURRENT_DATE)"
    ),
    
    // Average estimated volume
    query(
      "SELECT AVG(estimated_volume) as avg_volume FROM waitlist_signups WHERE estimated_volume IS NOT NULL"
    ),
    
    // Top referral sources
    query(
      `SELECT referral_source as source, COUNT(*) as count 
       FROM waitlist_signups 
       WHERE referral_source IS NOT NULL 
       GROUP BY referral_source 
       ORDER BY count DESC 
       LIMIT 10`
    ),
    
    // Top UTM sources
    query(
      `SELECT utm_source as source, COUNT(*) as count 
       FROM waitlist_signups 
       WHERE utm_source IS NOT NULL 
       GROUP BY utm_source 
       ORDER BY count DESC 
       LIMIT 10`
    ),
  ]);

  return {
    total_signups: parseInt(totalResult.rows[0].count),
    signups_today: parseInt(todayResult.rows[0].count),
    signups_this_week: parseInt(weekResult.rows[0].count),
    signups_this_month: parseInt(monthResult.rows[0].count),
    avg_estimated_volume: parseFloat(avgVolumeResult.rows[0].avg_volume) || 0,
    top_referral_sources: referralSourcesResult.rows,
    top_utm_sources: utmSourcesResult.rows,
  };
}

export async function getWaitlistSignupsCount(): Promise<number> {
  const result = await query("SELECT COUNT(*) as count FROM waitlist_signups");
  return parseInt(result.rows[0].count);
}

export async function exportWaitlistSignups(): Promise<WaitlistSignup[]> {
  const result = await query(
    "SELECT * FROM waitlist_signups ORDER BY created_at ASC"
  );
  return result.rows;
}

export interface InboundRule {
  id: string;
  user_id: string;
  inbox_id?: string | null;
  inbox_address?: string | null;
  name: string;
  priority: number;
  enabled: boolean;
  match_field: "from" | "to" | "subject" | "body";
  match_operator: "contains" | "equals" | "ends_with" | "regex";
  match_value: string;
  action_label?: string | null;
  action_folder?: "inbox" | "archived" | "trash" | null;
  action_assign_to?: string | null;
  action_forward_to?: string | null;
  action_webhook_url?: string | null;
  hits_count: number;
  last_hit_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface InboundMessageNote {
  id: string;
  user_id: string;
  message_id: string;
  author_email: string;
  body: string;
  created_at: string;
}
