/** The public address of this site. Railway sets RAILWAY_PUBLIC_DOMAIN; locally it is the dev server. */
export const SITE_URL = process.env.RAILWAY_PUBLIC_DOMAIN
  ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
  : "http://localhost:3000";
