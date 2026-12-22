"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Shield, ShieldAlert, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { SiteShell } from "../ui/SiteChrome";
import { Container, PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, Field, Spinner } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";

import type { OperatingCostsSnapshot } from "@/lib/operating-costs";

interface TldRow {
  id: string;
  tld: string;
  wholesale_cost: string;
  retail_register_price: string;
  retail_renew_price: string;
  retail_transfer_price: string;
  currency: string;
  is_privacy_available: boolean;
  is_active: boolean;
}

interface AdminOrderRow {
  id: string;
  user_email: string;
  total_amount: string;
  payment_status: string;
  provider_mode: string;
  refund_flagged: boolean;
  created_at: string;
  items: Array<{
    domain_name: string;
    action: string;
    years: number;
    provisioning_status: string;
    error_message?: string | null;
  }>;
}

function fmtUsd(value: number | null, digits = 2): string {
  if (value === null) return "Custom";
  return `$${value.toFixed(digits)}`;
}

export default function AdminPricingPanel({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, loading: authLoading } = useAuth();
  const notify = useNotify();

  const [tlds, setTlds] = useState<TldRow[]>([]);
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [costs, setCosts] = useState<OperatingCostsSnapshot | null>(null);
  const [meta, setMeta] = useState<{ provider: string; mode: string; canSyncCatalogue: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  const [form, setForm] = useState({
    tld: "",
    wholesale_cost: "10.00",
    retail_register_price: "13.99",
    retail_renew_price: "14.99",
    retail_transfer_price: "13.99",
  });
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setForbidden(false);
    try {
      const [res, costsRes] = await Promise.all([
        api.getAdminTlds(),
        api.getAdminCosts().catch(() => null),
      ]);
      setTlds(res.data?.tlds || []);
      setOrders(res.data?.recentOrders || []);
      setCosts(costsRes?.data || null);
      setMeta({
        provider: res.data?.provider || "mock",
        mode: res.data?.mode || "mock",
        canSyncCatalogue: Boolean(res.data?.canSyncCatalogue),
      });
    } catch (err) {
      const msg = errorMessage(err);
      if (msg.toLowerCase().includes("admin") || msg.includes("403")) {
        setForbidden(true);
      } else {
        notify.error("Couldn't load admin pricing", msg);
      }
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const handleSaveTld = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.tld.trim()) return;
    setSaving(true);
    try {
      await api.upsertAdminTld({
        tld: form.tld.trim(),
        wholesale_cost: Number(form.wholesale_cost),
        retail_register_price: Number(form.retail_register_price),
        retail_renew_price: Number(form.retail_renew_price),
        retail_transfer_price: Number(form.retail_transfer_price),
        is_active: true,
      });
      setForm({
        tld: "",
        wholesale_cost: "10.00",
        retail_register_price: "13.99",
        retail_renew_price: "14.99",
        retail_transfer_price: "13.99",
      });
      notify.success("TLD pricing saved");
      load();
    } catch (err) {
      notify.error("Couldn't save TLD", errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (row: TldRow) => {
    try {
      const res = await api.updateAdminTld(row.id, { is_active: !row.is_active });
      setTlds((list) => list.map((t) => (t.id === row.id ? res.data.tld : t)));
      notify.success(`${row.tld} ${!row.is_active ? "enabled" : "disabled"}`);
    } catch (err) {
      notify.error("Update failed", errorMessage(err));
    }
  };

  const handleDeleteTld = async (row: TldRow) => {
    try {
      await api.deleteAdminTld(row.id);
      setTlds((list) => list.filter((t) => t.id !== row.id));
      notify.success(`Removed ${row.tld}`);
    } catch (err) {
      notify.error("Delete failed", errorMessage(err));
    }
  };

  const handleSyncDna = async () => {
    setSyncing(true);
    try {
      const res = await api.syncAdminTldsFromDna();
      notify.success(`Synced ${res.synced ?? 0} TLDs with competitive pricing (+10%, $1.50–$5 cap)`);
      load();
    } catch (err) {
      notify.error("Catalogue sync failed", errorMessage(err));
    } finally {
      setSyncing(false);
    }
  };

  const content = (
      <section style={{ padding: embedded ? "0 0 24px" : "40px 0 72px" }}>
        <Container fluid>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 16,
              flexWrap: "wrap",
              marginBottom: 24,
            }}
          >
            <div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <Badge tone="info">
                  <Shield size={11} /> PLATFORM ADMIN
                </Badge>
                {meta ? (
                  <Badge tone="neutral">
                    Registrar: {meta.provider.toUpperCase()} ({meta.mode})
                  </Badge>
                ) : null}
              </div>
              <h1 className="rs-h1" style={{ fontSize: 28, marginBottom: 6 }}>
                Platform Admin & Operating Costs
              </h1>
              <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
                Monitor live infrastructure costs, AWS SES unit economics, plan margins, reseller TLD markups, and order provisioning.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {meta?.canSyncCatalogue ? (
                <Button variant="secondary" loading={syncing} onClick={handleSyncDna}>
                  <RefreshCw size={14} /> Sync Registrar Pricing (+10%, $1.50–$5 cap)
                </Button>
              ) : null}
              <Link href="/domains" className="rs-btn rs-btn-secondary" style={{ textDecoration: "none" }}>
                View Storefront
              </Link>
              <Link href="/dashboard" className="rs-btn rs-btn-ghost" style={{ textDecoration: "none" }}>
                My Domains
              </Link>
            </div>
          </div>

          {authLoading ? (
            <Spinner label="Checking session…" />
          ) : !user ? (
            <PanelCard style={{ maxWidth: 480, margin: "40px auto", textAlign: "center" }}>
              <h2 className="rs-h3" style={{ marginBottom: 8 }}>
                Admin sign-in required
              </h2>
              <Link href="/login" className="rs-btn rs-btn-primary" style={{ textDecoration: "none" }}>
                Sign in
              </Link>
            </PanelCard>
          ) : forbidden ? (
            <Alert intent="error" title="Admin access required">
              Your account does not have admin privileges. Set <code>is_admin = TRUE</code> on your user row or set{" "}
              <code>ADMIN_EMAIL</code> in Vercel environment variables.
            </Alert>
          ) : loading ? (
            <Spinner label="Loading admin dashboard…" />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {costs ? (
                <PanelCard>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
                    <div>
                      <h2 className="rs-h3" style={{ marginBottom: 4 }}>
                        Live Platform Operating Costs & Unit Economics
                      </h2>
                      <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                        Super Admin visibility into monthly hosting burn, AWS SES / SNS variable usage, and per-plan gross margins.
                      </p>
                    </div>
                    <Badge tone="info">Super Admin Only</Badge>
                  </div>

                  {/* Live KPI Row */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: 12,
                      marginBottom: 20,
                    }}
                  >
                    <div className="rs-card" style={{ padding: 14 }}>
                      <div style={{ fontSize: 12, color: "var(--text-tertiary)", marginBottom: 4 }}>
                        Est. Monthly Infra Spend
                      </div>
                      <div className="rs-mono" style={{ fontSize: 22, fontWeight: 700 }}>
                        {fmtUsd(costs.liveMonth.totalInfraCostUsd, 2)}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 4 }}>
                        Fixed {fmtUsd(costs.fixedMonthlyTotalUsd, 2)} + SES/SNS {fmtUsd(costs.liveMonth.variableCostUsd, 4)}
                      </div>
                    </div>

                    <div className="rs-card" style={{ padding: 14 }}>
                      <div style={{ fontSize: 12, color: "var(--text-tertiary)", marginBottom: 4 }}>
                        Estimated MRR
                      </div>
                      <div className="rs-mono" style={{ fontSize: 22, fontWeight: 700 }}>
                        {fmtUsd(costs.workspaces.estimatedMrrUsd, 2)}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 4 }}>
                        {costs.workspaces.total} workspaces ({costs.workspaces.byPlan.free} Free · {costs.workspaces.byPlan.pro} Pro · {costs.workspaces.byPlan.scale} Scale)
                      </div>
                    </div>

                    <div className="rs-card" style={{ padding: 14 }}>
                      <div style={{ fontSize: 12, color: "var(--text-tertiary)", marginBottom: 4 }}>
                        Net Monthly Margin
                      </div>
                      <div
                        className="rs-mono"
                        style={{
                          fontSize: 22,
                          fontWeight: 700,
                          color: costs.workspaces.netMonthlyUsd >= 0 ? "var(--status-success, #10b981)" : "var(--status-warning, #f59e0b)",
                        }}
                      >
                        {costs.workspaces.netMonthlyUsd >= 0 ? "+" : "-"}
                        {fmtUsd(Math.abs(costs.workspaces.netMonthlyUsd), 2)}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 4 }}>
                        MRR minus live infra spend
                      </div>
                    </div>

                    <div className="rs-card" style={{ padding: 14 }}>
                      <div style={{ fontSize: 12, color: "var(--text-tertiary)", marginBottom: 4 }}>
                        Live Volume (This Month)
                      </div>
                      <div className="rs-mono" style={{ fontSize: 22, fontWeight: 700 }}>
                        {(costs.liveMonth.outboundEmails + costs.liveMonth.inboundEmails).toLocaleString()}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 4 }}>
                        {costs.liveMonth.outboundEmails.toLocaleString()} sent · {costs.liveMonth.inboundEmails.toLocaleString()} inbound
                      </div>
                    </div>
                  </div>

                  {/* Fixed Stack Table */}
                  <div style={{ marginBottom: 20 }}>
                    <h3 style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, color: "var(--text-primary)" }}>
                      Fixed Infrastructure Stack & Variable AWS Rates
                    </h3>
                    <div style={{ overflowX: "auto" }}>
                      <table className="rs-table" style={{ width: "100%", fontSize: 13 }}>
                        <thead>
                          <tr>
                            <th style={{ textAlign: "left" }}>Component</th>
                            <th style={{ textAlign: "left" }}>Provider</th>
                            <th style={{ textAlign: "left" }}>Tier / Unit Rate</th>
                            <th style={{ textAlign: "right" }}>Monthly Cost</th>
                          </tr>
                        </thead>
                        <tbody>
                          {costs.fixedStack.map((item) => (
                            <tr key={item.id}>
                              <td style={{ fontWeight: 500 }}>{item.label}</td>
                              <td>{item.provider}</td>
                              <td style={{ color: "var(--text-secondary)" }}>{item.tier}</td>
                              <td className="rs-mono" style={{ textAlign: "right" }}>
                                {fmtUsd(item.monthlyUsd, 2)}
                              </td>
                            </tr>
                          ))}
                          <tr>
                            <td style={{ fontWeight: 500 }}>Outbound Email (AWS SES + transfer)</td>
                            <td>AWS SES (us-east-1)</td>
                            <td style={{ color: "var(--text-secondary)" }}>
                              ${costs.variableRates.outboundPer1kUsd.toFixed(2)} / 1,000 emails (~${costs.variableRates.blendedOutboundPer1kUsd.toFixed(3)} blended)
                            </td>
                            <td className="rs-mono" style={{ textAlign: "right" }}>
                              {fmtUsd(costs.liveMonth.outboundCostUsd, 4)}
                            </td>
                          </tr>
                          <tr>
                            <td style={{ fontWeight: 500 }}>Inbound Email (AWS SES + SNS)</td>
                            <td>AWS SES + SNS</td>
                            <td style={{ color: "var(--text-secondary)" }}>
                              First {costs.variableRates.inboundFreeMonthly.toLocaleString()}/mo free, then ${costs.variableRates.inboundPer1kUsd.toFixed(2)} / 1,000
                            </td>
                            <td className="rs-mono" style={{ textAlign: "right" }}>
                              {fmtUsd(costs.liveMonth.inboundCostUsd, 4)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Plan Unit Economics Table */}
                  <div>
                    <h3 style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, color: "var(--text-primary)" }}>
                      Plan Unit Economics & Gross Margin (vs AWS SES Cost)
                    </h3>
                    <div style={{ overflowX: "auto" }}>
                      <table className="rs-table" style={{ width: "100%", fontSize: 13 }}>
                        <thead>
                          <tr>
                            <th style={{ textAlign: "left" }}>Plan</th>
                            <th style={{ textAlign: "right" }}>Price / mo</th>
                            <th style={{ textAlign: "right" }}>Email Quota</th>
                            <th style={{ textAlign: "right" }}>Max SES Cost (100%)</th>
                            <th style={{ textAlign: "right" }}>Typical Cost (35%)</th>
                            <th style={{ textAlign: "right" }}>Floor Margin</th>
                            <th style={{ textAlign: "right" }}>Typical Margin</th>
                          </tr>
                        </thead>
                        <tbody>
                          {costs.planEconomics.map((p) => (
                            <tr key={p.id}>
                              <td style={{ fontWeight: 600 }}>{p.name}</td>
                              <td className="rs-mono" style={{ textAlign: "right" }}>
                                {p.priceMonthlyUsd === null ? "Custom" : `$${p.priceMonthlyUsd}`}
                              </td>
                              <td className="rs-mono" style={{ textAlign: "right" }}>
                                {p.monthlyEmailLimit === null ? "Unlimited" : p.monthlyEmailLimit.toLocaleString()}
                              </td>
                              <td className="rs-mono" style={{ textAlign: "right" }}>
                                {p.maxInfraCostUsd === null ? "Usage" : fmtUsd(p.maxInfraCostUsd, 2)}
                              </td>
                              <td className="rs-mono" style={{ textAlign: "right" }}>
                                {p.typicalInfraCostUsd === null ? "Usage" : fmtUsd(p.typicalInfraCostUsd, 2)}
                              </td>
                              <td className="rs-mono" style={{ textAlign: "right" }}>
                                {p.floorGrossMarginPct === null ? "—" : `${p.floorGrossMarginPct.toFixed(1)}%`}
                              </td>
                              <td className="rs-mono" style={{ textAlign: "right", fontWeight: 600 }}>
                                {p.typicalGrossMarginPct === null ? "—" : `${p.typicalGrossMarginPct.toFixed(1)}%`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </PanelCard>
              ) : null}

              <PanelCard>
                <h2 className="rs-h3" style={{ marginBottom: 14 }}>
                  Add or Update TLD Pricing
                </h2>
                <form
                  onSubmit={handleSaveTld}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                    gap: 10,
                    alignItems: "end",
                  }}
                >
                  <Field label="TLD" required>
                    <input
                      className="rs-input rs-mono"
                      placeholder=".co.zw"
                      value={form.tld}
                      onChange={(e) => setForm({ ...form, tld: e.target.value })}
                      required
                    />
                  </Field>
                  <Field label="Wholesale ($)" required>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="rs-input"
                      value={form.wholesale_cost}
                      onChange={(e) => setForm({ ...form, wholesale_cost: e.target.value })}
                      required
                    />
                  </Field>
                  <Field label="Register ($)" required>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="rs-input"
                      value={form.retail_register_price}
                      onChange={(e) => setForm({ ...form, retail_register_price: e.target.value })}
                      required
                    />
                  </Field>
                  <Field label="Renew ($)" required>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="rs-input"
                      value={form.retail_renew_price}
                      onChange={(e) => setForm({ ...form, retail_renew_price: e.target.value })}
                      required
                    />
                  </Field>
                  <Field label="Transfer ($)" required>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="rs-input"
                      value={form.retail_transfer_price}
                      onChange={(e) => setForm({ ...form, retail_transfer_price: e.target.value })}
                      required
                    />
                  </Field>
                  <Button type="submit" variant="primary" loading={saving}>
                    <Plus size={14} /> Save TLD
                  </Button>
                </form>
              </PanelCard>

              <div className="rs-card" style={{ overflow: "hidden" }}>
                <div className="rs-table-wrap">
                  <table className="rs-table" aria-label="TLD pricing table">
                    <thead>
                      <tr>
                        <th>TLD</th>
                        <th>Wholesale</th>
                        <th>Register</th>
                        <th>Renew</th>
                        <th>Transfer</th>
                        <th>Margin</th>
                        <th>Status</th>
                        <th style={{ textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tlds.map((row) => {
                        const wholesale = Number(row.wholesale_cost);
                        const retail = Number(row.retail_register_price);
                        const margin = wholesale > 0 ? Math.round(((retail - wholesale) / wholesale) * 100) : 0;
                        return (
                          <tr key={row.id}>
                            <td style={{ fontWeight: 600, fontFamily: "var(--font-mono)" }}>{row.tld}</td>
                            <td>${wholesale.toFixed(2)}</td>
                            <td style={{ fontWeight: 600 }}>${retail.toFixed(2)}</td>
                            <td>${Number(row.retail_renew_price).toFixed(2)}</td>
                            <td>${Number(row.retail_transfer_price).toFixed(2)}</td>
                            <td>
                              <Badge tone={margin >= 20 ? "success" : margin > 0 ? "info" : "danger"}>
                                {margin >= 0 ? `+${margin}%` : `${margin}%`}
                              </Badge>
                            </td>
                            <td>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleToggleActive(row)}
                              >
                                <Badge tone={row.is_active ? "success" : "neutral"} dot>
                                  {row.is_active ? "Active" : "Paused"}
                                </Badge>
                              </Button>
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setForm({
                                    tld: row.tld,
                                    wholesale_cost: String(row.wholesale_cost),
                                    retail_register_price: String(row.retail_register_price),
                                    retail_renew_price: String(row.retail_renew_price),
                                    retail_transfer_price: String(row.retail_transfer_price),
                                  })
                                }
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                iconOnly
                                aria-label={`Delete ${row.tld}`}
                                onClick={() => handleDeleteTld(row)}
                              >
                                <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {orders.length > 0 ? (
                <div>
                  <h2 className="rs-h3" style={{ marginBottom: 12 }}>
                    Recent Reseller Orders & Refund Monitor
                  </h2>
                  <div className="rs-card" style={{ overflow: "hidden" }}>
                    <div className="rs-table-wrap">
                      <table className="rs-table" aria-label="All reseller orders">
                        <thead>
                          <tr>
                            <th>Order</th>
                            <th>Customer</th>
                            <th>Items</th>
                            <th>Amount</th>
                            <th>Mode</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {orders.map((ord) => (
                            <tr key={ord.id}>
                              <td style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}>{ord.id.slice(0, 8)}</td>
                              <td style={{ fontSize: 13 }}>{ord.user_email}</td>
                              <td style={{ fontSize: 12.5 }}>
                                {(ord.items || []).map((it, idx) => (
                                  <div key={idx}>
                                    {it.domain_name} ({it.action} · {it.provisioning_status})
                                  </div>
                                ))}
                              </td>
                              <td style={{ fontWeight: 600 }}>${Number(ord.total_amount).toFixed(2)}</td>
                              <td>
                                <Badge tone="neutral">{ord.provider_mode}</Badge>
                              </td>
                              <td>
                                {ord.refund_flagged ? (
                                  <Badge tone="danger">
                                    <ShieldAlert size={11} /> Refund needed
                                  </Badge>
                                ) : (
                                  <Badge tone={ord.payment_status === "paid" ? "success" : "warning"}>
                                    {ord.payment_status}
                                  </Badge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </Container>
      </section>
  );

  return embedded ? content : <SiteShell>{content}</SiteShell>;
}
