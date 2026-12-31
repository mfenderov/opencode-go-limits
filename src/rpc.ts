import { Rpc } from "@opencode/plugin/rpc"

export const GoLimitsRpc = Rpc.define({
  id: "go-limits",
  methods: {
    credits: {
      input: { type: "object", additionalProperties: false },
      output: {
        type: "object",
        properties: {
          state: { enum: ["ok", "hidden", "unauthorized"] },
          available: { type: "number" },
        },
        required: ["state"],
        additionalProperties: false,
      },
    },
  },
  events: {},
})
