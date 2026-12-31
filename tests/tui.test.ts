import { describe, expect, mock, test } from "bun:test"
import { testRender } from "@opentui/solid"

const now = Date.now()
const go = {
  rolling: { percent: 10, limited: false, resetsAt: now + 3_600_000 },
  weekly: { percent: 60, limited: false, resetsAt: now + 86_400_000 },
  monthly: { percent: 100, limited: true, resetsAt: now + 864_000_000 },
}

type LimitsCall = { input: unknown; options?: { signal?: AbortSignal } }

let limitsResult: unknown = { data: {} }
let limitsError: Error | undefined
let creditsResult: unknown = { state: "ok", available: 10 }
let creditsError: Error | undefined
let limitsCalls: LimitsCall[] = []
let creditsCalls = 0
let eventHandlers: Array<() => void> = []
let unsubscribed = 0

const context = {
  theme: {
    text: {
      base: "#ffffff",
      muted: "#888888",
      feedback: {
        success: { base: "#00ff00" },
        warning: { base: "#ffff00" },
        error: { base: "#ff0000" },
      },
    },
    background: { raised: { high: "#333333" } },
  },
  location: { directory: "/tmp" },
  client: {
    experimental: {
      usage: {
        limits: async (input: unknown, options?: { signal?: AbortSignal }) => {
          limitsCalls.push({ input, options })
          if (limitsError) throw limitsError
          return limitsResult
        },
      },
    },
    rpc: () => ({
      credits: async () => {
        creditsCalls++
        if (creditsError) throw creditsError
        return creditsResult
      },
    }),
  },
  data: {
    on: (_type: string, handler: () => void) => {
      eventHandlers.push(handler)
      return () => {
        unsubscribed++
      }
    },
  },
}

mock.module("@opencode/plugin/tui", () => ({
  Plugin: { define: (plugin: unknown) => plugin },
  usePlugin: () => context,
}))

function reset() {
  limitsResult = { data: {} }
  limitsError = undefined
  creditsResult = { state: "ok", available: 10 }
  creditsError = undefined
  limitsCalls = []
  creditsCalls = 0
  eventHandlers = []
  unsubscribed = 0
}

async function loadRender() {
  const mod = await import("../src/tui")
  const plugin = mod.default as { setup: (ctx: unknown) => unknown }
  let render: (() => unknown) | undefined
  plugin.setup({
    ui: {
      slot: (input: { render: () => unknown }) => {
        render = input.render
        return () => {}
      },
    },
  } as unknown)
  if (!render) throw new Error("render not registered")
  return render
}

async function waitUntil(predicate: () => boolean, timeoutMs = 2000) {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("timed out waiting for condition")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

describe("go-limits TUI", () => {
  test("renders credits alone without Go meters", async () => {
    reset()
    const render = await loadRender()
    const setup = await testRender(() => render() as never, { width: 60, height: 10 })
    try {
      const frame = await setup.waitForFrame((text) => text.includes("Credits $10.00"))
      expect(frame).not.toContain("OpenCode Go Limits")
      expect(limitsCalls[0]?.input).toEqual({ location: context.location })
      expect(limitsCalls[0]?.options?.signal).toBeInstanceOf(AbortSignal)
      expect(creditsCalls).toBeGreaterThan(0)
    } finally {
      await setup.dispose()
    }
    expect(unsubscribed).toBeGreaterThan(0)
  })

  test("renders meters and credits after async loads", async () => {
    reset()
    limitsResult = { data: { go } }
    const render = await loadRender()
    const setup = await testRender(() => render() as never, { width: 60, height: 10 })
    try {
      const frame = await setup.waitForFrame((text) => text.includes("Credits $10.00"))
      expect(frame).toContain("OpenCode Go Limits")
      expect(frame).toContain("5h")
      expect(frame).toContain("Week")
      expect(frame).toContain("Month")
      expect(frame).toContain("limited")
      expect(limitsCalls.length).toBeGreaterThan(0)
      expect(creditsCalls).toBeGreaterThan(0)
    } finally {
      await setup.dispose()
    }
  })

  test("coalesces turn events and refreshes meters and credits", async () => {
    reset()
    limitsResult = { data: { go } }
    const render = await loadRender()
    const setup = await testRender(() => render() as never, { width: 60, height: 10 })
    try {
      await setup.waitForFrame((text) => text.includes("60%"))
      expect(eventHandlers.length).toBeGreaterThan(0)
      const limitsBefore = limitsCalls.length
      const creditsBefore = creditsCalls

      limitsResult = { data: { go: { ...go, weekly: { ...go.weekly, percent: 70 } } } }
      creditsResult = { state: "ok", available: 5 }
      for (const handler of eventHandlers) {
        handler()
        handler()
        handler()
      }

      await waitUntil(
        () =>
          setup.captureCharFrame().includes("70%") &&
          setup.captureCharFrame().includes("Credits $5.00"),
      )
      expect(limitsCalls.length).toBe(limitsBefore + 1)
      expect(creditsCalls).toBe(creditsBefore + 1)
      expect(setup.captureCharFrame()).toContain("OpenCode Go Limits")
    } finally {
      await setup.dispose()
    }
  })

  test("cancels a pending turn refresh on unmount", async () => {
    reset()
    limitsResult = { data: { go } }
    const render = await loadRender()
    const setup = await testRender(() => render() as never, { width: 60, height: 10 })
    let disposed = false
    try {
      await setup.waitForFrame((text) => text.includes("60%"))
      const limitsBefore = limitsCalls.length
      const creditsBefore = creditsCalls
      for (const handler of eventHandlers) handler()
      await setup.dispose()
      disposed = true
      await new Promise((resolve) => setTimeout(resolve, 350))
      expect(limitsCalls.length).toBe(limitsBefore)
      expect(creditsCalls).toBe(creditsBefore)
    } finally {
      if (!disposed) await setup.dispose()
    }
  })

  test("warns once per failure across remounts", async () => {
    reset()
    limitsError = new Error("limits down")
    creditsError = new Error("credits down")
    const warnings: unknown[][] = []
    const original = console.warn
    console.warn = (...args: unknown[]) => {
      warnings.push(args)
    }
    const countWarnings = (needle: string) =>
      warnings.filter((args) => String(args[0]).includes(needle)).length
    try {
      const render = await loadRender()
      const setup = await testRender(() => render() as never, { width: 60, height: 10 })
      try {
        await waitUntil(() => warnings.length >= 2)
        for (const handler of eventHandlers) handler()
        await new Promise((resolve) => setTimeout(resolve, 50))
        expect(countWarnings("usage limits")).toBe(1)
        expect(countWarnings("credits")).toBe(1)
      } finally {
        await setup.dispose()
      }

      eventHandlers = []
      const remount = await testRender(() => render() as never, { width: 60, height: 10 })
      try {
        await new Promise((resolve) => setTimeout(resolve, 50))
        expect(warnings.length).toBe(2)
      } finally {
        await remount.dispose()
      }
    } finally {
      console.warn = original
    }
  })
})
