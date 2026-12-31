/** @jsxImportSource @opentui/solid */
import { Plugin, usePlugin } from "@opencode/plugin/tui"
import type { RGBA } from "@opentui/core"
import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js"
import {
  BAR_CELLS,
  anyLimited,
  creditsFromOutput,
  formatCredits,
  meterRows,
  nextSnapshot,
  sameCredits,
  sameGoMeters,
  usageGo,
  type Credits,
  type GoMeters,
  type MeterLevel,
  type MeterRow,
} from "./format"
import { GoLimitsRpc } from "./rpc"
import { singleFlight } from "./single-flight"

const REFRESH_MS = 60_000
const LIMITS_TIMEOUT_MS = 10_000
const TURN_REFRESH_DELAY_MS = 250

// Module scope keeps the last meters across panel remounts, such as session tab switches.
const [go, setGo] = createSignal<GoMeters>()
const [credits, setCredits] = createSignal<Credits>()

let warned = false
let creditsWarned = false

function levelColors(theme: ReturnType<typeof usePlugin>["theme"]): Record<MeterLevel, RGBA> {
  return {
    success: theme.text.feedback.success.base,
    warning: theme.text.feedback.warning.base,
    error: theme.text.feedback.error.base,
  }
}

function MeterLine(props: { row: MeterRow }) {
  const ctx = usePlugin()
  const color = levelColors(ctx.theme)[props.row.level]

  return (
    <box flexDirection="row" height={1}>
      <box width={6} flexShrink={0}>
        <text fg={ctx.theme.text.muted} selectable={false}>
          {props.row.label}
        </text>
      </box>
      <box flexDirection="row" width={BAR_CELLS} height={1} flexShrink={0}>
        <Show when={props.row.fill > 0}>
          <box flexGrow={props.row.fill} height={1} backgroundColor={color} />
        </Show>
        <Show when={props.row.fill < BAR_CELLS}>
          <box flexGrow={BAR_CELLS - props.row.fill} height={1} backgroundColor={ctx.theme.background.raised.high} />
        </Show>
      </box>
      <box width={4} flexShrink={0} justifyContent="flex-end" marginLeft={1}>
        <text fg={color} selectable={false}>
          {props.row.percent}
        </text>
      </box>
      <text fg={ctx.theme.text.muted} selectable={false}>
        {props.row.reset ? ` ${props.row.reset}` : ""}
      </text>
    </box>
  )
}

function Panel() {
  const ctx = usePlugin()
  const rpc = ctx.client.rpc(GoLimitsRpc)
  const [now, setNow] = createSignal(Date.now())

  let alive = true
  let timer: ReturnType<typeof setInterval> | undefined
  let pendingTurn: ReturnType<typeof setTimeout> | undefined
  let off: (() => void) | undefined

  const refresh = singleFlight(async () => {
    try {
      const output = await ctx.client.experimental.usage.limits(
        { location: ctx.location },
        { signal: AbortSignal.timeout(LIMITS_TIMEOUT_MS) },
      )
      if (!alive) return
      setGo((previous) => nextSnapshot(previous, { ok: true, value: usageGo(output) }, sameGoMeters))
    } catch (error) {
      if (!alive) return
      setGo((previous) => nextSnapshot(previous, { ok: false }))
      if (!warned) {
        warned = true
        console.warn("[go-limits] could not load usage limits", error)
      }
    }
  })

  const refreshCredits = singleFlight(async () => {
    try {
      const output = await rpc.credits({})
      if (!alive) return
      setCredits((previous) =>
        nextSnapshot(previous, { ok: true, value: creditsFromOutput(output) }, sameCredits),
      )
    } catch (error) {
      if (!alive) return
      setCredits((previous) => nextSnapshot(previous, { ok: false }))
      if (!creditsWarned) {
        creditsWarned = true
        console.warn("[go-limits] could not load credits", error)
      }
    }
  })

  onMount(() => {
    void refresh()
    void refreshCredits()
    timer = setInterval(() => {
      setNow(Date.now())
      void refresh()
      void refreshCredits()
    }, REFRESH_MS)
    off = ctx.data.on("session.execution.succeeded", () => {
      if (pendingTurn) return
      pendingTurn = setTimeout(() => {
        pendingTurn = undefined
        void refresh()
        void refreshCredits()
      }, TURN_REFRESH_DELAY_MS)
    })
  })

  onCleanup(() => {
    alive = false
    if (timer) clearInterval(timer)
    if (pendingTurn) clearTimeout(pendingTurn)
    off?.()
  })

  const rows = createMemo(() => {
    const current = go()
    return current ? meterRows(current, now()) : []
  })

  const limited = createMemo(() => {
    const current = go()
    return current ? anyLimited(current) : false
  })

  return (
    <Show when={go() || credits()}>
      <box flexDirection="column">
        <Show when={go()}>
          <box flexDirection="column">
            <box flexDirection="row" height={1}>
              <text fg={ctx.theme.text.base} selectable={false}>
                <b>OpenCode Go Limits</b>
              </text>
              <box flexGrow={1} />
              <Show when={limited()}>
                <text fg={ctx.theme.text.feedback.error.base} selectable={false}>
                  limited
                </text>
              </Show>
            </box>
            <For each={rows()}>{(row) => <MeterLine row={row} />}</For>
          </box>
        </Show>
        <Show when={credits()}>
          {(current) => (
            <text fg={ctx.theme.text.base} selectable={false}>
              {formatCredits(current())}
            </text>
          )}
        </Show>
      </box>
    </Show>
  )
}

export default Plugin.define({
  id: "go-limits",
  setup(ctx) {
    return ctx.ui.slot({
      prepend: "sidebar.footer",
      render: () => <Panel />,
    })
  },
})
