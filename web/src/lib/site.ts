export const SITE_URL = (
  import.meta.env.SITE_URL ||
  import.meta.env.PUBLIC_SITE_URL ||
  "https://fleethud.iglustar.io"
).replace(/\/+$/, "");

export const UPCOMING_DOMAIN = "fleethud.app";

export function siteUrl(path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}
