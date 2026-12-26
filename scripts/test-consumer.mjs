import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const typescriptVersion = process.argv[2] ?? "5.9.3";
const allowed = new Set(["5.0.2", "5.9.3", "6.0.3"]);
if (!allowed.has(typescriptVersion)) {
  console.error(`unsupported TypeScript version ${typescriptVersion}`);
  process.exit(2);
}

function run(command, args, cwd, extraEnv = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
  });
  return result;
}

function expectStatus(result, expected, label) {
  if (result.status !== expected) {
    console.error(`${label} exited ${String(result.status)}, expected ${expected}`);
    console.error(result.stdout);
    console.error(result.stderr);
    process.exit(1);
  }
}

const work = mkdtempSync(join(tmpdir(), "adr-fitness-consumer-"));
try {
  const packed = run("npm", ["pack", "--pack-destination", work], packageRoot);
  expectStatus(packed, 0, "npm pack");
  const tarball = packed.stdout.trim().split("\n").at(-1);
  if (tarball === undefined) {
    console.error("npm pack printed no tarball name");
    process.exit(1);
  }

  writeFileSync(
    join(work, "package.json"),
    `${JSON.stringify({ name: "adr-fitness-consumer", private: true, type: "module" }, null, 2)}\n`,
  );
  expectStatus(
    run("npm", ["install", join(work, tarball), `typescript@${typescriptVersion}`, "@types/node@22.17.0"], work),
    0,
    "npm install",
  );

  const bin = join(work, "node_modules", ".bin", "adr-fitness");
  const tsc = join(work, "node_modules", ".bin", "tsc");

  mkdirSync(join(work, "check"));
  writeFileSync(
    join(work, "check", "check.ts"),
    'import type { Query, Violation } from "adr-fitness";\nexport function noFs(query: Query): readonly Violation[] {\n  query.modules("src/**");\n  return [];\n}\n',
  );
  writeFileSync(
    join(work, "check", "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          noUncheckedIndexedAccess: true,
          exactOptionalPropertyTypes: true,
          isolatedModules: true,
          esModuleInterop: true,
          skipLibCheck: true,
          forceConsistentCasingInFileNames: true,
          noEmit: true,
          types: ["node"],
        },
        files: ["check.ts"],
      },
      null,
      2,
    )}\n`,
  );
  expectStatus(run(tsc, ["--noEmit", "-p", "tsconfig.json"], join(work, "check")), 0, "consumer typecheck");

  const help = run(bin, ["--help"], work);
  expectStatus(help, 0, "--help");
  if (!help.stderr.includes("Usage: adr-fitness <check|rehash|plan> [args]")) {
    console.error(help.stderr);
    process.exit(1);
  }

  expectStatus(run(bin, ["nope"], work), 2, "unknown command");
  expectStatus(run(bin, ["check", join(work, "missing-root")], work), 2, "invalid input");

  const okManual = join(packageRoot, "fixtures", "ok-manual");
  expectStatus(run(bin, ["check", okManual], work), 0, "check ok-manual");

  const planNone = join(packageRoot, "fixtures", "plan-none");
  expectStatus(run(bin, ["plan", join(planNone, "plan.md"), planNone], work), 0, "plan plan-none");

  const rehashRoot = join(work, "rehash-ok-manual");
  cpSync(okManual, rehashRoot, { recursive: true });
  expectStatus(run(bin, ["rehash", rehashRoot], work), 0, "rehash temp copy");
  const sidecar = readFileSync(join(rehashRoot, "docs/adrs/001-example.fitness.yaml"), "utf8");
  if (!sidecar.includes("decisionHash:")) {
    console.error("rehash did not leave a decisionHash");
    process.exit(1);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
