/* eslint-disable @typescript-eslint/no-explicit-any */

import { zodToJsonSchema as zodToJsonSchemaV3 } from "@finom/zod-to-json-schema";
import * as z from "zod";
import * as z3 from "zod/v3";
import * as z4 from "zod/v4/core";

export type ZodSchema<T = any> = z3.ZodType<T> | z4.$ZodType<T>;

export type ZodInfer<T extends ZodSchema> =
  T extends z3.ZodType<any>
    ? z3.infer<T>
    : T extends z4.$ZodType<any>
      ? z4.infer<T>
      : never;

// support parsing both Zod 3 schemas and Zod 4 schemas
export function parseSchema<T>(schema: ZodSchema<T>, data: unknown): T {
  if ("_zod" in schema) {
    // Zod 4 schema
    return z4.parse(schema as z4.$ZodType<T>, data);
  } else {
    // Zod 3 schema
    return (schema as z3.ZodType<T>).parse(data);
  }
}

// safe parse schema
export function safeParseSchema<T>(schema: ZodSchema<T>, data: unknown) {
  if ("_zod" in schema) {
    // Zod 4 schema
    return z4.safeParse(schema as z4.$ZodType<T>, data);
  } else {
    // Zod 3 schema
    return (schema as z3.ZodType<T>).safeParse(data);
  }
}

export function isZodSchema(obj: unknown): obj is ZodSchema {
  return (
    obj !== null &&
    typeof obj === "object" &&
    "parse" in obj &&
    typeof (obj as { parse: unknown }).parse === "function" &&
    "safeParse" in obj &&
    typeof (obj as { safeParse: unknown }).safeParse === "function"
  );
}

// zod 3 schema does not have _zod property
export function isZodV3Schema(obj: unknown): obj is z3.ZodTypeAny {
  return isZodSchema(obj) && !("_zod" in obj);
}

// zod 4 schema has _zod property
export function isZodV4Schema(obj: unknown): obj is z4.$ZodType {
  return isZodSchema(obj) && "_zod" in obj;
}

export function zodToJsonSchema(obj: ZodSchema) {
  if (isZodV4Schema(obj)) {
    // if schema is created from zod v4, use native toJSONSchema
    return z4.toJSONSchema(obj);
  }

  // otherwise, use zod-to-json-schema
  return zodToJsonSchemaV3(obj as any); // FIXME: use any to avoid type instantiation excessively
}

const NON_SCHEMA_KEYS = new Set([
  "const",
  "default",
  "enum",
  "examples",
  "required",
]);

function makeNullable(schema: Record<string, any>): Record<string, any> {
  const { type, enum: enumValues, anyOf, oneOf } = schema;
  if (typeof type === "string") {
    if (type === "null") {
      return schema;
    }
    return {
      ...schema,
      type: [type, "null"],
      ...(Array.isArray(enumValues) && !enumValues.includes(null)
        ? { enum: [...enumValues, null] }
        : {}),
    };
  }
  if (Array.isArray(type)) {
    return type.includes("null")
      ? schema
      : { ...schema, type: [...type, "null"] };
  }
  for (const key of ["anyOf", "oneOf"] as const) {
    const variants = key === "anyOf" ? anyOf : oneOf;
    if (Array.isArray(variants)) {
      const hasNull = variants.some(
        (variant) =>
          variant !== null &&
          typeof variant === "object" &&
          (variant as Record<string, any>).type === "null",
      );
      return hasNull
        ? schema
        : { ...schema, [key]: [...variants, { type: "null" }] };
    }
  }
  const { description, ...rest } = schema;
  return {
    ...(description !== undefined ? { description } : {}),
    anyOf: [rest, { type: "null" }],
  };
}

/**
 * Transforms a JSON schema into the strict subset required by providers
 * such as OpenAI and Groq for structured outputs (`strict: true`):
 * every object property must be listed in `required` and
 * `additionalProperties` must be `false`. Properties that were optional
 * become nullable so the model can still omit a value by returning `null`.
 */
export function makeJsonSchemaStrict<T>(schema: T): T {
  if (Array.isArray(schema)) {
    return schema.map((item) => makeJsonSchemaStrict(item)) as T;
  }
  if (schema === null || typeof schema !== "object") {
    return schema;
  }

  const node = schema as Record<string, any>;
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(node)) {
    result[key] = NON_SCHEMA_KEYS.has(key)
      ? value
      : makeJsonSchemaStrict(value);
  }

  const properties = result.properties;
  if (
    properties !== null &&
    typeof properties === "object" &&
    !Array.isArray(properties)
  ) {
    const originallyRequired = new Set<string>(
      Array.isArray(node.required) ? node.required : [],
    );
    for (const key of Object.keys(properties)) {
      if (!originallyRequired.has(key)) {
        properties[key] = makeNullable(properties[key]);
      }
    }
    result.required = Object.keys(properties);
    result.additionalProperties = false;
  }

  return result as T;
}

// re-export zod
export { z, z3, z4 };
