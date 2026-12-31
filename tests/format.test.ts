import { describe, expect, test } from "bun:test"
import {
  BAR_CELLS,
  anyLimited,
  barFill,
  creditsFromOutput,
  formatCredits,
  formatDollars,
  formatPercent,
  formatRemaining,
  meterLevel,
  meterRows,
  nextSnapshot,
  readCredits,
  sameCredits,
  sameGoMeters,
  usageGo,
  type Credits,
  type GoMeters,
} from "../src/format"

const NOW = Date.parse("2026-12-21T11:00:00.000Z")
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

type MeterOverrides = Partial<Record<keyof GoMeters, Partial<GoMeters[keyof GoMeters]>>>

function meters(overrides?: MeterOverrides): GoMeters {
  return {
    rolling: { percent: 100, limited: true, resetsAt: NOW + 3 * HOUR + 10 * MINUTE, ...overrides?.rolling },
    weekly: { percent: 40, limited: false, resetsAt: NOW + 6 * DAY + 12 * HOUR, ...overrides?.weekly },
    monthly: { percent: 38, limited: false, resetsAt: NOW + 18 * DAY + 19 * HOUR, ...overrides?.monthly },
  }
}

describe("meterLevel", () => {
  test("success below 50 percent", () => {
    expect(meterLevel({ percent: 0, limited: false })).toBe("success")
    expect(meterLevel({ percent: 49.9, limited: false })).toBe("success")
  })

  test("warning from 50 to under 80 percent", () => {
    expect(meterLevel({ percent: 50, limited: false })).toBe("warning")
    expect(meterLevel({ percent: 79.9, limited: false })).toBe("warning")
  })

  test("error at 80 percent or when limited", () => {
    expect(meterLevel({ percent: 80, limited: false })).toBe("error")
    expect(meterLevel({ percent: 100, limited: false })).toBe("error")
    expect(meterLevel({ percent: 5, limited: true })).toBe("error")
  })
})

describe("barFill", () => {
  test("rounds percent to cells and clamps to the bar", () => {
    expect(BAR_CELLS).toBe(10)
    expect(barFill(0)).toBe(0)
    expect(barFill(4)).toBe(0)
    expect(barFill(5)).toBe(1)
    expect(barFill(38)).toBe(4)
    expect(barFill(40)).toBe(4)
    expect(barFill(45)).toBe(5)
    expect(barFill(100)).toBe(10)
    expect(barFill(120)).toBe(10)
    expect(barFill(-5)).toBe(0)
  })

  test("non-finite percents fill nothing", () => {
    expect(barFill(Number.NaN)).toBe(0)
    expect(barFill(Number.POSITIVE_INFINITY)).toBe(0)
  })
})

describe("formatPercent", () => {
  test("rounds to whole percents", () => {
    expect(formatPercent(0)).toBe("0%")
    expect(formatPercent(39.4)).toBe("39%")
    expect(formatPercent(39.6)).toBe("40%")
    expect(formatPercent(100)).toBe("100%")
  })

  test("non-finite percents show a dash", () => {
    expect(formatPercent(Number.NaN)).toBe("-")
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe("-")
  })
})

describe("formatRemaining", () => {
  test("returns now at or past the reset", () => {
    expect(formatRemaining(NOW, NOW)).toBe("now")
    expect(formatRemaining(NOW - MINUTE, NOW)).toBe("now")
  })

  test("formats minutes, hours, and days", () => {
    expect(formatRemaining(NOW + 30_000, NOW)).toBe("in <1m")
    expect(formatRemaining(NOW + 45 * MINUTE, NOW)).toBe("in 45m")
    expect(formatRemaining(NOW + 3 * HOUR + 10 * MINUTE, NOW)).toBe("in 3h 10m")
    expect(formatRemaining(NOW + 3 * HOUR, NOW)).toBe("in 3h")
    expect(formatRemaining(NOW + 6 * DAY + 12 * HOUR, NOW)).toBe("in 6d 12h")
    expect(formatRemaining(NOW + 18 * DAY + 19 * HOUR, NOW)).toBe("in 18d 19h")
    expect(formatRemaining(NOW + 2 * DAY, NOW)).toBe("in 2d")
  })

  test("handles unit boundaries", () => {
    expect(formatRemaining(NOW + 59 * MINUTE + 59_000, NOW)).toBe("in 59m")
    expect(formatRemaining(NOW + HOUR, NOW)).toBe("in 1h")
    expect(formatRemaining(NOW + 23 * HOUR + 59 * MINUTE, NOW)).toBe("in 23h 59m")
    expect(formatRemaining(NOW + DAY, NOW)).toBe("in 1d")
  })

  test("non-finite reset times render nothing", () => {
    expect(formatRemaining(Number.NaN, NOW)).toBe("")
    expect(formatRemaining(NOW, Number.NaN)).toBe("")
  })
})

describe("meterRows", () => {
  test("builds rows in display order with labels, levels, fills, percents, and resets", () => {
    expect(meterRows(meters(), NOW)).toEqual([
      { label: "5h", level: "error", fill: 10, percent: "100%", reset: "in 3h 10m" },
      { label: "Week", level: "success", fill: 4, percent: "40%", reset: "in 6d 12h" },
      { label: "Month", level: "success", fill: 4, percent: "38%", reset: "in 18d 19h" },
    ])
  })

  test("uses warning and error levels from the meter values", () => {
    const rows = meterRows(meters({ weekly: { percent: 55 }, monthly: { percent: 82 } }), NOW)
    expect(rows.map((row) => row.level)).toEqual(["error", "warning", "error"])
    expect(rows.map((row) => row.fill)).toEqual([10, 6, 8])
  })

  test("bad values do not break a row", () => {
    const rows = meterRows(
      meters({ weekly: { percent: Number.NaN, resetsAt: Number.NaN }, monthly: { percent: -10, resetsAt: NOW - 1 } }),
      NOW,
    )
    expect(rows[1]).toEqual({ label: "Week", level: "success", fill: 0, percent: "-", reset: "" })
    expect(rows[2]).toEqual({ label: "Month", level: "success", fill: 0, percent: "-10%", reset: "now" })
  })
})

describe("anyLimited", () => {
  test("true when any meter is limited", () => {
    expect(anyLimited(meters())).toBe(true)
    expect(anyLimited(meters({ rolling: { percent: 40, limited: false }, weekly: { limited: true } }))).toBe(true)
    expect(
      anyLimited(meters({ rolling: { percent: 40, limited: false }, weekly: { limited: false }, monthly: { limited: false } })),
    ).toBe(false)
  })

  test("detects a monthly-only limit", () => {
    expect(
      anyLimited(meters({ rolling: { percent: 40, limited: false }, weekly: { limited: false }, monthly: { limited: true } })),
    ).toBe(true)
  })
})

describe("usageGo", () => {
  const go = meters()

  test("returns go when present", () => {
    expect(usageGo({ data: { go } })).toBe(go)
  })

  test("returns undefined for null, missing, and go-less responses", () => {
    expect(usageGo(null)).toBeUndefined()
    expect(usageGo({ data: null })).toBeUndefined()
    expect(usageGo({ data: {} })).toBeUndefined()
  })

  test("rejects malformed Go meter shapes", () => {
    const base = meters()
    expect(usageGo({ data: { go: null } })).toBeUndefined()
    expect(usageGo({ data: { go: {} } })).toBeUndefined()
    expect(usageGo({ data: { go: { ...base, monthly: undefined } } })).toBeUndefined()
    expect(usageGo({ data: { go: { ...base, rolling: { ...base.rolling, percent: Number.NaN } } } })).toBeUndefined()
    expect(usageGo({ data: { go: { ...base, weekly: { ...base.weekly, limited: "no" } } } })).toBeUndefined()
    expect(usageGo({ data: { go: { ...base, monthly: { ...base.monthly, resetsAt: "soon" } } } })).toBeUndefined()
  })
})

describe("nextSnapshot", () => {
  const go = meters()
  const credits: Credits = { available: 10 }

  test("takes the new value on success, including undefined", () => {
    expect(nextSnapshot(undefined, { ok: true, value: go })).toBe(go)
    expect(nextSnapshot(go, { ok: true, value: undefined })).toBeUndefined()
    expect(nextSnapshot(undefined, { ok: true, value: credits })).toBe(credits)
  })

  test("keeps the previous value on failure", () => {
    expect(nextSnapshot(go, { ok: false })).toBe(go)
    expect(nextSnapshot(credits, { ok: false })).toBe(credits)
    expect(nextSnapshot(undefined, { ok: false })).toBeUndefined()
  })

  test("keeps the previous reference when equal", () => {
    const same = meters()
    expect(nextSnapshot(go, { ok: true, value: same }, sameGoMeters)).toBe(go)
    expect(nextSnapshot(credits, { ok: true, value: { available: 10 } }, sameCredits)).toBe(credits)
    expect(nextSnapshot(go, { ok: true, value: meters({ weekly: { percent: 41 } }) }, sameGoMeters)).not.toBe(go)
    expect(nextSnapshot(credits, { ok: true, value: { available: 11 } }, sameCredits)).not.toBe(credits)
  })
})

describe("readCredits", () => {
  test("reads available credits from the billing status body", () => {
    expect(
      readCredits({
        billingMode: "prepaid",
        availableMicroCents: "1000000000",
        balanceMicroCents: "1000000000",
      }),
    ).toEqual({ available: 10 })
  })

  test("accepts numeric micro-cents including zero and trimmed strings", () => {
    expect(readCredits({ availableMicroCents: 1000000000 })).toEqual({ available: 10 })
    expect(readCredits({ availableMicroCents: "0" })).toEqual({ available: 0 })
    expect(readCredits({ availableMicroCents: 0 })).toEqual({ available: 0 })
    expect(readCredits({ availableMicroCents: " 1000000000 " })).toEqual({ available: 10 })
  })

  test("returns undefined without valid available credits", () => {
    expect(readCredits(null)).toBeUndefined()
    expect(readCredits("nope")).toBeUndefined()
    expect(readCredits({})).toBeUndefined()
    expect(readCredits({ billing: { availableMicroCents: "1000000000" } })).toBeUndefined()
    expect(readCredits({ availableMicroCents: "bad" })).toBeUndefined()
    expect(readCredits({ availableMicroCents: Number.NaN })).toBeUndefined()
    expect(readCredits({ availableMicroCents: "" })).toBeUndefined()
    expect(readCredits({ availableMicroCents: "   " })).toBeUndefined()
    expect(readCredits({ availableMicroCents: "0x10" })).toBeUndefined()
    expect(readCredits({ availableMicroCents: "-1000000000" })).toBeUndefined()
    expect(readCredits({ availableMicroCents: -1000000000 })).toBeUndefined()
  })
})

describe("formatDollars", () => {
  test("formats with two decimals", () => {
    expect(formatDollars(10)).toBe("$10.00")
    expect(formatDollars(2.44018068)).toBe("$2.44")
    expect(formatDollars(0)).toBe("$0.00")
    expect(formatDollars(12345)).toBe("$12345.00")
  })

  test("non-finite values show a dash", () => {
    expect(formatDollars(Number.NaN)).toBe("-")
    expect(formatDollars(Number.POSITIVE_INFINITY)).toBe("-")
  })
})

describe("formatCredits", () => {
  test("formats available credits only", () => {
    expect(formatCredits({ available: 10 })).toBe("Credits $10.00")
    expect(formatCredits({ available: 0 })).toBe("Credits $0.00")
  })
})

describe("creditsFromOutput", () => {
  test("returns credits for an ok output, including zero", () => {
    expect(creditsFromOutput({ state: "ok", available: 10, dailySpend: 2.44 })).toEqual({
      available: 10,
    })
    expect(creditsFromOutput({ state: "ok", available: 10 })).toEqual({ available: 10 })
    expect(creditsFromOutput({ state: "ok", available: 0 })).toEqual({ available: 0 })
  })

  test("returns undefined for hidden, unauthorized, and malformed output", () => {
    expect(creditsFromOutput({ state: "hidden" })).toBeUndefined()
    expect(creditsFromOutput({ state: "unauthorized" })).toBeUndefined()
    expect(creditsFromOutput({ state: "hidden", available: 10 })).toBeUndefined()
    expect(creditsFromOutput({ state: "unauthorized", available: 10 })).toBeUndefined()
    expect(creditsFromOutput({ state: "ok" })).toBeUndefined()
    expect(creditsFromOutput({ state: "ok", available: "10" })).toBeUndefined()
    expect(creditsFromOutput({ state: "ok", available: Number.NaN })).toBeUndefined()
    expect(creditsFromOutput({ state: "ok", available: Number.POSITIVE_INFINITY })).toBeUndefined()
    expect(creditsFromOutput({ state: "ok", available: -10 })).toBeUndefined()
    expect(creditsFromOutput({ state: "ok", available: 10, dailySpend: "2" })).toEqual({ available: 10 })
    expect(creditsFromOutput(null)).toBeUndefined()
  })
})
