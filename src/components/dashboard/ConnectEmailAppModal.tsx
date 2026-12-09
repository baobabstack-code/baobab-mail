"use client";

import { useEffect, useState } from "react";
import { Check, Forward, KeyRound, Mail, Smartphone } from "lucide-react";
import { api } from "@/lib/api";
import CopyField from "../ui/CopyField";
import { Alert, Badge, Button, Field, Modal } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";

export interface ConnectableInbox {
  id: string;
  domain_id: string;
  domain_name?: string;
  domain_status?: string;
  address: string;
  display_name?: string | null;
  is_catch_all: boolean;
  forward_to?: string | null;
}

interface SmtpCreds {
  host: string;
  port: number;
  username: string;
  password: string;
  tls?: boolean;
}

type ClientTab = "gmail" | "apple" | "outlook" | "thunderbird";

export default function ConnectEmailAppModal({
  open,
  onClose,
  inboxes,
  initialInboxId,
  onInboxUpdated,
}: {
  open: boolean;
  onClose: () => void;
  inboxes: ConnectableInbox[];
  initialInboxId?: string | null;
  onInboxUpdated: () => void;
}) {
  const notify = useNotify();
  const [selectedId, setSelectedId] = useState<string>("");
  const [forwardTo, setForwardTo] = useState<string>("");
  const [savingForward, setSavingForward] = useState(false);
  const [loadingSmtp, setLoadingSmtp] = useState(false);
  const [smtpCreds, setSmtpCreds] = useState<SmtpCreds | null>(null);
  const [smtpError, setSmtpError] = useState<string>("");
  const [clientTab, setClientTab] = useState<ClientTab>("gmail");

  const activeInbox = inboxes.find((i) => i.id === selectedId) || inboxes[0] || null;
  const senderAddress = activeInbox
    ? activeInbox.is_catch_all
      ? `hello@${activeInbox.domain_name || activeInbox.address.split("@")[1]}`
      : activeInbox.address
    : "";

  useEffect(() => {
    if (!open) return;
    const target =
      (initialInboxId && inboxes.find((i) => i.id === initialInboxId)) || inboxes[0] || null;
    if (target) {
      setSelectedId(target.id);
      setForwardTo(target.forward_to || "");
      setSmtpCreds(null);
      setSmtpError("");
    }
  }, [open, initialInboxId, inboxes]);

  const handleSelectInbox = (id: string) => {
    setSelectedId(id);
    const found = inboxes.find((i) => i.id === id);
    setForwardTo(found?.forward_to || "");
    setSmtpCreds(null);
    setSmtpError("");
  };

  const handleSaveForwarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInbox) return;
    setSavingForward(true);
    try {
      await api.updateInbox(activeInbox.id, {
        forward_to: forwardTo.trim() || null,
      });
      notify.success(
        forwardTo.trim() ? "Auto-forwarding enabled" : "Auto-forwarding cleared",
        forwardTo.trim()
          ? `Incoming emails to ${activeInbox.address} will forward to ${forwardTo.trim()}.`
          : undefined
      );
      onInboxUpdated();
    } catch (err) {
      notify.error("Couldn't update forwarding", errorMessage(err));
    } finally {
      setSavingForward(false);
    }
  };

  const handleLoadSmtp = async () => {
    if (!activeInbox) return;
    setLoadingSmtp(true);
    setSmtpError("");
    try {
      const res = await api.createSmtpCredentials(activeInbox.domain_id);
      const creds = res?.credentials || res?.data?.credentials || res?.data || null;
      const smtpHost = String(creds?.server || creds?.host || "").trim();
      const smtpUser = String(creds?.username || "").trim();
      if (smtpHost && smtpUser) {
        setSmtpCreds({
          host: smtpHost,
          port: Number(creds.port || 587),
          username: smtpUser,
          password: String(creds.password || ""),
          tls: creds.tls !== false,
        });
      } else {
        setSmtpError("SMTP credentials were not returned. Make sure this domain is verified.");
      }
    } catch (err) {
      setSmtpError(errorMessage(err));
    } finally {
      setLoadingSmtp(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect to Your Email App"
      subtitle="Use your Baobab Mail inbox inside Gmail, Apple Mail (iPhone/Mac), Outlook, or Thunderbird — zero extra servers required."
      size="lg"
    >
      {!activeInbox ? (
        <Alert intent="info" title="Create an inbox first">
          Add a domain and create at least one inbox to connect it to Gmail, Apple Mail, Outlook, or Thunderbird.
        </Alert>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Inbox Selector */}
          <Field label="Choose inbox to connect">
            <select
              className="rs-input"
              value={activeInbox.id}
              onChange={(e) => handleSelectInbox(e.target.value)}
            >
              {inboxes.map((inb) => (
                <option key={inb.id} value={inb.id}>
                  {inb.address} {inb.is_catch_all ? "(Catch-All)" : ""}
                  {inb.forward_to ? ` → ${inb.forward_to}` : ""}
                </option>
              ))}
            </select>
          </Field>

          {/* Step 1: Receive via Auto-Forwarding */}
          <div
            className="rs-card"
            style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
                <Forward size={15} /> Step 1 · Receive emails in your personal app
              </div>
              {activeInbox.forward_to ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Optional</Badge>}
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-secondary)" }}>
              Forward incoming messages from <code className="rs-mono">{activeInbox.address}</code> straight to your
              Gmail, iCloud, or Outlook inbox (a copy stays safely stored here in Baobab Mail too).
            </p>
            <form onSubmit={handleSaveForwarding} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="email"
                className="rs-input"
                style={{ flex: 1, minWidth: 220 }}
                placeholder="you@gmail.com or you@icloud.com"
                value={forwardTo}
                onChange={(e) => setForwardTo(e.target.value)}
              />
              <Button type="submit" variant="secondary" loading={savingForward}>
                <Check size={14} /> Save forwarding
              </Button>
            </form>
          </div>

          {/* Step 2: Send via SMTP */}
          <div
            className="rs-card"
            style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
                <KeyRound size={15} /> Step 2 · Send emails as {senderAddress} (SMTP 587)
              </div>
              <Button size="sm" variant="primary" loading={loadingSmtp} onClick={handleLoadSmtp}>
                <Mail size={13} /> {smtpCreds ? "Refresh SMTP" : "Get SMTP credentials"}
              </Button>
            </div>

            {smtpError ? <Alert intent="error">{smtpError}</Alert> : null}

            {smtpCreds ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                <CopyField label="SMTP Server" value={smtpCreds.host} />
                <CopyField label="Port & Security" value={`${smtpCreds.port} (STARTTLS / TLS)`} />
                <CopyField label="SMTP Username" value={smtpCreds.username} />
                <CopyField label="SMTP Password" value={smtpCreds.password} />
                <CopyField label="Email / From Address" value={senderAddress} />
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-secondary)" }}>
                Click <strong>Get SMTP credentials</strong> to reveal your verified domain&apos;s STARTTLS port 587
                host, username, and password for Gmail, Apple Mail, Outlook, or Thunderbird.
              </p>
            )}
          </div>

          {/* Step 3: App-Specific Instructions */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>
                <Smartphone size={14} /> Step 3 · Follow setup steps for your app
              </div>
              <div className="rs-segmented" role="tablist">
                {(
                  [
                    ["gmail", "Gmail"],
                    ["apple", "Apple Mail / iOS"],
                    ["outlook", "Outlook"],
                    ["thunderbird", "Thunderbird"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={clientTab === id}
                    className="rs-seg-btn"
                    onClick={() => setClientTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="rs-card"
              style={{ padding: 14, fontSize: 13, lineHeight: 1.65, color: "var(--text-secondary)" }}
            >
              {clientTab === "gmail" ? (
                <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                  <li>
                    In Gmail on desktop, click <strong>Settings (gear) → See all settings → Accounts and Import</strong>.
                  </li>
                  <li>
                    Under <strong>Send mail as</strong>, click <strong>Add another email address</strong>.
                  </li>
                  <li>
                    Enter your display name and <code className="rs-mono">{senderAddress}</code> (uncheck{" "}
                    <em>Treat as an alias</em> if you want separate replies), then click <strong>Next Step</strong>.
                  </li>
                  <li>
                    Paste your <strong>SMTP Server</strong>, Port <strong>587</strong>, <strong>Username</strong>, and{" "}
                    <strong>Password</strong> from Step 2, select <strong>Secured connection using TLS</strong>, and click{" "}
                    <strong>Add Account</strong>.
                  </li>
                  <li>
                    Open the Gmail confirmation email right here in your Baobab Mail inbox (or forwarded Gmail) and click
                    the verification link — done!
                  </li>
                </ol>
              ) : clientTab === "apple" ? (
                <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                  <li>
                    Enable Step 1 forwarding to your iCloud/Gmail address so incoming mail arrives on iPhone &amp; Mac.
                  </li>
                  <li>
                    On Mac: open <strong>Mail → Settings → Accounts → Server Settings → Outgoing Mail Account (SMTP) → Edit SMTP Server List</strong>.
                  </li>
                  <li>
                    Click <strong>+</strong>, enter your <strong>SMTP Server</strong>, Port <strong>587</strong>,{" "}
                    <strong>STARTTLS</strong>, and paste your <strong>Username</strong> &amp; <strong>Password</strong>.
                  </li>
                  <li>
                    Under <strong>Account Information → Email Address</strong>, add <code className="rs-mono">{senderAddress}</code>{" "}
                    to send directly from Apple Mail on macOS &amp; iOS.
                  </li>
                </ol>
              ) : clientTab === "outlook" ? (
                <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                  <li>
                    Enable Step 1 forwarding to your Outlook / Microsoft 365 address for instant incoming delivery.
                  </li>
                  <li>
                    In Outlook, go to <strong>Settings → Mail → Sync email / Connected accounts</strong> (or{" "}
                    <strong>File → Account Settings</strong> on desktop).
                  </li>
                  <li>
                    Add <code className="rs-mono">{senderAddress}</code> using the <strong>SMTP Server</strong>, Port{" "}
                    <strong>587</strong>, encryption <strong>STARTTLS</strong>, and your Step 2 credentials.
                  </li>
                </ol>
              ) : (
                <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                  <li>
                    Open <strong>Account Settings → Outgoing Server (SMTP) → Add…</strong>
                  </li>
                  <li>
                    Enter your <strong>SMTP Server</strong>, Port <strong>587</strong>, Connection Security{" "}
                    <strong>STARTTLS</strong>, Authentication <strong>Normal password</strong>, and your Step 2{" "}
                    <strong>Username</strong> &amp; <strong>Password</strong>.
                  </li>
                  <li>
                    Under <strong>Manage Identities</strong>, add <code className="rs-mono">{senderAddress}</code> and
                    assign this SMTP server to send directly from Thunderbird.
                  </li>
                </ol>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
