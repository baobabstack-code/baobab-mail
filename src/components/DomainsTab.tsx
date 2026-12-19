"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Globe,
  Mail,
  Palette,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  FileCode2,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  normalizeBrandProfile,
  type BrandTheme,
  type DomainBrandProfile,
} from "@/lib/brand-templates";
import { PageHeader, PanelCard } from "./ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner, Switch, Tooltip } from "./ui/primitives";
import StatusBadge from "./ui/StatusBadge";
import CopyField from "./ui/CopyField";
import ConfirmDialog from "./ui/ConfirmDialog";
import BulkImportModal, { type BulkImportSummary } from "./ui/BulkImportModal";
import ViewToggle, { useViewMode } from "./ui/ViewToggle";
import { errorMessage, useNotify } from "./ui/toast";

const SAMPLE_DOMAINS_CSV = `domain,brand_name,product_description,primary_color,theme
pianolingo.online,PianoLingo,Interactive piano lessons and ear training online,#6366f1,dark
scholaris.co.zw,Scholaris,Modern school management and parent communication platform,#0ea5e9,light`;

export interface ProviderInfo {
  name: "ses" | "brevo";
  label: string;
  smtpMode: "per-domain" | "shared";
}

interface DnsRecord {
  type: string;
  name: string;
  value: string;
  ttl?: number;
  description?: string;
}

interface LiveDnsRecord extends DnsRecord {
  relativeName: string;
  priority?: number;
  hostValue?: string;
  matched: boolean;
  observed: string[];
}

interface DetectedDnsProvider {
  id: string;
  name: string;
  nameservers: string[];
  apexDomain: string;
  dashboardUrl: string;
  supportsAutoSync: boolean;
  usesRelativeHost: boolean;
  credentialFields: Array<{
    key: "apiToken" | "apiKey" | "apiSecret" | "teamId";
    label: string;
    placeholder: string;
    required: boolean;
    hint?: string;
  }>;
  tokenHelpUrl?: string;
  guideSteps: string[];
}

interface DnsStatusPayload {
  domain: string;
  status: "pending" | "verified" | "failed";
  verified: boolean;
  dnsProvider: DetectedDnsProvider;
  records: LiveDnsRecord[];
  matchedCount: number;
  totalCount: number;
  bindZoneFile: string;
  entriConfigured?: boolean;
}

interface EntriApi {
  showEntri?: (config: Record<string, unknown>) => void;
  connectDomain?: (config: Record<string, unknown>) => void;
}

function loadEntriScript(): Promise<EntriApi> {
  return new Promise((resolve, reject) => {
    const win = window as unknown as { entri?: EntriApi };
    if (win.entri && (win.entri.showEntri || win.entri.connectDomain)) {
      resolve(win.entri);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://cdn.goentri.com/entri.js"]');
    if (existing) {
      existing.addEventListener("load", () => {
        if (win.entri) resolve(win.entri);
        else reject(new Error("Entri SDK failed to initialize."));
      });
      existing.addEventListener("error", () => reject(new Error("Failed to load Entri SDK.")));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://cdn.goentri.com/entri.js";
    script.async = true;
    script.onload = () => {
      if (win.entri) resolve(win.entri);
      else reject(new Error("Entri SDK failed to initialize."));
    };
    script.onerror = () => reject(new Error("Failed to load Entri DNS login SDK."));
    document.head.appendChild(script);
  });
}

interface SmtpCredentials {
  username: string;
  password: string;
  server: string;
  port: number;
  shared?: boolean;
}

interface Domain {
  id: string;
  domain: string;
  status: "pending" | "verified" | "failed";
  provider?: string;
  region?: string;
  open_tracking?: boolean;
  click_tracking?: boolean;
  tls?: "opportunistic" | "enforced";
  dns_records: DnsRecord[];
  smtp_credentials?: SmtpCredentials;
  brand_profile?: Partial<DomainBrandProfile> | null;
  created_at: string;
}

type AutoSyncProvider = "cloudflare" | "vercel" | "godaddy" | "hostinger" | "porkbun";

const AUTO_SYNC_PROVIDERS: Array<{
  id: AutoSyncProvider;
  label: string;
  tokenUrl: string;
  fields: Array<{ key: "apiToken" | "apiKey" | "apiSecret" | "teamId"; label: string; placeholder: string; required: boolean }>;
}> = [
  {
    id: "cloudflare",
    label: "Cloudflare",
    tokenUrl: "https://dash.cloudflare.com/profile/api-tokens",
    fields: [{ key: "apiToken", label: "API Token (Zone:DNS:Edit)", placeholder: "Cloudflare scoped API token", required: true }],
  },
  {
    id: "vercel",
    label: "Vercel DNS",
    tokenUrl: "https://vercel.com/account/tokens",
    fields: [
      { key: "apiToken", label: "Vercel Access Token", placeholder: "Personal or team access token", required: true },
      { key: "teamId", label: "Team ID (optional)", placeholder: "team_...", required: false },
    ],
  },
  {
    id: "hostinger",
    label: "Hostinger",
    tokenUrl: "https://hpanel.hostinger.com/profile/api",
    fields: [{ key: "apiToken", label: "Hostinger API Token", placeholder: "hPanel API token", required: true }],
  },
  {
    id: "godaddy",
    label: "GoDaddy",
    tokenUrl: "https://developer.godaddy.com/keys",
    fields: [
      { key: "apiKey", label: "GoDaddy Production API Key", placeholder: "Production key", required: true },
      { key: "apiSecret", label: "GoDaddy API Secret", placeholder: "Production secret", required: true },
    ],
  },
  {
    id: "porkbun",
    label: "Porkbun",
    tokenUrl: "https://porkbun.com/account/api",
    fields: [
      { key: "apiKey", label: "Porkbun API Key", placeholder: "pk1_...", required: true },
      { key: "apiSecret", label: "Porkbun Secret API Key", placeholder: "sk1_...", required: true },
    ],
  },
];

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function relativeNameFallback(recordName: string, domain: string): string {
  const cleanName = recordName.toLowerCase().replace(/\.$/, "");
  const cleanDom = domain.toLowerCase().replace(/\.$/, "");
  if (cleanName === cleanDom || cleanName === "@") return "@";
  if (cleanName.endsWith(`.${cleanDom}`)) {
    return cleanName.slice(0, -(cleanDom.length + 1)) || "@";
  }
  return cleanName;
}

export default function DomainsTab(_props: { provider?: ProviderInfo | null }) {
  void _props;
  const notify = useNotify();

  const [domains, setDomains] = useState<Domain[]>([]);
  const [viewMode, setViewMode] = useViewMode("domains");
  const [loading, setLoading] = useState(true);
  const [newDomain, setNewDomain] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [autoPollEnabled, setAutoPollEnabled] = useState(true);

  const [dnsDomain, setDnsDomain] = useState<Domain | null>(null);
  const [dnsStatus, setDnsStatus] = useState<DnsStatusPayload | null>(null);
  const [loadingDnsStatus, setLoadingDnsStatus] = useState(false);
  const [hostFormat, setHostFormat] = useState<"relative" | "fqdn">("relative");

  // One-click Auto DNS state (credentials live strictly in local component state & never stored)
  const [autoDnsOpen, setAutoDnsOpen] = useState(false);
  const [autoDnsProvider, setAutoDnsProvider] = useState<AutoSyncProvider>("cloudflare");
  const [autoDnsCreds, setAutoDnsCreds] = useState({ apiToken: "", apiKey: "", apiSecret: "", teamId: "" });
  const [syncingAutoDns, setSyncingAutoDns] = useState(false);
  const [launchingEntri, setLaunchingEntri] = useState(false);

  const [settingsDomain, setSettingsDomain] = useState<Domain | null>(null);
  const [smtp, setSmtp] = useState<{ domain: Domain; credentials: SmtpCredentials } | null>(null);
  const [toDelete, setToDelete] = useState<Domain | null>(null);
  const [smtpToDelete, setSmtpToDelete] = useState<Domain | null>(null);

  // Bulk import domains & per-domain Brand Kit modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [brandDomain, setBrandDomain] = useState<Domain | null>(null);
  const [brandDraft, setBrandDraft] = useState<DomainBrandProfile | null>(null);
  const [scanningBrand, setScanningBrand] = useState(false);
  const [savingBrand, setSavingBrand] = useState(false);
  const [generatingTemplates, setGeneratingTemplates] = useState(false);
  const [brandNotes, setBrandNotes] = useState<string[]>([]);

  const replaceDomain = useCallback((updated: Partial<Domain> & { id: string }) => {
    setDomains((list) => list.map((d) => (d.id === updated.id ? { ...d, ...updated } : d)));
    setDnsDomain((d) => (d && d.id === updated.id ? { ...d, ...updated } : d));
    setSettingsDomain((d) => (d && d.id === updated.id ? { ...d, ...updated } : d));
    setBrandDomain((d) => (d && d.id === updated.id ? { ...d, ...updated } : d));
  }, []);

  const openBrandKit = (domain: Domain) => {
    setBrandDomain(domain);
    setBrandDraft(normalizeBrandProfile(domain.domain, domain.brand_profile));
    setBrandNotes([]);
  };

  const scanDomainBrand = async () => {
    if (!brandDomain) return;
    setScanningBrand(true);
    setBrandNotes([]);
    try {
      const res = await api.extractDomainBrand(brandDomain.id, true);
      const profile = res.data?.brand_profile as DomainBrandProfile;
      if (profile) {
        setBrandDraft(profile);
        replaceDomain({ id: brandDomain.id, brand_profile: profile });
      }
      setBrandNotes(res.data?.notes || []);
      notify.success(
        res.data?.scanned ? "Website brand scanned!" : "Smart defaults loaded",
        `Extracted colors and product description for ${brandDomain.domain}.`
      );
    } catch (err) {
      notify.error("Brand scan failed", errorMessage(err));
    } finally {
      setScanningBrand(false);
    }
  };

  const saveDomainBrand = async () => {
    if (!brandDomain || !brandDraft) return;
    setSavingBrand(true);
    try {
      const res = await api.updateDomainBrand(brandDomain.id, brandDraft as unknown as Record<string, unknown>);
      if (res.data?.brand_profile) {
        replaceDomain({ id: brandDomain.id, brand_profile: res.data.brand_profile });
      }
      notify.success("Brand kit saved", `${brandDomain.domain} brand theme updated.`);
    } catch (err) {
      notify.error("Couldn't save brand kit", errorMessage(err));
    } finally {
      setSavingBrand(false);
    }
  };

  const generateCoreTemplatesForDomain = async () => {
    if (!brandDomain || !brandDraft) return;
    setGeneratingTemplates(true);
    try {
      const res = await api.generateBrandedTemplates({
        domain_ids: [brandDomain.id],
        categories: ["welcome", "verification", "password_reset", "invoice_receipt"],
        overwrite_existing: true,
        status: "published",
        brand_override: brandDraft as unknown as Record<string, unknown>,
      });
      const d = res.data;
      replaceDomain({ id: brandDomain.id, brand_profile: brandDraft });
      notify.success(
        "Branded templates ready!",
        `${d.created_count + d.updated_count} brand-matched templates created for ${brandDomain.domain}. Open the Templates tab to preview or edit.`
      );
      setBrandDomain(null);
    } catch (err) {
      notify.error("Couldn't generate templates", errorMessage(err));
    } finally {
      setGeneratingTemplates(false);
    }
  };

  const handleBulkDomains = async (rawText: string): Promise<BulkImportSummary> => {
    const res = await api.bulkImportDomains({ csv: rawText });
    const d = res.data;
    await load();
    return {
      headline: `Processed ${d.total} domain${d.total === 1 ? "" : "s"}`,
      created: d.created,
      skipped: d.skipped,
      failed: d.failed,
      items: (d.results || []).map((r: { domain: string; status: "created" | "skipped" | "failed"; message?: string }) => ({
        label: r.domain,
        status: r.status,
        message: r.message,
      })),
    };
  };

  const load = useCallback(async () => {
    try {
      const response = await api.getDomains();
      setDomains(response.data.domains);
    } catch (error) {
      notify.error("Couldn't load domains", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const inspectDnsStatus = useCallback(
    async (domain: Domain, silent = false) => {
      if (!silent) setLoadingDnsStatus(true);
      try {
        const res = await api.getDomainDnsStatus(domain.id);
        if (!res?.data) return;
        const payload: DnsStatusPayload = res.data;
        setDnsStatus(payload);
        if (payload.dnsProvider?.supportsAutoSync) {
          const detectedId = payload.dnsProvider.id as AutoSyncProvider;
          if (AUTO_SYNC_PROVIDERS.some((p) => p.id === detectedId)) {
            setAutoDnsProvider(detectedId);
          }
        }
        if (payload.status !== domain.status) {
          replaceDomain({ id: domain.id, status: payload.status });
          if (payload.verified) {
            notify.success("Domain verified automatically!", `${domain.domain} is ready to send.`);
          }
        }
      } catch {
        // Non-fatal: manual DNS records still render from domain.dns_records
      } finally {
        if (!silent) setLoadingDnsStatus(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replaceDomain]
  );

  // Inspect DNS provider & live propagation whenever DNS modal opens
  const dnsDomainId = dnsDomain?.id ?? null;
  const dnsDomainRef = useRef<Domain | null>(null);
  dnsDomainRef.current = dnsDomain;

  useEffect(() => {
    if (!dnsDomainId || !dnsDomainRef.current) {
      setDnsStatus(null);
      setAutoDnsOpen(false);
      setAutoDnsCreds({ apiToken: "", apiKey: "", apiSecret: "", teamId: "" });
      return;
    }
    inspectDnsStatus(dnsDomainRef.current);
  }, [dnsDomainId, inspectDnsStatus]);

  // Automatic background verification polling for pending domains (every 15s)
  const pendingDomains = domains.filter((d) => d.status === "pending");
  const pendingKey = pendingDomains.map((d) => d.id).join(",");

  useEffect(() => {
    if (!autoPollEnabled || pendingDomains.length === 0) return;

    const timer = setInterval(async () => {
      for (const dom of pendingDomains) {
        try {
          if (dnsDomainRef.current?.id === dom.id) {
            await inspectDnsStatus(dom, true);
          } else {
            const res = await api.verifyDomain(dom.id);
            if (res?.data?.status && res.data.status !== dom.status) {
              replaceDomain({ id: dom.id, status: res.data.status });
              if (res.data.verified) {
                notify.success("Domain verified automatically!", `${dom.domain} is ready to send.`);
              }
            }
          }
        } catch {
          // Silent retry on next cycle
        }
      }
    }, 15000);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPollEnabled, pendingKey, inspectDnsStatus, replaceDomain]);

  const addDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = newDomain.trim().toLowerCase();
    if (!value) return;
    setAdding(true);
    try {
      const response = await api.addDomain(value);
      const domain: Domain = response.data.domain;
      setDomains((list) => [domain, ...list.filter((d) => d.id !== domain.id)]);
      setNewDomain("");
      setDnsDomain(domain);
      notify.success("Domain added", "We detected your DNS setup — publish or auto-configure the records below.");
    } catch (error) {
      notify.error("Couldn't add domain", errorMessage(error));
    } finally {
      setAdding(false);
    }
  };

  const verify = async (domain: Domain) => {
    setBusyId(domain.id);
    try {
      const response = await api.verifyDomain(domain.id);
      replaceDomain({ id: domain.id, status: response.data.status });
      if (dnsDomain?.id === domain.id) {
        await inspectDnsStatus({ ...domain, status: response.data.status }, true);
      }
      if (response.data.verified) notify.success("Domain verified", `${domain.domain} is ready to send.`);
      else notify.info("Not verified yet", "DNS changes can take a few minutes to propagate. Auto-verify will keep checking.");
    } catch (error) {
      notify.error("Verification failed", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const refreshDns = async (domain: Domain) => {
    setBusyId(domain.id);
    try {
      const response = await api.refreshDomainDns(domain.id);
      if (response.data?.dnsRecords) replaceDomain({ id: domain.id, dns_records: response.data.dnsRecords });
      await inspectDnsStatus(domain, true);
      notify.success("DNS records refreshed", response.message);
    } catch (error) {
      await load();
      notify.warning("Records refreshed", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const handleAutoConfigureDns = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dnsDomain) return;
    setSyncingAutoDns(true);
    try {
      const res = await api.autoConfigureDomainDns(dnsDomain.id, {
        provider: autoDnsProvider,
        apiToken: autoDnsCreds.apiToken || undefined,
        apiKey: autoDnsCreds.apiKey || undefined,
        apiSecret: autoDnsCreds.apiSecret || undefined,
        teamId: autoDnsCreds.teamId || undefined,
      });
      setAutoDnsCreds({ apiToken: "", apiKey: "", apiSecret: "", teamId: "" });
      if (res.data?.status && res.data.status !== dnsDomain.status) {
        replaceDomain({ id: dnsDomain.id, status: res.data.status });
      }
      notify.success("DNS configured automatically", res.message);
      setAutoDnsOpen(false);
      await inspectDnsStatus(dnsDomain, true);
    } catch (error) {
      notify.error("Auto-configure DNS failed", errorMessage(error));
    } finally {
      setSyncingAutoDns(false);
    }
  };

  const downloadBindZone = () => {
    if (!dnsDomain || !dnsStatus?.bindZoneFile) return;
    const blob = new Blob([dnsStatus.bindZoneFile], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${dnsDomain.domain}-baobab-mail-dns.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleEntriConnect = async () => {
    if (!dnsDomain) return;
    setLaunchingEntri(true);
    try {
      const [cfgRes, entri] = await Promise.all([api.getEntriConfig(dnsDomain.id), loadEntriScript()]);
      const cfg = cfgRes.data;
      const targetDomain = dnsDomain;

      const onCloseHandler = (event: Event) => {
        const detail = (event as CustomEvent<{ success?: boolean }>).detail;
        window.removeEventListener("onEntriClose", onCloseHandler);
        if (detail?.success) {
          notify.success("DNS configured via provider sign-in!", "Checking verification now…");
          void inspectDnsStatus(targetDomain, true);
          void verify(targetDomain);
        }
      };
      window.addEventListener("onEntriClose", onCloseHandler);

      const launchPayload = {
        applicationId: cfg.applicationId,
        token: cfg.token,
        dnsRecords: cfg.dnsRecords,
        prefilledDomain: cfg.prefilledDomain,
        userId: cfg.userId,
        onSuccess: () => {
          window.removeEventListener("onEntriClose", onCloseHandler);
          notify.success("DNS configured via provider sign-in!", "Checking verification now…");
          void inspectDnsStatus(targetDomain, true);
          void verify(targetDomain);
        },
      };

      if (entri.connectDomain) {
        entri.connectDomain(launchPayload);
      } else if (entri.showEntri) {
        entri.showEntri(launchPayload);
      } else {
        throw new Error("Entri modal function unavailable.");
      }
    } catch (error) {
      notify.error("Couldn't launch DNS sign-in", errorMessage(error));
    } finally {
      setLaunchingEntri(false);
    }
  };

  const updateTracking = async (
    domain: Domain,
    patch: { open_tracking?: boolean; click_tracking?: boolean; tls?: "opportunistic" | "enforced" }
  ) => {
    setBusyId(domain.id);
    try {
      const res = await api.updateDomain(domain.id, patch);
      replaceDomain({ id: domain.id, ...(res.data?.domain ?? patch) });
      notify.success("Domain settings updated");
    } catch (error) {
      notify.error("Couldn't update domain", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusyId(toDelete.id);
    try {
      await api.deleteDomain(toDelete.id);
      setDomains((list) => list.filter((d) => d.id !== toDelete.id));
      notify.success("Domain deleted", `${toDelete.domain} and its domain-scoped API keys were removed.`);
      setToDelete(null);
    } catch (error) {
      notify.error("Couldn't delete domain", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const openSmtp = async (domain: Domain) => {
    if (domain.smtp_credentials) {
      setSmtp({ domain, credentials: domain.smtp_credentials });
      return;
    }
    setBusyId(domain.id);
    try {
      const response = await api.createSmtpCredentials(domain.id);
      const credentials: SmtpCredentials = response.credentials;
      if (!credentials.shared) {
        replaceDomain({ id: domain.id, smtp_credentials: credentials });
      }
      setSmtp({ domain, credentials });
    } catch (error) {
      notify.error("Couldn't load SMTP credentials", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const removeSmtp = async () => {
    if (!smtpToDelete) return;
    setBusyId(smtpToDelete.id);
    try {
      await api.deleteSmtpCredentials(smtpToDelete.id);
      replaceDomain({ id: smtpToDelete.id, smtp_credentials: undefined });
      if (smtp?.domain.id === smtpToDelete.id) setSmtp(null);
      notify.success("SMTP credentials removed");
      setSmtpToDelete(null);
    } catch (error) {
      notify.error("Couldn't remove SMTP credentials", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const selectedAutoProviderMeta =
    AUTO_SYNC_PROVIDERS.find((p) => p.id === autoDnsProvider) ?? AUTO_SYNC_PROVIDERS[0];

  const liveRecordMap = new Map<string, LiveDnsRecord>();
  for (const r of dnsStatus?.records || []) {
    liveRecordMap.set(`${r.type.toUpperCase()}|${r.name.toLowerCase()}|${r.value}`, r);
  }

  return (
    <>
      <PageHeader
        title="Domains"
        description="Auto-detect your DNS host (Hostinger, Namecheap, GoDaddy, Vercel, Cloudflare), configure SPF/DKIM/DMARC, and auto-verify."
        actions={
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            {pendingDomains.length > 0 ? (
              <Tooltip content="Automatically checks pending domains every 15 seconds until DNS propagates">
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 10px",
                    borderRadius: 8,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: 12.5,
                  }}
                >
                  <Badge tone={autoPollEnabled ? "success" : "neutral"} dot>
                    {autoPollEnabled ? "Auto-verifying (15s)" : "Auto-verify paused"}
                  </Badge>
                  <Switch
                    checked={autoPollEnabled}
                    ariaLabel="Toggle automatic domain verification polling"
                    onChange={setAutoPollEnabled}
                  />
                </div>
              </Tooltip>
            ) : null}
          </div>
        }
      />

      <PanelCard style={{ marginBottom: 18 }}>
        <form
          data-tour="domains-add"
          onSubmit={addDomain}
          style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 12 }}
        >
          <Field label="Domain name" htmlFor="new-domain-input" className="rs-field">
            <input
              id="new-domain-input"
              type="text"
              className="rs-input"
              style={{ minWidth: 280 }}
              placeholder="mail.yourdomain.com"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              disabled={adding}
            />
          </Field>
          <Tooltip content="Register this domain to generate SPF, DKIM, and DMARC verification records">
            <Button type="submit" variant="primary" loading={adding} disabled={!newDomain.trim()}>
              <Plus size={15} /> Add domain
            </Button>
          </Tooltip>
          <Tooltip content="Paste multiple domains at once (one per line) to add them in bulk">
            <Button type="button" variant="secondary" onClick={() => setBulkOpen(true)}>
              <Upload size={14} /> Bulk import domains
            </Button>
          </Tooltip>
        </form>
      </PanelCard>

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading domains…" />
        </div>
      ) : domains.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<Globe size={22} />}
            title="No domains yet"
            description="Add a domain above to auto-detect your DNS provider and generate SPF, DKIM, and DMARC records."
          />
        </div>
      ) : viewMode === "cards" ? (
        <div className="rs-card-grid">
          {domains.map((domain) => {
            const busy = busyId === domain.id;
            const brandColor = domain.brand_profile?.primary_color || "#6366f1";
            return (
              <div key={domain.id} className="rs-item-card" style={{ borderTop: `3px solid ${brandColor}` }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 15, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {domain.domain}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      {domain.brand_profile?.brand_name || "Sending domain"} · Added {formatDate(domain.created_at)}
                    </div>
                  </div>
                  <StatusBadge status={domain.status} />
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <Badge tone="neutral">
                    <span className="rs-mono">{domain.region || "us-east-1"}</span>
                  </Badge>
                  {domain.open_tracking ? <Badge tone="info">Opens</Badge> : null}
                  {domain.click_tracking ? <Badge tone="info">Clicks</Badge> : null}
                </div>

                <div className="rs-item-card-foot">
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {domain.status !== "verified" ? (
                      <Button variant="primary" size="sm" loading={busy} onClick={() => verify(domain)}>
                        Verify
                      </Button>
                    ) : null}
                    <Button variant="secondary" size="sm" onClick={() => setDnsDomain(domain)}>
                      DNS
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => openBrandKit(domain)}>
                      <Palette size={13} /> Brand
                    </Button>
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <Tooltip content="Tracking & TLS settings">
                      <Button variant="ghost" size="sm" iconOnly aria-label={`Settings for ${domain.domain}`} onClick={() => setSettingsDomain(domain)}>
                        <Settings2 size={14} />
                      </Button>
                    </Tooltip>
                    <Tooltip content="View SMTP relay credentials (port 587)">
                      <Button variant="ghost" size="sm" iconOnly aria-label={`SMTP for ${domain.domain}`} disabled={busy} onClick={() => openSmtp(domain)}>
                        <Mail size={14} />
                      </Button>
                    </Tooltip>
                    <Tooltip content="Delete domain">
                      <Button variant="ghost" size="sm" iconOnly aria-label={`Delete ${domain.domain}`} disabled={busy} onClick={() => setToDelete(domain)}>
                        <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                      </Button>
                    </Tooltip>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="Domains">
              <thead>
                <tr>
                  <th>Domain</th>
                  <th>Status</th>
                  <th>Region</th>
                  <th>Tracking</th>
                  <th>Added</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {domains.map((domain) => {
                  const busy = busyId === domain.id;
                  return (
                    <tr key={domain.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: 999,
                              background: domain.brand_profile?.primary_color || "var(--text-muted)",
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{domain.domain}</span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={domain.status} />
                      </td>
                      <td>
                        <Badge tone="neutral">
                          <span className="rs-mono">{domain.region || "us-east-1"}</span>
                        </Badge>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          {domain.open_tracking ? <Badge tone="info">Opens</Badge> : null}
                          {domain.click_tracking ? <Badge tone="info">Clicks</Badge> : null}
                          {!domain.open_tracking && !domain.click_tracking ? (
                            <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Off</span>
                          ) : null}
                        </div>
                      </td>
                      <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>
                        {formatDate(domain.created_at)}
                      </td>
                      <td>
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
                          {domain.status !== "verified" ? (
                            <Tooltip content="Check DNS records and verify this domain">
                              <Button
                                variant="primary"
                                size="sm"
                                loading={busy}
                                onClick={() => verify(domain)}
                              >
                                Verify
                              </Button>
                            </Tooltip>
                          ) : null}
                          <Tooltip content="Configure brand colors, theme, logo & generate email templates for this domain">
                            <Button variant="secondary" size="sm" onClick={() => openBrandKit(domain)}>
                              <Palette size={13} /> Brand
                            </Button>
                          </Tooltip>
                          <Tooltip content="View SPF, DKIM, and DMARC records + Auto-configure DNS">
                            <Button variant="secondary" size="sm" onClick={() => setDnsDomain(domain)}>
                              DNS
                            </Button>
                          </Tooltip>
                          <Tooltip content="Tracking & TLS settings">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Settings for ${domain.domain}`}
                              onClick={() => setSettingsDomain(domain)}
                            >
                              <Settings2 size={14} />
                            </Button>
                          </Tooltip>
                          <Tooltip
                            content={
                              domain.status === "verified"
                                ? "View SMTP relay credentials (port 587)"
                                : "Verify domain first to unlock SMTP credentials"
                            }
                          >
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`SMTP for ${domain.domain}`}
                              disabled={busy}
                              onClick={() => openSmtp(domain)}
                            >
                              <Mail size={14} />
                            </Button>
                          </Tooltip>
                          <Tooltip content="Delete domain and domain-scoped keys">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${domain.domain}`}
                              disabled={busy}
                              onClick={() => setToDelete(domain)}
                            >
                              <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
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
        </div>
      )}

      {/* DNS Records & Auto-Configuration Modal */}
      <Modal
        open={!!dnsDomain}
        onClose={() => setDnsDomain(null)}
        size="lg"
        title={dnsDomain ? `DNS records for ${dnsDomain.domain}` : "DNS records"}
        subtitle="Sign in to your DNS provider for automatic setup, or copy the records below — verification updates automatically."
        footer={
          dnsDomain ? (
            <>
              {dnsStatus?.bindZoneFile ? (
                <Tooltip content="Download standard RFC 1035 BIND zone file for bulk DNS import">
                  <Button variant="ghost" size="sm" onClick={downloadBindZone}>
                    <Download size={14} /> BIND Zone
                  </Button>
                </Tooltip>
              ) : null}
              <Button variant="secondary" loading={busyId === dnsDomain.id} onClick={() => refreshDns(dnsDomain)}>
                <RefreshCw size={14} /> Refresh records
              </Button>
              <Button variant="primary" loading={busyId === dnsDomain.id} onClick={() => verify(dnsDomain)}>
                <CheckCircle2 size={14} /> Verify domain
              </Button>
            </>
          ) : null
        }
      >
        {dnsDomain ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Status + Auto-Verify + Host Format Bar */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <StatusBadge status={dnsDomain.status} />
                {dnsStatus ? (
                  <Badge tone={dnsStatus.matchedCount === dnsStatus.totalCount && dnsStatus.totalCount > 0 ? "success" : "info"}>
                    {dnsStatus.matchedCount}/{dnsStatus.totalCount} DNS records live
                  </Badge>
                ) : null}
                {dnsDomain.status === "pending" && autoPollEnabled ? (
                  <span style={{ fontSize: 12, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Clock size={12} /> Auto-checking every 15s
                  </span>
                ) : null}
              </div>

              <Tooltip content="Hostinger, Namecheap, GoDaddy, Vercel & Cloudflare expect Short/Relative host names (e.g. _amazonses instead of _amazonses.domain.com)">
                <div className="rs-segmented" role="group" aria-label="DNS host format">
                  <button
                    type="button"
                    className="rs-seg-btn"
                    aria-pressed={hostFormat === "relative"}
                    onClick={() => setHostFormat("relative")}
                  >
                    Short host
                  </button>
                  <button
                    type="button"
                    className="rs-seg-btn"
                    aria-pressed={hostFormat === "fqdn"}
                    onClick={() => setHostFormat("fqdn")}
                  >
                    Full FQDN
                  </button>
                </div>
              </Tooltip>
            </div>

            {/* Detected DNS Provider Card */}
            {loadingDnsStatus && !dnsStatus ? (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 10,
                  background: "var(--bg-surface-2)",
                  border: "1px solid var(--border-subtle)",
                  fontSize: 13,
                  color: "var(--text-secondary)",
                }}
              >
                Detecting DNS provider and checking live DNS propagation…
              </div>
            ) : dnsStatus?.dnsProvider ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: "var(--bg-surface-2)",
                  border: "1px solid var(--border-default)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Badge tone="info">Detected DNS: {dnsStatus.dnsProvider.name}</Badge>
                    {dnsStatus.dnsProvider.nameservers.length > 0 ? (
                      <span className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {dnsStatus.dnsProvider.nameservers[0]}
                      </span>
                    ) : null}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {dnsStatus.entriConfigured ? (
                      <Button variant="primary" size="sm" loading={launchingEntri} onClick={handleEntriConnect}>
                        <Wand2 size={13} /> Sign in to {dnsStatus.dnsProvider.name}
                      </Button>
                    ) : null}
                    {dnsStatus.dnsProvider.dashboardUrl ? (
                      <a
                        href={dnsStatus.dnsProvider.dashboardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={dnsStatus.entriConfigured ? "rs-btn rs-btn-ghost rs-btn-sm" : "rs-btn rs-btn-primary rs-btn-sm"}
                      >
                        Open {dnsStatus.dnsProvider.name} DNS <ExternalLink size={12} />
                      </a>
                    ) : null}
                  </div>
                </div>
                <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 3 }}>
                  {dnsStatus.entriConfigured ? (
                    <>
                      <li>
                        Click <strong>Sign in to {dnsStatus.dnsProvider.name}</strong> above to log in and approve DNS records automatically — no API keys needed.
                      </li>
                      <li>Or copy the records below manually into your DNS panel.</li>
                      <li>Verification checks automatically every 15 seconds.</li>
                    </>
                  ) : (
                    <>
                      <li>
                        Open <strong>{dnsStatus.dnsProvider.name}</strong> using the button above and copy each record below using the Short host format.
                      </li>
                      <li>Leave this window open — we auto-check propagation every 15 seconds and verify automatically.</li>
                    </>
                  )}
                </ol>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={() => setAutoDnsOpen((o) => !o)}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      fontSize: 12,
                      color: "var(--text-muted)",
                      cursor: "pointer",
                      textDecoration: "underline",
                    }}
                  >
                    {autoDnsOpen ? "Hide advanced API token sync" : "Advanced: sync with provider API token"}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                {dnsStatus?.entriConfigured ? (
                  <Button variant="primary" size="sm" loading={launchingEntri} onClick={handleEntriConnect}>
                    <Wand2 size={13} /> Sign in to DNS Provider
                  </Button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setAutoDnsOpen((o) => !o)}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    fontSize: 12,
                    color: "var(--text-muted)",
                    cursor: "pointer",
                    textDecoration: "underline",
                  }}
                >
                  {autoDnsOpen ? "Hide advanced API token sync" : "Advanced: sync with provider API token"}
                </button>
              </div>
            )}

            {/* One-Click Auto-Configure DNS Form (Cloudflare, Vercel, Hostinger, GoDaddy, Porkbun) */}
            {autoDnsOpen ? (
              <form
                onSubmit={handleAutoConfigureDns}
                style={{
                  padding: 16,
                  borderRadius: 10,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-strong)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>
                      One-Click Auto-Configure DNS
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      Automatically creates all SPF, DKIM, DMARC, MX & verification records. Credentials are used once in memory and never saved.
                    </div>
                  </div>
                  <a
                    href={selectedAutoProviderMeta.tokenUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rs-link"
                    style={{ fontSize: 12 }}
                  >
                    Get {selectedAutoProviderMeta.label} API token →
                  </a>
                </div>

                <Field label="DNS Provider">
                  <select
                    className="rs-select"
                    value={autoDnsProvider}
                    onChange={(e) => setAutoDnsProvider(e.target.value as AutoSyncProvider)}
                  >
                    {AUTO_SYNC_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </Field>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
                  {selectedAutoProviderMeta.fields.map((f) => (
                    <Field key={f.key} label={f.label} required={f.required}>
                      <input
                        type={f.key === "teamId" ? "text" : "password"}
                        className="rs-input"
                        placeholder={f.placeholder}
                        value={autoDnsCreds[f.key]}
                        onChange={(e) => setAutoDnsCreds((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        required={f.required}
                        autoComplete="off"
                      />
                    </Field>
                  ))}
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <Button variant="ghost" size="sm" onClick={() => setAutoDnsOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm" loading={syncingAutoDns}>
                    <Wand2 size={13} /> Push all DNS records now
                  </Button>
                </div>
              </form>
            ) : null}

            {/* DNS Records List */}
            {(dnsDomain.dns_records || []).length === 0 ? (
              <Alert intent="warning">
                No DNS records were returned yet. Click Refresh records to fetch the latest records.
              </Alert>
            ) : (
              dnsDomain.dns_records.map((rec, idx) => {
                const live = liveRecordMap.get(
                  `${rec.type.toUpperCase()}|${rec.name.replace(/\.$/, "").toLowerCase()}|${rec.value}`
                );
                const displayHost =
                  hostFormat === "relative"
                    ? live?.relativeName || relativeNameFallback(rec.name, dnsDomain.domain)
                    : rec.name;
                const isMx = rec.type.toUpperCase() === "MX";

                return (
                  <div
                    key={`${rec.type}-${rec.name}-${idx}`}
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      background: "var(--bg-surface)",
                      border: "1px solid",
                      borderColor: live?.matched ? "var(--accent-emerald-border)" : "var(--border-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Badge tone="info">{rec.type}</Badge>
                        <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>
                          {rec.description || `${rec.type} record`}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {live ? (
                          <Badge tone={live.matched ? "success" : "warning"} dot>
                            {live.matched ? "Found" : "Pending"}
                          </Badge>
                        ) : null}
                        {rec.ttl ? (
                          <span className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                            TTL {rec.ttl}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <CopyField
                      label={hostFormat === "relative" ? "Host / Name (Short)" : "Host / Name (Full FQDN)"}
                      value={displayHost}
                    />
                    {isMx && live?.hostValue ? (
                      <div style={{ display: "grid", gridTemplateColumns: "100px 1fr", gap: 10 }}>
                        <CopyField label="Priority" value={String(live.priority ?? 10)} />
                        <CopyField label="Mail Server / Value" value={live.hostValue} />
                      </div>
                    ) : (
                      <CopyField label="Value" value={rec.value} />
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : null}
      </Modal>

      {/* Tracking & TLS Settings Modal */}
      <Modal
        open={!!settingsDomain}
        onClose={() => setSettingsDomain(null)}
        title={settingsDomain ? `Configuration — ${settingsDomain.domain}` : "Domain configuration"}
        subtitle="Control click tracking, open tracking, and TLS policy."
        footer={
          <Button variant="primary" onClick={() => setSettingsDomain(null)}>
            Done
          </Button>
        }
      >
        {settingsDomain ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div>
                <div style={{ fontWeight: 500 }}>Click Tracking</div>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Track when recipients click links inside your HTML emails.
                </div>
              </div>
              <Switch
                checked={!!settingsDomain.click_tracking}
                disabled={busyId === settingsDomain.id}
                ariaLabel="Toggle click tracking"
                onChange={(v) => updateTracking(settingsDomain, { click_tracking: v })}
              />
            </div>

            <div style={{ height: 1, background: "var(--border-subtle)" }} />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div>
                <div style={{ fontWeight: 500 }}>Open Tracking</div>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Track when recipients open messages via a tracking pixel.
                </div>
              </div>
              <Switch
                checked={!!settingsDomain.open_tracking}
                disabled={busyId === settingsDomain.id}
                ariaLabel="Toggle open tracking"
                onChange={(v) => updateTracking(settingsDomain, { open_tracking: v })}
              />
            </div>

            <div style={{ height: 1, background: "var(--border-subtle)" }} />

            <Field
              label="TLS Policy"
              hint="Opportunistic TLS attempts encrypted delivery and falls back if unsupported; Enforced requires TLS."
            >
              <select
                className="rs-select"
                value={settingsDomain.tls || "opportunistic"}
                disabled={busyId === settingsDomain.id}
                onChange={(e) =>
                  updateTracking(settingsDomain, { tls: e.target.value as "opportunistic" | "enforced" })
                }
              >
                <option value="opportunistic">Opportunistic TLS (recommended)</option>
                <option value="enforced">Enforced TLS</option>
              </select>
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* SMTP Credentials Modal */}
      <Modal
        open={!!smtp}
        onClose={() => setSmtp(null)}
        title={smtp ? `SMTP credentials — ${smtp.domain.domain}` : "SMTP credentials"}
        subtitle="Connect any SMTP client, Nodemailer, or legacy application."
        footer={
          smtp ? (
            <>
              {!smtp.credentials.shared ? (
                <Button variant="danger" onClick={() => setSmtpToDelete(smtp.domain)}>
                  Revoke SMTP credentials
                </Button>
              ) : null}
              <Button variant="primary" onClick={() => setSmtp(null)}>
                Close
              </Button>
            </>
          ) : null
        }
      >
        {smtp ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {smtp.credentials.shared ? (
              <Alert intent="info" title="SMTP relay credentials">
                Use these credentials with STARTTLS on port {smtp.credentials.port} to send from{" "}
                {smtp.domain.domain}.
              </Alert>
            ) : (
              <Alert intent="success" title="Domain SMTP credentials">
                <ShieldCheck size={14} style={{ verticalAlign: "middle", marginRight: 4 }} />
                Scoped exclusively to {smtp.domain.domain}.
              </Alert>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
              <CopyField label="SMTP Host" value={smtp.credentials.server} />
              <CopyField label="Port (STARTTLS)" value={String(smtp.credentials.port)} />
            </div>
            <CopyField label="Username" value={smtp.credentials.username} />
            <CopyField label="Password" value={smtp.credentials.password} mask />
          </div>
        ) : null}
      </Modal>

      {/* Domain Brand Kit & Quick Template Generator Modal */}
      <Modal
        open={!!brandDomain && !!brandDraft}
        onClose={() => !savingBrand && !generatingTemplates && setBrandDomain(null)}
        size="lg"
        title={brandDomain ? `Brand Kit · ${brandDomain.domain}` : "Domain Brand Kit"}
        subtitle="Match your email templates to this product's brand colors, logo, theme, and messaging."
        footer={
          brandDomain && brandDraft ? (
            <>
              <Button variant="secondary" onClick={() => setBrandDomain(null)} disabled={savingBrand || generatingTemplates}>
                Close
              </Button>
              <Button variant="secondary" onClick={saveDomainBrand} loading={savingBrand} disabled={generatingTemplates}>
                Save Brand Kit
              </Button>
              <Button variant="primary" onClick={generateCoreTemplatesForDomain} loading={generatingTemplates} disabled={savingBrand}>
                <FileCode2 size={14} /> Generate 4 Core Templates
              </Button>
            </>
          ) : null
        }
      >
        {brandDomain && brandDraft ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 10,
                padding: "12px 14px",
                borderRadius: 10,
                background: "var(--bg-subtle)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: brandDraft.primary_color,
                    color: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                  }}
                >
                  {brandDraft.brand_name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{brandDraft.brand_name}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Scan https://{brandDomain.domain} to pull colors, logo &amp; description automatically
                  </div>
                </div>
              </div>
              <Button type="button" variant="secondary" size="sm" loading={scanningBrand} onClick={scanDomainBrand}>
                <RefreshCw size={13} /> Scan Website Brand
              </Button>
            </div>

            {brandNotes.length > 0 ? <Alert intent="info">{brandNotes.join(" ")}</Alert> : null}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Brand / Product Name">
                <input
                  className="rs-input"
                  value={brandDraft.brand_name}
                  onChange={(e) => setBrandDraft({ ...brandDraft, brand_name: e.target.value })}
                />
              </Field>
              <Field label="Email Theme">
                <select
                  className="rs-select"
                  value={brandDraft.theme}
                  onChange={(e) => setBrandDraft({ ...brandDraft, theme: e.target.value as BrandTheme })}
                >
                  <option value="light">Crisp Light Card</option>
                  <option value="dark">Obsidian Dark Mode</option>
                  <option value="bold">Bold Brand Hero Banner</option>
                  <option value="minimal">Minimal Editorial</option>
                </select>
              </Field>
              <Field label="Primary Brand Color">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    type="color"
                    value={brandDraft.primary_color}
                    onChange={(e) => setBrandDraft({ ...brandDraft, primary_color: e.target.value })}
                    style={{ width: 38, height: 36, padding: 2, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "transparent", cursor: "pointer" }}
                  />
                  <input
                    className="rs-input rs-mono"
                    value={brandDraft.primary_color}
                    onChange={(e) => setBrandDraft({ ...brandDraft, primary_color: e.target.value })}
                  />
                </div>
              </Field>
              <Field label="Accent Color">
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    type="color"
                    value={brandDraft.accent_color}
                    onChange={(e) => setBrandDraft({ ...brandDraft, accent_color: e.target.value })}
                    style={{ width: 38, height: 36, padding: 2, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "transparent", cursor: "pointer" }}
                  />
                  <input
                    className="rs-input rs-mono"
                    value={brandDraft.accent_color}
                    onChange={(e) => setBrandDraft({ ...brandDraft, accent_color: e.target.value })}
                  />
                </div>
              </Field>
            </div>

            <Field label="What does this product do?">
              <textarea
                className="rs-textarea"
                rows={2}
                value={brandDraft.product_description}
                onChange={(e) => setBrandDraft({ ...brandDraft, product_description: e.target.value })}
              />
            </Field>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Logo URL (optional)">
                <input
                  className="rs-input"
                  value={brandDraft.logo_url}
                  onChange={(e) => setBrandDraft({ ...brandDraft, logo_url: e.target.value })}
                  placeholder={`https://${brandDomain.domain}/logo.png`}
                />
              </Field>
              <Field label="Footer Text">
                <input
                  className="rs-input"
                  value={brandDraft.footer_text}
                  onChange={(e) => setBrandDraft({ ...brandDraft, footer_text: e.target.value })}
                />
              </Field>
            </div>
          </div>
        ) : null}
      </Modal>

      <BulkImportModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Import Domains"
        subtitle="Add up to 50 domains at once (each gets SES DKIM tokens, SNS event tracking, Catch-All inbox, and optional Brand Kit)."
        placeholder={SAMPLE_DOMAINS_CSV}
        sampleCsv={SAMPLE_DOMAINS_CSV}
        sampleFilename="baobab-domains-sample.csv"
        hint="Paste one domain per line (e.g. pianolingo.online) OR CSV with optional columns: domain,brand_name,product_description,primary_color,theme"
        submitLabel="Import domains"
        onImport={handleBulkDomains}
      />

      <ConfirmDialog
        open={!!toDelete}
        title={`Delete ${toDelete?.domain}?`}
        busy={busyId === toDelete?.id}
        onCancel={() => setToDelete(null)}
        onConfirm={remove}
      >
        This removes the domain and any API keys pinned to it. This cannot be undone.
      </ConfirmDialog>

      <ConfirmDialog
        open={!!smtpToDelete}
        title={`Revoke SMTP credentials for ${smtpToDelete?.domain}?`}
        confirmLabel="Revoke"
        busy={busyId === smtpToDelete?.id}
        onCancel={() => setSmtpToDelete(null)}
        onConfirm={removeSmtp}
      >
        Apps authenticating over SMTP with these credentials will stop sending immediately.
      </ConfirmDialog>
    </>
  );
}
