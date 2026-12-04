/** @jest-environment node */
import fs from "fs";
import path from "path";
import { getOpenApiSpec } from "../openapi";

function collectApiRoutePaths(dir: string, root: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectApiRoutePaths(full, root));
    } else if (entry.name === "route.ts") {
      const rel = path.relative(root, dir).split(path.sep).join("/");
      const openApiPath =
        "/api/" +
        rel.replace(/\[([^\]]+)\]/g, "{$1}");
      results.push(openApiPath);
    }
  }
  return results.sort();
}

describe("OpenAPI 3.0.3 specification", () => {
  it("produces a valid OpenAPI 3.0.3 document with security schemes and schemas", () => {
    const spec = getOpenApiSpec("https://mail.baobabstack.co.zw") as {
      openapi: string;
      info: { title: string; version: string };
      servers: Array<{ url: string }>;
      components: { securitySchemes: Record<string, unknown>; schemas: Record<string, unknown> };
      paths: Record<string, Record<string, unknown>>;
    };

    expect(spec.openapi).toBe("3.0.3");
    expect(spec.info.title).toContain("Baobab Mail");
    expect(spec.servers[0].url).toBe("https://mail.baobabstack.co.zw");
    expect(spec.components.securitySchemes.BearerAuth).toBeDefined();
    expect(spec.components.schemas.SendEmailRequest).toBeDefined();
    expect(spec.components.schemas.Inbox).toBeDefined();
    expect(spec.components.schemas.DomainSearchResult).toBeDefined();
  });

  it("documents every API route.ts file under src/app/api (no undocumented routes)", () => {
    const apiRoot = path.join(process.cwd(), "src", "app", "api");
    const routePaths = collectApiRoutePaths(apiRoot, apiRoot);
    const spec = getOpenApiSpec() as { paths: Record<string, Record<string, unknown>> };
    const documentedPaths = Object.keys(spec.paths);

    const missing = routePaths.filter((p) => !documentedPaths.includes(p));
    expect(missing).toEqual([]);
    expect(documentedPaths.length).toBeGreaterThanOrEqual(70);
  });
});
