# Baobab Mail — Operating Costs & Plan Unit Economics

This document tracks the transparent infrastructure cost of running **[Baobab Mail](https://baobabmail.dev)** in production, along with per-plan unit economics and scaling projections. Live monthly numbers are also available to Super Admins inside `/admin`.

---

## 1. Fixed Monthly Infrastructure Stack

| Component | Provider | Current Tier | Monthly Cost (USD) | Scale-Up Tier (when needed) |
| :--- | :--- | :--- | ---: | :--- |
| App Hosting, Edge CDN & Cron Jobs | Vercel | Hobby (Next.js App Router, Fluid Compute, Analytics, Speed Insights) | $0.00 | Vercel Pro — $20.00 / mo |
| Managed PostgreSQL | Neon / Serverless Postgres | Free Tier | $0.00 | Neon Launch — $19.00 / mo |
| Primary Domain (`baobabmail.dev`) | Hostinger | ~$15 / year amortized monthly (DNS + API included) | $1.25 | $1.25 / mo |
| Privacy Analytics | Umami + Vercel Analytics | Self-hosted / Free tier | $0.00 | $0.00 |
| **Total Fixed Baseline** | | | **$1.25 / mo** | **$40.25 / mo** (Pro + Launch) |

---

## 2. Variable Unit Costs (AWS SES + SNS, `us-east-1`)

| Metric | AWS Rate | Blended Unit Cost |
| :--- | :--- | ---: |
| Outbound Email (SES) | $0.10 / 1,000 emails | $0.100 / 1,000 |
| Outbound Payload Transfer (~25 KB avg @ $0.09/GB) | $0.00225 / 1,000 emails | $0.00225 / 1,000 |
| SNS Event Notifications (delivery/bounce/complaint) | $0.60 / 1,000,000 | ~$0.0006 / 1,000 |
| **Blended Outbound Cost** | | **~$0.103 / 1,000 emails** |
| Inbound Email (SES Receipt Rule + SNS) | First 1,000 / mo free, then $0.10 / 1,000 | **~$0.101 / 1,000 emails** |

---

## 3. Plan Pricing & Gross Margins

| Plan | Monthly Price | Monthly Email Quota | Domains | Inboxes | Contacts | Max SES Cost (100% Quota) | Typical SES Cost (35% Avg) | Floor Margin (100%) | Typical Margin (35%) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Free** | $0 | 5,000 (200/day) | 5 | 5 | 2,500 | $0.52 | $0.18 | — | — |
| **Pro** | $15 | 75,000 | 25 | 25 | 25,000 | $7.73 | $2.70 | **48.5%** | **82.0%** |
| **Scale** | $49 | 250,000 | Unlimited | Unlimited | 100,000 | $25.75 | $9.01 | **47.4%** | **81.6%** |
| **Enterprise** | Custom | Custom | Unlimited | Unlimited | Unlimited | Usage | Usage | Custom | Custom |

*Even if a paid customer sends 100% of their monthly quota, every paid tier remains ~48% gross-margin positive; at typical SaaS utilization (~35%), gross margins exceed **81%**.*

---

## 4. Scaling Cost Projections

| Stage | Workspaces | Est. Emails / mo | Hosting Stack | AWS SES / SNS | Total Infra Cost | Est. MRR | Est. Net Profit |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Launch** | 25 Free | 15,000 | $1.25 | $1.55 | **$2.80** | $0 | -$2.80 |
| **Early Traction** | 100 Free + 10 Pro | 350,000 | $1.25 | $36.05 | **$37.30** | $150 | **+$112.70** |
| **Growth** | 300 Free + 40 Pro + 5 Scale | 1,600,000 | $40.25 | $164.80 | **$205.05** | $845 | **+$639.95** |
| **Scale** | 1,000 Free + 150 Pro + 25 Scale | 6,500,000 | $90.00 | $669.50 | **$759.50** | $3,475 | **+$2,715.50** |
