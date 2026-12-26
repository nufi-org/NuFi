const { cpSync, mkdirSync } = require("node:fs");
const { join, resolve } = require("node:path");

const root = resolve(__dirname, "..");
const destination = join(root, "public", "nutrition-ocr");
const version = "4.0.0_best_int";
const languages = ["eng", "ara"];

mkdirSync(destination, { recursive: true });

const copy = (source, target) => {
  mkdirSync(require("node:path").dirname(target), { recursive: true });
  cpSync(source, target);
};

copy(
  join(root, "node_modules", "tesseract.js", "dist", "worker.min.js"),
  join(destination, "worker.min.js"),
);
copy(
  join(
    root,
    "node_modules",
    "tesseract.js-core",
    "tesseract-core-lstm.wasm.js",
  ),
  join(destination, "tesseract-core-lstm.wasm.js"),
);
copy(
  join(root, "node_modules", "tesseract.js-core", "tesseract-core-lstm.wasm"),
  join(destination, "tesseract-core-lstm.wasm"),
);
copy(
  join(root, "src", "utils", "nutritionLabel", "imageProcessingWorker.js"),
  join(destination, "image-processing-worker.js"),
);
for (const language of languages) {
  copy(
    join(
      root,
      "node_modules",
      `@tesseract.js-data/${language}`,
      version,
      `${language}.traineddata.gz`,
    ),
    join(destination, version, `${language}.traineddata.gz`),
  );
}

console.log(`Staged offline OCR assets in ${destination}`);
