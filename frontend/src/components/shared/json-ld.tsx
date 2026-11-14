import { serializeJsonLd } from "@/lib/seo/json-ld";

/** Structured data for search engines. Server rendered, so it is in the first HTML. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
