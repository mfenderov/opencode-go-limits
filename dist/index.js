// @bun
// src/index.ts
import { Plugin } from "@opencode/plugin";

// src/format.ts
var BAR_CELLS = 10;
var METER_LABELS = [
  ["rolling", "5h"],
  ["weekly", "Week"],
  ["monthly", "Month"]
];
function meterLevel(meter) {
  if (meter.limited || meter.percent >= 80)
    return "error";
  if (meter.percent >= 50)
    return "warning";
  return "success";
}
function barFill(percent) {
  if (!Number.isFinite(percent))
    return 0;
  return Math.min(BAR_CELLS, Math.max(0, Math.round(percent / 100 * BAR_CELLS)));
}
function formatPercent(percent) {
  if (!Number.isFinite(percent))
    return "-";
  return `${Math.round(percent)}%`;
}
function formatRemaining(resetsAt, now) {
  if (!Number.isFinite(resetsAt) || !Number.isFinite(now))
    return "";
  const ms = resetsAt - now;
  if (ms <= 0)
    return "now";
  const totalMinutes = Math.floor(ms / 60000);
  if (totalMinutes < 1)
    return "in <1m";
  if (totalMinutes < 60)
    return `in ${totalMinutes}m`;
  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 24)
    return `in ${totalHours}h${minutes ? ` ${minutes}m` : ""}`;
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return `in ${days}d${hours ? ` ${hours}h` : ""}`;
}
function meterRows(go, now) {
  return METER_LABELS.map(([key, label]) => {
    const meter = go[key];
    return {
      label,
      level: meterLevel(meter),
      fill: barFill(meter.percent),
      percent: formatPercent(meter.percent),
      reset: formatRemaining(meter.resetsAt, now)
    };
  });
}
function anyLimited(go) {
  return METER_LABELS.some(([key]) => go[key].limited);
}
function usageGo(result) {
  return result?.data?.go ?? undefined;
}
function nextSnapshot(previous, result) {
  return result.ok ? result.value : previous;
}
var MICRO_CENTS_PER_DOLLAR = 1e8;
function record(value) {
  if (typeof value === "object" && value !== null)
    return value;
}
function microCentsToDollars(value) {
  if (typeof value === "string") {
    if (!/^\d+$/.test(value.trim()))
      return;
  } else if (typeof value !== "number" || !Number.isFinite(value)) {
    return;
  }
  const microCents = Number(value);
  if (!Number.isFinite(microCents))
    return;
  return microCents / MICRO_CENTS_PER_DOLLAR;
}
function readCredits(body) {
  const available = microCentsToDollars(record(body)?.availableMicroCents);
  if (available === undefined)
    return;
  return { available };
}
function formatDollars(value) {
  if (!Number.isFinite(value))
    return "-";
  return `$${value.toFixed(2)}`;
}
function formatCredits(credits) {
  return `Credits ${formatDollars(credits.available)}`;
}
function creditsFromOutput(output) {
  const value = record(output);
  if (!value || value.state !== "ok" || typeof value.available !== "number")
    return;
  if (!Number.isFinite(value.available))
    return;
  return { available: value.available };
}

// src/client.ts
var CREDITS_TIMEOUT_MS = 1e4;
function requestSignal(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
async function fetchCredits(server, access, orgID, options) {
  const request = options?.fetch ?? fetch;
  const response = await request(`${server.replace(/\/+$/, "")}/api/billing/status`, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${access}`,
      "x-opencode-org-id": orgID
    },
    signal: requestSignal(options?.signal, options?.timeoutMs ?? CREDITS_TIMEOUT_MS)
  });
  if (response.status === 401 || response.status === 403)
    return { state: "unauthorized" };
  if (!response.ok)
    throw new Error(`console ${response.status}`);
  const body = await response.json();
  return { state: "ok", credits: readCredits(body) };
}

// src/rpc.ts
import { Rpc } from "@opencode/plugin/rpc";
var GoLimitsRpc = Rpc.define({
  id: "go-limits",
  methods: {
    credits: {
      input: { type: "object", additionalProperties: false },
      output: {
        type: "object",
        properties: {
          state: { enum: ["ok", "hidden", "unauthorized"] },
          available: { type: "number" }
        },
        required: ["state"],
        additionalProperties: false
      }
    }
  },
  events: {}
});

// src/index.ts
var INTEGRATION_ID = "opencode";
function billingInput(credential) {
  if (!credential || credential.type === "external")
    return;
  const token = credential.type === "oauth" ? credential.access : credential.key;
  const server = credential.metadata?.server;
  const orgID = credential.metadata?.orgID;
  if (typeof server !== "string" || typeof orgID !== "string")
    return;
  return { token, server, orgID };
}
var index_default = Plugin.define({
  id: "go-limits",
  async setup(ctx) {
    await ctx.rpc.register(GoLimitsRpc, {
      credits: async (_input, call) => {
        const connection = await ctx.integration.connection.active(INTEGRATION_ID);
        if (!connection)
          return { state: "hidden" };
        const credential = await ctx.integration.connection.resolve(connection);
        const input = billingInput(credential);
        if (!input)
          return { state: "hidden" };
        const outcome = await fetchCredits(input.server, input.token, input.orgID, {
          signal: call.signal
        });
        if (outcome.state === "unauthorized")
          return { state: "unauthorized" };
        if (!outcome.credits)
          return { state: "hidden" };
        return { state: "ok", available: outcome.credits.available };
      }
    });
  }
});
export {
  index_default as default
};
