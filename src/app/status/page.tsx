import type { Metadata } from "next";
import { site } from "@/config/site";
import StatusPageBody from "@/components/StatusPageBody";

export const metadata: Metadata = {
  title: `System Status · ${site.name}`,
  description: `Live operational status for ${site.name} API, transactional email delivery, inbound mailboxes, and domain services.`,
  alternates: { canonical: `${site.url}/status` },
};

export default function StatusPage() {
  return <StatusPageBody />;
}
