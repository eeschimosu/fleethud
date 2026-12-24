import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { sendEmail } from "./email/send";

export interface AuthRuntimeEnv {
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  ALLOW_MAGIC_PREVIEW?: string;
  EXTRA_TRUSTED_ORIGINS?: string;
  MAIL_RELAY_URL?: string;
  MAIL_RELAY_SECRET?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  APP_URL?: string;
}

function resolveBaseOrigin(request: Request, env: AuthRuntimeEnv): URL {
  if (env.APP_URL) {
    return new URL(env.APP_URL);
  }
  const hostHeader = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  ).trim();
  if (hostHeader.startsWith("127.0.0.1") || hostHeader.startsWith("localhost")) {
    return new URL(`http://${hostHeader}`);
  }
  const reqUrl = new URL(request.url);
  return new URL(`${reqUrl.protocol}//${reqUrl.host}`);
}

export function createAuth(env: AuthRuntimeEnv, request: Request) {
  const originUrl = resolveBaseOrigin(request, env);
  const isLocal = originUrl.hostname === "127.0.0.1" || originUrl.hostname === "localhost";
  const secret = env.BETTER_AUTH_SECRET || "";

  if (secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be configured with at least 32 characters.");
  }

  const db = drizzle(env.DB, { schema });

  const extraOrigins = (env.EXTRA_TRUSTED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const trustedOrigins = Array.from(
    new Set(
      isLocal
        ? [
            originUrl.origin,
            ...extraOrigins,
            "https://fleethud.iglustar.io",
            "http://fleethud.iglustar.io",
            "http://127.0.0.1:4321",
            "http://localhost:4321",
            "http://127.0.0.1:8787",
            "http://localhost:8787",
            "http://127.0.0.1:8791",
            "http://localhost:8791",
          ]
        : [originUrl.origin, "https://fleethud.ichim.me", ...extraOrigins],
    ),
  );

  return betterAuth({
    appName: "FleetHUD",
    baseURL: originUrl.origin,
    secret,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema,
    }),
    trustedOrigins,
    user: {
      deleteUser: {
        enabled: true,
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 60 * 5,
      },
    },
    advanced: {
      useSecureCookies: !isLocal,
    },
    plugins: [
      magicLink({
        expiresIn: 600,
        sendMagicLink: async ({ email, url }) => {
          const normalized = email.trim().toLowerCase();
          const result = await sendEmail(env, {
            to: normalized,
            subject: "Your FleetHUD sign-in link",
            text: `Sign in to FleetHUD Cloud Console: ${url}\n\nThis link expires in 10 minutes.`,
            html: `<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#F4F1EA;color:#1B1916;padding:24px;border-radius:12px;">
              <h2 style="margin:0 0 12px;color:#1B1916;">Sign in to FleetHUD</h2>
              <p style="margin:0 0 18px;color:#45403A;">Click below to open your FleetHUD Cloud Console. This link expires in 10 minutes.</p>
              <a href="${url}" style="display:inline-block;background:#B4492B;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px;">Open FleetHUD Console</a>
            </div>`,
          });

          if (result.previewFallback) {
            if (env.ALLOW_MAGIC_PREVIEW !== "1") {
              throw new Error(
                "Magic-link email delivery is not configured on this server. Sign in with password or passkey.",
              );
            }
            const now = Date.now();
            await db
              .insert(schema.magicLinkPreviews)
              .values({
                email: normalized,
                url,
                createdAt: now,
                expiresAt: now + 10 * 60 * 1000,
              })
              .onConflictDoUpdate({
                target: schema.magicLinkPreviews.email,
                set: {
                  url,
                  createdAt: now,
                  expiresAt: now + 10 * 60 * 1000,
                },
              });
          } else if (!result.ok) {
            throw new Error(result.error || "Unable to send magic sign-in email.");
          }
        },
      }),
      passkey({
        rpID: originUrl.hostname,
        rpName: "FleetHUD",
        origin: originUrl.origin,
      }),
    ],
  });
}
