import type { Metadata } from "next";
import { site } from "@/config/site";
import SuperAdminPortal from "@/components/admin/SuperAdminPortal";

export const metadata: Metadata = {
  title: "Super Admin Control Center",
  description: `Platform Super Admin portal for users, impersonation, RBAC roles, live feature flags, payments, operating costs, and TLD pricing on ${site.name}.`,
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <SuperAdminPortal />;
}
