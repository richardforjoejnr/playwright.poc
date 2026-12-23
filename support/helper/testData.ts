type Cleanup = () => Promise<unknown> | unknown;

/**
 * Records every piece of data a test creates and removes it after the test, newest first, whether the test passed or
 * not. Plug in your own API calls: `create` runs a factory and registers its cleanup; `track` registers something
 * the test created another way (e.g. through the UI).
 *
 * @example
 * test('edit an order', async ({ testData, request }) => {
 *   const order = await testData.create(
 *     () => request.post('/api/orders', { data: { name: generateUniqueName('Order') } }).then(r => r.json()),
 *     created => request.delete(`/api/orders/${created.id}`),
 *   );
 * });
 */
export class TestDataManager {
  private readonly cleanups: { label: string; run: Cleanup }[] = [];

  /** Creates an item with `factory` and registers `remove` to delete it after the test. */
  async create<T>(factory: () => Promise<T> | T, remove: (item: T) => Promise<unknown> | unknown, label = 'item') {
    const item = await factory();
    this.track(() => remove(item), label);
    return item;
  }

  /** Registers a cleanup for data created outside `create`. */
  track(cleanup: Cleanup, label = 'item'): void {
    this.cleanups.push({ label, run: cleanup });
  }

  get pending(): number {
    return this.cleanups.length;
  }

  /**
   * Runs every cleanup, newest first so dependants go before what they depend on. One failing cleanup doesn't stop
   * the rest; failures are returned, not thrown, so they never hide the test's own result.
   */
  async cleanup(): Promise<string[]> {
    const failures: string[] = [];
    while (this.cleanups.length) {
      const { label, run } = this.cleanups.pop() as { label: string; run: Cleanup };
      try {
        await run();
      } catch (error) {
        failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return failures;
  }
}
