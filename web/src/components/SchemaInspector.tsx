import { useState } from "react";

const SAMPLES = {
  "/v1/host": `{
  "id": "worker-01", "role": "Agent Runner",
  "os": "Ubuntu 24.04", "arch": "x86_64",
  "reachability": "online", "uptimeSeconds": 1904400,
  "cpuPercent": 68.0,
  "memoryUsedGB": 42.6, "memoryTotalGB": 64.0,
  "diskUsedGB": 340.0, "diskTotalGB": 1000.0,
  "failedUnits": [],
  "backup": { "state": "fresh", "target": "borg-nas" }
}`,
  "/v1/health": `{
  "status": "ok",
  "hostId": "worker-01",
  "readOnly": true
}`,
} as const;

type Endpoint = keyof typeof SAMPLES;

export default function SchemaInspector() {
  const [endpoint, setEndpoint] = useState<Endpoint>("/v1/host");

  return (
    <div className="face p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="strong">What it answers</h3>
        <div role="tablist" aria-label="Collector endpoint" className="segmented">
          {(Object.keys(SAMPLES) as Endpoint[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={endpoint === key}
              onClick={() => setEndpoint(key)}
            >
              GET {key}
            </button>
          ))}
        </div>
      </div>
      <pre className="code overflow-x-auto text-[var(--ink-2)]">
        <code>{SAMPLES[endpoint]}</code>
      </pre>
    </div>
  );
}
