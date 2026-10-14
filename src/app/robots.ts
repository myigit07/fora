import type { MetadataRoute } from "next";

// Uygulama hiçbir zaman arama motorlarında görünmemeli (tanıtım sitesi ayrı bir
// serviste). Aynı kural next.config.mjs'teki X-Robots-Tag başlığı ve root
// layout'taki robots meta etiketiyle de uygulanır. /robots.txt proxy.ts'de public.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
