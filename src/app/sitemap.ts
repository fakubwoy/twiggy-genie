import type { MetadataRoute } from "next";

const base = process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/evals", "/login", "/signup"].map((path) => ({ url: `${base}${path}` }));
}
