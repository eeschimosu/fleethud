import { useCallback, useEffect, useState } from "react";
import { authClient } from "../lib/auth-client";

interface FleetHostRow {
  id: string;
  name: string;
  role: string;
  os: string;
  arch: string;
  endpointUrl: string;
  reachability: string;
  cpuPercent: number;
  ramPercent: number;
  diskPercent: number;
  backupState: string;
  lastSeenAt: number;
}

interface AlertRuleRow {
  id: string;
  name: string;
  metric: string;
  thresholdPercent: number;
  severity: string;
  enabled: boolean;
}

interface ApiTokenRow {
  id: string;
  label: string;
  tokenPrefix: string;
  lastUsedAt: number | null;
  createdAt: number;
}

interface SessionUser {
  id: string;
  email: string;
  name: string;
}

type AuthMode = "signin" | "signup" | "magic";

export default function CloudConsole({ initialUser }: { initialUser: SessionUser | null }) {
  const [user, setUser] = useState<SessionUser | null>(initialUser);
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [magicPreviewUrl, setMagicPreviewUrl] = useState<string | null>(null);

  // Authenticated workspace state
  const [hosts, setHosts] = useState<FleetHostRow[]>([]);
  const [rules, setRules] = useState<AlertRuleRow[]>([]);
  const [tokens, setTokens] = useState<ApiTokenRow[]>([]);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);

  // Host form
  const [hostName, setHostName] = useState("");
  const [hostRole, setHostRole] = useState("Agent Runner");
  const [hostOs, setHostOs] = useState("Ubuntu 24.04");
  const [hostEndpoint, setHostEndpoint] = useState("http://127.0.0.1:9420/v1/host");

  // Rule form
  const [ruleName, setRuleName] = useState("");
  const [ruleMetric, setRuleMetric] = useState("ram");
  const [ruleThreshold, setRuleThreshold] = useState(85);
  const [ruleSeverity, setRuleSeverity] = useState("critical");

  // Token form
  const [tokenLabel, setTokenLabel] = useState("MacBook Keychain");
  const [mintedToken, setMintedToken] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setWorkspaceError(null);
    try {
      const [hRes, rRes, tRes] = await Promise.all([
        fetch("/api/fleet/hosts", { credentials: "same-origin" }),
        fetch("/api/fleet/rules", { credentials: "same-origin" }),
        fetch("/api/fleet/tokens", { credentials: "same-origin" }),
      ]);
      if (hRes.status === 401 || rRes.status === 401 || tRes.status === 401) {
        setUser(null);
        return;
      }
      const [hData, rData, tData] = await Promise.all([
        hRes.json() as Promise<{ hosts?: FleetHostRow[] }>,
        rRes.json() as Promise<{ rules?: AlertRuleRow[] }>,
        tRes.json() as Promise<{ tokens?: ApiTokenRow[] }>,
      ]);
      setHosts(hData.hosts ?? []);
      setRules(rData.rules ?? []);
      setTokens(tData.tokens ?? []);
    } catch {
      setWorkspaceError("Unable to reach FleetHUD Cloud API. Check your connection.");
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadWorkspace();
    }
  }, [user, loadWorkspace]);

  async function handleAuthSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setMagicPreviewUrl(null);
    setAuthBusy(true);

    try {
      if (authMode === "signup") {
        const res = await authClient.signUp.email({
          name: name.trim() || email.split("@")[0] || "Founder",
          email: email.trim(),
          password,
        });
        if (res.error) {
          setAuthError(res.error.message || "Could not create account.");
          return;
        }
        if (res.data?.user) {
          setUser({
            id: res.data.user.id,
            email: res.data.user.email,
            name: res.data.user.name,
          });
        }
      } else if (authMode === "signin") {
        const res = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (res.error) {
          setAuthError(res.error.message || "Invalid email or password.");
          return;
        }
        if (res.data?.user) {
          setUser({
            id: res.data.user.id,
            email: res.data.user.email,
            name: res.data.user.name,
          });
        }
      } else {
        const res = await authClient.signIn.magicLink({
          email: email.trim(),
          callbackURL: "/console",
        });
        if (res.error) {
          setAuthError(res.error.message || "Could not send magic link.");
          return;
        }
        setAuthNotice("Magic sign-in link requested. Check your inbox.");
        const prev = await fetch("/api/auth/magic-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim() }),
        });
        if (prev.ok) {
          const data = (await prev.json()) as { previewUrl?: string | null };
          if (data.previewUrl) {
            setMagicPreviewUrl(data.previewUrl);
          }
        }
      }
    } catch {
      setAuthError("Authentication request failed. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handlePasskeySignIn() {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await authClient.signIn.passkey();
      if (res?.error) {
        setAuthError(res.error.message || "Passkey sign-in cancelled or unavailable.");
        return;
      }
      const sess = await authClient.getSession();
      if (sess.data?.user) {
        setUser({
          id: sess.data.user.id,
          email: sess.data.user.email,
          name: sess.data.user.name,
        });
      }
    } catch {
      setAuthError("Passkey authentication is not available in this browser.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegisterPasskey() {
    setWorkspaceError(null);
    setWorkspaceNotice(null);
    try {
      const res = await authClient.passkey.addPasskey({ name: "FleetHUD Device Key" });
      if (res?.error) {
        setWorkspaceError(res.error.message || "Could not register passkey.");
        return;
      }
      setWorkspaceNotice("Passkey registered on this device.");
    } catch {
      setWorkspaceError("WebAuthn passkey registration requires a supported device.");
    }
  }

  async function handleSignOut() {
    await authClient.signOut();
    setUser(null);
    setHosts([]);
    setRules([]);
    setTokens([]);
    setMintedToken(null);
  }

  async function handleAddHost(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setWorkspaceError(null);
    const res = await fetch("/api/fleet/hosts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        name: hostName,
        role: hostRole,
        os: hostOs,
        endpointUrl: hostEndpoint,
      }),
    });
    const data = (await res.json()) as { host?: FleetHostRow; error?: string };
    if (!res.ok) {
      setWorkspaceError(data.error || "Failed to register host.");
      return;
    }
    if (data.host) {
      setHosts((prev) => [data.host!, ...prev]);
      setHostName("");
      setWorkspaceNotice(`Registered host ${data.host.name}.`);
    }
  }

  async function handleDeleteHost(id: string) {
    const res = await fetch(`/api/fleet/hosts?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      setHosts((prev) => prev.filter((h) => h.id !== id));
    }
  }

  async function handleAddRule(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setWorkspaceError(null);
    const res = await fetch("/api/fleet/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        name: ruleName,
        metric: ruleMetric,
        thresholdPercent: ruleThreshold,
        severity: ruleSeverity,
      }),
    });
    const data = (await res.json()) as { rule?: AlertRuleRow; error?: string };
    if (!res.ok) {
      setWorkspaceError(data.error || "Failed to add alert rule.");
      return;
    }
    if (data.rule) {
      setRules((prev) => [data.rule!, ...prev]);
      setRuleName("");
      setWorkspaceNotice(`Created alert rule "${data.rule.name}".`);
    }
  }

  async function handleToggleRule(rule: AlertRuleRow) {
    const res = await fetch("/api/fleet/rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ id: rule.id, enabled: !rule.enabled }),
    });
    if (res.ok) {
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)));
    }
  }

  async function handleDeleteRule(id: string) {
    const res = await fetch(`/api/fleet/rules?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      setRules((prev) => prev.filter((r) => r.id !== id));
    }
  }

  async function handleMintToken(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setWorkspaceError(null);
    const res = await fetch("/api/fleet/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ label: tokenLabel }),
    });
    const data = (await res.json()) as { token?: ApiTokenRow; rawToken?: string; error?: string };
    if (!res.ok) {
      setWorkspaceError(data.error || "Failed to mint collector token.");
      return;
    }
    if (data.token) {
      setTokens((prev) => [data.token!, ...prev]);
      setMintedToken(data.rawToken ?? null);
      setWorkspaceNotice("Bearer token minted. Paste it into FleetHUD macOS/iOS Keychain.");
    }
  }

  async function handleRevokeToken(id: string) {
    const res = await fetch(`/api/fleet/tokens?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      setTokens((prev) => prev.filter((t) => t.id !== id));
    }
  }

  const inputClass = "field";

  if (!user) {
    return (
      <div className="face mx-auto max-w-[460px] p-6 sm:p-8">
        <h1 className="mt-2 heading">FleetHUD Cloud Console</h1>
        <p className="mt-2 text-[var(--ink-2)]">
          Keep hosts, alert rules, and Keychain tokens in step across your Mac and iPhone.
        </p>

        <div role="tablist" aria-label="Authentication method" className="segmented mt-6 w-full">
          {(
            [
              ["signin", "Sign in"],
              ["signup", "Create account"],
              ["magic", "Magic link"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={authMode === key}
              onClick={() => {
                setAuthMode(key);
                setAuthError(null);
                setAuthNotice(null);
                setMagicPreviewUrl(null);
              }}
              className="!px-2"
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
          {authMode === "signup" && (
            <div>
              <label
                htmlFor="auth-name"
                className="sm mb-1.5 block font-semibold text-[var(--ink-2)]"
              >
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="sm mb-1.5 block font-semibold text-[var(--ink-2)]"
            >
              Work email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="founder@studio.dev"
              className={inputClass}
            />
          </div>

          {authMode !== "magic" && (
            <div>
              <label
                htmlFor="auth-password"
                className="sm mb-1.5 block font-semibold text-[var(--ink-2)]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className={inputClass}
              />
            </div>
          )}

          {authError && (
            <p role="alert" className="notice notice-crit font-semibold">
              {authError}
            </p>
          )}

          {authNotice && (
            <div className="notice notice-info">
              <p className="font-semibold">{authNotice}</p>
              {magicPreviewUrl && (
                <a
                  href={magicPreviewUrl}
                  data-testid="magic-link-preview"
                  className="text-link mt-2 inline-block"
                >
                  Open magic sign-in preview link
                </a>
              )}
            </div>
          )}

          <button type="submit" disabled={authBusy} className="btn btn-primary w-full">
            {authBusy
              ? "Working..."
              : authMode === "signup"
                ? "Create FleetHUD account"
                : authMode === "magic"
                  ? "Send magic sign-in link"
                  : "Sign in to console"}
          </button>
        </form>

        <div className="mt-5 border-t border-[var(--hairline)] pt-4">
          <button
            type="button"
            onClick={handlePasskeySignIn}
            disabled={authBusy}
            className="btn btn-plain w-full"
          >
            Sign in with Passkey (Touch ID / Face ID)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="face flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h1 className="mt-1 heading">Fleet Sync Console</h1>
          <p className="mt-1 text-[var(--ink-2)]" data-testid="console-user-email">
            Signed in as <strong className="font-semibold text-[var(--ink-1)]">{user.email}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleRegisterPasskey} className="btn btn-plain btn-sm">
            Add Passkey
          </button>
          <button type="button" onClick={handleSignOut} className="btn btn-plain btn-sm btn-danger">
            Sign out
          </button>
        </div>
      </div>

      {workspaceError && (
        <p role="alert" className="notice notice-crit font-semibold">
          {workspaceError}
        </p>
      )}
      {workspaceNotice && (
        <p className="notice notice-info font-semibold" role="status">
          {workspaceNotice}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Registered Hosts */}
        <section className="face p-6 lg:col-span-7">
          <div className="mb-4 flex items-baseline justify-between border-b border-[var(--hairline)] pb-3">
            <h2 className="strong">Registered hosts</h2>
            <span className="sm text-[var(--ink-3)]">
              {hosts.length} {hosts.length === 1 ? "node" : "nodes"}
            </span>
          </div>

          <form onSubmit={handleAddHost} className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              aria-label="Host name"
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              placeholder="worker-01"
              className={inputClass}
            />
            <input
              type="text"
              aria-label="Host role"
              value={hostRole}
              onChange={(e) => setHostRole(e.target.value)}
              placeholder="Agent Runner"
              className={inputClass}
            />
            <input
              type="text"
              aria-label="Host OS"
              value={hostOs}
              onChange={(e) => setHostOs(e.target.value)}
              placeholder="Ubuntu 24.04"
              className={inputClass}
            />
            <input
              type="url"
              required
              aria-label="Collector endpoint URL"
              value={hostEndpoint}
              onChange={(e) => setHostEndpoint(e.target.value)}
              placeholder="http://127.0.0.1:9420/v1/host"
              className={`${inputClass} code`}
            />
            <button type="submit" className="btn btn-primary sm:col-span-2">
              Register host
            </button>
          </form>

          {hosts.length === 0 ? (
            <p className="text-[var(--ink-3)]">
              No hosts registered yet. Add your first Mac or Linux collector above.
            </p>
          ) : (
            <div className="divide-y divide-[var(--hairline)] border-t border-[var(--hairline)]">
              {hosts.map((host) => (
                <div key={host.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="strong truncate">
                      {host.name}{" "}
                      <span className="font-normal text-[var(--ink-3)]">· {host.role}</span>
                    </p>
                    <p className="sm truncate text-[var(--ink-3)]">
                      {host.os} · {host.endpointUrl}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteHost(host.id)}
                    className="btn btn-plain btn-sm btn-danger"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Alert Rules & Keychain Tokens */}
        <div className="space-y-6 lg:col-span-5">
          <section className="face p-6">
            <div className="mb-4 flex items-baseline justify-between border-b border-[var(--hairline)] pb-3">
              <h2 className="strong">Alert rules</h2>
              <span className="sm text-[var(--ink-3)]">{rules.length} active</span>
            </div>

            <form onSubmit={handleAddRule} className="mb-4 space-y-2.5">
              <input
                type="text"
                required
                aria-label="Alert rule name"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="RAM critical guard"
                className={inputClass}
              />
              <div className="grid grid-cols-[1fr_0.8fr_1.3fr] gap-2">
                <select
                  aria-label="Metric"
                  value={ruleMetric}
                  onChange={(e) => setRuleMetric(e.target.value)}
                  className={inputClass}
                >
                  <option value="ram">RAM</option>
                  <option value="cpu">CPU</option>
                  <option value="disk">Disk</option>
                  <option value="swap">Swap</option>
                  <option value="quota">Quota</option>
                </select>
                <input
                  type="number"
                  min={10}
                  max={100}
                  aria-label="Threshold percent"
                  value={ruleThreshold}
                  onChange={(e) => setRuleThreshold(Number(e.target.value))}
                  className={inputClass}
                />
                <select
                  aria-label="Severity"
                  value={ruleSeverity}
                  onChange={(e) => setRuleSeverity(e.target.value)}
                  className={inputClass}
                >
                  <option value="warning">Warning</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary w-full">
                Add alert rule
              </button>
            </form>

            {rules.length === 0 ? (
              <p className="text-[var(--ink-3)]">No custom alert rules configured.</p>
            ) : (
              <div className="divide-y divide-[var(--hairline)] border-t border-[var(--hairline)]">
                {rules.map((rule) => (
                  <div key={rule.id} className="flex items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="strong truncate">{rule.name}</p>
                      <p className="sm text-[var(--ink-3)]">
                        {rule.metric.toUpperCase()} &ge; {rule.thresholdPercent}% · {rule.severity}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleRule(rule)}
                        className="btn btn-plain btn-sm"
                      >
                        {rule.enabled ? "On" : "Paused"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        className="btn btn-plain btn-sm btn-danger"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="face p-6">
            <div className="mb-4 flex items-baseline justify-between border-b border-[var(--hairline)] pb-3">
              <h2 className="strong">Apple Keychain tokens</h2>
              <span className="sm text-[var(--ink-3)]">SHA-256 hashed</span>
            </div>

            <form onSubmit={handleMintToken} className="mb-4 flex gap-2">
              <input
                type="text"
                required
                aria-label="Token label"
                value={tokenLabel}
                onChange={(e) => setTokenLabel(e.target.value)}
                placeholder="MacBook Keychain"
                className={inputClass}
              />
              <button type="submit" className="btn btn-primary shrink-0">
                Mint token
              </button>
            </form>

            {mintedToken && (
              <div className="mb-4 notice notice-info">
                <p className="font-semibold text-[var(--ink-1)]">
                  Copy once for FleetHUD Source tab:
                </p>
                <code data-testid="minted-token-value" className="code mt-1 block break-all">
                  {mintedToken}
                </code>
              </div>
            )}

            {tokens.length === 0 ? (
              <p className="text-[var(--ink-3)]">No Keychain Bearer tokens minted yet.</p>
            ) : (
              <div className="divide-y divide-[var(--hairline)] border-t border-[var(--hairline)]">
                {tokens.map((tok) => (
                  <div key={tok.id} className="flex items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="strong truncate">{tok.label}</p>
                      <p className="sm text-[var(--ink-3)]">{tok.tokenPrefix}…</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeToken(tok.id)}
                      className="btn btn-plain btn-sm btn-danger"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
