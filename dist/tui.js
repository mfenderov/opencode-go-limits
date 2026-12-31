// @bun
// src/tui.tsx
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";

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

// src/single-flight.ts
function singleFlight(task) {
  let running = false;
  return async () => {
    if (running)
      return;
    running = true;
    try {
      await task();
    } finally {
      running = false;
    }
  };
}

// src/tui.tsx
import { jsx, jsxs } from "@opentui/solid/jsx-runtime";
var REFRESH_MS = 60000;
var [go, setGo] = createSignal();
var [credits, setCredits] = createSignal();
function levelColors(theme) {
  return {
    success: theme.text.feedback.success.base,
    warning: theme.text.feedback.warning.base,
    error: theme.text.feedback.error.base
  };
}
function MeterLine(props) {
  const ctx = usePlugin();
  const color = levelColors(ctx.theme)[props.row.level];
  return /* @__PURE__ */ jsxs("box", {
    flexDirection: "row",
    height: 1,
    children: [
      /* @__PURE__ */ jsx("box", {
        width: 6,
        flexShrink: 0,
        children: /* @__PURE__ */ jsx("text", {
          fg: ctx.theme.text.muted,
          selectable: false,
          children: props.row.label
        })
      }),
      /* @__PURE__ */ jsxs("box", {
        flexDirection: "row",
        width: BAR_CELLS,
        height: 1,
        flexShrink: 0,
        children: [
          /* @__PURE__ */ jsx(Show, {
            when: props.row.fill > 0,
            children: /* @__PURE__ */ jsx("box", {
              flexGrow: props.row.fill,
              height: 1,
              backgroundColor: color
            })
          }),
          /* @__PURE__ */ jsx(Show, {
            when: props.row.fill < BAR_CELLS,
            children: /* @__PURE__ */ jsx("box", {
              flexGrow: BAR_CELLS - props.row.fill,
              height: 1,
              backgroundColor: ctx.theme.background.raised.high
            })
          })
        ]
      }),
      /* @__PURE__ */ jsx("box", {
        width: 4,
        flexShrink: 0,
        justifyContent: "flex-end",
        marginLeft: 1,
        children: /* @__PURE__ */ jsx("text", {
          fg: color,
          selectable: false,
          children: props.row.percent
        })
      }),
      /* @__PURE__ */ jsx("text", {
        fg: ctx.theme.text.muted,
        selectable: false,
        children: props.row.reset ? ` ${props.row.reset}` : ""
      })
    ]
  });
}
function Panel() {
  const ctx = usePlugin();
  const rpc = ctx.client.rpc(GoLimitsRpc);
  const [now, setNow] = createSignal(Date.now());
  let alive = true;
  let warned = false;
  let creditsWarned = false;
  let timer;
  let off;
  const refresh = singleFlight(async () => {
    try {
      const output = await ctx.client.experimental.usage.limits({ location: ctx.location });
      if (!alive)
        return;
      setGo((previous) => nextSnapshot(previous, { ok: true, value: usageGo(output) }));
      setNow(Date.now());
    } catch (error) {
      if (!alive)
        return;
      setGo((previous) => nextSnapshot(previous, { ok: false }));
      if (!warned) {
        warned = true;
        console.warn("[go-limits] could not load usage limits", error);
      }
    }
  });
  const refreshCredits = singleFlight(async () => {
    try {
      const output = await rpc.credits({});
      if (!alive)
        return;
      setCredits((previous) => nextSnapshot(previous, { ok: true, value: creditsFromOutput(output) }));
    } catch (error) {
      if (!alive)
        return;
      setCredits((previous) => nextSnapshot(previous, { ok: false }));
      if (!creditsWarned) {
        creditsWarned = true;
        console.warn("[go-limits] could not load credits", error);
      }
    }
  });
  onMount(() => {
    refresh();
    refreshCredits();
    timer = setInterval(() => {
      setNow(Date.now());
      refresh();
      refreshCredits();
    }, REFRESH_MS);
    off = ctx.data.on("session.execution.succeeded", () => {
      refresh();
      refreshCredits();
    });
  });
  onCleanup(() => {
    alive = false;
    if (timer)
      clearInterval(timer);
    off?.();
  });
  const rows = createMemo(() => {
    const current = go();
    return current ? meterRows(current, now()) : [];
  });
  const limited = createMemo(() => {
    const current = go();
    return current ? anyLimited(current) : false;
  });
  return /* @__PURE__ */ jsx(Show, {
    when: go(),
    children: /* @__PURE__ */ jsxs("box", {
      flexDirection: "column",
      children: [
        /* @__PURE__ */ jsxs("box", {
          flexDirection: "row",
          height: 1,
          children: [
            /* @__PURE__ */ jsx("text", {
              fg: ctx.theme.text.base,
              selectable: false,
              children: /* @__PURE__ */ jsx("b", {
                children: "OpenCode Go Limits"
              })
            }),
            /* @__PURE__ */ jsx("box", {
              flexGrow: 1
            }),
            /* @__PURE__ */ jsx(Show, {
              when: limited(),
              children: /* @__PURE__ */ jsx("text", {
                fg: ctx.theme.text.feedback.error.base,
                selectable: false,
                children: "limited"
              })
            })
          ]
        }),
        /* @__PURE__ */ jsx(For, {
          each: rows(),
          children: (row) => /* @__PURE__ */ jsx(MeterLine, {
            row
          })
        }),
        /* @__PURE__ */ jsx(Show, {
          when: credits(),
          children: (current) => /* @__PURE__ */ jsx("text", {
            fg: ctx.theme.text.base,
            selectable: false,
            children: formatCredits(current())
          })
        })
      ]
    })
  });
}
var tui_default = Plugin.define({
  id: "go-limits",
  setup(ctx) {
    return ctx.ui.slot({
      prepend: "sidebar.footer",
      render: () => /* @__PURE__ */ jsx(Panel, {})
    });
  }
});
export {
  tui_default as default
};
