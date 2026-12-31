import { Plugin } from "@opencode/plugin"
import type { Credential } from "@opencode/plugin"
import { fetchCredits } from "./client"
import { GoLimitsRpc } from "./rpc"

const INTEGRATION_ID = "opencode"
const ALLOWED_SERVER_HOSTS = new Set(["opencode.ai", "console.opencode.ai"])

interface BillingInput {
  readonly token: string
  readonly server: string
  readonly orgID: string
}

function billingInput(credential: Credential.Value | undefined): BillingInput | undefined {
  if (!credential || credential.type === "external") return undefined
  const token = credential.type === "oauth" ? credential.access : credential.key
  if (typeof token !== "string" || token.length === 0) return undefined

  const server = credential.metadata?.server
  const orgID = credential.metadata?.orgID
  if (typeof server !== "string" || typeof orgID !== "string" || orgID.length === 0) return undefined

  let url: URL
  try {
    url = new URL(server)
  } catch {
    return undefined
  }
  if (url.protocol !== "https:" || !ALLOWED_SERVER_HOSTS.has(url.hostname)) return undefined
  return { token, server: url.toString().replace(/\/+$/, ""), orgID }
}

export default Plugin.define({
  id: "go-limits",
  async setup(ctx) {
    await ctx.rpc.register(GoLimitsRpc, {
      credits: async (_input, call) => {
        const connection = await ctx.integration.connection.active(INTEGRATION_ID)
        if (!connection) return { state: "hidden" }

        const credential = await ctx.integration.connection.resolve(connection)
        const input = billingInput(credential)
        if (!input) return { state: "hidden" }

        const outcome = await fetchCredits(input.server, input.token, input.orgID, {
          signal: call.signal,
        })
        if (outcome.state === "unauthorized") return { state: "unauthorized" }
        if (!outcome.credits) return { state: "hidden" }

        return { state: "ok", available: outcome.credits.available }
      },
    })
  },
})
