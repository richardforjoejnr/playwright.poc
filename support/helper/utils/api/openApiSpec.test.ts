import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { OpenAPIV3 } from 'openapi-types';
import { describe, expect, it } from 'vitest';

import { loadOpenApiSpec, OpenApiSpec } from './openApiSpec';

const location: OpenAPIV3.SchemaObject = {
  type: 'object',
  nullable: true,
  additionalProperties: false,
  required: ['id', 'tags'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    tags: { type: 'object', nullable: true, additionalProperties: { type: 'string' } },
  },
};

const spec = new OpenApiSpec({
  openapi: '3.0.0',
  info: { title: 'Test', version: '1' },
  paths: {
    '/things': {
      get: {
        parameters: [
          {
            in: 'query',
            name: 'kind',
            style: 'form',
            explode: false,
            schema: { type: 'array', minItems: 1, items: { type: 'string', enum: ['a', 'b'] } },
          },
          { in: 'query', name: 'limit', schema: { type: 'integer', minimum: 1, maximum: 10 } },
          { in: 'query', name: 'since', schema: { type: 'string', format: 'date-time' } },
          { in: 'query', name: 'group', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: {
            description: 'Things',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['kind', 'location'],
                  properties: {
                    kind: { type: 'string', enum: ['a', 'b'] },
                    count: { type: 'integer', nullable: true },
                    location: { allOf: [location], nullable: true },
                  },
                },
              },
            },
          },
          204: { description: 'Nothing' },
        },
      },
    },
  },
});

const locationId = 'f7ca3267-b967-452a-b08c-34ccd5a73806';

describe('OpenApiSpec', () => {
  describe('requestProblems', () => {
    it('accepts documented parameters parsed as declared', () => {
      assert.deepEqual(
        spec.requestProblems('get', '/things', { kind: 'a,b', limit: '10', since: '2026-09-01T08:00:00Z', group: 'g' }),
        [],
      );
    });

    it('reports undocumented, missing and invalid parameters', () => {
      assert.deepEqual(
        spec.requestProblems('get', '/things', { kind: 'a,c', limit: 'ten', since: '2026-09-01', x: '1' }),
        [
          'query parameter x is not documented',
          'query parameter kind/1 must be equal to one of the allowed values ["a","b"]',
          'query parameter limit must be integer',
          'query parameter since must match format "date-time"',
          'query parameter group is required',
        ],
      );
    });

    it('checks numeric bounds after parsing', () => {
      assert.deepEqual(spec.requestProblems('get', '/things', { limit: '11', group: 'g' }), [
        'query parameter limit must be <= 10',
      ]);
    });

    it('reports an undocumented operation', () => {
      assert.deepEqual(spec.requestProblems('post', '/things', {}), ['POST /things is not documented']);
    });
  });

  describe('responseProblems', () => {
    it('accepts a body matching the schema, with nullable values', () => {
      assert.deepEqual(spec.responseProblems('get', '/things', 200, { kind: 'a', count: null, location: null }), []);
      assert.deepEqual(
        spec.responseProblems('get', '/things', 200, { kind: 'b', location: { id: locationId, tags: { any: 'x' } } }),
        [],
      );
    });

    it('reports properties the schema does not declare, at any depth', () => {
      assert.deepEqual(
        spec.responseProblems('get', '/things', 200, {
          kind: 'a',
          extra: 1,
          location: { id: locationId, tags: null, name: 'n' },
        }),
        [
          "body must NOT have additional properties 'extra'",
          "body/location must NOT have additional properties 'name'",
        ],
      );
    });

    it('reports missing, mistyped and out-of-enum values', () => {
      assert.deepEqual(spec.responseProblems('get', '/things', 200, { kind: 'c', count: '1' }), [
        "body must have required property 'location'",
        'body/kind must be equal to one of the allowed values ["a","b"]',
        'body/count must be integer,null',
      ]);
    });

    it('reports an undocumented status, and a body where none is documented', () => {
      assert.deepEqual(spec.responseProblems('get', '/things', 404, {}), ['status 404 is not documented']);
      assert.deepEqual(spec.responseProblems('get', '/things', 204, {}), ['status 204 documents no JSON body']);
      assert.deepEqual(spec.responseProblems('get', '/things', 204, undefined), []);
    });
  });
});

describe('loadOpenApiSpec', () => {
  it('tries again after a failed load, and keeps a successful one', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'openapi-spec-'));
    const source = path.join(dir, 'spec.json');
    try {
      await assert.rejects(loadOpenApiSpec(source));

      writeFileSync(source, JSON.stringify({ openapi: '3.0.0', info: { title: 'Test', version: '1' }, paths: {} }));
      const loaded = loadOpenApiSpec(source);
      assert.ok((await loaded) instanceof OpenApiSpec);
      assert.equal(loadOpenApiSpec(source), loaded);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the sample spec in __fixtures__', () => {
  const sample = path.join(__dirname, '__fixtures__', 'items.openapi.json');

  it('resolves $refs and accepts a valid item', async () => {
    const items = await loadOpenApiSpec(sample);
    assert.deepEqual(
      items.responseProblems('get', '/items/{id}', 200, { id: '1', name: 'Backpack', price: 29.99 }),
      [],
    );
  });

  it('reports every way an item departs from the contract', async () => {
    const items = await loadOpenApiSpec(sample);
    assert.deepEqual(items.responseProblems('get', '/items/{id}', 200, { id: 1, name: '', price: -1, colour: 'red' }), [
      "body must NOT have additional properties 'colour'",
      'body/id must be string',
      'body/name must NOT have fewer than 1 characters',
      'body/price must be >= 0',
    ]);
  });
});

describe('query parsing and parameter sources', () => {
  const flags = new OpenApiSpec({
    openapi: '3.0.0',
    info: { title: 'Flags', version: '1' },
    paths: {
      '/flags': {
        parameters: [{ in: 'query', name: 'page', schema: { type: 'number' } }],
        get: {
          parameters: [
            { in: 'query', name: 'on', schema: { type: 'boolean' } },
            { in: 'query', name: 'ids', schema: { type: 'array', items: { type: 'integer' } } },
            { in: 'header', name: 'x-trace', schema: { type: 'string' } },
          ],
          responses: {
            default: { description: 'Anything', content: { 'application/json': { schema: { type: 'object' } } } },
          },
        },
      },
    },
  });

  it('parses booleans and numbers, including path-level parameters', () => {
    expect(flags.requestProblems('get', '/flags', { on: 'true', page: '1.5', ids: '3' })).toEqual([]);
    expect(flags.requestProblems('get', '/flags', { on: 'false', page: '-2' })).toEqual([]);
  });

  it('leaves values that do not parse as strings, so they fail as the wrong type', () => {
    expect(flags.requestProblems('get', '/flags', { on: 'yes', page: '1.', ids: '3,4' })).toEqual([
      'query parameter page must be number',
      'query parameter on must be boolean',
      'query parameter ids/0 must be integer',
    ]);
  });

  it('only counts query parameters, and falls back to the default response', () => {
    expect(flags.requestProblems('get', '/flags', { 'x-trace': '1' })).toEqual([
      'query parameter x-trace is not documented',
    ]);
    expect(flags.responseProblems('get', '/flags', 418, {})).toEqual([]);
    expect(flags.responseProblems('get', '/flags', 500, [])).toEqual(['body must be object']);
    expect(flags.responseProblems('delete', '/flags', 200, {})).toEqual(['DELETE /flags is not documented']);
    expect(flags.responseProblems('get', '/nope', 200, {})).toEqual(['GET /nope is not documented']);
  });
});
