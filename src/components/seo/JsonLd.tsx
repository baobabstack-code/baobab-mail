import React from "react";

/**
 * Safely serialize Schema.org JSON-LD for Google Search structured data.
 * Escapes `<` to `\u003c` to prevent closing `</script>` injection.
 */
export default function JsonLd({ data }: { data: Record<string, unknown> | Array<Record<string, unknown>> }) {
  const safeJson = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJson }}
    />
  );
}
