import type { APIRoute } from "astro";
import { jsonResponse } from "../../lib/session";

export const prerender = false;

export const GET: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const timestamp = new Date().toISOString();

  let d1Ok = false;
  try {
    const row = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    d1Ok = row?.ok === 1;
  } catch {
    d1Ok = false;
  }

  return jsonResponse(
    {
      ok: d1Ok,
      service: "fleethud",
      d1: d1Ok,
      timestamp,
    },
    d1Ok ? 200 : 503,
  );
};
