import type { Metadata } from "next";
import LoginPageClient from "@/components/LoginPageClient";
import { absoluteUrl, site } from "@/config/site";

export const metadata: Metadata = {
  title: "Sign In or Create Free Account",
  description: `Sign in to your ${site.name} workspace or create a free account with 3,000 transactional emails/month.`,
  alternates: { canonical: absoluteUrl("/login") },
};

export default function LoginPage() {
  return <LoginPageClient />;
}