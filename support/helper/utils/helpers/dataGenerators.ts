import { randomInt, randomUUID } from 'node:crypto';

/** A short unique id: milliseconds since the epoch plus random hex, e.g. `1734963512345-9f3a1c`. */
export function generateUniqueId(): string {
  return `${Date.now()}-${randomUUID().slice(0, 6)}`;
}

/**
 * A unique email address. Use the reserved `example.com` domain (or your mail catcher's) so nothing is ever delivered
 * to a real inbox.
 */
export function generateEmail(prefix = 'test', domain = 'example.com'): string {
  const local = prefix.toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  return `${local}+${generateUniqueId()}@${domain}`;
}

/** Whether every digit repeats or the digits run up or down by one (e.g. 111111, 123456, 654321). */
export function isWeakPin(pin: string): boolean {
  const digits = [...pin].map(Number);
  const same = digits.every(d => d === digits[0]);
  const ascending = digits.every((d, i) => i === 0 || d === (digits[i - 1] ?? Number.NaN) + 1);
  const descending = digits.every((d, i) => i === 0 || d === (digits[i - 1] ?? Number.NaN) - 1);
  return same || ascending || descending;
}

/** A random numeric PIN of `length` digits that is not trivially guessable. */
export function generatePin(length = 6): string {
  let pin: string;
  do {
    pin = Array.from({ length }, () => randomInt(10)).join('');
  } while (isWeakPin(pin));
  return pin;
}

/** A random postcode-shaped string for form fields that only check format. */
export function generatePostalCode(): string {
  return String(randomInt(10_000, 99_999));
}
