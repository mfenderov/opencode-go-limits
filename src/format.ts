/** One Go allowance window as `/api/experimental/usage/limits` reports it. */
export interface Meter {
  readonly percent: number
  readonly limited: boolean
  readonly resetsAt: number
}

/** The three Go allowance meters. */
export interface GoMeters {
  readonly rolling: Meter
  readonly weekly: Meter
  readonly monthly: Meter
}

/** Visual level, mapped to a theme color in the panel. */
export type MeterLevel = "success" | "warning" | "error"

/** One rendered meter row. */
export interface MeterRow {
  readonly label: string
  readonly level: MeterLevel
  readonly fill: number
  readonly percent: string
  readonly reset: string
}

/** Width of the progress bar in cells. */
export const BAR_CELLS = 10

/** Display order and labels of the three Go meters. */
export const METER_LABELS = [
  ["rolling", "5h"],
  ["weekly", "Week"],
  ["monthly", "Month"],
] as const satisfies ReadonlyArray<readonly [keyof GoMeters, string]>

export function meterLevel(meter: Pick<Meter, "percent" | "limited">): MeterLevel {
  if (meter.limited || meter.percent >= 80) return "error"
  if (meter.percent >= 50) return "warning"
  return "success"
}

export function barFill(percent: number): number {
  if (!Number.isFinite(percent)) return 0
  return Math.min(BAR_CELLS, Math.max(0, Math.round((percent / 100) * BAR_CELLS)))
}

export function formatPercent(percent: number): string {
  if (!Number.isFinite(percent)) return "-"
  return `${Math.round(percent)}%`
}

export function formatRemaining(resetsAt: number, now: number): string {
  if (!Number.isFinite(resetsAt) || !Number.isFinite(now)) return ""
  const ms = resetsAt - now
  if (ms <= 0) return "now"
  const totalMinutes = Math.floor(ms / 60_000)
  if (totalMinutes < 1) return "in <1m"
  if (totalMinutes < 60) return `in ${totalMinutes}m`
  const totalHours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (totalHours < 24) return `in ${totalHours}h${minutes ? ` ${minutes}m` : ""}`
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  return `in ${days}d${hours ? ` ${hours}h` : ""}`
}

export function meterRows(go: GoMeters, now: number): MeterRow[] {
  return METER_LABELS.map(([key, label]) => {
    const meter = go[key]
    return {
      label,
      level: meterLevel(meter),
      fill: barFill(meter.percent),
      percent: formatPercent(meter.percent),
      reset: formatRemaining(meter.resetsAt, now),
    }
  })
}

export function anyLimited(go: GoMeters): boolean {
  return METER_LABELS.some(([key]) => go[key].limited)
}

export function usageGo(result: { data?: { go?: unknown } | null } | null | undefined): GoMeters | undefined {
  return readGoMeters(result?.data?.go)
}

export function nextSnapshot<T>(
  previous: T | undefined,
  result: { ok: true; value: T | undefined } | { ok: false },
  equals?: (previous: T, next: T) => boolean,
): T | undefined {
  if (!result.ok) return previous
  const next = result.value
  if (previous !== undefined && next !== undefined && equals?.(previous, next)) return previous
  return next
}

export function sameGoMeters(previous: GoMeters, next: GoMeters): boolean {
  return METER_LABELS.every(([key]) => {
    const a = previous[key]
    const b = next[key]
    return a.percent === b.percent && a.limited === b.limited && a.resetsAt === b.resetsAt
  })
}

export function sameCredits(previous: Credits, next: Credits): boolean {
  return previous.available === next.available
}

/** Available credits in US dollars. */
export interface Credits {
  readonly available: number
}

const MICRO_CENTS_PER_DOLLAR = 100_000_000

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null) return value as Record<string, unknown>
}

function readMeter(value: unknown): Meter | undefined {
  const meter = record(value)
  if (!meter) return undefined
  if (typeof meter.percent !== "number" || !Number.isFinite(meter.percent)) return undefined
  if (typeof meter.limited !== "boolean") return undefined
  if (typeof meter.resetsAt !== "number" || !Number.isFinite(meter.resetsAt)) return undefined
  return { percent: meter.percent, limited: meter.limited, resetsAt: meter.resetsAt }
}

function readGoMeters(value: unknown): GoMeters | undefined {
  const go = record(value)
  if (!go) return undefined
  if (!readMeter(go.rolling) || !readMeter(go.weekly) || !readMeter(go.monthly)) return undefined
  return go as unknown as GoMeters
}

function microCentsToDollars(value: unknown): number | undefined {
  if (typeof value === "string") {
    if (!/^\d+$/.test(value.trim())) return undefined
  } else if (typeof value !== "number" || !Number.isFinite(value)) {
    return undefined
  }
  const microCents = Number(value)
  if (!Number.isFinite(microCents) || microCents < 0) return undefined
  return microCents / MICRO_CENTS_PER_DOLLAR
}

export function readCredits(body: unknown): Credits | undefined {
  const available = microCentsToDollars(record(body)?.availableMicroCents)
  if (available === undefined) return undefined
  return { available }
}

export function formatDollars(value: number): string {
  if (!Number.isFinite(value)) return "-"
  return `$${value.toFixed(2)}`
}

export function formatCredits(credits: Credits): string {
  return `Credits ${formatDollars(credits.available)}`
}

export function creditsFromOutput(output: unknown): Credits | undefined {
  const value = record(output)
  if (!value || value.state !== "ok" || typeof value.available !== "number") return undefined
  if (!Number.isFinite(value.available) || value.available < 0) return undefined
  return { available: value.available }
}
