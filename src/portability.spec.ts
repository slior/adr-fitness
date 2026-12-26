import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { runCheck } from "./check-cmd.js";

const srcRoot = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(srcRoot, "..");
const fixturesRoot = join(pkgRoot, "fixtures");
const madrRoot = join(fixturesRoot, "madr-heading");

const FAST_GLOB_IMPORT = /["']fast-glob["']/;
const PICOMATCH_TYPES_IMPORT = /from\s+["']@types\/picomatch["']/;
const CHECK_API_FILES = [
  "query.ts",
  "api.ts",
  "check-api.ts",
  "adr-fitness.d.ts",
  "check-run.ts",
  "check-load.ts",
] as const;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });
}

function isCheckFixture(path: string): boolean {
  const posix = path.replaceAll("\\", "/");
  return posix.includes("/checks/") || posix.endsWith("/api-contract-ref/check.ts");
}

describe("portability", () => {
  it("passes check when decisionHeading is Decision Outcome", async () => {
    const cfg = loadConfig(madrRoot);
    expect(cfg.decisionHeading).toBe("Decision Outcome");
    const md = readFileSync(join(madrRoot, "docs/adrs/001-example.md"), "utf8");
    expect(md).toContain("## Decision Outcome\n");
    expect(md).not.toMatch(/^## Decision\s*$/m);
    const { code } = await runCheck(madrRoot);
    expect(code).toBe(0);
  });

  it("does not import createQuery from the plan command path", () => {
    const text = readFileSync(join(srcRoot, "plan-cmd.ts"), "utf8");
    expect(text).not.toMatch(/\bcreateQuery\b/);
  });

  it("does not leak fast-glob into check fixtures or the check API", () => {
    const checkFiles = walk(fixturesRoot).filter(isCheckFixture);
    expect(checkFiles.length).toBeGreaterThan(0);
    for (const file of checkFiles) {
      const text = readFileSync(file, "utf8");
      expect(text).not.toMatch(FAST_GLOB_IMPORT);
    }
    for (const name of CHECK_API_FILES) {
      const text = readFileSync(join(srcRoot, name), "utf8");
      expect(text).not.toMatch(FAST_GLOB_IMPORT);
    }
    expect(readFileSync(join(srcRoot, "query.ts"), "utf8")).toMatch(/from\s+["']picomatch["']/);
  });

  it("lists runtime walk/match deps in package.json and does not import @types/picomatch", () => {
    const pkg = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8")) as {
      readonly dependencies?: Record<string, string>;
      readonly devDependencies?: Record<string, string>;
    };
    for (const dep of ["fast-glob", "ignore", "picomatch", "yaml"] as const) {
      expect(pkg.dependencies).toHaveProperty(dep);
    }
    expect(pkg.devDependencies).toHaveProperty("@types/picomatch");
    for (const file of walk(srcRoot)) {
      const text = readFileSync(file, "utf8");
      expect(text).not.toMatch(PICOMATCH_TYPES_IMPORT);
    }
  });
});
