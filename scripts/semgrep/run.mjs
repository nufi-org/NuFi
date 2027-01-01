import { accessSync, constants, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { delimiter, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const allowedExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const args = process.argv.slice(2);
const ciMode = args.includes("--ci");
const fileMode = args.includes("--files");
const requestedTargets = fileMode
  ? args.slice(args.indexOf("--files") + 1).filter((arg) => !arg.startsWith("--"))
  : [];

if (fileMode && requestedTargets.length === 0) {
  console.error("Provide one or more file or directory paths after --files.");
  process.exit(2);
}

const rootSourceFiles = readdirSync(projectRoot, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isFile() &&
      entry.name !== "expo-env.d.ts" &&
      allowedExtensions.has(extname(entry.name)),
  )
  .map((entry) => entry.name);
const targets = fileMode
  ? requestedTargets
  : ["src", "scripts", "dish-pipeline-data", "__mocks__", ...rootSourceFiles];
const resolveSemgrepExecutable = () => {
  const binary = process.platform === "win32" ? "semgrep.cmd" : "semgrep";
  const dirs = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  for (const dir of dirs) {
    const candidate = join(dir, binary);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Continue searching the remaining directories.
    }
  }
  return null;
};
const semgrepExecutable = resolveSemgrepExecutable();
if (!semgrepExecutable) {
  console.error("Unable to locate the Semgrep executable on PATH.");
  console.error("Install it with: python -m pip install -r .semgrep/requirements.txt");
  process.exit(2);
}
const includeArgs = [...allowedExtensions].flatMap((extension) => [
  "--include",
  `*${extension}`,
]);
const scanOptions = [
  "scan",
  "--config",
  ".semgrep/rules",
  "--strict",
  "--no-git-ignore",
  "--metrics=off",
  ...includeArgs,
];
const scan = spawnSync(semgrepExecutable, [...scanOptions, "--json", "--quiet", ...targets], {
  cwd: projectRoot,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});

if (scan.error) {
  console.error(`Unable to start Semgrep: ${scan.error.message}`);
  console.error("Install it with: python -m pip install -r .semgrep/requirements.txt");
  process.exit(2);
}
if (scan.stderr) process.stderr.write(scan.stderr);

let report;
try {
  report = JSON.parse(scan.stdout);
} catch {
  console.error("Semgrep did not return valid JSON output.");
  if (scan.stdout) process.stdout.write(scan.stdout);
  process.exit(2);
}

const findings = report.results ?? [];
const counts = { ERROR: 0, WARNING: 0, INFO: 0 };
for (const finding of findings) {
  const severity = finding.extra?.severity ?? "WARNING";
  counts[severity] = (counts[severity] ?? 0) + 1;
  const file = relative(projectRoot, resolve(projectRoot, finding.path));
  const line = finding.start?.line ?? 1;
  const category = finding.extra?.metadata?.category ?? "security";
  console.log(`${severity} ${finding.check_id} ${file}:${line} [${category}]`);
  console.log(`  ${finding.extra?.message ?? "Semgrep finding"}`);
}

const splitRuleSections = (output) => {
  const sections = [];
  let current = [];
  for (const line of output.split("\n")) {
    if (current.length > 0 && line.includes("semgrep.rules.")) {
      sections.push(current.join("\n"));
      current = [];
    }
    current.push(line);
  }
  if (current.length > 0) sections.push(current.join("\n"));
  return sections;
};

const extractRuleLines = (text) => {
  const lines = [];
  for (const rawLine of text.split("\n")) {
    const match = /^(\d+)┆/.exec(rawLine.trimStart());
    if (match) lines.push(Number(match[1]));
  }
  return lines;
};

const taintFindings = findings.filter(
  (finding) => finding.extra?.metadata?.analysis === "taint",
);
if (taintFindings.length > 0) {
  const traceTargets = [...new Set(taintFindings.map((finding) => finding.path))];
  const traceScan = spawnSync(
    semgrepExecutable,
    [...scanOptions, "--dataflow-traces", ...traceTargets],
    {
      cwd: projectRoot,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (traceScan.error || traceScan.status !== 0) {
    console.error(`Unable to collect taint traces: ${traceScan.error?.message ?? traceScan.stderr}`);
    process.exitCode = 2;
  } else {
    const sections = splitRuleSections(traceScan.stdout);
    for (const finding of taintFindings) {
      const section = sections.find((part) => {
        if (!part.includes(finding.check_id)) return false;
        const sinkStart = part.indexOf("This is how taint reaches the sink:");
        return (
          sinkStart >= 0 &&
          extractRuleLines(part.slice(sinkStart)).some(
            (lineNumber) => lineNumber === finding.start?.line,
          )
        );
      });
      if (!section) continue;
      const sourceStart = section.indexOf("Taint comes from:");
      const intermediateStart = section.indexOf(
        "Taint flows through these intermediate variables:",
      );
      const sinkStart = section.indexOf("This is how taint reaches the sink:");
      if (sourceStart < 0 || sinkStart < 0) continue;
      const sourceEnd = intermediateStart > sourceStart ? intermediateStart : sinkStart;
      const intermediateEnd = sinkStart;
      const sourceLines = extractRuleLines(section.slice(sourceStart, sourceEnd));
      const intermediateLines =
        intermediateStart > sourceStart
          ? extractRuleLines(section.slice(intermediateStart, intermediateEnd))
          : [];
      const sinkLines = extractRuleLines(section.slice(sinkStart));
      const file = relative(projectRoot, resolve(projectRoot, finding.path));
      const trace = [
        ...new Set([
          ...sourceLines.map((line) => `source ${file}:${line}`),
          ...intermediateLines.map((line) => `flow ${file}:${line}`),
          ...sinkLines.map((line) => `sink ${file}:${line}`),
        ]),
      ];
      if (trace.length) console.log(`  trace: ${trace.join(" -> ")}`);
    }
  }
}

const formatScanError = (error) => {
  const rawType = error.type;
  const type = Array.isArray(rawType) ? rawType[0] : (rawType ?? "unknown");
  const path = error.path ?? rawType?.[1]?.[0]?.path ?? "";
  const details =
    typeof error.message === "string"
      ? error.message
      : JSON.stringify(error.message ?? error);
  return `SCAN ERROR ${type} ${path} ${details}`.trim();
};
for (const error of report.errors ?? []) {
  console.error(formatScanError(error));
}

console.log(
  `Semgrep findings: ${findings.length} (ERROR ${counts.ERROR}, WARNING ${counts.WARNING}, INFO ${counts.INFO})`,
);

if ((report.errors ?? []).length > 0 || (ciMode && counts.ERROR > 0)) {
  process.exitCode = 1;
} else if (scan.status !== 0) {
  process.exitCode = scan.status ?? 2;
}
