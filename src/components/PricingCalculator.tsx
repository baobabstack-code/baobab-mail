"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calculator, Check, Cloud, DollarSign, Server, Settings, TrendingDown } from "lucide-react";
import {
  comparePricing,
  formatUSD,
  formatPercent,
  clampVolume,
  type PricingComparison,
} from "../lib/pricing-calculator";
import { site } from "@/config/site";
import { Alert, Badge, Button, cn, Field } from "./ui/primitives";
import WaitlistSignup from "./WaitlistSignup";

interface PricingCalculatorProps {
  className?: string;
  showAdvanced?: boolean;
  embeddable?: boolean;
  showWaitlist?: boolean;
}

const QUICK_PICK_VALUES = [
  { label: "3K", value: 3000 },
  { label: "4K", value: 4000 },
  { label: "5K", value: 5000 },
  { label: "10K", value: 10000 },
  { label: "20K", value: 20000 },
  { label: "30K", value: 30000 },
  { label: "50K", value: 50000 },
  { label: "100K", value: 100000 },
  { label: "200K", value: 200000 },
  { label: "500K", value: 500000 },
  { label: "1M", value: 1000000 },
];

const SLIDER_MAX = 2500000;

const STORAGE_KEYS = {
  VOLUME: "pricing-calculator-volume",
  FLAT_FEE: "pricing-calculator-flat-fee",
  SES_RATE: "pricing-calculator-ses-rate",
  HOSTING_COST: "pricing-calculator-hosting-cost",
  MAINTENANCE_COST: "pricing-calculator-maintenance-cost",
} as const;

function MoneyField({
  label,
  hint,
  value,
  step,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(value.toFixed(2));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(value.toFixed(2));
  }, [value]);

  return (
    <Field label={label} hint={hint}>
      <input
        type="number"
        className="rs-input"
        value={draft}
        min={0}
        step={step}
        inputMode="decimal"
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          setDraft(value.toFixed(2));
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(Math.max(0, parseFloat(e.target.value) || 0));
        }}
      />
    </Field>
  );
}

function Row({ label, value, total }: { label: React.ReactNode; value: React.ReactNode; total?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "baseline",
        gap: 12,
        fontSize: 13.5,
        fontWeight: total ? 600 : 400,
        color: total ? "var(--text-primary)" : "var(--text-secondary)",
      }}
    >
      <span>{label}</span>
      <span className="rs-mono" style={{ whiteSpace: "nowrap", color: "var(--text-primary)" }}>
        {value}
      </span>
    </div>
  );
}

export default function PricingCalculator({
  className = "",
  showAdvanced = true,
  embeddable = false,
  showWaitlist = true,
}: PricingCalculatorProps) {
  const [volume, setVolume] = useState(50000);
  const [flatFee, setFlatFee] = useState(0.0);
  const [sesRate, setSesRate] = useState(0.1);
  const [hostingCost, setHostingCost] = useState(15.0);
  const [maintenanceCost, setMaintenanceCost] = useState(10.0);
  const [showDetails, setShowDetails] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [waitlistSuccess, setWaitlistSuccess] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedVolume = localStorage.getItem(STORAGE_KEYS.VOLUME);
    const savedFlatFee = localStorage.getItem(STORAGE_KEYS.FLAT_FEE);
    const savedSesRate = localStorage.getItem(STORAGE_KEYS.SES_RATE);
    const savedHostingCost = localStorage.getItem(STORAGE_KEYS.HOSTING_COST);
    const savedMaintenanceCost = localStorage.getItem(STORAGE_KEYS.MAINTENANCE_COST);

    if (savedVolume) setVolume(clampVolume(parseInt(savedVolume, 10) || 0));

    if (savedFlatFee) {
      const flatFeeValue = parseFloat(savedFlatFee);
      if (flatFeeValue === 5.0 || flatFeeValue === 9.0) {
        setFlatFee(0.0);
        localStorage.setItem(STORAGE_KEYS.FLAT_FEE, "0.00");
      } else {
        setFlatFee(flatFeeValue || 0);
      }
    }

    if (savedSesRate) setSesRate(parseFloat(savedSesRate) || 0);
    if (savedHostingCost) setHostingCost(parseFloat(savedHostingCost) || 0);
    if (savedMaintenanceCost) setMaintenanceCost(parseFloat(savedMaintenanceCost) || 0);

    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (!isLoaded || typeof window === "undefined") return;
    localStorage.setItem(STORAGE_KEYS.VOLUME, volume.toString());
    localStorage.setItem(STORAGE_KEYS.FLAT_FEE, flatFee.toString());
    localStorage.setItem(STORAGE_KEYS.SES_RATE, sesRate.toString());
    localStorage.setItem(STORAGE_KEYS.HOSTING_COST, hostingCost.toString());
    localStorage.setItem(STORAGE_KEYS.MAINTENANCE_COST, maintenanceCost.toString());
  }, [volume, flatFee, sesRate, hostingCost, maintenanceCost, isLoaded]);

  const comparison = useMemo<PricingComparison>(
    () => comparePricing(volume, flatFee, sesRate, hostingCost, maintenanceCost),
    [volume, flatFee, sesRate, hostingCost, maintenanceCost]
  );

  const handleVolumeChange = (newVolume: number | string) => {
    const numValue = typeof newVolume === "string" ? parseInt(newVolume, 10) || 0 : newVolume;
    setVolume(clampVolume(numValue));
  };

  const formatVolume = (vol: number): string => {
    if (vol >= 1000000) return `${(vol / 1000000).toFixed(1)}M`;
    if (vol >= 1000) return `${(vol / 1000).toFixed(0)}K`;
    return vol.toString();
  };

  const bestSavings = useMemo(() => {
    const none = { amount: null as number | null, percentage: null as number | null, option: "none" };
    if (comparison.resendCost === null || comparison.resendCost === 0) return none;

    const selfHostedSavings = comparison.savingsAbs || 0;
    const hostedSavings = comparison.hostedSavingsAbs || 0;

    if (selfHostedSavings > hostedSavings && selfHostedSavings > 0) {
      return { amount: selfHostedSavings, percentage: comparison.savingsPct, option: "self-hosted" };
    }
    if (hostedSavings > 0) {
      return { amount: hostedSavings, percentage: comparison.hostedSavingsPct, option: "hosted" };
    }
    return none;
  }, [comparison]);

  const hasSavings = bestSavings.amount !== null && bestSavings.amount > 0;
  const infrastructureCost =
    comparison.freeResendBreakdown.hostingCost + comparison.freeResendBreakdown.maintenanceCost;

  const scrollToWaitlist = () => {
    const el = document.querySelector("[data-waitlist-signup]");
    el?.scrollIntoView?.({ behavior: "smooth" });
  };

  return (
    <div
      className={cn(className)}
      style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 1100, margin: "0 auto", width: "100%" }}
    >
      {/* Controls */}
      <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px 16px" }}>
          <Field label="Monthly email volume" className="rs-field">
            <input
              type="number"
              className="rs-input"
              style={{ width: 240 }}
              value={volume.toString()}
              onChange={(e) => handleVolumeChange(e.target.value)}
              min={0}
              max={5000000}
              step={1000}
              inputMode="numeric"
            />
          </Field>
          <span style={{ color: "var(--text-secondary)", fontSize: 14, paddingBottom: 8 }} aria-live="polite">
            {formatVolume(volume)} emails/month
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <input
            type="range"
            className="rs-range"
            min={0}
            max={SLIDER_MAX}
            step={1000}
            value={Math.min(volume, SLIDER_MAX)}
            onChange={(e) => handleVolumeChange(Number(e.target.value))}
            aria-label="Monthly email volume slider"
            aria-valuetext={`${volume.toLocaleString("en-US")} emails per month`}
          />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--text-muted)" }} aria-hidden="true">
            <span>0</span>
            <span>1.25M</span>
            <span>2.5M</span>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} role="group" aria-label="Quick volume picks">
          {QUICK_PICK_VALUES.map(({ label, value }) => {
            const active = volume === value;
            return (
              <Button
                key={value}
                size="sm"
                variant={active ? "primary" : "secondary"}
                aria-pressed={active}
                aria-label={`Set volume to ${label}`}
                onClick={() => handleVolumeChange(value)}
              >
                {label}
              </Button>
            );
          })}
        </div>

        {showAdvanced && (
          <>
            <div style={{ height: 1, background: "var(--border-subtle)" }} />
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h2 className="rs-h3">{site.name} cost settings</h2>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showDetails}
                onClick={() => setShowDetails(!showDetails)}
              >
                <Settings size={14} /> {showDetails ? "Hide" : "Show"} breakdown
              </Button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
              <MoneyField
                label="Platform fee (optional)"
                hint="$0 when you self-host the open-source app"
                value={flatFee}
                step={0.5}
                onChange={setFlatFee}
              />
              <MoneyField
                label="Sending rate per 1,000 emails"
                hint="Amazon SES is about $0.10. Use $0 for Brevo's free plan."
                value={sesRate}
                step={0.01}
                onChange={setSesRate}
              />
              <MoneyField
                label="Hosting cost per month"
                hint="Server and database"
                value={hostingCost}
                step={1}
                onChange={setHostingCost}
              />
              <MoneyField
                label="Maintenance cost per month"
                hint="Updates, monitoring, backups"
                value={maintenanceCost}
                step={1}
                onChange={setMaintenanceCost}
              />
            </div>

            {showDetails && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    padding: 16,
                    borderRadius: 10,
                    background: "#050507",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <h3 className="rs-h3" style={{ fontSize: 15 }}>
                    Self-hosted cost breakdown
                  </h3>
                  {comparison.freeResendBreakdown.flatFee > 0 && (
                    <Row label="Platform fee" value={formatUSD(comparison.freeResendBreakdown.flatFee)} />
                  )}
                  <Row
                    label={`Sending (${formatVolume(volume)} emails)`}
                    value={formatUSD(comparison.freeResendBreakdown.sesCost)}
                  />
                  <Row
                    label="Hosting (server and database)"
                    value={formatUSD(comparison.freeResendBreakdown.hostingCost)}
                  />
                  <Row
                    label="Maintenance (updates and monitoring)"
                    value={formatUSD(comparison.freeResendBreakdown.maintenanceCost)}
                  />
                  <div style={{ height: 1, background: "var(--border-subtle)" }} />
                  <Row label="Total per month" value={formatUSD(comparison.freeResendBreakdown.totalCost)} total />
                </div>
                <Alert intent="info" title="Real-world costs included.">
                  This estimate includes hosting and the time it takes to keep a production server healthy, not just the
                  per-email sending fee.
                </Alert>
              </div>
            )}
          </>
        )}
      </div>

      {/* Results */}
      <section style={{ display: "flex", flexDirection: "column", gap: 14 }} aria-labelledby="pricing-results-heading">
        <h2 className="rs-h3" id="pricing-results-heading">
          Your monthly cost
        </h2>
        <div className="rs-stat-grid">
          <div className="rs-stat-card">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <DollarSign size={16} style={{ color: "var(--text-muted)" }} aria-hidden="true" />
              <h3 className="rs-h3" style={{ fontSize: 15 }}>
                Resend
              </h3>
            </div>
            {comparison.resendCost !== null ? (
              <div className="rs-stat-value">{formatUSD(comparison.resendCost)}</div>
            ) : (
              <div className="rs-stat-value" style={{ fontSize: 20, color: "var(--text-secondary)" }}>
                Contact sales
              </div>
            )}
            <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
              <span>{comparison.resendPlan}</span>
              {comparison.resendNote && <span>{comparison.resendNote}</span>}
              {comparison.resendCost === 0 && <span style={{ color: "var(--accent-emerald)" }}>Free at this volume</span>}
            </div>
          </div>

          <div className="rs-stat-card" style={{ borderColor: "var(--border-default)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Server size={16} style={{ color: "#ffffff" }} aria-hidden="true" />
              <h3 className="rs-h3" style={{ fontSize: 15 }}>
                Self-hosted
              </h3>
            </div>
            <div className="rs-stat-value">{formatUSD(comparison.freeResendCost)}</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
              <span>Includes hosting and maintenance</span>
              <span>Sending: {formatUSD(comparison.freeResendBreakdown.sesCost)}</span>
              <span>Infrastructure: {formatUSD(infrastructureCost)}</span>
              {comparison.savingsAbs !== null && comparison.savingsAbs > 0 && (
                <span style={{ color: "var(--accent-emerald)", fontWeight: 500 }}>
                  Save {formatPercent(comparison.savingsPct!)} vs Resend
                </span>
              )}
              {comparison.savingsAbs !== null && comparison.savingsAbs <= 0 && (
                <span style={{ color: "var(--accent-amber)" }}>The hosted option is better value at this volume</span>
              )}
            </div>
          </div>

          <div
            className="rs-stat-card"
            style={{
              borderColor: waitlistSuccess ? "var(--accent-emerald-border)" : "var(--border-strong)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Cloud size={16} style={{ color: "#ffffff" }} aria-hidden="true" />
              <h3 className="rs-h3" style={{ fontSize: 15 }}>
                Hosted
              </h3>
              {waitlistSuccess ? (
                <Badge tone="success">
                  <Check size={11} /> On waitlist
                </Badge>
              ) : comparison.hostedTier.recommended ? (
                <Badge tone="info">Recommended</Badge>
              ) : null}
            </div>
            <div className="rs-stat-value" style={{ color: waitlistSuccess ? "var(--accent-emerald)" : undefined }}>
              {formatUSD(comparison.hostedCost)}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
              {volume <= comparison.hostedTier.includedEmails ? (
                <span style={{ color: "var(--accent-emerald)" }}>Free service + sending costs</span>
              ) : (
                <span>$15 service fee + {formatUSD((volume / 1000) * sesRate)} sending</span>
              )}
              {comparison.hostedSavingsAbs !== null && comparison.hostedSavingsAbs > 0 && (
                <span style={{ color: "var(--accent-emerald)", fontWeight: 500 }}>
                  Save {formatPercent(comparison.hostedSavingsPct!)} vs Resend
                </span>
              )}
              {showWaitlist && !waitlistSuccess && !embeddable && (
                <button
                  type="button"
                  className="rs-link"
                  style={{ background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer", fontSize: 12 }}
                  onClick={scrollToWaitlist}
                >
                  Join the waitlist
                </button>
              )}
              {waitlistSuccess && (
                <span style={{ color: "var(--accent-emerald)" }}>
                  You&apos;re on the waitlist! We&apos;ll notify you when it&apos;s ready.
                </span>
              )}
            </div>
          </div>

          <div className="rs-stat-card">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <TrendingDown size={16} style={{ color: hasSavings ? "var(--accent-emerald)" : "var(--text-muted)" }} aria-hidden="true" />
              <h3 className="rs-h3" style={{ fontSize: 15 }}>
                Best savings
              </h3>
            </div>
            {bestSavings.amount !== null ? (
              <div className="rs-stat-value" style={{ color: "var(--accent-emerald)" }}>
                {formatUSD(bestSavings.amount)}
              </div>
            ) : (
              <div className="rs-stat-value" style={{ color: "var(--text-muted)" }}>
                N/A
              </div>
            )}
            <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", flexDirection: "column", gap: 3 }}>
              {bestSavings.percentage !== null && bestSavings.option !== "none" ? (
                <>
                  <span style={{ color: "var(--accent-emerald)", fontWeight: 500 }}>
                    {formatPercent(bestSavings.percentage)} with {bestSavings.option}
                  </span>
                  {hasSavings && <span>{formatUSD(bestSavings.amount!)} saved per month</span>}
                </>
              ) : (
                <span>No savings vs Resend</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Self-hosted reality check */}
      {!embeddable && (
        <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Calculator size={18} aria-hidden="true" />
            <h2 className="rs-h3">Self-hosting: the real costs</h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 24 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h3 className="rs-h3" style={{ fontSize: 15 }}>
                What&apos;s included
              </h3>
              <Row label="Server hosting (2–4 GB RAM)" value={`${formatUSD(hostingCost)}/mo`} />
              <Row label="Managed PostgreSQL" value={`~${formatUSD(hostingCost * 0.6)}/mo`} />
              <Row label="DevOps and maintenance" value={`${formatUSD(maintenanceCost)}/mo`} />
              <Row label="Monitoring and backups" value={`~${formatUSD(5)}/mo`} />
              <Row label="SSL and security updates" value="Your time" />
              <div style={{ height: 1, background: "var(--border-subtle)" }} />
              <Row label="Infrastructure total" value={`${formatUSD(hostingCost + maintenanceCost)}/mo`} total />
              <Row label="Platform fee (open source)" value="Free" total />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <h3 className="rs-h3" style={{ fontSize: 15 }}>
                Hidden costs to consider
              </h3>
              <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-secondary)", fontSize: 13.5, display: "flex", flexDirection: "column", gap: 6 }}>
                <li>
                  <strong>Setup time:</strong> 4–8 hours for the first deployment and configuration
                </li>
                <li>
                  <strong>Security updates:</strong> monthly patches and dependency updates
                </li>
                <li>
                  <strong>Monitoring:</strong> alerts, log management and uptime checks
                </li>
                <li>
                  <strong>Backups:</strong> database backups and a disaster-recovery plan
                </li>
                <li>
                  <strong>Scaling:</strong> performance tuning as your volume grows
                </li>
              </ul>
              <Alert intent="warning" title="Reality check.">
                Many &quot;self-hosted savings&quot; calculators show only the sending fees (
                {formatUSD(comparison.freeResendBreakdown.sesCost)}) and leave out the{" "}
                {formatUSD(hostingCost + maintenanceCost)} in infrastructure and time. This calculator includes both.
              </Alert>
            </div>
          </div>
        </div>
      )}

      {/* Hosted plan */}
      {!embeddable && (
        <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Cloud size={18} aria-hidden="true" />
            <h2 className="rs-h3">
              Hosted version: {site.name} {comparison.hostedTier.name}
            </h2>
            {comparison.hostedTier.recommended && <Badge tone="info">Recommended</Badge>}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 24 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h3 className="rs-h3" style={{ fontSize: 15 }}>
                Pricing breakdown
              </h3>
              <Row label="First 3,000 emails" value="Free" />
              <Row label="After 3,000 emails" value="$15/month flat" />
              <Row label="Sending costs" value="Paid to your provider" />
              <p style={{ margin: "4px 0", fontSize: 12.5, color: "var(--text-muted)" }}>
                Send through Brevo&apos;s free plan (about 300 emails a day, no card needed) or Amazon SES (pay per use,
                about $0.10 per 1,000 emails).
              </p>
              <Alert intent={volume > comparison.hostedTier.includedEmails ? "info" : "success"}>
                {volume > comparison.hostedTier.includedEmails
                  ? "Your cost: $15/month service fee + sending costs"
                  : "Your cost: no service fee, sending costs only"}
              </Alert>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h3 className="rs-h3" style={{ fontSize: 15 }}>
                Features
              </h3>
              <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-secondary)", fontSize: 13.5, display: "flex", flexDirection: "column", gap: 6 }}>
                {comparison.hostedTier.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </div>
          </div>

          {showWaitlist ? (
            <div
              className="rs-card"
              style={{ overflow: "hidden", borderColor: "var(--border-default)" }}
              data-waitlist-signup
            >
              <div
                style={{
                  padding: "16px 20px",
                  background: "rgba(255,255,255,0.04)",
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                <h3 className="rs-h3" style={{ fontSize: 15 }}>
                  Get early access to the hosted version
                </h3>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                  Join the waitlist and be the first to know when it launches
                </div>
              </div>
              <WaitlistSignup
                estimatedVolume={volume}
                compact={true}
                trackingContext="pricing-calculator"
                onSuccess={() => {
                  setWaitlistSuccess(true);
                  if (typeof window !== "undefined" && window.gtag) {
                    window.gtag("event", "waitlist_signup_from_calculator", {
                      volume,
                      tier: comparison.hostedTier.name,
                      hosted_cost: comparison.hostedCost,
                      self_hosted_cost: comparison.freeResendCost,
                      resend_cost: comparison.resendCost,
                    });
                  }
                }}
              />
            </div>
          ) : (
            <Alert intent="info" title="Coming soon">
              Hosted {site.name} is in development. We&apos;ll share early-access pricing with waitlist members first.
            </Alert>
          )}
        </div>
      )}
    </div>
  );
}

export {
  comparePricing,
  formatUSD,
  formatPercent,
  HOSTED_PRICING_TIERS,
  getBestHostedTier,
  getHostedCost,
  getFreeResendHostedCost,
} from "../lib/pricing-calculator";
export type { HostedPricingTier, HostedQuote } from "../lib/pricing-calculator";
