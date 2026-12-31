import { describe, expect, mock, test } from "bun:test"
import { testRender } from "@opentui/solid"

const now = Date.now()
const go = {
  rolling: { percent: 10, limited: false, resetsAt: now + 3_600_000 },
  weekly: { percent: 60, limited: false, resetsAt: now + 86_400_000 },
  monthly: { percent: 100, limited: true, resetsAt: now + 864_000_000 },
}

let limitsCalls = 0
let creditsCalls = 0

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
        limits: async () => {
          limitsCalls++
          return { data: { go } }
        },
      },
    },
    rpc: () => ({
      credits: async () => {
        creditsCalls++
        return { state: "ok", available: 10 }
      },
    }),
  },
  data: {
    on: () => () => {},
  },
}

mock.module("@opencode/plugin/tui", () => ({
  Plugin: { define: (plugin: unknown) => plugin },
  usePlugin: () => context,
}))

describe("go-limits TUI", () => {
  test("renders meters and credits after async loads", async () => {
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

    expect(render).toBeDefined()
    const setup = await testRender(() => render!() as never, { width: 60, height: 10 })
    try {
      const frame = await setup.waitForFrame((text) => text.includes("Credits $10.00"))
      expect(frame).toContain("OpenCode Go Limits")
      expect(frame).toContain("5h")
      expect(frame).toContain("Week")
      expect(frame).toContain("Month")
      expect(frame).toContain("Credits $10.00")
      expect(limitsCalls).toBeGreaterThan(0)
      expect(creditsCalls).toBeGreaterThan(0)
    } finally {
      await setup.dispose()
    }
  })
})
