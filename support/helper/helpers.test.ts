import { describe, expect, it } from 'vitest';

import { generateUniqueName } from './generateUniqueName';
import { TestDataManager } from './testData';
import {
  generateEmail,
  generatePin,
  generatePostalCode,
  generateUniqueId,
  isWeakPin,
} from './utils/helpers/dataGenerators';

describe('generators', () => {
  it('makes unique names with the prefix', () => {
    const names = new Set(Array.from({ length: 50 }, () => generateUniqueName('Order')));
    expect(names.size).toBe(50);
    for (const name of names) expect(name).toMatch(/^Order [0-9a-f]{6}$/);
    expect(generateUniqueName('X', 10)).toMatch(/^X [0-9a-f]{10}$/);
  });

  it('makes unique ids and plus-addressed emails on a safe domain', () => {
    expect(generateUniqueId()).toMatch(/^\d{13}-[0-9a-f]{6}$/);
    expect(generateEmail()).toMatch(/^test\+\d{13}-[0-9a-f]{6}@example\.com$/);
    expect(generateEmail('Reset Flow!', 'mail.test')).toMatch(/^reset-flow-\+.+@mail\.test$/);
  });

  it('recognises weak PINs', () => {
    for (const pin of ['111111', '123456', '654321', '0123']) expect(isWeakPin(pin), pin).toBe(true);
    for (const pin of ['492817', '123457', '112233', '135791']) expect(isWeakPin(pin), pin).toBe(false);
  });

  it('never generates a weak PIN', () => {
    for (let i = 0; i < 200; i++) {
      const pin = generatePin();
      expect(pin).toMatch(/^\d{6}$/);
      expect(isWeakPin(pin)).toBe(false);
    }
    expect(generatePin(4)).toMatch(/^\d{4}$/);
    expect(generatePostalCode()).toMatch(/^\d{5}$/);
  });
});

describe('TestDataManager', () => {
  it('creates items and removes them newest first', async () => {
    const removed: string[] = [];
    const data = new TestDataManager();
    const a = await data.create(
      () => 'a',
      item => removed.push(item),
    );
    await data.create(
      async () => 'b',
      async item => removed.push(item),
    );
    data.track(() => removed.push('ui-made'));
    expect(a).toBe('a');
    expect(data.pending).toBe(3);

    expect(await data.cleanup()).toEqual([]);
    expect(removed).toEqual(['ui-made', 'b', 'a']);
    expect(data.pending).toBe(0);
    expect(await data.cleanup()).toEqual([]);
  });

  it('keeps cleaning up after a failure and reports each one', async () => {
    const removed: string[] = [];
    const data = new TestDataManager();
    data.track(() => removed.push('first'), 'first');
    data.track(() => {
      throw new Error('gone already');
    }, 'order');
    data.track(() => Promise.reject('timeout'), 'user');
    expect(await data.cleanup()).toEqual(['user: timeout', 'order: gone already']);
    expect(removed).toEqual(['first']);
  });

  it('registers nothing when the factory throws', async () => {
    const data = new TestDataManager();
    await expect(
      data.create(
        () => Promise.reject(new Error('400')),
        () => undefined,
      ),
    ).rejects.toThrow('400');
    expect(data.pending).toBe(0);
  });
});
