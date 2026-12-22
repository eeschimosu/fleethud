import type { APIRoute } from "astro";
import { jsonResponse } from "../../lib/session";

export const prerender = false;

export const ALL: APIRoute = () => jsonResponse({ error: "Not found" }, 404);
