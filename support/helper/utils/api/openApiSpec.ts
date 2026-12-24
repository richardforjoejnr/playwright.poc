import SwaggerParser from '@apidevtools/swagger-parser';
import { fromSchema } from '@openapi-contrib/openapi-schema-to-json-schema';
import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import type { OpenAPIV3 } from 'openapi-types';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/**
 * An OpenAPI 3.0 document with every `$ref` resolved, which lists where a request or response departs from it.
 * Each problem is a sentence naming the parameter or JSON path, so a failed assertion reads on its own.
 */
export class OpenApiSpec {
  private readonly ajv = addFormats(new Ajv({ allErrors: true, strict: false }));
  private readonly validators = new WeakMap<object, ValidateFunction>();

  constructor(private readonly document: OpenAPIV3.Document) {}

  /** Query values are strings; each is parsed the way its parameter is declared before it is validated. */
  requestProblems(method: Method, path: string, query: Record<string, string>): string[] {
    const operation = this.operation(method, path);
    if (!operation) return [`${method.toUpperCase()} ${path} is not documented`];

    const parameters = this.queryParameters(path, operation);
    const problems = Object.keys(query)
      .filter(name => !parameters.has(name))
      .map(name => `query parameter ${name} is not documented`);
    for (const [name, parameter] of parameters) {
      if (!(name in query)) {
        if (parameter.required) problems.push(`query parameter ${name} is required`);
        continue;
      }
      const schema = parameter.schema as OpenAPIV3.SchemaObject;
      problems.push(
        ...this.validate(schema, parseQueryValue(query[name] ?? '', parameter, schema), `query parameter ${name}`),
      );
    }
    return problems;
  }

  responseProblems(method: Method, path: string, status: number, body: unknown): string[] {
    const operation = this.operation(method, path);
    if (!operation) return [`${method.toUpperCase()} ${path} is not documented`];

    const response = (operation.responses[status] ?? operation.responses.default) as
      | OpenAPIV3.ResponseObject
      | undefined;
    if (!response) return [`status ${status} is not documented`];
    const schema = response.content?.['application/json']?.schema as OpenAPIV3.SchemaObject | undefined;
    if (!schema) return body === undefined ? [] : [`status ${status} documents no JSON body`];
    return this.validate(schema, body, 'body');
  }

  private operation(method: Method, path: string): OpenAPIV3.OperationObject | undefined {
    return this.document.paths[path]?.[method];
  }

  private queryParameters(path: string, operation: OpenAPIV3.OperationObject) {
    const pathItem = this.document.paths[path] as OpenAPIV3.PathItemObject;
    const parameters = [...(pathItem.parameters ?? []), ...(operation.parameters ?? [])] as OpenAPIV3.ParameterObject[];
    return new Map(
      parameters.filter(parameter => parameter.in === 'query').map(parameter => [parameter.name, parameter]),
    );
  }

  private validate(schema: OpenAPIV3.SchemaObject, value: unknown, subject: string): string[] {
    let validator = this.validators.get(schema);
    if (!validator) {
      // The converter targets draft-04, which Ajv 8 doesn't load; the keywords it emits are the same in draft-07.
      const { $schema: _draft, ...jsonSchema } = fromSchema(schema, { cloneSchema: true });
      validator = this.ajv.compile(jsonSchema);
      this.validators.set(schema, validator);
    }
    return validator(value) ? [] : (validator.errors ?? []).map(error => `${subject}${describe(error)}`);
  }
}

function parseQueryValue(value: string, parameter: OpenAPIV3.ParameterObject, schema: OpenAPIV3.SchemaObject): unknown {
  if (schema.type === 'array') {
    const items = schema.items as OpenAPIV3.SchemaObject;
    // Comma-separated with `style: form` and `explode: false`; otherwise each value is its own parameter.
    const values = parameter.explode === false ? value.split(',') : [value];
    return values.map(item => parseScalar(item, items));
  }
  return parseScalar(value, schema);
}

/** A value that doesn't parse is left as a string, so validation reports it as the wrong type. */
function parseScalar(value: string, schema: OpenAPIV3.SchemaObject): unknown {
  if ((schema.type === 'integer' || schema.type === 'number') && /^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if (schema.type === 'boolean' && (value === 'true' || value === 'false')) return value === 'true';
  return value;
}

function describe(error: ErrorObject): string {
  const extra = error.keyword === 'additionalProperties' ? ` '${error.params.additionalProperty}'` : '';
  const allowed = error.keyword === 'enum' ? ` ${JSON.stringify(error.params.allowedValues)}` : '';
  return `${error.instancePath} ${error.message}${extra}${allowed}`;
}

const specs = new Map<string, Promise<OpenApiSpec>>();

/**
 * Loads and dereferences a spec once per worker. `source` is a URL or path; relative `$ref`s resolve against it.
 * A failed load is not kept, so the next test tries again.
 */
export function loadOpenApiSpec(source: string): Promise<OpenApiSpec> {
  let spec = specs.get(source);
  if (!spec) {
    // The parser refuses localhost and private addresses by default, which is where the stack under test runs.
    spec = SwaggerParser.dereference(source, { resolve: { http: { safeUrlResolver: false } } }).then(
      document => new OpenApiSpec(document as OpenAPIV3.Document),
      error => {
        specs.delete(source);
        throw error;
      },
    );
    specs.set(source, spec);
  }
  return spec;
}
