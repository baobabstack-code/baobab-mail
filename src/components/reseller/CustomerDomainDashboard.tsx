"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CreditCard,
  Globe,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Server,
  Shield,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { SiteShell } from "../ui/SiteChrome";
import { Container, PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner, Tooltip } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";
import PesepayCheckoutModal from "../payments/PesepayCheckoutModal";

interface RegisteredDomain {
  id: string;
  domain_name: string;
  registrar_provider: string;
  registrar_domain_id?: string | null;
  status: "active" | "expired" | "pending_verification" | "waiting_for_document";
  registered_at: string;
  expires_at: string;
  auto_renew: boolean;
  whois_privacy: boolean;
  transfer_lock: boolean;
  nameservers: string[];
}

interface ResellerOrder {
  id: string;
  total_amount: string;
  currency: string;
  payment_status: string;
  provider_mode: string;
  refund_flagged: boolean;
  created_at: string;
  items: Array<{
    id: string;
    domain_name: string;
    action: string;
    years: number;
    price: number;
    provisioning_status: string;
    error_message?: string | null;
  }>;
}

function daysUntil(dateIso: string): number {
  return Math.ceil((new Date(dateIso).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

export default function CustomerDomainDashboard() {
  const { user, loading: authLoading } = useAuth();
  const notify = useNotify();
  const router = useRouter();

  const [domains, setDomains] = useState<RegisteredDomain[]>([]);
  const [orders, setOrders] = useState<ResellerOrder[]>([]);
  const [providerMeta, setProviderMeta] = useState<{ provider: string; mode: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Nameservers modal
  const [nsTarget, setNsTarget] = useState<RegisteredDomain | null>(null);
  const [nsList, setNsList] = useState<string[]>(["", ""]);
  const [savingNs, setSavingNs] = useState(false);

  // Renew modal
  const [renewTarget, setRenewTarget] = useState<RegisteredDomain | null>(null);
  const [renewYears, setRenewYears] = useState(1);
  const [renewing, setRenewing] = useState(false);
  const [orderCheckout, setOrderCheckout] = useState<{
    orderId: string;
    title: string;
    totalAmount: number;
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [domRes, ordRes] = await Promise.all([api.getRegisteredDomains(), api.getResellerOrders()]);
      setDomains(domRes.data?.domains || []);
      setProviderMeta({
        provider: domRes.data?.provider || "mock",
        mode: domRes.data?.mode || "mock",
      });
      setOrders(ordRes.data?.orders || []);
    } catch (err) {
      notify.error("Couldn't load domains", errorMessage(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (user) loadData();
  }, [user, loadData]);

  const handleToggle = async (
    domain: RegisteredDomain,
    field: "whois_privacy" | "auto_renew" | "transfer_lock",
    value: boolean
  ) => {
    setBusyId(`${domain.id}:${field}`);
    try {
      const res = await api.updateRegisteredDomain(domain.id, { [field]: value });
      const updated: RegisteredDomain = res.data.domain;
      setDomains((list) => list.map((d) => (d.id === domain.id ? updated : d)));
      const labels = {
        whois_privacy: "WHOIS privacy",
        auto_renew: "Auto-renew",
        transfer_lock: "Transfer lock",
      };
      notify.success(`${labels[field]} ${value ? "enabled" : "disabled"} for ${domain.domain_name}`);
    } catch (err) {
      notify.error("Update failed", errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncInfo = async (domain: RegisteredDomain) => {
    setBusyId(`${domain.id}:sync`);
    try {
      const res = await api.refreshRegisteredDomain(domain.id);
      if (res.data?.domain) {
        setDomains((list) => list.map((d) => (d.id === domain.id ? res.data.domain : d)));
        notify.success(`Synced ${domain.domain_name} with registrar`);
      }
    } catch (err) {
      notify.error("Sync failed", errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const openNsModal = (domain: RegisteredDomain) => {
    setNsTarget(domain);
    const current = Array.isArray(domain.nameservers) && domain.nameservers.length >= 2
      ? domain.nameservers
      : ["ns1.baobabstack.com", "ns2.baobabstack.com"];
    setNsList([...current]);
  };

  const handleSaveNs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nsTarget) return;
    const cleaned = nsList.map((s) => s.trim()).filter(Boolean);
    if (cleaned.length < 2) {
      notify.error("At least 2 nameservers are required");
      return;
    }

    setSavingNs(true);
    try {
      const res = await api.updateRegisteredDomain(nsTarget.id, { nameservers: cleaned, dnssecMode: 2 });
      setDomains((list) => list.map((d) => (d.id === nsTarget.id ? res.data.domain : d)));
      notify.success(`Nameservers updated for ${nsTarget.domain_name}`);
      setNsTarget(null);
    } catch (err) {
      notify.error("Couldn't update nameservers", errorMessage(err));
    } finally {
      setSavingNs(false);
    }
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    setRenewing(true);
    try {
      const res = await api.renewRegisteredDomain(renewTarget.id, renewYears);
      const data = res.data;
      if (data?.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (data?.sandboxCheckoutEnabled && data?.order?.id) {
        await api.confirmSandboxPayment(data.order.id);
        notify.success(
          `Renewed ${renewTarget.domain_name}`,
          `Extended by ${renewYears} year${renewYears === 1 ? "" : "s"} (sandbox).`
        );
        setRenewTarget(null);
        loadData();
        return;
      }
      if (data?.order?.id) {
        setRenewTarget(null);
        setOrderCheckout({
          orderId: data.order.id,
          title: `Renew ${renewTarget.domain_name}`,
          totalAmount: Number(data.totalAmount ?? data.order.total_amount ?? 0),
        });
        loadData();
        return;
      }
      notify.info("Renewal order created", `Order #${data?.order?.id?.slice(0, 8)} is pending payment.`);
      setRenewTarget(null);
      loadData();
    } catch (err) {
      notify.error("Renewal failed", errorMessage(err));
    } finally {
      setRenewing(false);
    }
  };

  const handleConnectEmail = async (dom: RegisteredDomain) => {
    setBusyId(`${dom.id}:email`);
    try {
      await api.addDomain(dom.domain_name);
      notify.success(
        "Connected to Baobab Mail",
        `${dom.domain_name} is ready for DNS verification and custom inboxes.`
      );
      router.push("/?tab=domains");
    } catch (err) {
      const msg = errorMessage(err);
      if (/already exists|already added|duplicate/i.test(msg)) {
        notify.info("Already connected", `${dom.domain_name} is already in your sending domains.`);
        router.push("/?tab=domains");
      } else {
        notify.error("Could not connect domain", msg);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SiteShell>
      <section style={{ padding: "40px 0 72px" }}>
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
                  <Globe size={11} /> DOMAINS
                </Badge>
                {providerMeta ? (
                  <Badge tone="neutral">
                    {providerMeta.mode === "live"
                      ? "Live ICANN Registry"
                      : providerMeta.mode === "ote" || providerMeta.mode === "dev"
                      ? "Test Registry (OTE)"
                      : "Sandbox Mode"}
                  </Badge>
                ) : null}
              </div>
              <h1 className="rs-h1" style={{ fontSize: 28, marginBottom: 6 }}>
                My Registered Domains
              </h1>
              <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
                Manage nameservers, WHOIS privacy, auto-renew, transfer locks, and manual renewals.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link href="/domains" className="rs-btn rs-btn-primary" style={{ textDecoration: "none" }}>
                <Plus size={14} /> Register New Domain
              </Link>
              <Link href="/" className="rs-btn rs-btn-secondary" style={{ textDecoration: "none" }}>
                Email Console
              </Link>
              {user?.is_super_admin || user?.is_admin ? (
                <Link href="/admin" className="rs-btn rs-btn-ghost" style={{ textDecoration: "none" }}>
                  Admin Pricing
                </Link>
              ) : null}
            </div>
          </div>

          {authLoading ? (
            <Spinner label="Checking session…" />
          ) : !user ? (
            <PanelCard style={{ maxWidth: 520, margin: "40px auto", textAlign: "center" }}>
              <Globe size={28} style={{ color: "var(--text-muted)", marginBottom: 10 }} />
              <h2 className="rs-h3" style={{ marginBottom: 8 }}>
                Sign in to manage your domains
              </h2>
              <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "var(--text-secondary)" }}>
                Access your registered domains, nameserver delegation, WHOIS privacy, and renewal orders.
              </p>
              <Link href="/login" className="rs-btn rs-btn-primary" style={{ textDecoration: "none" }}>
                Sign in
              </Link>
            </PanelCard>
          ) : loading ? (
            <Spinner label="Loading your domains…" />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
              <div className="rs-card" style={{ overflow: "hidden" }}>
                {domains.length === 0 ? (
                  <EmptyState
                    icon={<Globe size={22} />}
                    title="No registered domains yet"
                    description="Search for an available domain in our Beta Domain Store and register it in seconds."
                    action={
                      <Link href="/domains" className="rs-btn rs-btn-primary" style={{ textDecoration: "none" }}>
                        <Plus size={14} /> Search Domains
                      </Link>
                    }
                  />
                ) : (
                  <div className="rs-table-wrap">
                    <table className="rs-table" aria-label="Registered domains">
                      <thead>
                        <tr>
                          <th>Domain</th>
                          <th>Status</th>
                          <th>Expires</th>
                          <th>Nameservers</th>
                          <th>Protection & Renewal</th>
                          <th style={{ textAlign: "right" }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {domains.map((dom) => {
                          const rem = daysUntil(dom.expires_at);
                          return (
                            <tr key={dom.id}>
                              <td>
                                <div style={{ fontWeight: 600, fontSize: 14 }}>{dom.domain_name}</div>
                                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                  {dom.registrar_provider.toUpperCase()} ·{" "}
                                  {dom.registrar_domain_id ? dom.registrar_domain_id.slice(0, 14) : "synced"}
                                </div>
                              </td>
                              <td>
                                <Badge
                                  tone={
                                    dom.status === "active"
                                      ? "success"
                                      : dom.status === "expired"
                                      ? "danger"
                                      : "warning"
                                  }
                                  dot
                                >
                                  {dom.status.replace(/_/g, " ")}
                                </Badge>
                              </td>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <div style={{ fontSize: 13 }}>{new Date(dom.expires_at).toLocaleDateString()}</div>
                                <div
                                  style={{
                                    fontSize: 11.5,
                                    color: rem <= 30 ? "var(--accent-amber)" : "var(--text-muted)",
                                  }}
                                >
                                  {rem > 0 ? `${rem} days left` : "Expired"}
                                </div>
                              </td>
                              <td>
                                <div style={{ fontSize: 12, color: "var(--text-secondary)", fontFamily: "var(--font-mono)" }}>
                                  {(dom.nameservers || []).slice(0, 2).join(", ")}
                                  {(dom.nameservers || []).length > 2 ? ` +${dom.nameservers.length - 2}` : ""}
                                </div>
                              </td>
                              <td>
                                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                  <Tooltip content="Toggle WHOIS privacy protection">
                                    <Button
                                      size="sm"
                                      variant={dom.whois_privacy ? "secondary" : "ghost"}
                                      loading={busyId === `${dom.id}:whois_privacy`}
                                      onClick={() => handleToggle(dom, "whois_privacy", !dom.whois_privacy)}
                                    >
                                      <Shield size={12} /> Privacy: {dom.whois_privacy ? "On" : "Off"}
                                    </Button>
                                  </Tooltip>
                                  <Tooltip
                                    content={
                                      dom.status !== "active"
                                        ? "Auto-renew can only be changed on Active domains"
                                        : "Toggle automatic renewal 30 days before expiry"
                                    }
                                  >
                                    <Button
                                      size="sm"
                                      variant={dom.auto_renew ? "secondary" : "ghost"}
                                      disabled={dom.status !== "active"}
                                      loading={busyId === `${dom.id}:auto_renew`}
                                      onClick={() => handleToggle(dom, "auto_renew", !dom.auto_renew)}
                                    >
                                      <CalendarClock size={12} /> Auto-Renew: {dom.auto_renew ? "On" : "Off"}
                                    </Button>
                                  </Tooltip>
                                  <Tooltip content="Toggle registrar transfer lock">
                                    <Button
                                      size="sm"
                                      variant={dom.transfer_lock ? "secondary" : "ghost"}
                                      loading={busyId === `${dom.id}:transfer_lock`}
                                      onClick={() => handleToggle(dom, "transfer_lock", !dom.transfer_lock)}
                                    >
                                      <Lock size={12} /> {dom.transfer_lock ? "Locked" : "Unlocked"}
                                    </Button>
                                  </Tooltip>
                                </div>
                              </td>
                              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                <div style={{ display: "inline-flex", gap: 6 }}>
                                  {dom.status === "active" ? (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      loading={busyId === `${dom.id}:email`}
                                      onClick={() => void handleConnectEmail(dom)}
                                    >
                                      <Mail size={13} /> Use for Email
                                    </Button>
                                  ) : null}
                                  <Button size="sm" variant="secondary" onClick={() => openNsModal(dom)}>
                                    <Server size={13} /> Nameservers
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    onClick={() => {
                                      setRenewTarget(dom);
                                      setRenewYears(1);
                                    }}
                                  >
                                    Renew
                                  </Button>
                                  <Tooltip content="Sync live state from registrar">
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      iconOnly
                                      aria-label={`Sync ${dom.domain_name}`}
                                      loading={busyId === `${dom.id}:sync`}
                                      onClick={() => handleSyncInfo(dom)}
                                    >
                                      <RefreshCw size={13} />
                                    </Button>
                                  </Tooltip>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {orders.length > 0 ? (
                <div>
                  <h2 className="rs-h3" style={{ marginBottom: 12 }}>
                    Recent Domain Orders
                  </h2>
                  <div className="rs-card" style={{ overflow: "hidden" }}>
                    <div className="rs-table-wrap">
                      <table className="rs-table" aria-label="Domain orders">
                        <thead>
                          <tr>
                            <th>Order</th>
                            <th>Domains</th>
                            <th>Total</th>
                            <th>Payment</th>
                            <th>Provisioning</th>
                          </tr>
                        </thead>
                        <tbody>
                          {orders.map((ord) => (
                            <tr key={ord.id}>
                              <td>
                                <div style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}>
                                  {ord.id.slice(0, 8)}
                                </div>
                                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                  {new Date(ord.created_at).toLocaleString()}
                                </div>
                              </td>
                              <td>
                                {(ord.items || []).map((it) => (
                                  <div key={it.id} style={{ fontSize: 13 }}>
                                    <strong>{it.domain_name}</strong> ({it.action} · {it.years}y)
                                    {it.error_message ? (
                                      <span style={{ color: "var(--accent-rose)", marginLeft: 6, fontSize: 12 }}>
                                        — {it.error_message}
                                      </span>
                                    ) : null}
                                  </div>
                                ))}
                              </td>
                              <td style={{ fontWeight: 600 }}>${Number(ord.total_amount).toFixed(2)}</td>
                              <td>
                                <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                  <Badge tone={ord.payment_status === "paid" ? "success" : "warning"}>
                                    {ord.payment_status}
                                  </Badge>
                                  {ord.payment_status === "pending" ? (
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      onClick={() =>
                                        setOrderCheckout({
                                          orderId: ord.id,
                                          title: `Domain Order #${ord.id.slice(0, 8)}`,
                                          totalAmount: Number(ord.total_amount),
                                        })
                                      }
                                    >
                                      <CreditCard size={12} /> Pay Now
                                    </Button>
                                  ) : null}
                                </div>
                              </td>
                              <td>
                                {ord.refund_flagged ? (
                                  <Badge tone="danger">Refund flagged</Badge>
                                ) : ord.payment_status !== "paid" ? (
                                  <Badge tone="neutral">Awaiting payment</Badge>
                                ) : (ord.items || []).every((i) => i.provisioning_status === "completed") ? (
                                  <Badge tone="success">Completed</Badge>
                                ) : (
                                  <Badge tone="info">In progress</Badge>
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

      {/* Edit Nameservers Modal */}
      <Modal
        open={Boolean(nsTarget)}
        onClose={() => !savingNs && setNsTarget(null)}
        title={`Nameservers · ${nsTarget?.domain_name || ""}`}
        subtitle="Provide 2 to 13 authoritative nameservers. Changes can take up to 48 hours to propagate worldwide."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNsTarget(null)} disabled={savingNs}>
              Cancel
            </Button>
            <Button type="submit" form="ns-update-form" variant="primary" loading={savingNs}>
              Save Nameservers
            </Button>
          </>
        }
      >
        <form id="ns-update-form" onSubmit={handleSaveNs} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Alert intent="info">
            Configure your DNS records at the target provider before switching delegation so your site and email stay
            online.
          </Alert>
          {nsList.map((ns, idx) => (
            <div key={idx} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                className="rs-input rs-mono"
                placeholder={`ns${idx + 1}.yourdomain.com`}
                value={ns}
                onChange={(e) => setNsList((list) => list.map((v, i) => (i === idx ? e.target.value : v)))}
                required={idx < 2}
              />
              {nsList.length > 2 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  iconOnly
                  aria-label="Remove nameserver"
                  onClick={() => setNsList((list) => list.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                </Button>
              ) : null}
            </div>
          ))}
          {nsList.length < 13 ? (
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setNsList((list) => [...list, ""])}
              >
                <Plus size={13} /> Add nameserver
              </Button>
            </div>
          ) : null}
        </form>
      </Modal>

      {/* Manual Renew Modal */}
      <Modal
        open={Boolean(renewTarget)}
        onClose={() => !renewing && setRenewTarget(null)}
        title={`Renew ${renewTarget?.domain_name || ""}`}
        subtitle="We verify renewability with the registry before creating your renewal order."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenewTarget(null)} disabled={renewing}>
              Cancel
            </Button>
            <Button type="submit" form="renew-domain-form" variant="primary" loading={renewing}>
              Renew Domain
            </Button>
          </>
        }
      >
        <form id="renew-domain-form" onSubmit={handleRenewSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Field label="Renewal period">
            <select
              className="rs-select"
              value={renewYears}
              onChange={(e) => setRenewYears(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5].map((yr) => (
                <option key={yr} value={yr}>
                  +{yr} year{yr === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </Field>
          {renewTarget ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
              Current expiration: <strong>{new Date(renewTarget.expires_at).toLocaleDateString()}</strong>. The registry
              will return the authoritative extended expiration date after renewal.
            </p>
          ) : null}
        </form>
      </Modal>

      <PesepayCheckoutModal
        open={Boolean(orderCheckout)}
        onClose={() => setOrderCheckout(null)}
        title={orderCheckout?.title || "Domain Payment"}
        amountUsd={orderCheckout?.totalAmount ?? 0}
        purpose="domain_order"
        orderId={orderCheckout?.orderId}
        onSuccess={() => {
          setOrderCheckout(null);
          notify.success("Payment confirmed!", "Your domain order is being processed.");
          loadData();
        }}
      />
    </SiteShell>
  );
}
