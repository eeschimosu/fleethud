import type { APIRoute } from "astro";
import { createAuth } from "../../../lib/auth";

export const prerender = false;

export const ALL: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const auth = createAuth(env, context.request);
  const res = await auth.handler(context.request);
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "no-store, private");
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
};
