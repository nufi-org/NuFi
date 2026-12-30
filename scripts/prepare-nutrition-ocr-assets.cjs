const {
  cpSync,
  existsSync,
  mkdirSync,
  statSync,
} = require("node:fs");
const { dirname, join, resolve } = require("node:path");

const root = resolve(__dirname, "..");
const destination = join(root, "public", "nutrition-ocr");
const version = "4.0.0_best_int";
const languages = ["eng", "ara"];
const force = process.argv.includes("--force");

const assets = [
  {
    source: join(root, "node_modules", "tesseract.js", "dist", "worker.min.js"),
    target: join(destination, "worker.min.js"),
  },
  {
    source: join(
      root,
      "node_modules",
      "tesseract.js-core",
      "tesseract-core-lstm.wasm.js",
    ),
    target: join(destination, "tesseract-core-lstm.wasm.js"),
  },
  {
    source: join(
      root,
      "node_modules",
      "tesseract.js-core",
      "tesseract-core-lstm.wasm",
    ),
    target: join(destination, "tesseract-core-lstm.wasm"),
  },
  {
    source: join(
      root,
      "src",
      "utils",
      "nutritionLabel",
      "imageProcessingWorker.js",
    ),
    target: join(destination, "image-processing-worker.js"),
  },
  ...languages.map((language) => ({
    source: join(
      root,
      "node_modules",
      `@tesseract.js-data/${language}`,
      version,
      `${language}.traineddata.gz`,
    ),
    target: join(destination, version, `${language}.traineddata.gz`),
  })),
];

const optionalAssets = [
  {
    source: join(root, "node_modules", "tesseract.js", "dist", "worker.min.js.map"),
    target: join(destination, "worker.min.js.map"),
  },
].filter(({ source }) => existsSync(source));

const missingSources = assets.filter(({ source }) => !existsSync(source));
if (missingSources.length > 0) {
  console.error(
    [
      "Missing offline OCR source asset(s):",
      ...missingSources.map(({ source }) => `- ${source}`),
      "Run `npm install` before preparing nutrition-label web assets.",
    ].join("\n"),
  );
  process.exit(1);
}

const isUpToDate = ({ source, target }) => {
  if (!existsSync(target)) return false;
  const sourceStats = statSync(source);
  const targetStats = statSync(target);
  return (
    targetStats.size === sourceStats.size &&
    targetStats.mtimeMs >= sourceStats.mtimeMs
  );
};

mkdirSync(destination, { recursive: true });
let copied = 0;
for (const asset of [...assets, ...optionalAssets]) {
  if (!force && isUpToDate(asset)) continue;
  mkdirSync(dirname(asset.target), { recursive: true });
  cpSync(asset.source, asset.target);
  copied += 1;
}

if (copied === 0) {
  console.log(
    `Offline OCR assets are already up to date in ${destination} (skipped).`,
  );
} else {
  console.log(
    `Staged ${copied}/${assets.length + optionalAssets.length} offline OCR asset(s) in ${destination}`,
  );
}
