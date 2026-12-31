import { describe, expect, mock, test } from "bun:test"

mock.module("@opencode/plugin", () => ({ Plugin: { define: (plugin: unknown) => plugin } }))
mock.module("@opencode/plugin/rpc", () => ({ Rpc: { define: (definition: unknown) => definition } }))

type Handler = (input: unknown, call: { signal: AbortSignal }) => Promise<unknown>

function makeContext(options: { connection?: unknown; credential?: unknown } = {}) {
  let handlers: Record<string, Handler> = {}
  const calls = { active: [] as unknown[][], resolve: [] as unknown[][] }
  const ctx = {
    integration: {
      connection: {
        active: async (...args: unknown[]) => {
          calls.active.push(args)
          return options.connection
        },
        resolve: async (...args: unknown[]) => {
          calls.resolve.push(args)
          return options.credential
        },
      },
    },
    rpc: {
      register: async (_definition: unknown, next: Record<string, Handler>) => {
        handlers = next
        return { dispose: async () => {}, events: { emit: async () => {} } }
      },
    },
  }
  return { ctx, handlers: () => handlers, calls }
}

const CREDENTIAL = {
  type: "oauth",
  methodID: "oauth",
  refresh: "rt-test",
  access: "st-test",
  expires: 0,
  metadata: { server: "https://opencode.ai/console", orgID: "wrk_test" },
}

const BODY = {
  billingMode: "prepaid",
  mode: "pay-as-you-go",
  balanceMicroCents: "1000000000",
  creditLimitMicroCents: null,
  availableMicroCents: "1000000000",
  canPurchaseCredits: true,
  canEnableAutoRecharge: true,
}

async function stubFetch(status: number, body: unknown) {
  const original = globalThis.fetch
  const calls: Array<{ url: string; init?: RequestInit }> = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    })
  }) as typeof fetch
  return { calls, restore: () => { globalThis.fetch = original } }
}

async function loadPlugin() {
  const mod = await import("../src/index")
  return mod.default as { id: string; setup: (ctx: unknown) => Promise<unknown> }
}

const SIGNAL = new AbortController().signal

describe("go-limits server plugin", () => {
  test("resolves the active opencode connection and returns credit fields", async () => {
    const stub = await stubFetch(200, BODY)
    try {
      const { ctx, handlers, calls } = makeContext({ connection: { id: "conn" }, credential: CREDENTIAL })
      const plugin = await loadPlugin()
      expect(plugin.id).toBe("go-limits")
      await plugin.setup(ctx)

      const controller = new AbortController()
      const output = await handlers().credits({}, { signal: controller.signal })

      expect(calls.active).toEqual([["opencode"]])
      expect(calls.resolve).toEqual([[{ id: "conn" }]])
      expect(stub.calls[0]?.url).toBe("https://opencode.ai/console/api/billing/status")
      const forwarded = stub.calls[0]?.init?.signal
      expect(forwarded?.aborted).toBe(false)
      controller.abort()
      expect(forwarded?.aborted).toBe(true)
      const headers = stub.calls[0]?.init?.headers as Record<string, string>
      expect(headers.Authorization).toBe("Bearer st-test")
      expect(headers["x-opencode-org-id"]).toBe("wrk_test")
      expect(output).toEqual({ state: "ok", available: 10 })
      expect(Object.keys(output as object)).toEqual(["state", "available"])
    } finally {
      stub.restore()
    }
  })

  test("uses a key credential when its metadata has server and orgID", async () => {
    const stub = await stubFetch(200, BODY)
    try {
      const credential = { type: "key", key: "key-test", metadata: { server: "https://opencode.ai/console", orgID: "wrk_test" } }
      const { ctx, handlers } = makeContext({ connection: { id: "conn" }, credential })
      const plugin = await loadPlugin()
      await plugin.setup(ctx)
      expect(await handlers().credits({}, { signal: SIGNAL })).toEqual({
        state: "ok",
        available: 10,
      })
      const headers = stub.calls[0]?.init?.headers as Record<string, string>
      expect(headers.Authorization).toBe("Bearer key-test")
    } finally {
      stub.restore()
    }
  })

  test("returns hidden without an active connection or usable credential", async () => {
    const cases = [
      {},
      { connection: { id: "conn" }, credential: undefined },
      { connection: { id: "conn" }, credential: { type: "external", methodID: "ext", metadata: { server: "https://opencode.ai/console", orgID: "wrk_test" } } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, metadata: {} } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, metadata: { server: "https://opencode.ai/console" } } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, metadata: { orgID: "wrk_test" } } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, metadata: { server: 123, orgID: 456 } } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, metadata: { server: "", orgID: "wrk_test" } } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, metadata: { server: "https://opencode.ai/console", orgID: "" } } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, metadata: { server: "http://opencode.ai/console", orgID: "wrk_test" } } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, metadata: { server: "https://evil.example", orgID: "wrk_test" } } },
      { connection: { id: "conn" }, credential: { ...CREDENTIAL, access: "" } },
    ]
    for (const options of cases) {
      const stub = await stubFetch(200, BODY)
      try {
        const { ctx, handlers } = makeContext(options)
        const plugin = await loadPlugin()
        await plugin.setup(ctx)
        expect(await handlers().credits({}, { signal: SIGNAL })).toEqual({ state: "hidden" })
        expect(stub.calls).toHaveLength(0)
      } finally {
        stub.restore()
      }
    }
  })

  test("returns unauthorized for 401 and 403", async () => {
    for (const status of [401, 403]) {
      const stub = await stubFetch(status, {})
      try {
        const { ctx, handlers } = makeContext({ connection: { id: "conn" }, credential: CREDENTIAL })
        const plugin = await loadPlugin()
        await plugin.setup(ctx)
        expect(await handlers().credits({}, { signal: SIGNAL })).toEqual({ state: "unauthorized" })
      } finally {
        stub.restore()
      }
    }
  })

  test("returns hidden when the response lacks available credits", async () => {
    const stub = await stubFetch(200, {})
    try {
      const { ctx, handlers } = makeContext({ connection: { id: "conn" }, credential: CREDENTIAL })
      const plugin = await loadPlugin()
      await plugin.setup(ctx)
      expect(await handlers().credits({}, { signal: SIGNAL })).toEqual({ state: "hidden" })
    } finally {
      stub.restore()
    }
  })

  test("rejects when the billing fetch fails", async () => {
    const stub = await stubFetch(500, {})
    try {
      const { ctx, handlers } = makeContext({ connection: { id: "conn" }, credential: CREDENTIAL })
      const plugin = await loadPlugin()
      await plugin.setup(ctx)
      await expect(handlers().credits({}, { signal: SIGNAL })).rejects.toThrow("console 500")
    } finally {
      stub.restore()
    }
  })

  test("RPC contract restricts credits output", async () => {
    const { GoLimitsRpc } = await import("../src/rpc")
    const definition = GoLimitsRpc as unknown as {
      methods: {
        credits: {
          input: { additionalProperties: boolean }
          output: {
            properties: {
              state: { enum: string[] }
              available: { type: string }
            }
            required: string[]
            additionalProperties: boolean
          }
        }
      }
    }
    const { input, output } = definition.methods.credits
    expect(input.additionalProperties).toBe(false)
    expect(output.properties.state.enum).toEqual(["ok", "hidden", "unauthorized"])
    expect(output.properties.available.type).toBe("number")
    expect(output.required).toEqual(["state"])
    expect(output.additionalProperties).toBe(false)
  })
})
