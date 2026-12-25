import { useState } from "react";

const SAMPLES = {
  "/v1/host": `{
  "id": "worker-01", "role": "Agent Runner",
  "os": "Ubuntu 24.04", "arch": "x86_64",
  "reachability": "online", "uptimeSeconds": 1904400,
  "cpuPercent": 68.0,
  "memoryUsedGB": 42.6, "memoryTotalGB": 64.0,
  "diskUsedGB": 340.0, "diskTotalGB": 1000.0,
  "unitsState": "verified",
  "failedUnits": [],
  "backup": { "state": "fresh", "target": "borg-nas" }
}`,
  "/v1/fleet": `{
  "schemaVersion": 1, "sourceName": "My fleet",
  "hosts": [
    { "id": "macbook-01", "reachability": "online" },
    { "id": "gpu-01", "reachability": "online",
      "gpus": [{ "name": "NVIDIA RTX 4000",
                 "utilPercent": 78 }] }
  ],
  "quotas": [{ "id": "claude-5h", "usedPercent": 64 }],
  "lanes": []
}`,
  "/v1/health": `{
  "status": "ok",
  "hostId": "worker-01",
  "readOnly": true
}`,
} as const;

type Endpoint = keyof typeof SAMPLES;
const ENDPOINTS: readonly Endpoint[] = ["/v1/host", "/v1/fleet", "/v1/health"];

export default function SchemaInspector() {
  const [endpoint, setEndpoint] = useState<Endpoint>("/v1/host");

  return (
    <div className="face p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="strong">What it answers</h3>
        <div role="tablist" aria-label="Collector endpoint" className="segmented segmented-tight">
          {ENDPOINTS.map((key) => (
            <button
              key={key}
              id={`schema-tab-${key.replaceAll("/", "-")}`}
              type="button"
              role="tab"
              aria-selected={endpoint === key}
              aria-controls="schema-panel"
              tabIndex={endpoint === key ? 0 : -1}
              onClick={() => setEndpoint(key)}
              onKeyDown={(e) => {
                const idx = ENDPOINTS.indexOf(endpoint);
                let nextIdx: number | null = null;
                if (e.key === "ArrowRight") nextIdx = (idx + 1) % ENDPOINTS.length;
                else if (e.key === "ArrowLeft")
                  nextIdx = (idx - 1 + ENDPOINTS.length) % ENDPOINTS.length;
                else if (e.key === "Home") nextIdx = 0;
                else if (e.key === "End") nextIdx = ENDPOINTS.length - 1;
                if (nextIdx === null) return;
                e.preventDefault();
                setEndpoint(ENDPOINTS[nextIdx]);
                const btns = e.currentTarget
                  .closest('[role="tablist"]')
                  ?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                btns?.[nextIdx]?.focus();
              }}
            >
              {key}
            </button>
          ))}
        </div>
      </div>
      <div
        id="schema-panel"
        role="tabpanel"
        aria-labelledby={`schema-tab-${endpoint.replaceAll("/", "-")}`}
      >
        <pre className="code overflow-x-auto text-[var(--ink-2)]" tabIndex={0} role="region" aria-label="Payload">
          <code>{SAMPLES[endpoint]}</code>
        </pre>
      </div>
    </div>
  );
}
