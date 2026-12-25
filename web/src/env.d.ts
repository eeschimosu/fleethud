/// <reference types="astro/client" />

type ProEnv = import("./suite-pro/pro-worker").ProEnv;

interface AppEnv extends ProEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  BETTER_AUTH_SECRET?: string;
  ALLOW_MAGIC_PREVIEW?: string;
  EXTRA_TRUSTED_ORIGINS?: string;
  MAIL_RELAY_URL?: string;
  MAIL_RELAY_SECRET?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  APP_URL?: string;
}

type Runtime = import("@astrojs/cloudflare").Runtime<AppEnv>;

declare namespace App {
  interface Locals extends Runtime {}
}
