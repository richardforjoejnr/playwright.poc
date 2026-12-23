import { describe, expect, it } from 'vitest';

import { parseCsv } from './csvExtractor';

describe('parseCsv', () => {
  it('reads the header and rows, ignoring a byte-order mark and blank lines', () => {
    expect(parseCsv('\uFEFFname,price\nBackpack,29.99\n\n"Bike, Light",9.99\n')).toEqual({
      header: ['name', 'price'],
      rows: [
        { name: 'Backpack', price: '29.99' },
        { name: 'Bike, Light', price: '9.99' },
      ],
    });
  });

  it('refuses malformed CSV', () => {
    expect(() => parseCsv('name\n"unterminated')).toThrow(/Invalid CSV/);
  });
});
