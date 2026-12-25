import type { APIRoute } from "astro";
import { jsonResponse } from "../../../lib/session";
import { SITE_URL } from "../../../lib/site";
import { handlePro } from "../../../suite-pro/pro-worker";

export const prerender = false;

export const ALL: APIRoute = async ({ request, locals }) =>
  (await handlePro(request, locals.runtime.env, "fleethud", SITE_URL)) ??
  jsonResponse({ error: "Not found" }, 404);
