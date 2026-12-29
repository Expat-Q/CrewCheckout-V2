// Minimal AsyncLocalStorage shim for Cloudflare Worker builds (single-network per isolate).
export class AsyncLocalStorage {
  #store
  run(store, fn) {
    const prev = this.#store
    this.#store = store
    try {
      const result = fn()
      if (result && typeof result.finally === 'function') {
        return result.finally(() => {
          this.#store = prev
        })
      }
      this.#store = prev
      return result
    } catch (err) {
      this.#store = prev
      throw err
    }
  }
  getStore() {
    return this.#store
  }
}
