// Extract schema.org Recipe JSON-LD (ingredients, yields) from fetched HTML pages.
import fs from "node:fs";
import path from "node:path";

function walk(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((n) => walk(n, out));
  const types = [].concat(node["@type"] ?? []);
  if (types.includes("Recipe")) out.push(node);
  if (node["@graph"]) walk(node["@graph"], out);
}

const dir = path.resolve("dish-pipeline-data/fetched");
const output = {};
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".html"))) {
  const html = fs.readFileSync(path.join(dir, file), "utf8");
  const scripts = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const recipes = [];
  for (const m of scripts) {
    try {
      const json = JSON.parse(m[1].trim());
      walk(json, recipes);
    } catch {}
  }
  const dish = file.split("-")[0];
  output[dish] ??= [];
  for (const r of recipes) {
    output[dish].push({
      file,
      name: r.name,
      recipeYield: r.recipeYield,
      ingredients: r.recipeIngredient ?? r.ingredients ?? [],
    });
  }
  if (!recipes.length) output[dish].push({ file, name: null, ingredients: [] });
}
for (const [dish, list] of Object.entries(output)) {
  console.log(`\n===== ${dish}`);
  for (const r of list) {
    console.log(`--- ${r.file} | ${r.name} | yield=${JSON.stringify(r.recipeYield)} | ingredients=${r.ingredients.length}`);
    if (r.ingredients.length) console.log(r.ingredients.slice(0, 25).map((x) => "  - " + String(x).slice(0, 120)).join("\n"));
  }
}
fs.writeFileSync(path.resolve("dish-pipeline-data/extracted-recipes.json"), JSON.stringify(output, null, 2));
