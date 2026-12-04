import type { Metadata } from "next";
import { site } from "@/config/site";
import CustomerDomainDashboard from "@/components/reseller/CustomerDomainDashboard";

export const metadata: Metadata = {
  title: `My Domains Dashboard (Beta) · ${site.name}`,
  description: `Manage your registered domains, nameservers, WHOIS privacy, auto-renew, and renewals on ${site.name}.`,
};

export default function CustomerDashboardPage() {
  return <CustomerDomainDashboard />;
}
