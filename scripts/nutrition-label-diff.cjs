#!/usr/bin/env node

const { readFileSync, writeFileSync } = require("node:fs");
const Module = require("node:module");
const { dirname, resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const output = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  const wrapper = vm.runInThisContext(Module.wrap(output), { filename });
  wrapper.call(
    module.exports,
    module.exports,
    Module.createRequire(filename),
    module,
    filename,
    dirname(filename),
  );
};

const { diffNutritionRuns } = require("../src/utils/nutritionLabel/releaseGates.ts");

const [runAPath, runBPath, outputPath] = process.argv.slice(2);
if (!runAPath || !runBPath) {
  throw new Error(
    "Usage: node scripts/nutrition-label-diff.cjs <run_a/report.json> <run_b/report.json> [output.json]",
  );
}

const runA = JSON.parse(readFileSync(resolve(runAPath), "utf8"));
const runB = JSON.parse(readFileSync(resolve(runBPath), "utf8"));
const report = {
  run_a: resolve(runAPath),
  run_b: resolve(runBPath),
  diff: diffNutritionRuns(runA.images ?? [], runB.images ?? []),
};
const serialized = `${JSON.stringify(report, null, 2)}\n`;
if (outputPath) {
  writeFileSync(resolve(outputPath), serialized);
} else {
  process.stdout.write(serialized);
}
