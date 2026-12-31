export function singleFlight(task: () => Promise<void>): () => Promise<void> {
  let running = false
  return async () => {
    if (running) return
    running = true
    try {
      await task()
    } finally {
      running = false
    }
  }
}
