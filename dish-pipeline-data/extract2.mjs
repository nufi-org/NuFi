import fs from "node:fs";
import path from "node:path";
function walk(node, out){if(!node||typeof node!=="object")return;if(Array.isArray(node))return node.forEach(n=>walk(n,out));const t=[].concat(node["@type"]??[]);if(t.includes("Recipe"))out.push(node);if(node["@graph"])walk(node["@graph"],out);}
function parseRecipe(html){
  const scripts=[...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for(const m of scripts){try{const out=[];walk(JSON.parse(m[1].trim()),out);if(out.length)return out[0];}catch{}}
  return null;
}
function wprm(html){
  const blocks=[...html.matchAll(/<li[^>]*class="[^"]*wprm-recipe-ingredient[^"]*"[^>]*>([\s\S]*?)<\/li>/gi)];
  return blocks.map(m=>m[1].replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/&#8211;/g,"-").replace(/\s+/g," ").trim()).filter(Boolean);
}
const out={};
for(const dir of ["dish-pipeline-data/fetched","dish-pipeline-data/fetched2"]){
  for(const f of fs.readdirSync(dir).filter(x=>x.endsWith(".html"))){
    const html=fs.readFileSync(path.join(dir,f),"utf8");
    const r=parseRecipe(html);
    const ings=r?.recipeIngredient??[];
    const list=ings.length?ings.map(x=>String(x).replace(/<[^>]+>/g,"").replace(/&#8211;/g,"-").replace(/&nbsp;/g," ").trim()):wprm(html);
    out[f]={dir,name:r?.name??null,yield:r?.recipeYield??null,ingredients:list};
  }
}
fs.writeFileSync("dish-pipeline-data/extracted-all.json",JSON.stringify(out,null,2));
for(const [f,r] of Object.entries(out)){
  if(r.ingredients.length>=4) console.log(`\n### ${f} | ${r.name} | yield=${JSON.stringify(r.yield)} | n=${r.ingredients.length}`);
}
