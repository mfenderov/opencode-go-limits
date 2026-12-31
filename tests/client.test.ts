import { describe, expect, test } from "bun:test"
import { fetchCredits, type Fetch } from "../src/client"

const SERVER = "https://opencode.ai/console"
const TOKEN = "st-test"
const ORG = "wrk_test"
const BODY = {
  billingMode: "prepaid",
  mode: "pay-as-you-go",
  balanceMicroCents: "1000000000",
  creditLimitMicroCents: null,
  availableMicroCents: "1000000000",
  canPurchaseCredits: true,
  canEnableAutoRecharge: true,
}

function responder(
  status: number,
  body: unknown,
): { fetch: Fetch; seen: Array<{ url: string; init?: RequestInit }> } {
  const seen: Array<{ url: string; init?: RequestInit }> = []
  const fetch: Fetch = async (url, init) => {
    seen.push({ url, init })
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  }
  return { fetch, seen }
}

describe("fetchCredits", () => {
  test("requests billing status with auth and org headers and parses credits", async () => {
    const { fetch, seen } = responder(200, BODY)
    const outcome = await fetchCredits(SERVER, TOKEN, ORG, { fetch })

    expect(seen[0]?.url).toBe(`${SERVER}/api/billing/status`)
    const headers = seen[0]?.init?.headers as Record<string, string>
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`)
    expect(headers["x-opencode-org-id"]).toBe(ORG)
    expect(headers.Accept).toBe("application/json")
    expect(seen[0]?.init?.redirect).toBe("error")
    expect(outcome).toEqual({ state: "ok", credits: { available: 10 } })
  })

  test("does not double a trailing slash in the server URL", async () => {
    const { fetch, seen } = responder(200, BODY)
    await fetchCredits(`${SERVER}/`, TOKEN, ORG, { fetch })
    expect(seen[0]?.url).toBe(`${SERVER}/api/billing/status`)
  })

  test("reports unauthorized for 401 and 403", async () => {
    for (const status of [401, 403]) {
      const { fetch } = responder(status, { error: { message: "nope" } })
      expect(await fetchCredits(SERVER, TOKEN, ORG, { fetch })).toEqual({ state: "unauthorized" })
    }
  })

  test("returns undefined credits when the body lacks a valid balance", async () => {
    const { fetch } = responder(200, {})
    expect(await fetchCredits(SERVER, TOKEN, ORG, { fetch })).toEqual({ state: "ok", credits: undefined })
  })

  test("rejects on other statuses and on a non-JSON body", async () => {
    for (const status of [404, 429, 500]) {
      const { fetch } = responder(status, {})
      await expect(fetchCredits(SERVER, TOKEN, ORG, { fetch })).rejects.toThrow(`console ${status}`)
    }

    const bad: Fetch = async () => new Response("not json", { status: 200 })
    await expect(fetchCredits(SERVER, TOKEN, ORG, { fetch: bad })).rejects.toThrow()
  })

  test("aborts the request when the caller signal aborts", async () => {
    const controller = new AbortController()
    const { fetch, seen } = responder(200, BODY)
    await fetchCredits(SERVER, TOKEN, ORG, { fetch, signal: controller.signal })
    const signal = seen[0]?.init?.signal
    expect(signal?.aborted).toBe(false)
    controller.abort()
    expect(signal?.aborted).toBe(true)
  })

  test("aborts a hung request after the timeout", async () => {
    let signal: AbortSignal | null | undefined
    const fetch: Fetch = (_url, init) => {
      signal = init?.signal
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
      })
    }
    await expect(fetchCredits(SERVER, TOKEN, ORG, { fetch, timeoutMs: 10 })).rejects.toThrow("aborted")
    expect(signal?.aborted).toBe(true)
  })

  test("keeps the timeout armed when a caller signal is present", async () => {
    const controller = new AbortController()
    const fetch: Fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
      })
    await expect(
      fetchCredits(SERVER, TOKEN, ORG, { fetch, signal: controller.signal, timeoutMs: 10 }),
    ).rejects.toThrow("aborted")
  })
})
