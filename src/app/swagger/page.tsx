import { redirect } from "next/navigation";

export default function SwaggerRedirectPage() {
  redirect("/docs/swagger");
}
