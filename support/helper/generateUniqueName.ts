import { randomUUID } from 'node:crypto';

/**
 * A name no other test or run will use, so parallel tests never collide on shared data.
 *
 * @example generateUniqueName('Order') // "Order 3f9a1c"
 */
export function generateUniqueName(prefix: string, length = 6): string {
  return `${prefix} ${randomUUID().replaceAll('-', '').slice(0, length)}`;
}
