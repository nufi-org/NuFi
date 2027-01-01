// Fetch public recipe pages for the ingest_new batch. Direct fetch first, Chromium fallback.
import fs from "node:fs";
import path from "node:path";
import { createSourceFetcher } from "../scripts/dishPipeline/sources.mjs";
import { findChromiumExecutable } from "../scripts/dishPipeline/chromium.mjs";

const SOURCES = {
  koshari: [
    "https://www.themediterraneandish.com/egyptian-koshari/",
    "https://amiraspantry.com/koshari/",
    "https://www.maureenabood.com/koshari/",
  ],
  "ful-medames": [
    "https://www.themediterraneandish.com/ful-medames/",
    "https://amiraspantry.com/ful-medames/",
    "https://www.chefjar.com/ful-medames/",
  ],
  falafel: [
    "https://www.themediterraneandish.com/easy-falafel-recipe/",
    "https://www.downshiftology.com/falafel/",
    "https://www.feastingathome.com/falafel/",
  ],
  hummus: [
    "https://www.themediterraneandish.com/hummus-recipe/",
    "https://www.downshiftology.com/hummus-recipe/",
    "https://www.loveandlemons.com/hummus-recipe/",
  ],
  tabbouleh: [
    "https://www.themediterraneandish.com/tabbouleh-recipe/",
    "https://www.feastingathome.com/tabbouleh/",
    "https://www.loveandlemons.com/tabbouleh/",
  ],
  kabsa: [
    "https://www.chefindisguise.com/chicken-kabsa/",
    "https://internationalcuisine.com/saudi-arabia-kabsa/",
    "https://www.hungrypaprikas.com/kabsa/",
  ],
  harira: [
    "https://www.tasteofmaroc.com/moroccan-harira-soup-recipe/",
    "https://www.themediterraneandish.com/harira/",
    "https://www.feastingathome.com/harira/",
  ],
  couscous: [
    "https://www.tasteofmaroc.com/moroccan-couscous/",
    "https://www.themediterraneandish.com/couscous-recipe/",
    "https://www.downshiftology.com/couscous/",
  ],
  molokhia: [
    "https://amiraspantry.com/molokhia/",
    "https://www.themediterraneandish.com/molokhia/",
    "https://www.chefjar.com/molokhia/",
  ],
  machboos: [
    "https://www.chefindisguise.com/chicken-machboos/",
    "https://www.hungrypaprikas.com/machboos/",
    "https://internationalcuisine.com/kuwait-machboos/",
  ],
};

const outDir = path.resolve("dish-pipeline-data/fetched");
fs.mkdirSync(outDir, { recursive: true });
const fetcher = createSourceFetcher({ allowChromium: true, chromiumPath: findChromiumExecutable() });
const results = [];
for (const [dish, urls] of Object.entries(SOURCES)) {
  for (const url of urls) {
    const started = Date.now();
    const res = await fetcher.fetch(url);
    const slug = `${dish}-${url.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "-").slice(0, 70)}`;
    if (res.ok) {
      fs.writeFileSync(path.join(outDir, `${slug}.html`), res.body);
      const textPath = path.join(outDir, `${slug}.txt`);
      fs.writeFileSync(textPath, res.text);
      const idx = res.text.toLowerCase().indexOf("ingredient");
      const snippet = idx >= 0 ? res.text.slice(idx, idx + 1400) : res.text.slice(0, 600);
      results.push({ dish, url, ok: true, method: res.method, ms: Date.now() - started, chars: res.text.length, snippet });
    } else {
      results.push({ dish, url, ok: false, method: res.method, error: res.error });
    }
    console.error(`${res.ok ? "OK" : "FAIL"} ${res.method} ${dish} ${url} ${Date.now() - started}ms`);
  }
}
fs.writeFileSync(path.resolve("dish-pipeline-data/fetch-results.json"), JSON.stringify({ usage: fetcher.usage, results }, null, 2));
console.log(JSON.stringify({ usage: fetcher.usage, okCount: results.filter((r) => r.ok).length, total: results.length }, null, 2));
