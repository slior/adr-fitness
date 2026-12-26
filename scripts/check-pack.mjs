import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const packed = spawnSync("npm", ["pack", "--dry-run", "--json"], {
  encoding: "utf8",
});
if (packed.status !== 0) {
  process.stderr.write(packed.stderr);
  process.exit(packed.status ?? 1);
}

const report = JSON.parse(packed.stdout);
const files = report[0].files.map((entry) => entry.path);
const required = [
  "dist/bin.js",
  "dist/api.js",
  "dist/api.d.ts",
  "dist/api-contract.json",
  "dist/llm-prompt.md",
  "README.md",
  "LICENSE",
];
const missing = required.filter((path) => !files.includes(path));
const forbidden = files.filter(
  (path) =>
    path.startsWith("src/") ||
    path.startsWith("fixtures/") ||
    path.endsWith(".spec.ts") ||
    path.endsWith(".tsbuildinfo") ||
    path === "src/adr-fitness.d.ts",
);
const maps = files.filter((path) => path.endsWith(".js.map"));
if (missing.length > 0 || forbidden.length > 0 || maps.length === 0) {
  console.error(JSON.stringify({ missing, forbidden, maps }, null, 2));
  process.exit(1);
}

const mapFile = maps.find((path) => path === "dist/bin.js.map") ?? maps[0];
const work = mkdtempSync(join(tmpdir(), "adr-fitness-pack-"));
try {
  const realPack = spawnSync("npm", ["pack", "--pack-destination", work, "--json"], {
    encoding: "utf8",
  });
  if (realPack.status !== 0) {
    process.stderr.write(realPack.stderr);
    process.exit(realPack.status ?? 1);
  }
  const tarball = JSON.parse(realPack.stdout)[0].filename;
  const extracted = spawnSync("tar", ["-xOf", join(work, tarball), `package/${mapFile}`], {
    encoding: "utf8",
  });
  if (extracted.status !== 0) {
    process.stderr.write(extracted.stderr || `packed tarball omitted ${mapFile}\n`);
    process.exit(1);
  }
  const map = JSON.parse(extracted.stdout);
  if (
    !Array.isArray(map.sourcesContent) ||
    !map.sourcesContent.some((source) => typeof source === "string" && source.includes("main"))
  ) {
    console.error(`packed ${mapFile} is missing inlined sourcesContent`);
    process.exit(1);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
