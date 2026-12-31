const API_BASE = "/api";

class ApiClient {
  private token: string | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      this.token = localStorage.getItem("auth_token");
    }
  }

  setToken(token: string) {
    this.token = token;
    if (typeof window !== "undefined") {
      localStorage.setItem("auth_token", token);
    }
  }

  clearToken() {
    this.token = null;
    if (typeof window !== "undefined") {
      localStorage.removeItem("auth_token");
    }
  }

  private async request(endpoint: string, options: RequestInit = {}) {
    const url = `${API_BASE}${endpoint}`;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: "Network error" }));
      const details =
        typeof error.details === "string" && error.details !== error.error
          ? `: ${error.details}`
          : "";
      throw new Error(`${error.error || "Request failed"}${details}`);
    }

    return response.json();
  }

  // Auth
  async login(email: string, password: string) {
    const response = await this.request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (response.data?.token) {
      this.setToken(response.data.token);
    }
    return response;
  }

  async register(email: string, password: string, name?: string) {
    const response = await this.request("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    });
    if (response.data?.token) {
      this.setToken(response.data.token);
    }
    return response;
  }

  async getUser() {
    return this.request("/auth/me");
  }

  async updateProfile(data: { name?: string; currentPassword?: string; newPassword?: string }) {
    return this.request("/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  // Domains
  async getDomains() {
    return this.request("/domains");
  }

  async addDomain(domain: string) {
    return this.request("/domains", {
      method: "POST",
      body: JSON.stringify({ domain }),
    });
  }

  async updateDomain(
    id: string,
    patch: { open_tracking?: boolean; click_tracking?: boolean; tls?: "opportunistic" | "enforced"; region?: string }
  ) {
    return this.request(`/domains/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }

  async deleteDomain(id: string) {
    return this.request(`/domains/${id}`, { method: "DELETE" });
  }

  async verifyDomain(id: string) {
    return this.request(`/domains/${id}/verify`, { method: "POST" });
  }

  async refreshDomainDns(id: string) {
    return this.request(`/domains/${id}/retry-dns`, { method: "POST" });
  }

  async getDomainDnsStatus(id: string) {
    return this.request(`/domains/${id}/dns-status`);
  }

  async autoConfigureDomainDns(
    id: string,
    payload: {
      provider: "cloudflare" | "vercel" | "godaddy" | "hostinger" | "porkbun";
      apiToken?: string;
      apiKey?: string;
      apiSecret?: string;
      teamId?: string;
    }
  ) {
    return this.request(`/domains/${id}/auto-dns`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async getEntriConfig(id: string) {
    return this.request(`/domains/${id}/entri-token`, { method: "POST" });
  }

  async createSmtpCredentials(domainId: string) {
    return this.request(`/domains/${domainId}/smtp`, { method: "POST" });
  }

  async deleteSmtpCredentials(domainId: string) {
    return this.request(`/domains/${domainId}/smtp`, { method: "DELETE" });
  }

  // API Keys
  async getApiKeys() {
    return this.request("/api-keys");
  }

  async createApiKey(
    domainId: string | null,
    keyName: string,
    permissions: string[] = ["send"],
    permissionLevel: "full_access" | "sending_access" = domainId ? "sending_access" : "full_access",
    isSandbox = false
  ) {
    return this.request("/api-keys", {
      method: "POST",
      body: JSON.stringify({ domainId, keyName, permissions, permissionLevel, isSandbox }),
    });
  }

  async deleteApiKey(id: string) {
    return this.request(`/api-keys/${id}`, { method: "DELETE" });
  }

  // Emails
  async sendEmail(payload: {
    from: string;
    to: string | string[];
    cc?: string[];
    bcc?: string[];
    reply_to?: string[];
    subject?: string;
    html?: string;
    text?: string;
    scheduled_at?: string;
    template_id?: string;
    variables?: Record<string, string>;
    tags?: Array<{ name: string; value: string }>;
    inbox_id?: string;
    sandbox?: boolean;
  }) {
    return this.request("/emails", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async getEmailLogs(
    params: {
      page?: number;
      limit?: number;
      domain_id?: string;
      status?: string;
      sandbox?: string;
      q?: string;
    } = {}
  ) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value) searchParams.append(key, value.toString());
    });
    const query = searchParams.toString();
    return this.request(`/emails/logs${query ? `?${query}` : ""}`);
  }

  async getEmail(id: string) {
    return this.request(`/emails/${id}`);
  }

  async cancelEmail(id: string) {
    return this.request(`/emails/${id}/cancel`, { method: "POST" });
  }

  // Broadcasts
  async getBroadcasts() {
    return this.request("/broadcasts");
  }

  async createBroadcast(data: Record<string, unknown>) {
    return this.request("/broadcasts", { method: "POST", body: JSON.stringify(data) });
  }

  async updateBroadcast(id: string, data: Record<string, unknown>) {
    return this.request(`/broadcasts/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteBroadcast(id: string) {
    return this.request(`/broadcasts/${id}`, { method: "DELETE" });
  }

  async sendBroadcast(id: string) {
    return this.request(`/broadcasts/${id}/send`, { method: "POST" });
  }

  async sendTestBroadcast(id: string, to: string) {
    return this.request(`/broadcasts/${id}/test`, {
      method: "POST",
      body: JSON.stringify({ to }),
    });
  }

  async selectAbWinner(id: string, winner?: "A" | "B") {
    return this.request(`/broadcasts/${id}/ab-winner`, {
      method: "POST",
      body: JSON.stringify(winner ? { winner } : {}),
    });
  }

  // Templates
  async getTemplates() {
    return this.request("/templates");
  }

  async createTemplate(data: Record<string, unknown>) {
    return this.request("/templates", { method: "POST", body: JSON.stringify(data) });
  }

  async updateTemplate(id: string, data: Record<string, unknown>) {
    return this.request(`/templates/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteTemplate(id: string) {
    return this.request(`/templates/${id}`, { method: "DELETE" });
  }

  // Audiences & Contacts
  async getAudiences() {
    return this.request("/audiences");
  }

  async createAudience(name: string) {
    return this.request("/audiences", { method: "POST", body: JSON.stringify({ name }) });
  }

  async updateAudience(
    id: string,
    data: {
      name?: string;
      sunset_enabled?: boolean;
      sunset_after_days?: number;
      sunset_min_sends?: number;
      sunset_action?: "tag_inactive" | "unsubscribe";
    }
  ) {
    return this.request(`/audiences/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteAudience(id: string) {
    return this.request(`/audiences/${id}`, { method: "DELETE" });
  }

  async getContacts(audienceId: string, params: { q?: string; unsubscribed?: string } = {}) {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.unsubscribed) sp.set("unsubscribed", params.unsubscribed);
    const qs = sp.toString();
    return this.request(`/audiences/${audienceId}/contacts${qs ? `?${qs}` : ""}`);
  }

  async addContact(
    audienceId: string,
    data: {
      email: string;
      first_name?: string;
      last_name?: string;
      unsubscribed?: boolean;
      attributes?: Record<string, unknown>;
    }
  ) {
    return this.request(`/audiences/${audienceId}/contacts`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateContact(
    audienceId: string,
    contactId: string,
    data: {
      first_name?: string;
      last_name?: string;
      unsubscribed?: boolean;
      attributes?: Record<string, unknown>;
    }
  ) {
    return this.request(`/audiences/${audienceId}/contacts/${contactId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteContact(audienceId: string, contactId: string) {
    return this.request(`/audiences/${audienceId}/contacts/${contactId}`, { method: "DELETE" });
  }

  async importContacts(
    audienceId: string,
    contacts: Array<{
      email: string;
      first_name?: string;
      last_name?: string;
      unsubscribed?: boolean;
      attributes?: Record<string, unknown>;
    }>
  ) {
    return this.request(`/audiences/${audienceId}/contacts/import`, {
      method: "POST",
      body: JSON.stringify({ contacts }),
    });
  }

  // Dynamic Segments
  async getSegments(audienceId?: string) {
    const qs = audienceId ? `?audience_id=${encodeURIComponent(audienceId)}` : "";
    return this.request(`/segments${qs}`);
  }

  async getSegment(id: string) {
    return this.request(`/segments/${id}`);
  }

  async createSegment(data: Record<string, unknown>) {
    return this.request("/segments", { method: "POST", body: JSON.stringify(data) });
  }

  async updateSegment(id: string, data: Record<string, unknown>) {
    return this.request(`/segments/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteSegment(id: string) {
    return this.request(`/segments/${id}`, { method: "DELETE" });
  }

  // Events & Automations
  async getEvents(params: { event_name?: string; email?: string } = {}) {
    const sp = new URLSearchParams();
    if (params.event_name) sp.set("event_name", params.event_name);
    if (params.email) sp.set("email", params.email);
    const qs = sp.toString();
    return this.request(`/events${qs ? `?${qs}` : ""}`);
  }

  async trackEvent(data: {
    email: string;
    event_name: string;
    properties?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
    audience_id?: string | null;
  }) {
    return this.request("/events", { method: "POST", body: JSON.stringify(data) });
  }

  async getAutomations() {
    return this.request("/automations");
  }

  async getAutomation(id: string) {
    return this.request(`/automations/${id}`);
  }

  async createAutomation(data: Record<string, unknown>) {
    return this.request("/automations", { method: "POST", body: JSON.stringify(data) });
  }

  async updateAutomation(id: string, data: Record<string, unknown>) {
    return this.request(`/automations/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteAutomation(id: string) {
    return this.request(`/automations/${id}`, { method: "DELETE" });
  }

  async triggerAutomation(id: string, data: { email: string; properties?: Record<string, unknown> }) {
    return this.request(`/automations/${id}/trigger`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getLifecycleAnalytics() {
    return this.request("/analytics/lifecycle");
  }

  // Outbound Webhooks
  async getWebhooks() {
    return this.request("/webhooks");
  }

  async createWebhook(data: { endpoint_url: string; events: string[]; description?: string }) {
    return this.request("/webhooks", { method: "POST", body: JSON.stringify(data) });
  }

  async updateWebhook(id: string, data: Record<string, unknown>) {
    return this.request(`/webhooks/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteWebhook(id: string) {
    return this.request(`/webhooks/${id}`, { method: "DELETE" });
  }

  async testWebhook(id: string, eventType = "email.delivered") {
    return this.request(`/webhooks/${id}/test`, {
      method: "POST",
      body: JSON.stringify({ event_type: eventType }),
    });
  }

  async getWebhookDeliveries(id: string) {
    return this.request(`/webhooks/${id}/deliveries`);
  }

  // API Request Logs
  async getApiLogs(params: { page?: number; limit?: number; status?: string; method?: string; q?: string } = {}) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) sp.set(k, String(v));
    });
    const qs = sp.toString();
    return this.request(`/logs${qs ? `?${qs}` : ""}`);
  }

  // Metrics
  async getMetrics(params: { range?: string; domain_id?: string } = {}) {
    const sp = new URLSearchParams();
    if (params.range) sp.set("range", params.range);
    if (params.domain_id) sp.set("domain_id", params.domain_id);
    const qs = sp.toString();
    return this.request(`/metrics${qs ? `?${qs}` : ""}`);
  }

  // Team
  async getTeamMembers() {
    return this.request("/team");
  }

  async inviteTeamMember(email: string, role: "admin" | "developer" | "member") {
    return this.request("/team", { method: "POST", body: JSON.stringify({ email, role }) });
  }

  async removeTeamMember(id: string) {
    return this.request(`/team/${id}`, { method: "DELETE" });
  }

  // Suppressions
  async getSuppressions(params: { q?: string; reason?: string } = {}) {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.reason) sp.set("reason", params.reason);
    const qs = sp.toString();
    return this.request(`/suppressions${qs ? `?${qs}` : ""}`);
  }

  async addSuppression(data: { email: string; reason?: string; note?: string }) {
    return this.request("/suppressions", { method: "POST", body: JSON.stringify(data) });
  }

  async deleteSuppression(id: string) {
    return this.request(`/suppressions/${id}`, { method: "DELETE" });
  }

  // Billing & Quotas
  async getBilling() {
    return this.request("/billing");
  }

  async createCheckoutSession(plan: "pro" | "scale") {
    return this.request("/billing/checkout", { method: "POST", body: JSON.stringify({ plan }) });
  }

  async createBillingPortal() {
    return this.request("/billing/portal", { method: "POST" });
  }

  // Auth Recovery & Verification
  async forgotPassword(email: string) {
    return this.request("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });
  }

  async resetPassword(token: string, password: string) {
    return this.request("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
  }

  async verifyEmailToken(token: string) {
    return this.request("/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) });
  }

  async resendVerificationEmail() {
    return this.request("/auth/resend-verification", { method: "POST" });
  }

  async processScheduledEmails() {
    return this.request("/cron/process-scheduled", { method: "POST" });
  }

  // Domain Reseller (Beta)
  async searchResellerDomains(q: string) {
    return this.request(`/domains/search?q=${encodeURIComponent(q)}`);
  }

  async getRegistrantContacts() {
    return this.request("/reseller/contacts");
  }

  async saveRegistrantContact(data: Record<string, unknown>) {
    return this.request("/reseller/contacts", { method: "POST", body: JSON.stringify(data) });
  }

  async getResellerOrders() {
    return this.request("/reseller/orders");
  }

  async createResellerOrder(data: {
    items: Array<{ domainName: string; action?: "register" | "renew" | "transfer"; years?: number }>;
    registrantContactId?: string | null;
  }) {
    return this.request("/reseller/orders", { method: "POST", body: JSON.stringify(data) });
  }

  async confirmSandboxPayment(orderId: string) {
    return this.request("/webhooks/payment", { method: "POST", body: JSON.stringify({ orderId }) });
  }

  async getRegisteredDomains() {
    return this.request("/reseller/domains");
  }

  async refreshRegisteredDomain(id: string) {
    return this.request(`/reseller/domains/${id}`);
  }

  async updateRegisteredDomain(
    id: string,
    data: {
      nameservers?: string[];
      whois_privacy?: boolean;
      auto_renew?: boolean;
      transfer_lock?: boolean;
      dnssecMode?: 0 | 1 | 2;
    }
  ) {
    return this.request(`/reseller/domains/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async renewRegisteredDomain(id: string, years = 1) {
    return this.request(`/reseller/domains/${id}/renew`, {
      method: "POST",
      body: JSON.stringify({ years }),
    });
  }

  async getAdminCosts() {
    return this.request("/admin/costs");
  }

  async getAdminTlds() {
    return this.request("/admin/tlds");
  }

  async upsertAdminTld(data: Record<string, unknown>) {
    return this.request("/admin/tlds", { method: "POST", body: JSON.stringify(data) });
  }

  async syncAdminTldsFromDna(opts?: { percent?: number; minMarginUsd?: number; maxMarginUsd?: number }) {
    return this.request("/admin/tlds", {
      method: "POST",
      body: JSON.stringify({ action: "sync_catalogue", ...(opts || {}) }),
    });
  }

  async updateAdminTld(id: string, data: Record<string, unknown>) {
    return this.request(`/admin/tlds/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteAdminTld(id: string) {
    return this.request(`/admin/tlds/${id}`, { method: "DELETE" });
  }

  // Domain-Linked Inboxes
  async getInboxes() {
    return this.request("/inboxes");
  }

  async createInbox(data: {
    domain_id: string;
    local_part?: string;
    is_catch_all?: boolean;
    display_name?: string;
    forward_to?: string;
    auto_reply_enabled?: boolean;
    auto_reply_subject?: string;
    auto_reply_body?: string;
  }) {
    return this.request("/inboxes", { method: "POST", body: JSON.stringify(data) });
  }

  async updateInbox(id: string, data: Record<string, unknown>) {
    return this.request(`/inboxes/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteInbox(id: string) {
    return this.request(`/inboxes/${id}`, { method: "DELETE" });
  }

  async getInboxMessages(
    params: {
      inbox_id?: string;
      domain_id?: string;
      folder?: string;
      starred?: string;
      unread?: string;
      label?: string;
      assigned_to?: string;
      q?: string;
    } = {}
  ) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) sp.set(k, v);
    });
    const qs = sp.toString();
    return this.request(`/inboxes/messages${qs ? `?${qs}` : ""}`);
  }

  async simulateInboundMessage(data: {
    inbox_id: string;
    from_email?: string;
    from_name?: string;
    subject?: string;
    text?: string;
  }) {
    return this.request("/inboxes/messages", { method: "POST", body: JSON.stringify(data) });
  }

  async getInboxMessage(id: string) {
    return this.request(`/inboxes/messages/${id}`);
  }

  async updateInboxMessage(
    id: string,
    data: {
      is_read?: boolean;
      is_starred?: boolean;
      folder?: "inbox" | "sent" | "archived" | "trash";
      labels?: string[];
      assigned_to?: string | null;
    }
  ) {
    return this.request(`/inboxes/messages/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteInboxMessage(id: string) {
    return this.request(`/inboxes/messages/${id}`, { method: "DELETE" });
  }

  async replyToInboxMessage(id: string, data: { text: string; subject?: string; to?: string }) {
    return this.request(`/inboxes/messages/${id}/reply`, { method: "POST", body: JSON.stringify(data) });
  }

  async getInboxMessageNotes(id: string) {
    return this.request(`/inboxes/messages/${id}/notes`);
  }

  async addInboxMessageNote(id: string, body: string) {
    return this.request(`/inboxes/messages/${id}/notes`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
  }

  async getInboundRules() {
    return this.request("/inboxes/rules");
  }

  async createInboundRule(data: Record<string, unknown>) {
    return this.request("/inboxes/rules", { method: "POST", body: JSON.stringify(data) });
  }

  async updateInboundRule(id: string, data: Record<string, unknown>) {
    return this.request(`/inboxes/rules/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteInboundRule(id: string) {
    return this.request(`/inboxes/rules/${id}`, { method: "DELETE" });
  }

  // Domain Brand Kits & Branded Template Generator
  async getDomainBrand(domainId: string) {
    return this.request(`/domains/${domainId}/brand`);
  }

  async updateDomainBrand(domainId: string, data: Record<string, unknown>) {
    return this.request(`/domains/${domainId}/brand`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async extractDomainBrand(domainId: string, save = true) {
    return this.request(`/domains/${domainId}/brand/extract`, {
      method: "POST",
      body: JSON.stringify({ save }),
    });
  }

  async generateBrandedTemplates(data: {
    domain_ids: string[];
    categories: string[];
    auto_scan_missing?: boolean;
    overwrite_existing?: boolean;
    status?: "draft" | "published";
    brand_override?: Record<string, unknown>;
  }) {
    return this.request("/templates/generate", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Platform-Wide Bulk Import Endpoints
  async bulkImportDomains(payload: { domains?: unknown[]; csv?: string; text?: string }) {
    return this.request("/domains/bulk", { method: "POST", body: JSON.stringify(payload) });
  }

  async bulkImportTemplates(payload: { templates?: unknown[]; csv?: string }) {
    return this.request("/templates/bulk", { method: "POST", body: JSON.stringify(payload) });
  }

  async bulkImportAudiences(payload: { audiences?: unknown[]; csv?: string; text?: string }) {
    return this.request("/audiences/bulk", { method: "POST", body: JSON.stringify(payload) });
  }

  async bulkImportInboxes(payload: { inboxes?: unknown[]; csv?: string; text?: string }) {
    return this.request("/inboxes/bulk", { method: "POST", body: JSON.stringify(payload) });
  }

  async bulkImportSuppressions(payload: {
    suppressions?: unknown[];
    csv?: string;
    text?: string;
    default_reason?: string;
  }) {
    return this.request("/suppressions/bulk", { method: "POST", body: JSON.stringify(payload) });
  }

  // Provider
  async getProvider(): Promise<{
    data: { name: "ses" | "brevo"; label: string; smtpMode: "per-domain" | "shared" };
  }> {
    return this.request("/provider");
  }
}

export const api = new ApiClient();
