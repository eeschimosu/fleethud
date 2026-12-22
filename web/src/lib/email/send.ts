/**
 * Transactional email via an optional HTTP mail-relay endpoint configured through `MAIL_RELAY_URL`.
 * When `MAIL_RELAY_URL` or `MAIL_RELAY_SECRET` is absent, returns `{ ok: false, previewFallback: true }`
 * cleanly without throwing so local dev can present a magic-link preview card.
 */

export interface EmailEnv {
  MAIL_RELAY_URL?: string;
  MAIL_RELAY_SECRET?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
}

export async function sendEmail(
  env: EmailEnv,
  opts: {
    to: string;
    subject: string;
    html: string;
    text: string;
  },
): Promise<{ ok: boolean; previewFallback?: boolean; status?: number; error?: string }> {
  const fromAddr = env.EMAIL_FROM || "noreply@example.com";
  const fromName = env.EMAIL_FROM_NAME || "FleetHUD";

  if (!env.MAIL_RELAY_URL || !env.MAIL_RELAY_SECRET) {
    return { ok: false, previewFallback: true };
  }

  try {
    const res = await fetch(env.MAIL_RELAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-relay-secret": env.MAIL_RELAY_SECRET,
      },
      body: JSON.stringify({
        from: { addr: fromAddr, name: fromName },
        to: opts.to,
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return { ok: false, status: res.status, error: detail.slice(0, 200) };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
