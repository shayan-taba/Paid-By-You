import { jsonLdString } from "@/lib/seo/structured-data";

/** Structured data for search engines (schema.org JSON-LD). */
export function JsonLd({ data }: { data: object | object[] }) {
  return (
    <script
      type="application/ld+json"
      // Escaped so a value can never close the script tag.
      dangerouslySetInnerHTML={{ __html: jsonLdString(data) }}
    />
  );
}
