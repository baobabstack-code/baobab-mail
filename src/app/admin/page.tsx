import type { Metadata } from "next";
import { site } from "@/config/site";
import AdminPricingPanel from "@/components/reseller/AdminPricingPanel";

export const metadata: Metadata = {
  title: "Reseller Pricing Admin",
  description: `Configure wholesale costs, retail markups, and active TLDs on ${site.name}.`,
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminPricingPanel />;
}
