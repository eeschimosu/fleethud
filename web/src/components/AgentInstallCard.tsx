import { useState } from "react";

export default function AgentInstallCard({ installUrl }: { installUrl: string }) {
  const [copied, setCopied] = useState(false);

  const command = `curl -fsSL ${installUrl} | sh
FLEETHUD_AGENT_TOKEN="$TOKEN" fleethud-agent \\
  --listen 127.0.0.1:9420 --role "Agent Runner"`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="face p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="strong">Install on each machine</h3>
        <button type="button" onClick={handleCopy} className="btn btn-plain btn-sm">
          {copied ? "Copied" : "Copy command"}
        </button>
      </div>
      <pre className="code overflow-x-auto text-[var(--ink-2)]">
        <code>{command}</code>
      </pre>
      <p className="sm mt-4 text-[var(--ink-3)]">
        Builds from source with Go 1.24 or later. The repository is private during the beta, so the
        script needs a GitHub account with access.
      </p>
    </div>
  );
}
