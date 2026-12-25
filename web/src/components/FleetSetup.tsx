import { type ReactNode, useState } from "react";
import {
  buildSetup,
  type ConnectMethod,
  fleetFile,
  type InstallMethod,
  isTailnetName,
  type SetupStep,
  setupAsText,
  TAILNET_PLACEHOLDER,
} from "../lib/fleet-setup";
import type { FleetSpec } from "../lib/fleet-spec";
import { useCopy } from "../lib/use-copy";

const METHODS: Record<InstallMethod, string> = { brew: "Homebrew", nix: "Nix", ssh: "SSH" };
const CONNECTIONS: Record<ConnectMethod, string> = { tunnel: "SSH tunnel", tailscale: "Tailscale" };

interface ChoiceProps<T extends string> {
  legend: string;
  options: Record<T, string>;
  value: T;
  onChange: (next: T) => void;
}

function Choice<T extends string>({ legend, options, value, onChange }: ChoiceProps<T>) {
  return (
    <fieldset>
      <legend className="sm strong mb-2">{legend}</legend>
      <div className="segmented w-full">
        {(Object.entries(options) as [T, string][]).map(([key, label]) => (
          <label key={key}>
            <input
              type="radio"
              className="sr-only"
              name={legend}
              checked={value === key}
              onChange={() => onChange(key)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface CopyButtonProps {
  text: string;
  className: string;
  label?: string;
  children: ReactNode;
}

function CopyButton({ text, className, label, children }: CopyButtonProps) {
  const [state, copy] = useCopy();
  return (
    <button
      type="button"
      className={className}
      aria-label={state === "idle" ? label : undefined}
      onClick={() => void copy(text)}
    >
      {state === "copied" ? "Copied" : state === "failed" ? "Select it by hand" : children}
    </button>
  );
}

function Step({ step }: { step: SetupStep }) {
  return (
    <li className="border-t border-[var(--hairline)] p-4 first:border-t-0 sm:px-6 sm:py-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h4 className="strong">{step.title}</h4>
          <p className="sm break-words text-[var(--ink-3)]">{step.where}</p>
        </div>
        <CopyButton
          text={step.code}
          label={`Copy: ${step.title}`}
          className="quiet-action shrink-0"
        >
          Copy
        </CopyButton>
      </div>
      <pre className="code mt-2 max-h-[24rem] overflow-auto" tabIndex={0} role="region" aria-label="Generated setup">
        <code>{step.code}</code>
      </pre>
    </li>
  );
}

export default function FleetSetup({ spec }: { spec: FleetSpec }) {
  const [method, setMethod] = useState<InstallMethod>("brew");
  const [connect, setConnect] = useState<ConnectMethod>("tunnel");
  const [tailnet, setTailnet] = useState("");
  const options = { method, connect, tailnet };
  const steps = buildSetup(spec, options);
  const tailnetName = tailnet.trim().toLowerCase();
  const badTailnet = tailnetName !== "" && !isTailnetName(tailnetName);

  function download() {
    const json = `${JSON.stringify(fleetFile(spec, options), null, 2)}\n`;
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "fleet.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div id="setup" className="mt-16 grid items-start gap-8 sm:mt-24 lg:grid-cols-12 lg:gap-12">
      <div className="min-w-0 lg:sticky lg:top-24 lg:col-span-4">
        <h3 className="heading">Take this fleet home</h3>
        <p className="mt-4">
          The same machines, as commands you can paste. Their names are used as SSH hosts, so type
          the ones you already use.
        </p>
        <div className="mt-6 space-y-5">
          <Choice legend="Install with" options={METHODS} value={method} onChange={setMethod} />
          <Choice
            legend="Connect over"
            options={CONNECTIONS}
            value={connect}
            onChange={setConnect}
          />
          {connect === "tailscale" && (
            <div>
              <label className="sm strong mb-2 block" htmlFor="tailnet">
                Your tailnet name
              </label>
              <input
                id="tailnet"
                className="field"
                value={tailnet}
                onChange={(e) => setTailnet(e.target.value)}
                placeholder={TAILNET_PLACEHOLDER}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                aria-invalid={badTailnet}
                aria-describedby={badTailnet ? "tailnet-error" : undefined}
              />
              {badTailnet && (
                <p id="tailnet-error" className="sm mt-1.5 text-[var(--crit)]">
                  It looks like tail1a2b.ts.net.
                </p>
              )}
            </div>
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
          <CopyButton text={setupAsText(steps)} className="btn btn-primary">
            Copy the whole setup
          </CopyButton>
          {method !== "nix" && (
            <button type="button" className="quiet-action" onClick={download}>
              Download fleet.json
            </button>
          )}
        </div>
      </div>

      <div className="min-w-0 lg:col-span-8">
        <ol className="face overflow-hidden" aria-label="Setup steps">
          {steps.map((step) => (
            <Step key={step.title} step={step} />
          ))}
        </ol>
        <p className="sm mt-4 max-w-[70ch] text-[var(--ink-3)]">
          Claude limits come from Claude Code's own status line, Codex limits from its session
          files. Any other provider works through a small JSON file you write yourself.
        </p>
      </div>
    </div>
  );
}
