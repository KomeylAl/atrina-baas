type OpenApiEndpoint = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  title: string;
  description: string;
  auth: "publishable" | "user" | "server" | "none";
  pathParams?: Array<{ name: string; description: string }>;
  queryParams?: Array<{ name: string; type: string; description: string }>;
  bodySchema?: string;
  responseSchema?: string;
};

export function buildOpenApiDocument(input: {
  baseUrl: string;
  title: string;
  endpoints: OpenApiEndpoint[];
}) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const endpoint of input.endpoints) {
    const path = endpoint.path.replace(/\{([^}]+)\}/g, "{$1}");
    const method = endpoint.method.toLowerCase();
    const parameters = [
      ...(endpoint.pathParams ?? []).map((param) => ({
        name: param.name,
        in: "path",
        required: true,
        description: param.description,
        schema: { type: "string" },
      })),
      ...(endpoint.queryParams ?? []).map((param) => ({
        name: param.name,
        in: "query",
        required: false,
        description: param.description,
        schema: { type: param.type === "number" ? "number" : "string" },
      })),
    ];
    const operation: Record<string, unknown> = {
      summary: endpoint.title,
      description: endpoint.description,
      parameters,
      responses: {
        "200": {
          description: endpoint.responseSchema ?? "پاسخ موفق",
        },
      },
    };
    if (endpoint.auth === "publishable" || endpoint.auth === "server") {
      operation.security = [{ apiKey: [] }];
    } else if (endpoint.auth === "user") {
      operation.security = [{ apiKey: [], userToken: [] }];
    }
    if (endpoint.bodySchema) {
      operation.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema: { type: "object", description: endpoint.bodySchema },
          },
        },
      };
    }
    paths[path] = { ...(paths[path] ?? {}), [method]: operation };
  }

  return {
    openapi: "3.0.3",
    info: {
      title: `${input.title} — Atrina API`,
      version: "1.0.0",
    },
    servers: [{ url: input.baseUrl }],
    components: {
      securitySchemes: {
        apiKey: { type: "apiKey", in: "header", name: "x-atrina-key" },
        userToken: { type: "http", scheme: "bearer" },
      },
    },
    paths,
  };
}
