import { readCredits, type Credits } from "./format"

const CREDITS_TIMEOUT_MS = 10_000

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>

export type BillingOutcome =
  | { readonly state: "ok"; readonly credits: Credits | undefined }
  | { readonly state: "unauthorized" }

function requestSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

export async function fetchCredits(
  server: string,
  access: string,
  orgID: string,
  options?: { readonly fetch?: Fetch; readonly signal?: AbortSignal; readonly timeoutMs?: number },
): Promise<BillingOutcome> {
  const request = options?.fetch ?? fetch
  const response = await request(`${server.replace(/\/+$/, "")}/api/billing/status`, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${access}`,
      "x-opencode-org-id": orgID,
    },
    signal: requestSignal(options?.signal, options?.timeoutMs ?? CREDITS_TIMEOUT_MS),
  })

  if (response.status === 401 || response.status === 403) return { state: "unauthorized" }
  if (!response.ok) throw new Error(`console ${response.status}`)

  const body = (await response.json()) as unknown
  return { state: "ok", credits: readCredits(body) }
}
