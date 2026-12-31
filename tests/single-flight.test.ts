import { describe, expect, test } from "bun:test"
import { singleFlight } from "../src/single-flight"

describe("singleFlight", () => {
  test("runs one task at a time and ignores overlapping calls", async () => {
    let calls = 0
    const resolvers: Array<() => void> = []
    const run = singleFlight(() => {
      calls++
      return new Promise<void>((resolve) => {
        resolvers.push(resolve)
      })
    })

    const first = run()
    const ignored = run()
    expect(calls).toBe(1)
    resolvers[0]!()
    await Promise.all([first, ignored])
    expect(calls).toBe(1)

    const third = run()
    expect(calls).toBe(2)
    resolvers[1]!()
    await third
  })

  test("allows a new call after a rejection", async () => {
    let calls = 0
    const run = singleFlight(async () => {
      calls++
      if (calls === 1) throw new Error("boom")
    })
    await expect(run()).rejects.toThrow("boom")
    await expect(run()).resolves.toBeUndefined()
    expect(calls).toBe(2)
  })
})
