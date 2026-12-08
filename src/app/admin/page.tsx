import type { Metadata } from "next";
import { site } from "@/config/site";
import AdminPricingPanel from "@/components/reseller/AdminPricingPanel";

export const metadata: Metadata = {
  title: "Platform Admin & Operating Costs",
  description: `Super Admin operating costs, AWS SES unit economics, plan margins, and reseller TLD pricing on ${site.name}.`,
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminPricingPanel />;
}
