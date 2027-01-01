// Local USDA lookup helper: searches the local search index (aliases + names).
import fs from "node:fs";
import { strFromU8, unzlibSync } from "fflate";

const rows = JSON.parse(strFromU8(unzlibSync(new Uint8Array(fs.readFileSync("src/assets/data/usda_search_index.bin")))));
const queries = process.argv.slice(2);
for (const q of queries) {
  const re = new RegExp(q, "i");
  const hits = [];
  for (const row of rows) {
    const [fdcId, cat, nameEn, nameAr, aliases, , , , , source] = row;
    const hay = `${nameEn} :: ${(aliases || []).join(" | ")}`;
    if (re.test(hay)) hits.push({ fdcId, source: source ?? "sr_legacy", nameEn, nameAr, aliases: (aliases || []).slice(0, 4) });
  }
  hits.sort((a, b) => (a.nameEn.length - b.nameEn.length));
  console.log(`\n## ${q} (${hits.length})`);
  for (const h of hits.slice(0, 8)) console.log(`${h.fdcId}\t${h.source}\t${h.nameEn}\t[${h.aliases.join("; ")}]`);
}
