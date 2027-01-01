import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import type { INestApplication } from "@nestjs/common";
import { z } from "zod";
import { routes } from "./routes";
import { responseSchemas, apiFailure } from "../../packages/contracts/api";
const responses: Record<string, z.ZodType> = responseSchemas;
const json = (schema: unknown) => ({ "application/json": { schema } });
export function docs(app: INestApplication) {
  const doc = new DocumentBuilder()
    .setTitle("ROOMMATE")
    .setVersion("1")
    .addCookieAuth("rm")
    .build();
  const paths: import("@nestjs/swagger").OpenAPIObject["paths"] = {};
  const errors = Object.fromEntries(
    [400, 401, 403, 404, 409, 413, 422, 429, 500, 503].map((code) => [
      code,
      { description: "Ошибка API", content: json(z.toJSONSchema(apiFailure)) },
    ]),
  );
  const binary = (type: string) => ({
    [type]: { schema: { type: "string", format: "binary" } },
  });
  const formats: Record<string, string> = {
    "GET media": "image/webp",
    "GET calendar": "text/calendar",
    "GET meeting/calendar": "text/calendar",
    "GET admin/analytics": "text/csv",
  };
  for (const [key, r] of routes) {
    const [method, p] = key.split(" ");
    const schema = z.toJSONSchema(r.schema, {
      io: "input",
      unrepresentable: "any",
    });
    const operation = {
      tags: [p.split("/")[0]],
      summary: key + " · " + r.access,
      security: r.access === "public" ? [] : [{ cookie: [] }],
      responses: {
        200: {
          description: "OK",
          ...(key === "GET messages/stream"
            ? {
                content: {
                  "text/event-stream": {
                    schema: { type: "string", example: "data: sync" },
                  },
                },
              }
            : {}),
          ...(responses[key] || formats[key]
            ? {
                content: {
                  ...(responses[key]
                    ? json(z.toJSONSchema(responses[key]))
                    : {}),
                  ...(formats[key] ? binary(formats[key]) : {}),
                },
              }
            : {}),
        },
        ...errors,
      },
      ...(method === "POST"
        ? {
            requestBody: { required: true, content: json(schema) },
            parameters: [
              {
                in: "header",
                name: "X-Roommate",
                required: true,
                schema: { type: "string", enum: ["1"] },
              },
            ],
          }
        : {
            parameters: Object.entries(schema.properties ?? {}).map(
              ([name, value]) => ({
                name,
                in: "query",
                required: schema.required?.includes(name) ?? false,
                schema: value,
              }),
            ),
          }),
    };
    const path = "/api/v1/" + p;
    paths[path] = { ...paths[path], [method.toLowerCase()]: operation };
  }
  SwaggerModule.setup("api/docs", app, { ...doc, paths });
}
