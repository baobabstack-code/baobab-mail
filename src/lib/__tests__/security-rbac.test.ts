/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";

const mockQuery = jest.fn();
const mockVerifyApiKey = jest.fn();
const mockRecordAdminAudit = jest.fn();
const mockRequireAdminActor = jest.fn();
const mockEnsureAdminPortalTables = jest.fn();

jest.mock("../database", () => ({
  query: (...args: unknown[]) => mockQuery(...args),
}));

jest.mock("../api-keys", () => ({
  verifyApiKey: (...args: unknown[]) => mockVerifyApiKey(...args),
  generateApiKey: jest.fn(),
  getUserApiKeys: jest.fn().mockResolvedValue([]),
}));

jest.mock("../admin-portal", () => {
  const actual = jest.requireActual("../admin-portal");
  return {
    ...actual,
    requireAdminActor: (...args: unknown[]) => mockRequireAdminActor(...args),
    recordAdminAudit: (...args: unknown[]) => mockRecordAdminAudit(...args),
    ensureAdminPortalTables: (...args: unknown[]) => mockEnsureAdminPortalTables(...args),
  };
});

import { generateJWT, verifyJWT } from "../auth";
import { resolveRequestAuth } from "../middleware";
import {
  WORKSPACE_ROLE_PERMISSIONS,
  canApiKeyPerform,
  hasWorkspacePermission,
  isSendingOnlyApiKey,
} from "../rbac";
import type { ApiKey } from "../database";
import { POST as createApiKey } from "@/app/api/api-keys/route";
import { POST as createWebhook } from "@/app/api/webhooks/route";
import { PATCH as patchAdminUser } from "@/app/api/admin/users/[id]/route";
import { POST as impersonateUser } from "@/app/api/admin/impersonate/route";
import { POST as createAdminRole } from "@/app/api/admin/roles/route";

const TEST_SECRET = "unit-test-super-secret-jwt-key-123456";

function makeApiKey(overrides: Partial<ApiKey> = {}): ApiKey {
  return {
    id: "key-1",
    user_id: "user-1",
    domain_id: null,
    key_name: "Test key",
    key_hash: "hash",
    key_prefix: "bm_test",
    permissions: ["send"],
    permission_level: "sending_access",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("Workspace RBAC permission matrix", () => {
  it("grants owners wildcard access and scopes admin/developer/member correctly", () => {
    expect(WORKSPACE_ROLE_PERMISSIONS.owner).toContain("*");
    expect(hasWorkspacePermission("owner", "billing:write")).toBe(true);
    expect(hasWorkspacePermission("admin", "team:manage")).toBe(true);
    expect(hasWorkspacePermission("admin", "billing:write")).toBe(true);
    expect(hasWorkspacePermission("developer", "api_keys:write")).toBe(true);
    expect(hasWorkspacePermission("developer", "team:manage")).toBe(false);
    expect(hasWorkspacePermission("developer", "billing:write")).toBe(false);
    expect(hasWorkspacePermission("member", "emails:send")).toBe(true);
    expect(hasWorkspacePermission("member", "inboxes:write")).toBe(true);
    expect(hasWorkspacePermission("member", "api_keys:write")).toBe(false);
    expect(hasWorkspacePermission("member", "domains:write")).toBe(false);
  });

  it("restricts sending_access API keys to emails:send and emails:read", () => {
    const sendOnly = makeApiKey({ permission_level: "sending_access", permissions: ["send"] });
    const fullKey = makeApiKey({ permission_level: "full_access", permissions: ["full_access"] });

    expect(isSendingOnlyApiKey(sendOnly)).toBe(true);
    expect(canApiKeyPerform(sendOnly, "emails:send")).toBe(true);
    expect(canApiKeyPerform(sendOnly, "emails:read")).toBe(true);
    expect(canApiKeyPerform(sendOnly, "api_keys:write")).toBe(false);
    expect(canApiKeyPerform(sendOnly, "webhooks:write")).toBe(false);
    expect(canApiKeyPerform(sendOnly, "team:manage")).toBe(false);
    expect(canApiKeyPerform(sendOnly, "billing:write")).toBe(false);

    expect(isSendingOnlyApiKey(fullKey)).toBe(false);
    expect(canApiKeyPerform(fullKey, "api_keys:write")).toBe(true);
    expect(canApiKeyPerform(undefined, "billing:write")).toBe(true);
  });
});

describe("JWT HS256 algorithm pinning", () => {
  beforeEach(() => {
    process.env.NEXTAUTH_SECRET = TEST_SECRET;
  });

  it("accepts validly signed HS256 tokens and rejects alg:none forged tokens", () => {
    const token = generateJWT({ id: "u-1", email: "dev@example.com", name: "Dev" });
    const verified = verifyJWT(token);
    expect(verified).toMatchObject({ id: "u-1", email: "dev@example.com" });

    // Craft unsigned alg:none JWT
    const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    const forgedNone = `${b64({ alg: "none", typ: "JWT" })}.${b64({
      id: "admin-1",
      email: "owner@example.com",
    })}.`;
    expect(verifyJWT(forgedNone)).toBeNull();
  });

  it("preserves impersonatedBy claim on short-lived impersonation tokens", () => {
    const token = generateJWT(
      { id: "u-2", email: "customer@example.com" },
      { expiresIn: "1h", impersonatedBy: "owner@baobabmail.dev" }
    );
    const verified = verifyJWT(token);
    expect(verified?.impersonatedBy).toBe("owner@baobabmail.dev");
  });
});

describe("Middleware suspension & API key scope enforcement", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXTAUTH_SECRET = TEST_SECRET;
  });

  it("rejects already-issued JWTs belonging to suspended users", async () => {
    const token = generateJWT({ id: "suspended-user", email: "banned@example.com" });
    mockQuery.mockResolvedValueOnce({
      rows: [{ email: "banned@example.com", is_suspended: true }],
    });

    const req = new NextRequest("http://localhost/api/domains", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(await resolveRequestAuth(req)).toBeNull();
  });

  it("blocks sending_access API keys from POST /api/api-keys and POST /api/webhooks", async () => {
    mockVerifyApiKey.mockResolvedValue(makeApiKey({ permission_level: "sending_access", permissions: ["send"] }));
    mockQuery.mockResolvedValue({ rows: [{ email: "user@example.com", is_suspended: false }] });

    const keyReq = new NextRequest("http://localhost/api/api-keys", {
      method: "POST",
      headers: {
        authorization: "Bearer bm_sendonly_123",
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "Escalated Key", permissionLevel: "full_access" }),
    });
    const keyRes = await createApiKey(keyReq);
    expect(keyRes.status).toBe(403);

    const whReq = new NextRequest("http://localhost/api/webhooks", {
      method: "POST",
      headers: {
        authorization: "Bearer bm_sendonly_123",
        "content-type": "application/json",
      },
      body: JSON.stringify({ endpoint_url: "https://example.com/hook", events: ["email.sent"] }),
    });
    const whRes = await createWebhook(whReq);
    expect(whRes.status).toBe(403);
  });

  it("blocks POST /api/webhooks pointing at cloud metadata IP (SSRF)", async () => {
    const token = generateJWT({ id: "u-1", email: "user@example.com" });
    mockQuery.mockResolvedValue({ rows: [{ email: "user@example.com", is_suspended: false }] });

    const req = new NextRequest("http://localhost/api/webhooks", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        endpoint_url: "http://169.254.169.254/latest/meta-data/",
        events: ["email.sent"],
      }),
    });
    const res = await createWebhook(req);
    expect(res.status).toBe(400);
  });
});

describe("Super Admin RBAC privilege escalation guards", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnsureAdminPortalTables.mockResolvedValue(undefined);
    mockRecordAdminAudit.mockResolvedValue(undefined);
  });

  it("blocks non-owner admin from promoting a user to is_admin", async () => {
    mockRequireAdminActor.mockResolvedValue({
      userId: "sub-admin-1",
      email: "subadmin@example.com",
      name: "Sub Admin",
      isOwnerSuperAdmin: false,
      permissions: ["users:write"],
    });
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: "target-1",
          email: "target@example.com",
          plan: "free",
          email_verified: true,
          is_admin: false,
          custom_monthly_limit: null,
          is_suspended: false,
        },
      ],
    });

    const req = new NextRequest("http://localhost/api/admin/users/target-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ is_admin: true }),
    });
    const res = await patchAdminUser(req, { params: Promise.resolve({ id: "target-1" }) });
    expect(res.status).toBe(403);
  });

  it("blocks non-owner admin from assigning wildcard (*) roles", async () => {
    mockRequireAdminActor.mockResolvedValue({
      userId: "sub-admin-1",
      email: "subadmin@example.com",
      name: "Sub Admin",
      isOwnerSuperAdmin: false,
      permissions: ["users:write", "roles:manage"],
    });
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            email: "target@example.com",
            plan: "free",
            email_verified: true,
            is_admin: false,
            custom_monthly_limit: null,
            is_suspended: false,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: "22222222-2222-4222-8222-222222222222", permissions: ["*"] }],
      });

    const req = new NextRequest("http://localhost/api/admin/users/11111111-1111-4111-8111-111111111111", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role_ids: ["22222222-2222-4222-8222-222222222222"] }),
    });
    const res = await patchAdminUser(req, {
      params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }),
    });
    expect(res.status).toBe(403);
  });

  it("blocks non-owner admin from impersonating a Super Admin", async () => {
    mockRequireAdminActor.mockResolvedValue({
      userId: "support-1",
      email: "support@example.com",
      name: "Support",
      isOwnerSuperAdmin: false,
      permissions: ["users:impersonate"],
    });
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          email: "owner@example.com",
          name: "Owner",
          plan: "enterprise",
          is_admin: true,
        },
      ],
    });

    const req = new NextRequest("http://localhost/api/admin/impersonate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "33333333-3333-4333-8333-333333333333" }),
    });
    const res = await impersonateUser(req);
    expect(res.status).toBe(403);
  });

  it("blocks non-owner admin from creating a role with wildcard (*) permission", async () => {
    mockRequireAdminActor.mockResolvedValue({
      userId: "role-admin-1",
      email: "roles@example.com",
      name: "Role Admin",
      isOwnerSuperAdmin: false,
      permissions: ["roles:manage"],
    });

    const req = new NextRequest("http://localhost/api/admin/roles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Backdoor Role",
        description: "Attempt",
        permissions: ["*"],
      }),
    });
    const res = await createAdminRole(req);
    expect(res.status).toBe(403);
  });
});
