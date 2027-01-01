// v2.5 Phase 1: semantic gate + local-first decomposition of fetched retrieved-not-decomposed dishes.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { openDatabase, insertEnvelope } from "./db.mjs";
import { emptyValidation, STORAGE_PLAN, USDA_RELEASE } from "./envelope.mjs";
import { validateEnvelope } from "./schema.mjs";

const OUT = path.resolve("dish-pipeline-data");
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));

const LIB = {
  "all-purpose-flour": [168894, "SR Legacy", "Wheat flour, white, all-purpose, enriched, bleached", "دقيق متعدد الاستخدامات", "raw", "raw_only", "raw_no_heat", "cereals_grains"],
  "semolina-fine": [2003589, "Foundation", "Flour, semolina, fine", "سميد ناعم", "raw", "raw_only", "raw_no_heat", "cereals_grains"],
  "yeast-dry": [175043, "SR Legacy", "Leavening agents, yeast, baker's, active dry", "خميرة جافة", "raw", "raw_only", "raw_no_heat", "other"],
  "sugar": [169655, "Foundation", "Sugars, granulated", "سكر", "raw", "raw_only", "raw_no_heat", "other"],
  "milk-whole": [171265, "Foundation", "Milk, whole, 3.25% milkfat, with added vitamin D", "حليب كامل الدسم", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "butter": [173410, "SR Legacy", "Butter, salted", "زبدة", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "baking-powder": [172803, "SR Legacy", "Leavening agents, baking powder, double-acting, sodium aluminum sulfate", "بيكنغ باودر", "raw", "raw_only", "raw_no_heat", "other"],
  "vegetable-oil": [2710180, "FNDDS", "Vegetable oil, NFS", "زيت نباتي", "raw", "raw_only", "raw_no_heat", "oils_fats"],
  "olive-oil": [2710186, "FNDDS", "Olive oil", "زيت زيتون", "raw", "raw_only", "raw_no_heat", "oils_fats"],
  "water": [2710707, "FNDDS", "Water, tap", "ماء", "raw", "raw_only", "raw_no_heat", "other"],
  "beef-ground": [174036, "Foundation", "Beef, ground, 80% lean meat / 20% fat, raw", "لحم بقري مفروم", "raw", "raw_only", "raw_no_heat", "meat_poultry"],
  "chicken-thigh": [2646171, "Foundation", "Chicken, thigh, boneless, skinless, raw", "فخذ دجاج منزوع العظم", "raw", "raw_only", "roasting", "meat_poultry"],
  "yogurt-whole": [171284, "Foundation", "Yogurt, plain, whole milk", "زبادي كامل الدسم", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "onion": [170000, "SR Legacy", "Onions, raw", "بصل", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "garlic": [169230, "Foundation", "Garlic, raw", "ثوم", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "tomato-raw": [170457, "SR Legacy", "Tomatoes, red, ripe, raw, year round average", "طماطم طازجة", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "tomato-paste": [2685580, "Foundation", "Tomato, paste, canned, without salt added", "معجون طماطم", "cooked", "cooked_only", "simmering", "vegetables"],
  "green-bell-pepper": [170427, "SR Legacy", "Peppers, sweet, green, raw", "فلفل أخضر حلو", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "parsley": [170416, "SR Legacy", "Parsley, fresh", "بقدونس", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "cumin": [170923, "SR Legacy", "Spices, cumin seed", "كمون", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "paprika": [171329, "SR Legacy", "Spices, paprika", "بابريكا", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "black-pepper": [170931, "SR Legacy", "Spices, pepper, black", "فلفل أسود", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "ground-coriander": [170922, "SR Legacy", "Spices, coriander seed", "كزبرة مطحونة", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "allspice": [171315, "SR Legacy", "Spices, allspice, ground", "بهارات", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "cardamom": [170919, "SR Legacy", "Spices, cardamom", "حبهان", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "cinnamon": [171320, "SR Legacy", "Spices, cinnamon, ground", "قرفة", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "nutmeg": [171326, "SR Legacy", "Spices, nutmeg, ground", "جوزة الطيب", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "cayenne": [170932, "SR Legacy", "Spices, pepper, red or cayenne", "فلفل كايين", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "oregano": [171328, "SR Legacy", "Spices, oregano, dried", "أوريغانو", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "ginger": [170926, "SR Legacy", "Spices, ginger, ground", "زنجبيل", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "salt": [746775, "Foundation", "Salt, table, iodized", "ملح", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "lemon-juice": [167747, "SR Legacy", "Lemon juice, raw", "عصير ليمون", "raw", "raw_only", "raw_no_heat", "fruits"],
  "rice-long": [168877, "SR Legacy", "Rice, white, long-grain, regular, raw, enriched", "أرز حبة طويلة", "raw", "raw_only", "boiling", "cereals_grains"],
  "raisins-golden": [168164, "Foundation", "Raisins, golden, seedless", "زبيب ذهبي", "raw", "raw_only", "raw_no_heat", "fruits"],
  "almonds": [2346393, "Foundation", "Nuts, almonds, whole, raw", "لوز", "raw", "raw_only", "raw_no_heat", "other"],
  "pistachios": [170184, "Foundation", "Nuts, pistachio nuts, raw", "فستق", "raw", "raw_only", "raw_no_heat", "other"],
  "honey": [169640, "SR Legacy", "Honey", "عسل", "raw", "raw_only", "raw_no_heat", "other"],
  "tahini": [168604, "SR Legacy", "Seeds, sesame butter, tahini, type of kernels unspecified", "طحينة", "raw", "raw_only", "raw_no_heat", "other"],
  "egg-whole": [171287, "SR Legacy", "Egg, whole, raw, fresh", "بيض", "raw", "raw_only", "frying", "dairy_eggs"],
  "crushed-tomato": [170501, "Foundation", "Tomatoes, crushed, canned", "طماطم معلبة مهروسة", "cooked", "cooked_only", "simmering", "vegetables"],
  "sesame-seeds": [170150, "SR Legacy", "Seeds, sesame seeds, whole, dried", "سمسم", "raw", "raw_only", "baking", "other"],
  "molasses": [168820, "SR Legacy", "Molasses", "دبس (دبس العنب اقترابي)", "raw", "raw_only", "raw_no_heat", "other"],
  "lime-juice": [168156, "SR Legacy", "Lime juice, raw", "عصير ليمون أخضر", "raw", "raw_only", "raw_no_heat", "fruits"],
  "dried-mint": [172239, "SR Legacy", "Spearmint, dried", "نعناع مجفف", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "cucumber": [168409, "Foundation", "Cucumber, with peel, raw", "خيار", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "walnuts": [2346394, "Foundation", "Nuts, walnuts, English, halves, raw", "جوز", "raw", "raw_only", "raw_no_heat", "other"],
  "pita": [174915, "SR Legacy", "Bread, pita, white, enriched", "خبز بيتا", "raw", "raw_only", "raw_no_heat", "cereals_grains"],
  "breadcrumbs": [2758993, "Foundation", "Bread, white, commercial", "بقسماط", "cooked", "cooked_only", "baking", "cereals_grains"],
  "spinach": [1999633, "Foundation", "Spinach, mature", "سبانخ", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "red-bell-pepper": [170108, "SR Legacy", "Peppers, sweet, red, raw", "فلفل أحمر حلو", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "dates": [168191, "SR Legacy", "Dates, medjool", "تمر مجدول", "raw", "raw_only", "raw_no_heat", "fruits"],
  "ghee": [171314, "SR Legacy", "Butter, Clarified butter (ghee)", "سمن", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "phyllo": [172791, "SR Legacy", "Phyllo dough", "عجينة فيلو", "raw", "raw_only", "baking", "cereals_grains"],
  "pine-nuts": [2346392, "Foundation", "Nuts, pine nuts, raw", "صنوبر", "raw", "raw_only", "raw_no_heat", "other"],
  "celery": [169988, "Foundation", "Celery, raw", "كرفس", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "carrots": [2258586, "Foundation", "Carrots, mature, raw", "جزر", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "chicken-stock": [172884, "SR Legacy", "Soup, stock, chicken, home-prepared", "مرق دجاج", "cooked", "cooked_only", "simmering", "meat_poultry"],
  "thyme-fresh": [173470, "SR Legacy", "Thyme, fresh", "زعتر طازج", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "milk-powder": [170876, "SR Legacy", "Milk, dry, whole, with added vitamin D", "حليب مجفف", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "heavy-cream": [2346386, "Foundation", "Cream, heavy", "كريمة ثقيلة", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "cornstarch": [169698, "SR Legacy", "Cornstarch", "نشا ذرة", "raw", "raw_only", "raw_no_heat", "other"],
  "radishes": [2747665, "Foundation", "Radishes, red, raw", "فجل أحمر", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "romaine-lettuce": [2346389, "Foundation", "Lettuce, romaine, green, raw", "خس روماني", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "fresh-mint": [173475, "SR Legacy", "Spearmint, fresh", "نعناع طازج", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "scallions": [170005, "SR Legacy", "Onions, spring or scallions (includes tops and bulb), raw", "بصل أخضر", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "chicken-breast": [171509, "SR Legacy", "Chicken, broilers or fryers, breast, skinless, boneless, meat only, with added solution, raw", "صدر دجاج منزوع العظم", "raw", "raw_only", "roasting", "meat_poultry"],
  "bay-leaf": [170917, "SR Legacy", "Spices, bay leaf", "ورق غار", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  // v3.2 quick-wins: locally verified Foundation/SR Legacy/FNDDS entries only.
  "couscous-dry": [169699, "SR Legacy", "Couscous, dry", "كسكس جاف", "raw", "raw_only", "steaming", "cereals_grains"],
  "lamb-stew": [172508, "SR Legacy", "Lamb, cubed for stew or kabob (leg and shoulder), separable lean only, trimmed to 1/4\" fat, raw", "لحم ضأن مكعبات", "raw", "raw_only", "simmering", "meat_poultry"],
  "turmeric": [172231, "SR Legacy", "Spices, turmeric, ground", "كركم", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "chickpeas-dry": [2644282, "Foundation", "Chickpeas, (garbanzo beans, bengal gram), dry", "حمص جاف", "raw", "raw_only", "simmering", "legumes"],
  "cabbage-green": [2346407, "Foundation", "Cabbage, green, raw", "ملفوف أخضر", "raw", "raw_only", "simmering", "vegetables"],
  "turnips": [170465, "Foundation", "Turnips, raw", "لفت", "raw", "raw_only", "simmering", "vegetables"],
  "acorn-squash": [168472, "Foundation", "Squash, winter, acorn, raw", "قرع بلوطي", "raw", "raw_only", "simmering", "vegetables"],
  "zucchini": [2685568, "Foundation", "Squash, summer, green, zucchini, includes skin, raw", "كوسة", "raw", "raw_only", "simmering", "vegetables"],
  "chili-green": [170497, "SR Legacy", "Peppers, hot chili, green, raw", "فلفل أخضر حار", "raw", "raw_only", "simmering", "vegetables"],
  "fava-beans": [170377, "SR Legacy", "Broadbeans, immature seeds, raw", "فول أخضر", "raw", "raw_only", "simmering", "legumes"],
  "sweet-potato": [2346404, "Foundation", "Sweet potatoes, orange flesh, without skin, raw", "بطاطا حلوة", "raw", "raw_only", "simmering", "vegetables"],
  "bottle-gourd": [169232, "SR Legacy", "Gourd, white-flowered (calabash), raw", "قرع أبيض", "raw", "raw_only", "simmering", "vegetables"],
  "buttermilk": [172225, "SR Legacy", "Milk, buttermilk, fluid, whole", "لبن رائب", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
};
for (const [key, entry] of Object.entries(LIB)) {
  const row = db.prepare("SELECT dataset FROM usda_foods WHERE fdc_id = ?").get(entry[0]);
  if (!row || !["Foundation", "SR Legacy", "FNDDS"].includes(row.dataset)) throw new Error(`bad fdc for ${key}: ${entry[0]}`);
}

const EXTERNAL = {
  "freekeh": { fdc: 170688, dataset: "SR Legacy", hint: "Bulgur, dry (freekeh dry_grain close proxy)", en: "Freekeh", ar: "فريكة", state: "raw", entryState: "raw_only", method: "raw_no_heat", group: "cereals_grains", confidence: "close_proxy", lookup: "local_usda_alias", external: false },
  "aleppo-pepper": { fdc: 170932, dataset: "SR Legacy", hint: "Spices, pepper, red or cayenne (Aleppo pepper close proxy)", en: "Aleppo pepper", ar: "فلفل حلبي", state: "raw", entryState: "raw_only", method: "raw_no_heat", group: "spices_herbs", confidence: "close_proxy", lookup: "local_usda_alias", external: false },
  "sumac": { fdc: null, dataset: "External Reference", hint: "External reference: sumac spice/seasoning", en: "Sumac", ar: "سماق", state: "raw", entryState: "raw_only", method: "raw_no_heat", group: "spices_herbs", confidence: "close_proxy", lookup: "external_reference", external: true },
  "pomegranate-molasses": { fdc: null, dataset: "External Reference", hint: "External reference: pomegranate molasses concentrated syrup", en: "Pomegranate molasses", ar: "دبس الرمان", state: "raw", entryState: "raw_only", method: "raw_no_heat", group: "other", confidence: "close_proxy", lookup: "external_reference", external: true },
  "mahlab": { fdc: null, dataset: "External Reference", hint: "External reference: mahlab ground spice", en: "Mahlab", ar: "محلب", state: "raw", entryState: "raw_only", method: "raw_no_heat", group: "spices_herbs", confidence: "close_proxy", lookup: "external_reference", external: true },
  "rose-orange-blossom-water": { fdc: null, dataset: "External Reference", hint: "External reference: rose/orange blossom water distillate", en: "Rose or orange blossom water", ar: "ماء الورد أو الزهر", state: "raw", entryState: "raw_only", method: "raw_no_heat", group: "other", confidence: "close_proxy", lookup: "external_reference", external: true },
};
const LOCAL_CLOSE_KEYS = new Set(["molasses", "pita", "breadcrumbs", "dates", "pine-nuts", "chicken-stock", "milk-powder", "chicken-breast"]);
const SEASONING = new Set(["salt", "cumin", "paprika", "black-pepper", "ground-coriander", "allspice", "cardamom", "cinnamon", "nutmeg", "cayenne", "oregano", "ginger", "olive-oil", "vegetable-oil", "butter", "tahini", "honey", "baking-powder", "yeast-dry", "water", "garlic", "tomato-paste", "sugar", "lemon-juice", "lime-juice", "dried-mint", "molasses", "sumac", "aleppo-pepper", "pomegranate-molasses", "mahlab", "rose-orange-blossom-water", "chicken-stock", "bay-leaf", "thyme-fresh", "cornstarch", "milk-powder", "fresh-mint", "scallions", "breadcrumbs"]);

function componentMeta(key, item) {
  if (LIB[key]) {
    const b = LIB[key];
    const autoClose = key === "molasses" || LOCAL_CLOSE_KEYS.has(key) || b[2].startsWith("Spices") || b[2].startsWith("Nuts") || b[2].startsWith("Spearmint");
    return { fdc: b[0], dataset: b[1], hint: b[2], en: b[2].replace(/^Spices, /, "").replace(/^Nuts, /, ""), ar: b[3], state: b[4], entryState: b[5], method: b[6], group: b[7], confidence: item.conf ?? (autoClose ? "close_proxy" : "exact"), lookup: null, external: false };
  }
  const e = EXTERNAL[key];
  if (!e) throw new Error(`unknown component key ${key}`);
  return { ...e };
}

const FRYING_BASE = { fdc: 2710180, dataset: "FNDDS", hint: "Vegetable oil, NFS", en: "Vegetable oil, NFS", ar: "زيت قلي مُمتص", state: "cooked", entryState: "raw_only", method: "deep_frying", group: "oils_fats" };

const computeShares = (list) => {
  const total = list.reduce((s, i) => s + i.grams, 0);
  const shares = list.map((i) => Math.round((i.grams / total) * 10000) / 100);
  const diff = Math.round((100 - shares.reduce((a, b) => a + b, 0)) * 100) / 100;
  if (Math.abs(diff) >= 0.01) {
    const idx = shares.indexOf(Math.max(...shares));
    shares[idx] = Math.round((shares[idx] + diff) * 100) / 100;
  }
  return shares;
};

const resolveComponentMeta = (item) => {
  const meta = componentMeta(item.key, item);
  const isCookedFreekeh = item.key === "freekeh" && item.cookingState === "cooked_grain";
  if (!isCookedFreekeh) return meta;
  return { ...meta, fdc: 170287, hint: "Bulgur, cooked (freekeh cooked_grain close proxy)", state: "cooked", entryState: "cooked_only", method: "simmering" };
};

const getRole = (item) => {
  if (item.role) return item.role;
  return SEASONING.has(item.key) ? "seasoning_or_fat" : "main";
};

const getNetGrams = (item) => {
  const refuse = item.refuse ?? 0;
  return Math.round(item.grams * (1 - refuse / 100) * 10) / 10;
};

const getLookupSource = (meta, isFryingAbsorbed) => {
  if (isFryingAbsorbed) return "local_usda_alias";
  if (meta.external) return "external_reference";
  if (meta.lookup) return meta.lookup;
  return meta.confidence === "close_proxy" ? "local_usda_alias" : "local_usda_exact";
};

const getRebalancePriority = (item, role) => {
  if (role !== "main") return 5;
  return item.priority ?? 2;
};

const getCandidateFdcIds = (meta, isFryingAbsorbed) => {
  if (isFryingAbsorbed) return [2710180];
  return meta.external ? [] : [meta.fdc];
};

const getMappingConfidence = (meta, isFryingAbsorbed) => {
  if (isFryingAbsorbed) return "close_proxy";
  return meta.confidence;
};

const getLocalCheckPassed = (meta, isFryingAbsorbed) => {
  if (isFryingAbsorbed) return true;
  return !meta.external;
};

const getCookingMethod = (item, base) => {
  if (item.method) return item.method;
  return base.method;
};

const buildComponent = (item, index, shares) => {
  const meta = resolveComponentMeta(item);
  const role = getRole(item);
  const refuse = item.refuse ?? 0;
  const net = getNetGrams(item);
  const isFryingAbsorbed = item.key === "frying";
  const base = isFryingAbsorbed ? FRYING_BASE : meta;
  const effectiveRole = isFryingAbsorbed ? "seasoning_or_fat" : role;
  return {
    component_id: `cmp_${String(index + 1).padStart(2, "0")}_${item.key.replace(/[^a-z0-9]+/gi, "_")}`,
    canonical_key: `cmp.${isFryingAbsorbed ? "frying" : item.key}`,
    translations: {
      en: { name: base.en, translation_status: "verified" },
      ar: { name: base.ar, translation_status: "verified" },
    },
    role: effectiveRole,
    lock_by_default: effectiveRole === "seasoning_or_fat" || isFryingAbsorbed,
    share_pct: shares[index],
    batch_grams: net,
    ui_bounds: { min_share_pct: 0, max_share_pct: 100, step_grams: 5 },
    rebalance_policy: { rebalance_priority: getRebalancePriority(item, role), allow_auto_unlock_fallback: true },
    cooking_method_tag: getCookingMethod(item, base),
    rf_food_group: base.group,
    refuse_pct_excluded: refuse,
    fat_drain_applied: false,
    usda_mapping: {
      fdc_reference_hint: base.hint,
      candidate_fdc_ids: getCandidateFdcIds(meta, isFryingAbsorbed),
      dataset_preference: base.dataset,
      usda_entry_state: base.entryState,
      state: base.state,
      reference_grams_for_usda: net,
      is_frying_oil_absorbed: isFryingAbsorbed,
      lookup_source: getLookupSource(meta, isFryingAbsorbed),
      mapping_confidence: getMappingConfidence(meta, isFryingAbsorbed),
      local_check_passed: getLocalCheckPassed(meta, isFryingAbsorbed),
      gap_flag: null,
    },
  };
};

function buildComponents(list) {
  const shares = computeShares(list);
  return list.map((item, index) => buildComponent(item, index, shares));
}

const DISHES = [
  {
    key: "dish.eg.hawawshi", variance: "medium",
    sources: ["https://www.196flavors.com/egypt-hawawshi/", "https://www.themediterraneandish.com/hawawshi-recipe/"],
    serving: { key: "sandwich_half", grams: 200, en: "Half sandwich", ar: "نصف رغيف" },
    notes: "Consensus of two public recipes; 196flavors dough base retained (TMD uses pita loaves, dough/pita variance noted); filling averaged; beef raw weight 907 g matches both; salt-to-taste lines taken as 6 g only where numeric equivalents appeared.",
    components: [
      { key: "beef-ground", grams: 907, priority: 1 },
      { key: "all-purpose-flour", grams: 480, priority: 1 },
      { key: "onion", grams: 150, priority: 2 },
      { key: "tomato-raw", grams: 240, priority: 2 },
      { key: "green-bell-pepper", grams: 120, priority: 2 },
      { key: "milk-whole", grams: 245, priority: 2 },
      { key: "yogurt-whole", grams: 122, priority: 2 },
      { key: "vegetable-oil", grams: 109, priority: 3 },
      { key: "olive-oil", grams: 81, priority: 3 },
      { key: "parsley", grams: 11, priority: 3 },
      { key: "tomato-paste", grams: 48, priority: 3 },
      { key: "garlic", grams: 6, priority: 4 },
      { key: "sugar", grams: 12.5, priority: 4 },
      { key: "yeast-dry", grams: 9, priority: 4 },
      { key: "baking-powder", grams: 4.6, priority: 4 },
      { key: "cumin", grams: 1, priority: 4 },
      { key: "paprika", grams: 1.2, priority: 4 },
      { key: "ground-coriander", grams: 1, priority: 4 },
      { key: "allspice", grams: 1, priority: 4 },
      { key: "black-pepper", grams: 1, priority: 4 },
      { key: "cardamom", grams: 1.5, priority: 4 },
      { key: "cinnamon", grams: 0.6, priority: 4 },
      { key: "salt", grams: 6, priority: 4 },
    ],
  },
  {
    key: "dish.eg.basbousa", variance: "medium",
    sources: ["https://www.196flavors.com/basbousa/", "https://www.themediterraneandish.com/basbousa-almond-coconut-semolina-cake/"],
    serving: { key: "square_medium", grams: 90, en: "Medium square", ar: "قطعة متوسطة" },
    notes: "Consensus of two public recipes; semolina, sugar, water, yogurt, fat and almonds averaged; optional rose water, coconut and cinnamon stick omitted because no verified local USDA entry or single-source background.",
    components: [
      { key: "semolina-fine", grams: 390, priority: 1 },
      { key: "sugar", grams: 390, priority: 1 },
      { key: "water", grams: 326, priority: 1 },
      { key: "yogurt-whole", grams: 292, priority: 1 },
      { key: "butter", grams: 125, priority: 2 },
      { key: "almonds", grams: 64, priority: 2 },
      { key: "baking-powder", grams: 9.3, priority: 3 },
    ],
  },
  {
    key: "dish.lev.shish-taouk", variance: "medium",
    sources: ["https://www.196flavors.com/shish-taouk-sis-tavuk/", "https://www.themediterraneandish.com/shish-tawook/"],
    serving: { key: "skewer_medium", grams: 170, en: "Medium skewer", ar: "سيخ متوسط" },
    notes: "Consensus of two public recipes; chicken breast (454 g) and boneless thighs (907 g) averaged to 680 g mapped to local skinless chicken thigh; marinade averaged; salt numeric 4 g; white pepper mapped to black pepper close proxy.",
    components: [
      { key: "chicken-thigh", grams: 680, priority: 1, refuse: 0 },
      { key: "yogurt-whole", grams: 135, priority: 2 },
      { key: "lemon-juice", grams: 60, priority: 2 },
      { key: "olive-oil", grams: 40, priority: 2 },
      { key: "garlic", grams: 24, priority: 2 },
      { key: "tomato-paste", grams: 24, priority: 3 },
      { key: "salt", grams: 4, priority: 4 },
      { key: "paprika", grams: 2.3, priority: 4 },
      { key: "oregano", grams: 1.5, priority: 4 },
      { key: "cumin", grams: 1, priority: 4 },
      { key: "black-pepper", grams: 1, priority: 4 },
      { key: "nutmeg", grams: 0.7, priority: 4 },
      { key: "allspice", grams: 0.5, priority: 4 },
      { key: "ginger", grams: 0.5, priority: 4 },
      { key: "cayenne", grams: 0.5, priority: 4 },
      { key: "cinnamon", grams: 0.3, priority: 4 },
    ],
  },
  {
    key: "dish.gulf.kabsa", variance: "high",
    sources: ["https://www.196flavors.com/saudi-arabia-al-kabsa/", "https://www.themediterraneandish.com/kabsa-saudi-chicken-and-rice/"],
    serving: { key: "plate_large", grams: 420, en: "Large plate", ar: "طبق كبير" },
    notes: "High-variance consensus of two Saudi kabsa recipes; bone-in chicken 25% refuse excluded (907 g gross to 680 g net edible); common core ingredients averaged; single-source garishes/seasonings omitted.",
    components: [
      { key: "chicken-thigh", grams: 907, priority: 1, refuse: 25 },
      { key: "rice-long", grams: 410, priority: 1 },
      { key: "onion", grams: 413, priority: 2 },
      { key: "tomato-raw", grams: 480, priority: 2 },
      { key: "olive-oil", grams: 47, priority: 3 },
      { key: "raisins-golden", grams: 108, priority: 2 },
      { key: "almonds", grams: 73, priority: 2 },
      { key: "salt", grams: 8, priority: 4 },
      { key: "cardamom", grams: 7, priority: 4 },
      { key: "paprika", grams: 4.6, priority: 4 },
      { key: "ground-coriander", grams: 6, priority: 4 },
      { key: "cinnamon", grams: 3.3, priority: 4 },
      { key: "black-pepper", grams: 2.3, priority: 4 },
      { key: "cumin", grams: 2, priority: 4 },
    ],
  },
  {
    key: "dish.ma.baghrir", variance: "low",
    sources: ["https://www.196flavors.com/morocco-baghrir-thousand-hole-crepe/", "https://www.themediterraneandish.com/baghrir-moroccan-semolina-pancakes/"],
    serving: { key: "pancake_3", grams: 120, en: "3 pancakes", ar: "3 قطع" },
    notes: "Low-variance consensus of two public recipes; semolina, water, yeast, salt, butter and honey averaged; all-purpose flour and baking powder from the measured TMD batch only; orange blossom water omitted (no verified local entry).",
    components: [
      { key: "semolina-fine", grams: 300, priority: 1 },
      { key: "water", grams: 562, priority: 1 },
      { key: "honey", grams: 42, priority: 2 },
      { key: "butter", grams: 35, priority: 2 },
      { key: "all-purpose-flour", grams: 35, priority: 2 },
      { key: "yeast-dry", grams: 8, priority: 3 },
      { key: "baking-powder", grams: 4.6, priority: 3 },
      { key: "sugar", grams: 4.2, priority: 3 },
      { key: "salt", grams: 1.8, priority: 4 },
    ],
  },
  {
    key: "dish.ir.shirazi-salad", variance: "low",
    sources: ["https://www.alphafoodie.com/shirazi-salad-persian-cucumber-onion-tomato-salad/", "https://www.unicornsinthekitchen.com/salad-shirazi-persian-cucumber-and-tomato-salad/"],
    serving: { key: "bowl_medium", grams: 150, en: "Medium bowl", ar: "طبق متوسط" },
    notes: "Low-variance consensus of two public recipes; cucumber/tomato/onion averaged; lime and lemon juice averaged to lime juice; mint dried; salt/pepper only numeric lines used.",
    components: [
      { key: "tomato-raw", grams: 360, priority: 1 },
      { key: "cucumber", grams: 300, priority: 1 },
      { key: "onion", grams: 75, priority: 2 },
      { key: "lime-juice", grams: 45, priority: 3 },
      { key: "olive-oil", grams: 40.5, priority: 3 },
      { key: "dried-mint", grams: 1.5, priority: 4 },
      { key: "salt", grams: 3, priority: 4 },
      { key: "black-pepper", grams: 1.15, priority: 4 },
    ],
  },
  {
    key: "dish.lev.shakshuka", variance: "medium",
    sources: ["https://www.alphafoodie.com/healthy-easy-shakshuka/", "https://www.unicornsinthekitchen.com/easy-shakshuka-with-feta/"],
    serving: { key: "pan_half", grams: 275, en: "Half pan", ar: "نصف مقلاة" },
    notes: "Consensus of two public recipes; cherry + canned tomato grams combined to canned crushed tomato close proxy; green bell pepper proxy for red/green peppers; optional feta/chili omitted (single-source optional).",
    components: [
      { key: "crushed-tomato", grams: 547, priority: 1 },
      { key: "egg-whole", grams: 188, priority: 1 },
      { key: "green-bell-pepper", grams: 180, priority: 2 },
      { key: "onion", grams: 110, priority: 2 },
      { key: "tomato-paste", grams: 32, priority: 2 },
      { key: "olive-oil", grams: 27, priority: 3 },
      { key: "garlic", grams: 6, priority: 3 },
      { key: "paprika", grams: 2.3, priority: 4 },
      { key: "cumin", grams: 1, priority: 4 },
      { key: "salt", grams: 4.5, priority: 4 },
      { key: "black-pepper", grams: 1, priority: 4 },
    ],
  },
  {
    key: "dish.tr.simit", variance: "medium",
    sources: ["https://www.alphafoodie.com/how-to-make-simit-turkish-bagel/", "https://www.unicornsinthekitchen.com/turkish-simit-recipe/"],
    serving: { key: "ring_1", grams: 120, en: "1 simit ring", ar: "حلقة سيميت" },
    notes: "Consensus of two public recipes; grape molasses mapped to local Molasses (FNDDS/SR Legacy close proxy, 1/4 cup both); sesame, water and flour averaged; numeric salt 8 g; sugar/yeast averaged.",
    components: [
      { key: "all-purpose-flour", grams: 480, priority: 1 },
      { key: "water", grams: 350, priority: 1 },
      { key: "sesame-seeds", grams: 144, priority: 2 },
      { key: "molasses", grams: 84, priority: 2 },
      { key: "vegetable-oil", grams: 27, priority: 3 },
      { key: "yeast-dry", grams: 7, priority: 3 },
      { key: "salt", grams: 8, priority: 4 },
      { key: "sugar", grams: 6, priority: 4 },
    ],
  },
  {
    key: "dish.lev.halva", variance: "medium",
    sources: ["https://www.196flavors.com/israel-halva-with-pecans-and-almonds/", "https://www.themediterraneandish.com/halva-recipe/"],
    serving: { key: "piece_medium", grams: 60, en: "Medium piece", ar: "قطعة متوسطة" },
    notes: "Consensus of two public recipes; tahini, sugar and water averaged; lemon juice and almonds from the measured 196flavors batch only; pistachios optional in the second source and omitted except measured 196flavors almonds.",
    components: [
      { key: "tahini", grams: 360, priority: 1 },
      { key: "sugar", grams: 225, priority: 1 },
      { key: "water", grams: 98, priority: 1 },
      { key: "almonds", grams: 28, priority: 2 },
      { key: "lemon-juice", grams: 22, priority: 3 },
    ],
  },
  {
    key: "dish.lev.fattoush", variance: "medium", trustTier: "single_source_verified",
    sources: ["https://www.alphafoodie.com/traditional-lebanese-fattoush-salad/", "https://www.unicornsinthekitchen.com/fattoush-recipe/"],
    serving: { key: "bowl_medium", grams: 200, en: "Medium bowl", ar: "طبق متوسط" },
    notes: "v3.1.1 gap closure: consensus of two saved public recipes (AlphaFoodie and Unicorns in the Kitchen); pita, vegetables, herbs and dressing averaged; sumac and pomegranate molasses resolved through external ingredient evidence. External references prohibit automatic dual_source_verified promotion.",
    components: [
      { key: "pita", grams: 150, priority: 2 },
      { key: "romaine-lettuce", grams: 450, priority: 1 },
      { key: "cucumber", grams: 200, priority: 2 },
      { key: "tomato-raw", grams: 330, priority: 2 },
      { key: "radishes", grams: 80, priority: 3 },
      { key: "scallions", grams: 35, priority: 3 },
      { key: "onion", grams: 60, priority: 2 },
      { key: "red-bell-pepper", grams: 90, priority: 2 },
      { key: "parsley", grams: 30, priority: 3 },
      { key: "fresh-mint", grams: 30, priority: 3 },
      { key: "olive-oil", grams: 81, priority: 3 },
      { key: "lemon-juice", grams: 45, priority: 3 },
      { key: "pomegranate-molasses", grams: 60, priority: 3 },
      { key: "garlic", grams: 3, priority: 4 },
      { key: "sumac", grams: 3, priority: 4 },
      { key: "salt", grams: 3.5, priority: 4 },
      { key: "black-pepper", grams: 0.7, priority: 4 },
    ],
  },
  {
    key: "dish.lev.muhammara", variance: "medium", trustTier: "single_source_verified",
    sources: ["https://www.196flavors.com/syria-muhammara/", "https://www.alphafoodie.com/muhammara/"],
    serving: { key: "bowl_small", grams: 60, en: "Small bowl", ar: "طبق صغير" },
    notes: "v3.1.1 gap closure: consensus of saved 196flavors and AlphaFoodie recipes; roasted red peppers mapped to local red bell pepper close proxy; Aleppo pepper mapped to local SR Legacy 170932 close proxy; pomegranate molasses resolved through external ingredient evidence. Single-source water/garnish additions omitted.",
    components: [
      { key: "red-bell-pepper", grams: 320, priority: 1, conf: "close_proxy" },
      { key: "walnuts", grams: 120, priority: 1 },
      { key: "breadcrumbs", grams: 62.5, priority: 2 },
      { key: "olive-oil", grams: 47.25, priority: 3 },
      { key: "garlic", grams: 4.5, priority: 4 },
      { key: "lemon-juice", grams: 22.5, priority: 3 },
      { key: "cumin", grams: 1, priority: 4 },
      { key: "aleppo-pepper", grams: 5.5, priority: 4 },
      { key: "pomegranate-molasses", grams: 40, priority: 3 },
      { key: "salt", grams: 4.5, priority: 4 },
    ],
  },
  {
    key: "dish.lev.fatayer", variance: "medium", trustTier: "single_source_verified",
    sources: ["https://www.alphafoodie.com/spinach-fatayer-lebanese-spinach-pie/", "https://www.196flavors.com/fatayer/"],
    serving: { key: "piece_2", grams: 120, en: "2 hand pies", ar: "فطيرتان" },
    notes: "v3.1.1 gap closure: consensus of saved AlphaFoodie and 196flavors spinach fatayer recipes; dough and filling batches averaged; sumac and pomegranate molasses resolved through external ingredient evidence. Single-source optional cheese/cornstarch/spice additions omitted.",
    components: [
      { key: "all-purpose-flour", grams: 687.5, priority: 1 },
      { key: "water", grams: 360, priority: 1 },
      { key: "spinach", grams: 907, priority: 1 },
      { key: "onion", grams: 237.5, priority: 2 },
      { key: "olive-oil", grams: 141.75, priority: 3 },
      { key: "lemon-juice", grams: 97.5, priority: 3 },
      { key: "sumac", grams: 9.5, priority: 4 },
      { key: "pomegranate-molasses", grams: 30, priority: 3 },
      { key: "salt", grams: 27, priority: 4 },
      { key: "yeast-dry", grams: 4.5, priority: 4 },
      { key: "sugar", grams: 14.5, priority: 4 },
    ],
  },
  {
    key: "dish.lev.atayef", variance: "medium", trustTier: "single_source_verified",
    sources: ["https://www.alphafoodie.com/qatayef/", "https://www.unicornsinthekitchen.com/qatayef-recipe/"],
    serving: { key: "piece_3", grams: 120, en: "3 pieces", ar: "3 قطع" },
    notes: "v3.1.1 gap closure: consensus of saved AlphaFoodie and Unicorns in the Kitchen qatayef recipes; batter, syrup and walnut filling averaged; ashta dairy filling taken from AlphaFoodie (single source); mahlab below 1% batch weight review threshold; rose/orange blossom water and mahlab resolved through external ingredient evidence. Unquantified frying oil excluded.",
    components: [
      { key: "all-purpose-flour", grams: 250, priority: 1 },
      { key: "semolina-fine", grams: 37.5, priority: 2 },
      { key: "water", grams: 720, priority: 1 },
      { key: "sugar", grams: 414.5, priority: 1 },
      { key: "milk-whole", grams: 490, priority: 1 },
      { key: "heavy-cream", grams: 120, priority: 2 },
      { key: "cornstarch", grams: 24, priority: 3 },
      { key: "milk-powder", grams: 10, priority: 3 },
      { key: "yeast-dry", grams: 1.5, priority: 4 },
      { key: "baking-powder", grams: 3, priority: 4 },
      { key: "salt", grams: 0.75, priority: 4 },
      { key: "mahlab", grams: 1.25, priority: 4 },
      { key: "rose-orange-blossom-water", grams: 16, priority: 4 },
      { key: "walnuts", grams: 150, priority: 2 },
      { key: "cinnamon", grams: 1.3, priority: 4 },
    ],
  },
  {
    key: "dish.lev.musakhan", variance: "medium", trustTier: "single_source_verified",
    sources: ["https://www.196flavors.com/musakhan/", "https://www.alphafoodie.com/musakhan-sumac-chicken/"],
    serving: { key: "plate_medium", grams: 300, en: "Medium plate", ar: "طبق متوسط" },
    notes: "v3.1.1 gap closure: consensus of saved 196flavors and AlphaFoodie musakhan recipes; bone-in chicken 25% refuse excluded; boiling/poaching water excluded; sumac resolved through external ingredient evidence; flatbread mapped to local pita close proxy.",
    components: [
      { key: "chicken-thigh", grams: 1000, priority: 1, refuse: 25 },
      { key: "onion", grams: 770, priority: 2 },
      { key: "olive-oil", grams: 169, priority: 3 },
      { key: "sumac", grams: 56, priority: 3 },
      { key: "pine-nuts", grams: 30, priority: 2 },
      { key: "pita", grams: 350, priority: 2 },
      { key: "garlic", grams: 12, priority: 4 },
      { key: "lemon-juice", grams: 75, priority: 3 },
      { key: "allspice", grams: 4.4, priority: 4 },
      { key: "cumin", grams: 2, priority: 4 },
      { key: "cardamom", grams: 2, priority: 4 },
      { key: "cinnamon", grams: 2.6, priority: 4 },
      { key: "ground-coriander", grams: 1.8, priority: 4 },
      { key: "black-pepper", grams: 2, priority: 4 },
      { key: "salt", grams: 18, priority: 4 },
      { key: "bay-leaf", grams: 0.6, priority: 4 },
    ],
  },
  {
    key: "dish.lev.freekeh-soup", variance: "medium", trustTier: "single_source_verified",
    sources: ["https://www.themediterraneandish.com/chicken-freekeh-soup/"],
    serving: { key: "bowl_medium", grams: 350, en: "Medium bowl", ar: "طبق متوسط" },
    notes: "v3.1.1 gap closure: single saved The Mediterranean Dish chicken freekeh soup recipe; dry freekeh 1.5 cups = 240 g declared dry_grain and mapped close_proxy to local SR Legacy 170688; unquantified salt omitted; liquid_phase_grams remains NULL (unmeasured).",
    components: [
      { key: "freekeh", grams: 240, priority: 1, cookingState: "dry_grain" },
      { key: "onion", grams: 110, priority: 2 },
      { key: "celery", grams: 80, priority: 2 },
      { key: "carrots", grams: 140, priority: 2 },
      { key: "garlic", grams: 12, priority: 3 },
      { key: "olive-oil", grams: 40.5, priority: 3 },
      { key: "crushed-tomato", grams: 411, priority: 2, conf: "close_proxy" },
      { key: "chicken-stock", grams: 1440, priority: 1 },
      { key: "black-pepper", grams: 2.3, priority: 4 },
      { key: "paprika", grams: 2.3, priority: 4 },
      { key: "cumin", grams: 1.5, priority: 4 },
      { key: "thyme-fresh", grams: 2.5, priority: 4 },
      { key: "chicken-breast", grams: 567, priority: 1 },
      { key: "parsley", grams: 15, priority: 3 },
    ],
  },
  {
    key: "dish.lev.maamoul", variance: "medium", trustTier: "single_source_verified",
    sources: ["https://www.196flavors.com/maamoul/", "https://www.themediterraneandish.com/maamoul-date-filled-cookies/"],
    serving: { key: "piece_2", grams: 80, en: "2 cookies", ar: "قطعتان" },
    notes: "v3.1.1 gap closure: consensus of saved 196flavors and The Mediterranean Dish maamoul recipes; durum/semolina flour, butter/ghee, sugar, milk and date paste averaged; rose/orange blossom water and mahlab resolved through external ingredient evidence; mahlab 5 g is below 1% batch weight review threshold; single-source egg/nut additions omitted.",
    components: [
      { key: "semolina-fine", grams: 297, priority: 1 },
      { key: "all-purpose-flour", grams: 218.5, priority: 1 },
      { key: "butter", grams: 195, priority: 2, conf: "close_proxy" },
      { key: "sugar", grams: 79, priority: 2 },
      { key: "milk-whole", grams: 45.5, priority: 3 },
      { key: "rose-orange-blossom-water", grams: 35, priority: 4 },
      { key: "mahlab", grams: 5, priority: 4 },
      { key: "dates", grams: 255, priority: 1 },
    ],
  },
  {
    key: "dish.lev.baklava", variance: "medium", trustTier: "single_source_verified",
    sources: ["https://www.196flavors.com/baklava/"],
    serving: { key: "piece_1", grams: 60, en: "1 piece", ar: "قطعة" },
    notes: "v3.1.1 gap closure: single saved 196flavors Ottoman baklava recipe with numeric phyllo, nuts, butter, syrup and rose water quantities; second page was baklava bark (different form) and was not merged; rose/orange blossom water resolved through external ingredient evidence.",
    components: [
      { key: "phyllo", grams: 340, priority: 1 },
      { key: "pistachios", grams: 255, priority: 1 },
      { key: "almonds", grams: 170, priority: 2 },
      { key: "walnuts", grams: 170, priority: 2 },
      { key: "ghee", grams: 256, priority: 2 },
      { key: "sugar", grams: 237.5, priority: 2 },
      { key: "cinnamon", grams: 5.2, priority: 4 },
      { key: "rose-orange-blossom-water", grams: 75, priority: 4 },
      { key: "water", grams: 240, priority: 3 },
      { key: "honey", grams: 113, priority: 2 },
      { key: "lemon-juice", grams: 45, priority: 3 },
    ],
  },
  {
    key: "dish.lev.sumac", variance: "low", trustTier: "single_source_verified",
    sources: ["EXTERNAL_REFERENCE_SUMAC"],
    serving: { key: "tsp_1", grams: 3, en: "1 teaspoon", ar: "ملعقة صغيرة" },
    notes: "v3.1.1 gap closure: single-ingredient sumac spice dish resolved from external ingredient evidence (cmp.sumac); no local USDA FDC exists and no FDC or URL is fabricated; single component share is 100%.",
    components: [
      { key: "sumac", grams: 100, priority: 1 },
    ],
  },
  {
    key: "dish.gulf.machboos", variance: "medium", trustTier: "dual_source_verified",
    sources: ["https://www.unicornsinthekitchen.com/machboos/", "https://www.hungrypaprikas.com/chicken-machboos/"],
    serving: { key: "plate_large", grams: 400, en: "Large plate", ar: "طبق كبير" },
    notes: "v3.2 quick-wins: dual-source consensus of saved Unicorns in the Kitchen (20 ingredients, sha256 ca5d61d1...) and Hungry Paprikas Chicken Machboos (19 ingredients, sha256 7993254a...) pages; domain-independent, semantic title gate passed, quantities parseable. Both are chicken-and-rice machboos/kabsa variants; chicken, basmati rice, onion, garlic, oil, tomato paste, spices, raisins and almonds averaged. Bone-in chicken 25% refuse excluded. Single-source tomato sauce (HP), olive oil and turmeric (UiK) plus unquantified cooking water and dried limes (absent from local usda_foods; no external evidence entry) omitted; no FDC or URL fabricated.",
    components: [
      { key: "chicken-thigh", grams: 1500, priority: 1, refuse: 25 },
      { key: "rice-long", grams: 650, priority: 1 },
      { key: "onion", grams: 375, priority: 2 },
      { key: "garlic", grams: 15, priority: 2 },
      { key: "vegetable-oil", grams: 81.7, priority: 3 },
      { key: "tomato-paste", grams: 48, priority: 2 },
      { key: "cinnamon", grams: 8.5, priority: 4 },
      { key: "cardamom", grams: 2.8, priority: 4 },
      { key: "allspice", grams: 1.1, priority: 4 },
      { key: "black-pepper", grams: 0.725, priority: 4 },
      { key: "salt", grams: 12, priority: 4 },
      { key: "bay-leaf", grams: 0.5, priority: 4 },
      { key: "raisins-golden", grams: 50, priority: 2 },
      { key: "almonds", grams: 35, priority: 2 },
    ],
  },
  {
    key: "dish.ma.couscous", variance: "high", trustTier: "single_source_verified",
    sources: ["https://tasteofmaroc.com/moroccan-couscous-with-seven-vegetables/"],
    serving: { key: "plate_large", grams: 350, en: "Large plate", ar: "طبق كبير" },
    notes: "v3.2 quick-wins: single authoritative source Taste of Maroc Moroccan Couscous with Seven Vegetables (39 JSON-LD ingredients, saved fetched/couscous-www-tasteofmaroc-com-moroccan-couscous-.html, sha256 fc67ea17...). Second candidate unicornsinthekitchen.com/how-to-cook-couscous/ (sha256 3ec35d6b...) is a plain steamed-couscous side (4 ingredients, no meat/vegetables) and failed composition compatibility against the seven-vegetable/royal aliases; tasteofmaroc how-to-steam-couscous page has 0 extracted recipe quantities; Allrecipes vegetarian outlier excluded as high-variance. Therefore single_source_verified with explicit audit note, not dual. Ranged vegetable counts take midpoints; lamb on bone 25% refuse excluded; boiling/steaming water, unquantified herb handful and saffron pinch, and optional smen/orange flower water omitted; no FDC or URL fabricated.",
    components: [
      { key: "lamb-stew", grams: 1000, priority: 1, refuse: 25 },
      { key: "couscous-dry", grams: 1000, priority: 1 },
      { key: "onion", grams: 705, priority: 2 },
      { key: "tomato-raw", grams: 600, priority: 2 },
      { key: "olive-oil", grams: 108, priority: 3 },
      { key: "salt", grams: 42, priority: 4 },
      { key: "butter", grams: 56, priority: 2 },
      { key: "ginger", grams: 5.8, priority: 4 },
      { key: "black-pepper", grams: 8.05, priority: 4 },
      { key: "turmeric", grams: 3.75, priority: 4 },
      { key: "cinnamon", grams: 1.3, priority: 4 },
      { key: "chickpeas-dry", grams: 100, priority: 1 },
      { key: "cabbage-green", grams: 500, priority: 2 },
      { key: "turnips", grams: 420, priority: 2 },
      { key: "carrots", grams: 540, priority: 2 },
      { key: "acorn-squash", grams: 400, priority: 2 },
      { key: "zucchini", grams: 450, priority: 2 },
      { key: "chili-green", grams: 37.5, priority: 3, conf: "close_proxy" },
      { key: "fava-beans", grams: 150, priority: 2, conf: "close_proxy" },
      { key: "sweet-potato", grams: 375, priority: 2 },
      { key: "bottle-gourd", grams: 500, priority: 2, conf: "close_proxy" },
      { key: "raisins-golden", grams: 75, priority: 2 },
    ],
  },
  {
    key: "dish.gulf.laban-drink", variance: "low", trustTier: "single_source_verified",
    sources: ["local_usda_food:172225"],
    serving: { key: "glass_medium", grams: 200, en: "Medium glass", ar: "كوب متوسط" },
    notes: "v3.2 quick-wins: single-item dish mapped by local usda_foods-only search to close proxy SR Legacy 172225 (Milk, buttermilk, fluid, whole, per 100g); no local entry for laban/ayran/yogurt drink exists; cultured buttermilk is the defensible local close proxy. Single component share 100%; no Branded rows; no FDC or URL fabricated.",
    components: [
      { key: "buttermilk", grams: 100, priority: 1, conf: "close_proxy" },
    ],
  },
];

function loadTranslations(key) {
  const rows = db.prepare(`SELECT l.locale_code, t.field, t.value, t.translation_status FROM translations t JOIN locales l ON l.locale_id=t.locale_id WHERE t.entity_type='dish' AND t.entity_key=? ORDER BY t.translation_id`).all(key);
  const out = {};
  for (const locale of ["en", "ar"]) {
    const lr = rows.filter((r) => r.locale_code === locale);
    const primary = lr.find((r) => r.field === "canonical_name");
    if (!primary) continue;
    out[locale] = {
      canonical_name: primary.value,
      aliases: lr.filter((r) => r.field === "alias").map((r) => r.value),
      cooking_notes: lr.filter((r) => r.field === "cooking_notes").map((r) => r.value).join(" "),
      translation_status: primary.translation_status,
    };
  }
  return out;
}

const upgraded = [];
for (const dish of DISHES) {
  const row = db.prepare("SELECT * FROM dishes WHERE canonical_key = ?").get(dish.key);
  if (!row) throw new Error(`missing ${dish.key}`);
  const existingSum = db.prepare("SELECT COALESCE(SUM(share_pct),0) s FROM dish_components WHERE dish_id=?").get(row.dish_id).s;
  if (row.record_kind === "full" && Math.abs(existingSum - 100) <= 0.05) continue;
  const components = buildComponents(dish.components);
  const rawBatch = Math.round(dish.components.reduce((s, c) => s + c.grams * (1 - (c.refuse ?? 0) / 100), 0) * 10) / 10;
  const evidenceComponentKeys = [...new Set(components.map((c) => c.canonical_key).filter((k) => ["cmp.freekeh", "cmp.aleppo-pepper", "cmp.sumac", "cmp.pomegranate-molasses", "cmp.mahlab", "cmp.rose-orange-blossom-water"].includes(k)))];
  const hasExternalReference = components.some((c) => c.usda_mapping.lookup_source === "external_reference");
  let trustTier = dish.trustTier ?? "dual_source_verified";
  if (hasExternalReference) trustTier = "single_source_verified";
  const dualPromotionBlockedReason = hasExternalReference ? "external_reference_without_local_fdc_prohibits_auto_dual_promotion" : null;
  const payload = {
    catalog_entries: [], locale_priority: ["en", "ar"], required_locales: ["en", "ar"], optional_locales: [],
    id: row.slug, canonical_key: dish.key, dish_family_key: row.dish_family_key, variant_of: row.variant_of,
    dish_type: row.dish_type, regions: JSON.parse(row.regions_json || "[]"), translations: loadTranslations(dish.key),
    boiling_water_excluded: true,
    batch: {
      raw_or_input_batch_grams: rawBatch, cooked_batch_grams: rawBatch, default_serving_grams: dish.serving.grams,
      dominant_yield_type: "mixed",
      serving_units: [{ unit_key: dish.serving.key, grams: dish.serving.grams, is_default: true, translations: { en: { label: dish.serving.en }, ar: { label: dish.serving.ar } } }],
    },
    components, decomposed_sub_recipes: [],
  };
  const envelope = {
    schema_version: "2.2", mode: "ingest_new", usda_release_version: { ...USDA_RELEASE }, missing_micronutrient_policy: "propagate_null_partial", payload,
    audit: {
      run_meta: { prompt_version: "2.2", model_id: "v25-production", input_hash: createHash("sha256").update(JSON.stringify(payload)).digest("hex"), retry_count: 0 },
      storage_plan: { ...STORAGE_PLAN, tables_affected: [...STORAGE_PLAN.tables_affected] },
      sources: dish.sources.map((url) => ({
        name: /^https?:\/\//i.test(url)
          ? new URL(url).hostname
          : url.startsWith("local_usda_food:")
            ? "local_usda_foods"
            : "external_ingredient_evidence",
        url,
        locale: "en",
        fetch_method: url.startsWith("local_usda_food:") ? "legacy_payload" : "direct_search",
      })),
      resource_usage: { direct_search_queries: 0, chromium_install_invoked: false, chromium_pages_loaded: 0 },
      recipe_variance: dish.variance,
      migration_meta: {
        rf_source: "eurofir",
        trust_tier: trustTier,
        provenance_flag: trustTier === "single_source_verified" ? (hasExternalReference ? "SINGLE_SOURCE_EXTERNAL_EVIDENCE_PROXY" : "SINGLE_SOURCE_CONDITIONAL") : "DUAL_SOURCE_CONSENSUS",
        external_evidence_components: evidenceComponentKeys,
        dual_source_promotion_blocked_reason: dualPromotionBlockedReason,
        yield_factor: { scope: "recipe", applied: false, factor: null, raw_batch_grams: rawBatch, cooked_batch_grams: rawBatch, status: "cooking_yield_not_measured_mirrors_input" },
        retention_factors: { scope: "component", source: "eurofir", applied: false, factors: null, status: "metadata_only_not_recipe_weight" },
      },
      dedup_decisions: [{ decision: "preserved_verified", canonical_key: dish.key }],
      blocking_question: null,
      validation_checks: { ...emptyValidation(), notes: [dish.notes, "cooked_batch_grams mirrors net input batch; cooking yield not measured.", "liquid_phase_grams NULL (unmeasured).", `rf_source=eurofir; trust_tier=${trustTier}.`] },
    },
  };
  const check = validateEnvelope(envelope);
  if (!check.ok) throw new Error(`${dish.key} invalid: ${JSON.stringify(check.issues)}`);
  insertEnvelope(db, envelope, { recordKind: "full" });
  db.prepare("UPDATE dishes SET trust_tier = ? WHERE canonical_key = ?").run(trustTier, dish.key);
  db.prepare("UPDATE review_queue SET status='resolved', resolved_at=datetime('now'), updated_at=datetime('now') WHERE canonical_key = ?").run(dish.key);
  upgraded.push({ canonical_key: dish.key, trust_tier: trustTier, components: components.length, sources: dish.sources.length, external_evidence_components: evidenceComponentKeys, has_external_reference: hasExternalReference, raw_batch_grams: rawBatch, share_sum: Number(components.reduce((s, c) => s + c.share_pct, 0).toFixed(2)) });
  console.log("upgraded", dish.key, rawBatch, trustTier);
}

// Record Phase 1 semantic gate outcomes for all 20 retrieved-not-decomposed items.
const outcomes = {
  "dish.ir.shirazi-salad": { outcome: "upgraded", trust_tier: "dual_source_verified", valid_sources: 2 },
  "dish.lev.shakshuka": { outcome: "upgraded", trust_tier: "dual_source_verified", valid_sources: 2 },
  "dish.tr.simit": { outcome: "upgraded", trust_tier: "dual_source_verified", valid_sources: 2 },
  "dish.eg.roz-bel-laban": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["rice pudding and Persian sholeh zard are different recipes"] },
  "dish.eg.warak-enab": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["jar-leaf rice rolls and fresh dolma use different rice/spice profiles"] },
  "dish.lev.fattoush": { outcome: "rejected", reason: "mapping-gap", semantic_rejections: [], note: "sumac and pomegranate molasses absent from local usda_foods (dataset_gap)" },
  "dish.lev.muhammara": { outcome: "rejected", reason: "mapping-gap", semantic_rejections: [], note: "pomegranate molasses and Aleppo pepper absent locally (dataset_gap)" },
  "dish.lev.manakish-zaatar": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["grilled zaatar chicken page is off-family for manakish"] },
  "dish.lev.manakish-cheese": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["honeycomb bread is off-family for cheese manakish"] },
  "dish.lev.fatayer": { outcome: "rejected", reason: "mapping-gap", semantic_rejections: [], note: "sumac absent from local usda_foods (dataset_gap)" },
  "dish.lev.shawarma": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["chicken and lamb shawarma are different protein variants"] },
  "dish.lev.atayef": { outcome: "rejected", reason: "mapping-gap", semantic_rejections: [], note: "rose/orange blossom water and mahlab absent locally (dataset_gap)" },
  "dish.lev.sumac": { outcome: "rejected", reason: "mapping-gap", semantic_rejections: ["pages are sumac-using recipes, not sumac spice; sumac absent locally"], note: "sumac absent from local usda_foods (dataset_gap)" },
  "dish.lev.baharat": { outcome: "special_hold", reason: "special_categories_hold", semantic_rejections: ["fish baharat blend differs from Lebanese 7-spice blend"], note: "spice blend held outside standard_dishes coverage" },
  "dish.lev.maqluba": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["lamb-shank stovetop and chicken-oven maqluba are different protein/method variants"] },
  "dish.lev.maamoul": { outcome: "rejected", reason: "mapping-gap", semantic_rejections: [], note: "orange blossom water and mahlab absent locally (dataset_gap)" },
  "dish.lev.baklava": { outcome: "rejected", reason: "mapping-gap", semantic_rejections: [], note: "rose/orange blossom water absent locally (dataset_gap)" },
  "dish.ir.tahdig": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["plain tahdig and fish tahdig are different variants"] },
  "dish.ir.doogh": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["abdoogh khiar yogurt soup differs from plain doogh"], note: "single credible low-variance doogh page retained for single-source trust tier" },
  "dish.tr.pide": { outcome: "rejected", reason: "missing-second-source", semantic_rejections: ["plain no-knead pide dough and filled pide are different variants"] },
};
for (const u of upgraded) {
  if (outcomes[u.canonical_key]?.reason === "mapping-gap" || u.has_external_reference || !outcomes[u.canonical_key]) {
    outcomes[u.canonical_key] = {
      outcome: "upgraded",
      trust_tier: u.trust_tier,
      valid_sources: u.sources,
      semantic_rejections: [],
      note: "v3.2 quick-wins closeout: verified consensus/local source promoted the dish to full",
      external_evidence_components: u.external_evidence_components,
    };
  }
}
const gatePath = path.join(OUT, "v25-semantic-gate.json");
const previousGate = fs.existsSync(gatePath) ? JSON.parse(fs.readFileSync(gatePath, "utf8")) : null;
const pendingDrain = db.prepare("SELECT COUNT(*) c FROM review_queue WHERE status='pending' AND review_reasons_json LIKE '%retrieved-not-decomposed%'").get().c;
const mergedUpgraded = [
  ...(previousGate?.upgraded ?? []).filter((prev) => !upgraded.some((u) => u.canonical_key === prev.canonical_key)),
  ...upgraded,
];
fs.writeFileSync(gatePath, JSON.stringify({ generated_at: new Date().toISOString(), total: Object.keys(outcomes).length, upgraded: mergedUpgraded, outcomes, drain_check: { saved_pages_remaining_retrieved_not_decomposed: pendingDrain, share_pct_rule: "100.0% +/- 0.05", rf_source: "eurofir", yf_rf_separated: true } }, null, 2));
console.log(JSON.stringify({ upgraded, pendingDrain }, null, 2));
db.close();
