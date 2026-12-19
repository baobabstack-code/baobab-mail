import { permanentRedirect } from "next/navigation";

export default function DomainsBetaRedirectPage() {
  permanentRedirect("/domains");
}
