import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );

describe("agents never see the truth", () => {
  for (const f of files("src/agents")) {
    it(`${f} does not import the world or read its config`, () => {
      const s = readFileSync(f, "utf8");
      expect(s).not.toMatch(/from ["']\.\.\/world\//);
      expect(s).not.toMatch(/world\.yaml/);
      expect(s).not.toMatch(/from ["']\.\.\/eval\//);
    });
  }
  for (const f of files("src/core")) {
    it(`${f} does not depend on the world, agents or evaluation`, () => {
      const s = readFileSync(f, "utf8");
      expect(s).not.toMatch(/from ["']\.\.\/(world|agents|eval)\//);
    });
  }
});

describe("reports are generated", () => {
  it("README results block is written by the report command", () => {
    const readme = readFileSync("README.md", "utf8");
    expect(readme).toContain("<!-- results:start -->");
    expect(readme).toContain("<!-- results:end -->");
  });
});
