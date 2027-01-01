// Fetch additional verified recipe pages (direct + Chromium fallback) for ingest_new.
import fs from "node:fs";
import path from "node:path";
import { createSourceFetcher } from "../scripts/dishPipeline/sources.mjs";
import { findChromiumExecutable } from "../scripts/dishPipeline/chromium.mjs";

const URLS = [
  "https://www.196flavors.com/egypt-koshari/",
  "https://www.196flavors.com/egypt-ful-medames/",
  "https://www.196flavors.com/lebanon-tabbouleh/",
  "https://www.196flavors.com/hummus/",
  "https://www.196flavors.com/morocco-harira/",
  "https://www.196flavors.com/yemen-saltah/",
  "https://www.loveandlemons.com/hummus-recipe/",
  "https://www.loveandlemons.com/tabbouleh/",
  "https://www.spendwithpennies.com/hummus-recipe/",
  "https://www.spendwithpennies.com/falafel-recipe/",
  "https://www.skinnytaste.com/hummus/",
  "https://www.lemonblossoms.com/blog/falafel-recipe/",
  "https://www.hungrypaprikas.com/molokhia/",
];
const outDir = path.resolve("dish-pipeline-data/fetched2");
fs.mkdirSync(outDir, { recursive: true });
const fetcher = createSourceFetcher({ allowChromium: true, chromiumPath: findChromiumExecutable() });
const results = [];
for (const url of URLS) {
  const res = await fetcher.fetch(url);
  const slug = url.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "-").slice(0, 80);
  if (res.ok) fs.writeFileSync(path.join(outDir, `${slug}.html`), res.body);
  results.push({ url, file: `${slug}.html`, ok: res.ok, method: res.method, error: res.error });
  console.error(`${res.ok ? "OK" : "FAIL"} ${res.method} ${url}`);
}
fs.writeFileSync(path.resolve("dish-pipeline-data/fetch2-results.json"), JSON.stringify({ usage: fetcher.usage, results }, null, 2));
console.log(JSON.stringify(fetcher.usage));
