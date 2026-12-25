import { useRef, useState } from "react";

export default function AgentInstallCard({ installUrl }: { installUrl: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "fallback">("idle");
  const codeRef = useRef<HTMLElement>(null);

  const command = `curl -fsSL ${installUrl} | sh
export FLEETHUD_AGENT_TOKEN="$(openssl rand -hex 24)"
~/.local/bin/fleethud-agent --role "Agent Runner"`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopyState("copied");
      setTimeout(() => setCopyState("idle"), 2000);
    } catch {
      if (codeRef.current && typeof window !== "undefined") {
        const range = document.createRange();
        range.selectNodeContents(codeRef.current);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      setCopyState("fallback");
      setTimeout(() => setCopyState("idle"), 3000);
    }
  }

  return (
    <div className="face p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="strong">Install on each machine</h3>
        <button type="button" onClick={handleCopy} className="btn btn-plain btn-sm">
          {copyState === "copied"
            ? "Copied"
            : copyState === "fallback"
              ? "Press ⌘C to copy"
              : "Copy command"}
        </button>
      </div>
      <pre className="code overflow-x-auto text-[var(--ink-2)]" tabIndex={0} role="region" aria-label="Install commands">
        <code ref={codeRef}>{command}</code>
      </pre>
      <p className="sm mt-4 text-[var(--ink-3)]">
        Builds from source with Go 1.24 or later. Open-source (MIT) and read-only by construction.
      </p>
    </div>
  );
}
