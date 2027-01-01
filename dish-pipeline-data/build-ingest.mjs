// Build ingest_new batch envelopes from verified recipe sources and local USDA mappings.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { emptyValidation, STORAGE_PLAN, USDA_RELEASE, buildReviewEnvelope } from "../scripts/dishPipeline/envelope.mjs";
import { validateEnvelope } from "../scripts/dishPipeline/schema.mjs";

const LIB = {
  "chickpeas-cooked": { en: "Cooked chickpeas", ar: "حمص مسلوق", fdc: 2707416, state: "cooked", entry: "cooked_only", method: "boiling", group: "legumes", conf: "close_proxy", lookup: "local_usda_alias", hint: "Chickpeas, from dried, no added fat" },
  "chickpeas-canned": { en: "Canned chickpeas, drained", ar: "حمص معلّب مصفّى", fdc: 2707418, state: "cooked", entry: "cooked_only", method: "boiling", group: "legumes", conf: "close_proxy", lookup: "local_usda_alias", hint: "Chickpeas, from canned, no added fat" },
  "chickpeas-dry": { en: "Dried chickpeas, soaked", ar: "حمص حب يابس منقوع", fdc: 2644282, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "legumes", conf: "exact", lookup: "local_usda_exact", hint: "Chickpeas, (garbanzo beans, bengal gram), dry" },
  "tahini": { en: "Tahini (sesame paste)", ar: "طحينة", fdc: 2707587, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "other", conf: "exact", lookup: "local_usda_exact", hint: "Tahini" },
  "olive-oil": { en: "Olive oil", ar: "زيت زيتون", fdc: 2710186, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "oils_fats", conf: "exact", lookup: "local_usda_exact", hint: "Olive oil" },
  "lemon-juice": { en: "Lemon juice", ar: "عصير ليمون", fdc: 167747, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "fruits", conf: "exact", lookup: "local_usda_exact", hint: "Lemon juice, raw" },
  "garlic": { en: "Garlic", ar: "ثوم", fdc: 169230, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Garlic, raw" },
  "salt": { en: "Salt", ar: "ملح", fdc: 746775, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Salt, table, iodized" },
  "cumin": { en: "Ground cumin", ar: "كمون", fdc: 170923, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, cumin seed" },
  "ground-coriander": { en: "Ground coriander", ar: "كزبرة مطحونة", fdc: 170922, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, coriander seed" },
  "parsley": { en: "Fresh parsley", ar: "بقدونس", fdc: 170416, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Parsley, fresh" },
  "cilantro": { en: "Fresh cilantro", ar: "كزبرة خضراء", fdc: 169997, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Coriander (cilantro) leaves, raw" },
  "onion": { en: "Onion", ar: "بصل", fdc: 170000, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Onions, raw" },
  "onion-fried": { en: "Onion, fried", ar: "بصل مقلي", fdc: 170000, state: "cooked", entry: "raw_only", method: "frying", group: "vegetables", conf: "close_proxy", lookup: "local_usda_alias", hint: "Onions, raw (fried at home)" },
  "onion-grated": { en: "Onion, grated", ar: "بصل مبشور", fdc: 170000, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Onions, raw" },
  "tomato-sauce": { en: "Tomato sauce", ar: "صلصة طماطم", fdc: 169074, state: "cooked", entry: "cooked_only", method: "simmering", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Tomato sauce, canned, no salt added" },
  "tomato-crushed": { en: "Crushed tomatoes", ar: "طماطم مهروسة معلبة", fdc: 170501, state: "cooked", entry: "cooked_only", method: "simmering", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Tomatoes, crushed, canned" },
  "tomato-raw": { en: "Fresh tomatoes", ar: "طماطم طازجة", fdc: 170457, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Tomatoes, red, ripe, raw" },
  "tomato-paste": { en: "Tomato paste", ar: "معجون طماطم", fdc: 2685580, state: "cooked", entry: "cooked_only", method: "simmering", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Tomato, paste, canned, without salt added" },
  "lentils-dry": { en: "Brown lentils, dry", ar: "عدس بني يابس", fdc: 2644283, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "legumes", conf: "exact", lookup: "local_usda_exact", hint: "Lentils, dry" },
  "green-lentils-dry": { en: "Green lentils, dry", ar: "عدس أخضر يابس", fdc: 2644283, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "legumes", conf: "close_proxy", lookup: "local_usda_alias", hint: "Lentils, dry" },
  "red-lentils-dry": { en: "Red lentils, dry", ar: "عدس أحمر يابس", fdc: 174284, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "legumes", conf: "exact", lookup: "local_usda_exact", hint: "Lentils, pink or red, raw" },
  "rice-medium": { en: "Medium-grain white rice, raw", ar: "أرز أبيض متوسط الحبة", fdc: 168879, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "cereals_grains", conf: "exact", lookup: "local_usda_exact", hint: "Rice, white, medium-grain, raw, enriched" },
  "elbow-macaroni": { en: "Elbow macaroni, dry", ar: "مكرونة مرمرية يابسة", fdc: 169736, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "cereals_grains", conf: "close_proxy", lookup: "local_usda_alias", hint: "Pasta, dry, enriched" },
  "vinegar": { en: "Distilled white vinegar", ar: "خل أبيض", fdc: 172237, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "other", conf: "exact", lookup: "local_usda_exact", hint: "Vinegar, distilled" },
  "vegetable-oil": { en: "Vegetable oil", ar: "زيت نباتي", fdc: 2710180, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "oils_fats", conf: "exact", lookup: "local_usda_exact", hint: "Vegetable oil, NFS" },
  "all-purpose-flour": { en: "All-purpose flour", ar: "دقيق متعدد الاستخدامات", fdc: 168894, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "cereals_grains", conf: "exact", lookup: "local_usda_exact", hint: "Wheat flour, white, all-purpose, enriched, bleached" },
  "water": { en: "Water", ar: "ماء", fdc: 2710707, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "other", conf: "exact", lookup: "local_usda_exact", hint: "Water, tap" },
  "green-chile": { en: "Green chile pepper", ar: "فلفل أخضر حار", fdc: 168576, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Peppers, jalapeno, raw" },
  "cardamom": { en: "Ground cardamom", ar: "حبهان مطحون", fdc: 170919, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, cardamom" },
  "black-pepper": { en: "Ground black pepper", ar: "فلفل أسود مطحون", fdc: 170931, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, pepper, black" },
  "chickpea-flour": { en: "Chickpea flour", ar: "دقيق حمص", fdc: 174288, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "legumes", conf: "exact", lookup: "local_usda_exact", hint: "Chickpea flour (besan)" },
  "baking-soda": { en: "Baking soda", ar: "بيكربونات الصودا", fdc: 175040, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "other", conf: "exact", lookup: "local_usda_exact", hint: "Leavening agents, baking soda" },
  "cayenne": { en: "Cayenne pepper", ar: "فلفل كايين", fdc: 170932, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, pepper, red or cayenne" },
  "cucumber": { en: "Cucumber", ar: "خيار", fdc: 168409, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Cucumber, with peel, raw" },
  "scallions": { en: "Scallions (green onions)", ar: "بصل أخضر", fdc: 170005, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Onions, spring or scallions, raw" },
  "mint": { en: "Fresh mint", ar: "نعناع", fdc: 173475, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "close_proxy", lookup: "local_usda_alias", hint: "Spearmint, fresh" },
  "bulgur-dry": { en: "Bulgur wheat, dry", ar: "برغل يابس", fdc: 170688, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "cereals_grains", conf: "exact", lookup: "local_usda_exact", hint: "Bulgur, dry" },
  "celery": { en: "Celery", ar: "كرفس", fdc: 169988, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Celery, raw" },
  "carrot": { en: "Carrot", ar: "جزر", fdc: 170393, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Carrots, raw" },
  "ginger": { en: "Ground ginger", ar: "زنجبيل مطحون", fdc: 170926, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, ginger, ground" },
  "turmeric": { en: "Ground turmeric", ar: "كركم مطحون", fdc: 172231, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, turmeric, ground" },
  "cinnamon": { en: "Ground cinnamon", ar: "قرفة مطحونة", fdc: 171320, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, cinnamon, ground" },
  "paprika": { en: "Paprika", ar: "بابريكا", fdc: 171329, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, paprika" },
  "honey": { en: "Honey", ar: "عسل", fdc: 169640, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "other", conf: "exact", lookup: "local_usda_exact", hint: "Honey" },
  "chicken-stock": { en: "Chicken stock", ar: "مرق دجاج", fdc: 172884, state: "cooked", entry: "cooked_only", method: "simmering", group: "meat_poultry", conf: "close_proxy", lookup: "local_usda_alias", hint: "Soup, stock, chicken, home-prepared" },
  "vegetable-stock": { en: "Vegetable broth", ar: "مرق خضار", fdc: 171583, state: "cooked", entry: "cooked_only", method: "simmering", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Soup, vegetable broth, ready to serve" },
  "molokhia": { en: "Minced molokhia (jute mallow)", ar: "ملوخية مفرومة", fdc: 168419, state: "raw", entry: "raw_only", method: "boiling", group: "vegetables", conf: "close_proxy", lookup: "local_usda_alias", hint: "Jute, potherb, raw" },
  "ghee": { en: "Ghee (clarified butter)", ar: "سمنة", fdc: 171314, state: "raw", entry: "raw_only", method: "raw_no_heat", group: "oils_fats", conf: "exact", lookup: "local_usda_exact", hint: "Butter, Clarified butter (ghee)" },
};

const SEASONING = new Set(["salt", "cumin", "ground-coriander", "black-pepper", "cardamom", "cayenne", "paprika", "ginger", "turmeric", "cinnamon", "olive-oil", "vegetable-oil", "ghee", "tahini", "vinegar", "honey", "baking-soda", "lemon-juice", "garlic", "chickpea-flour", "tomato-paste"]);
const FRY_OIL_KEYS = new Set(["frying-oil-absorbed"]);

function buildComponents(list) {
  const total = list.reduce((sum, item) => sum + item.grams, 0);
  const shares = list.map((item) => Math.round((item.grams / total) * 10000) / 100);
  const diff = Math.round((100 - shares.reduce((a, b) => a + b, 0)) * 100) / 100;
  if (Math.abs(diff) >= 0.01) {
    const maxIndex = shares.indexOf(Math.max(...shares));
    shares[maxIndex] = Math.round((shares[maxIndex] + diff) * 100) / 100;
  }
  return list.map((item, index) => {
    const base = item.frying ? {
      en: "Absorbed frying oil", ar: "زيت قلي مُمتص", fdc: 2710180, state: "cooked", entry: "raw_only", method: "deep_frying", group: "oils_fats", conf: "loose_proxy", lookup: "local_usda_alias", hint: "Vegetable oil, NFS (absorbed share only)",
    } : LIB[item.key];
    if (!base) throw new Error(`unknown component key ${item.key}`);
    const role = item.role ?? (SEASONING.has(item.key) || item.frying ? "seasoning_or_fat" : "main");
    const fdc = Array.isArray(base.fdc) ? base.fdc : [base.fdc];
    const dataset = { 2644282: "Foundation", 169230: "Foundation", 746775: "Foundation", 170501: "Foundation", 2685580: "Foundation", 2644283: "Foundation", 168409: "Foundation", 169988: "Foundation" }[fdc[0]] ?? "SR Legacy";
    return {
      component_id: `cmp_${String(index + 1).padStart(2, "0")}_${item.key.replace(/[^a-z0-9]+/gi, "_")}`,
      canonical_key: `cmp.${item.key}`,
      translations: {
        en: { name: base.en, translation_status: "verified" },
        ar: { name: base.ar, translation_status: "verified" },
      },
      role,
      lock_by_default: role === "seasoning_or_fat",
      share_pct: shares[index],
      batch_grams: item.grams,
      ui_bounds: { min_share_pct: 0, max_share_pct: 100, step_grams: 5 },
      rebalance_policy: { rebalance_priority: role === "main" ? (item.priority ?? 2) : 5, allow_auto_unlock_fallback: true },
      cooking_method_tag: item.method ?? base.method,
      rf_food_group: base.group,
      refuse_pct_excluded: 0,
      fat_drain_applied: false,
      usda_mapping: {
        fdc_reference_hint: base.hint,
        candidate_fdc_ids: fdc,
        dataset_preference: dataset,
        usda_entry_state: base.entry,
        state: base.state,
        reference_grams_for_usda: item.grams,
        is_frying_oil_absorbed: Boolean(item.frying),
        lookup_source: base.lookup,
        mapping_confidence: base.conf,
        local_check_passed: false,
        gap_flag: null,
      },
    };
  });
}

const DISHES = [
  {
    key: "dish.eg.koshari", slug: "koshari", family: "family.koshari", variant: null, type: "composite", regions: ["EG"],
    en: "Koshari", ar: "كشري", enAliases: ["Kushari", "Koshary", "Egyptian koshari"], arAliases: ["كشرى"],
    notesEn: "Consensus of two public recipes; frying oil counts absorbed share only; drained boiling water excluded.", notesAr: "متوسط وصفتين منشورتين؛ يُحسب فقط الزيت الممتص؛ يُستبعد ماء السلق المصفّى.",
    serving: { key: "bowl_medium", grams: 300, en: "Medium bowl", ar: "طبق متوسط" }, variance: "medium",
    sources: ["https://www.themediterraneandish.com/egyptian-koshari/", "https://www.196flavors.com/egypt-koshari/"],
    components: [
      { key: "lentils-dry", grams: 240, priority: 1, method: "boiling" },
      { key: "rice-medium", grams: 230, priority: 1, method: "boiling" },
      { key: "elbow-macaroni", grams: 280, priority: 1, method: "boiling" },
      { key: "chickpeas-canned", grams: 250, priority: 2, method: "boiling" },
      { key: "tomato-sauce", grams: 770, priority: 2, method: "simmering" },
      { key: "onion-fried", grams: 270, priority: 2, method: "frying" },
      { key: "onion-grated", grams: 90, priority: 2, method: "raw_no_heat" },
      { key: "garlic", grams: 18, method: "frying" },
      { key: "olive-oil", grams: 40, method: "raw_no_heat" },
      { key: "vinegar", grams: 60, method: "raw_no_heat" },
      { key: "cumin", grams: 12, method: "simmering" },
      { key: "ground-coriander", grams: 6, method: "simmering" },
      { key: "cayenne", grams: 2, method: "simmering" },
      { key: "salt", grams: 12, method: "raw_no_heat" },
      { key: "black-pepper", grams: 2, method: "raw_no_heat" },
      { key: "frying", grams: 20, frying: true },
    ],
  },
  {
    key: "dish.lev.hummus", slug: "hummus", family: "family.hummus", variant: null, type: "composite", regions: ["LB", "SY", "JO", "PS"],
    en: "Hummus", ar: "حمص", enAliases: ["Hummus bi tahini", "Houmous"], arAliases: ["حمص بطحينة"],
    notesEn: "Consensus of three public recipes; olive oil includes blender oil and topping.", notesAr: "متوسط ثلاث وصفات منشورة؛ زيت الزيتون يشمل زيت الخلاط والتزيين.",
    serving: { key: "bowl_small", grams: 60, en: "Small bowl", ar: "طبق صغير" }, variance: "low",
    sources: ["https://www.196flavors.com/hummus/", "https://www.skinnytaste.com/hummus/", "https://www.spendwithpennies.com/hummus-recipe/"],
    components: [
      { key: "chickpeas-cooked", grams: 260, priority: 1, method: "boiling" },
      { key: "tahini", grams: 43, priority: 2, method: "raw_no_heat" },
      { key: "olive-oil", grams: 42, priority: 2, method: "raw_no_heat" },
      { key: "lemon-juice", grams: 33, priority: 2, method: "raw_no_heat" },
      { key: "water", grams: 60, priority: 2, method: "raw_no_heat" },
      { key: "garlic", grams: 4, priority: 3, method: "raw_no_heat" },
      { key: "salt", grams: 4, priority: 3, method: "raw_no_heat" },
      { key: "cumin", grams: 1.2, priority: 3, method: "raw_no_heat" },
      { key: "paprika", grams: 6, priority: 4, method: "raw_no_heat" },
    ],
  },
  {
    key: "dish.lev.falafel", slug: "falafel", family: "family.falafel", variant: null, type: "composite", regions: ["LB", "SY", "JO", "PS"],
    en: "Falafel", ar: "فلافل", enAliases: ["Felafel", "Levantine falafel"], arAliases: ["فلافل شامية"],
    notesEn: "Consensus of three dried-chickpea recipes; deep-frying bath oil excluded, absorbed share counted; canned-chickpea variant not used.", notesAr: "متوسط ثلاث وصفات بحمص يابس؛ يُستبعد زيت القلي الغزير ويُحسب الممتص فقط؛ لم تُستخدم وصفة الحمص المعلّب.",
    serving: { key: "serving_3_patties", grams: 60, en: "3 patties", ar: "3 أقراص" }, variance: "medium",
    sources: ["https://www.downshiftology.com/falafel/", "https://www.feastingathome.com/falafel/", "https://www.lemonblossoms.com/blog/falafel-recipe/"],
    components: [
      { key: "chickpeas-dry", grams: 190, priority: 1, method: "raw_no_heat" },
      { key: "onion", grams: 75, priority: 2, method: "raw_no_heat" },
      { key: "parsley", grams: 50, priority: 2, method: "raw_no_heat" },
      { key: "cilantro", grams: 50, priority: 2, method: "raw_no_heat" },
      { key: "green-chile", grams: 17, priority: 2, method: "raw_no_heat" },
      { key: "garlic", grams: 10, priority: 2, method: "raw_no_heat" },
      { key: "chickpea-flour", grams: 12, priority: 2, method: "raw_no_heat" },
      { key: "olive-oil", grams: 13, priority: 3, method: "raw_no_heat" },
      { key: "lemon-juice", grams: 10, priority: 3, method: "raw_no_heat" },
      { key: "cumin", grams: 3, priority: 3, method: "raw_no_heat" },
      { key: "ground-coriander", grams: 2, priority: 3, method: "raw_no_heat" },
      { key: "salt", grams: 5, priority: 3, method: "raw_no_heat" },
      { key: "cardamom", grams: 0.7, priority: 4, method: "raw_no_heat" },
      { key: "black-pepper", grams: 0.6, priority: 4, method: "raw_no_heat" },
      { key: "cayenne", grams: 0.5, priority: 4, method: "raw_no_heat" },
      { key: "baking-soda", grams: 2, priority: 4, method: "raw_no_heat" },
      { key: "frying", grams: 25, frying: true },
    ],
  },
  {
    key: "dish.lev.tabbouleh", slug: "tabbouleh", family: "family.tabbouleh", variant: null, type: "composite", regions: ["LB", "SY", "JO", "PS"],
    en: "Tabbouleh", ar: "تبولة", enAliases: ["Tabouli", "Tabouleh"], arAliases: ["تبولي"],
    notesEn: "Consensus of two public recipes; fresh tomato weight varies widely between sources.", notesAr: "متوسط وصفتين منشورتين؛ وزن الطماطم الطازجة يتباين كثيرًا بين المصدرين.",
    serving: { key: "bowl_medium", grams: 150, en: "Medium bowl", ar: "طبق متوسط" }, variance: "high",
    sources: ["https://www.196flavors.com/lebanon-tabbouleh/", "https://www.loveandlemons.com/tabbouleh/"],
    components: [
      { key: "parsley", grams: 180, priority: 1, method: "raw_no_heat" },
      { key: "tomato-raw", grams: 450, priority: 1, method: "raw_no_heat" },
      { key: "cucumber", grams: 100, priority: 2, method: "raw_no_heat" },
      { key: "scallions", grams: 52, priority: 2, method: "raw_no_heat" },
      { key: "mint", grams: 21, priority: 2, method: "raw_no_heat" },
      { key: "bulgur-dry", grams: 25, priority: 2, method: "raw_no_heat" },
      { key: "lemon-juice", grams: 72, priority: 3, method: "raw_no_heat" },
      { key: "olive-oil", grams: 70, priority: 3, method: "raw_no_heat" },
      { key: "garlic", grams: 3, priority: 4, method: "raw_no_heat" },
      { key: "salt", grams: 5, priority: 4, method: "raw_no_heat" },
      { key: "ground-coriander", grams: 0.5, priority: 4, method: "raw_no_heat" },
      { key: "cinnamon", grams: 0.3, priority: 4, method: "raw_no_heat" },
    ],
  },
  {
    key: "dish.ma.harira", slug: "harira", family: "family.harira", variant: null, type: "composite", regions: ["MA"],
    en: "Harira", ar: "حريرة", enAliases: ["Harira soup", "Moroccan harira"], arAliases: ["حريرة مغربية"],
    notesEn: "Consensus of four public recipes; lentils combine green and red; stock weight is dominant and water is excluded from boiling loss.", notesAr: "متوسط أربع وصفات منشورة؛ العدس يشمل الأخضر والأحمر؛ وزن المرق غالب وتُستبعد خسارة ماء السلق.",
    serving: { key: "bowl_medium", grams: 300, en: "Medium bowl", ar: "طبق متوسط" }, variance: "medium",
    sources: ["https://www.tasteofmaroc.com/moroccan-harira-soup-recipe/", "https://www.themediterraneandish.com/harira/", "https://www.feastingathome.com/harira/"],
    components: [
      { key: "vegetable-stock", grams: 1500, priority: 1, method: "simmering" },
      { key: "tomato-crushed", grams: 850, priority: 1, method: "simmering" },
      { key: "onion", grams: 170, priority: 2, method: "simmering" },
      { key: "lentils-dry", grams: 120, priority: 2, method: "simmering" },
      { key: "red-lentils-dry", grams: 90, priority: 2, method: "simmering" },
      { key: "chickpeas-cooked", grams: 180, priority: 2, method: "simmering" },
      { key: "celery", grams: 100, priority: 2, method: "simmering" },
      { key: "carrot", grams: 60, priority: 2, method: "simmering" },
      { key: "tomato-paste", grams: 120, priority: 2, method: "simmering" },
      { key: "rice-medium", grams: 70, priority: 3, method: "simmering" },
      { key: "all-purpose-flour", grams: 40, priority: 3, method: "simmering" },
      { key: "garlic", grams: 10, priority: 3, method: "simmering" },
      { key: "cilantro", grams: 30, priority: 3, method: "raw_no_heat" },
      { key: "parsley", grams: 20, priority: 3, method: "raw_no_heat" },
      { key: "olive-oil", grams: 40, priority: 3, method: "raw_no_heat" },
      { key: "honey", grams: 10, priority: 4, method: "simmering" },
      { key: "ginger", grams: 3, priority: 4, method: "simmering" },
      { key: "black-pepper", grams: 2.5, priority: 4, method: "simmering" },
      { key: "cumin", grams: 2, priority: 4, method: "simmering" },
      { key: "turmeric", grams: 1.5, priority: 4, method: "simmering" },
      { key: "cinnamon", grams: 1.5, priority: 4, method: "simmering" },
      { key: "cayenne", grams: 0.7, priority: 4, method: "simmering" },
      { key: "salt", grams: 8, priority: 4, method: "raw_no_heat" },
    ],
  },
  {
    key: "dish.eg.molokhia", slug: "molokhia", family: "family.molokhia", variant: null, type: "composite", regions: ["EG"],
    en: "Egyptian Molokhia", ar: "ملوخية مصرية", enAliases: ["Molokhiya", "Mloukhia"], arAliases: ["ملوخية"],
    notesEn: "Consensus of two public recipes; garlic and fat combine both styles; frozen minced molokhia mapped to raw jute leaves.", notesAr: "متوسط وصفتين منشورتين؛ الثوم والدهن يجمعان الطريقتين؛ تُطابق الملوخية المجمدة مع أوراق الجوت النيئة.",
    serving: { key: "bowl_medium", grams: 250, en: "Medium bowl", ar: "طبق متوسط" }, variance: "medium",
    sources: ["https://www.themediterraneandish.com/molokhia/", "https://www.hungrypaprikas.com/molokhia/"],
    components: [
      { key: "chicken-stock", grams: 1250, priority: 1, method: "simmering" },
      { key: "molokhia", grams: 400, priority: 1, method: "boiling" },
      { key: "garlic", grams: 30, priority: 2, method: "frying" },
      { key: "olive-oil", grams: 20, priority: 3, method: "raw_no_heat" },
      { key: "ghee", grams: 14, priority: 3, method: "raw_no_heat" },
      { key: "ground-coriander", grams: 3, priority: 3, method: "frying" },
      { key: "salt", grams: 7, priority: 4, method: "raw_no_heat" },
      { key: "black-pepper", grams: 2, priority: 4, method: "raw_no_heat" },
    ],
  },
];

// Validate candidate USDA IDs against the migrated compact database.
const db = new DatabaseSync("dish-pipeline-data/nufi-v2.2.sqlite", { readOnly: true });
const findUsda = db.prepare("SELECT dataset FROM usda_foods WHERE fdc_id = ?");
for (const c of Object.values(LIB)) {
  const ids = Array.isArray(c.fdc) ? c.fdc : [c.fdc];
  for (const id of ids) {
    const row = findUsda.get(id);
    if (!row) throw new Error(`candidate fdc ${id} missing in local usda_foods (${c.hint})`);
    if (!["Foundation", "SR Legacy", "FNDDS"].includes(row.dataset)) throw new Error(`candidate fdc ${id} not allowed dataset`);
  }
}
db.close();

const items = [];
let allOk = true;
for (const dish of DISHES) {
  const components = buildComponents(dish.components);
  const rawBatch = Math.round(dish.components.reduce((sum, c) => sum + c.grams, 0) * 100) / 100;
  const translations = {
    en: { canonical_name: dish.en, aliases: dish.enAliases, cooking_notes: dish.notesEn, translation_status: "verified" },
    ar: { canonical_name: dish.ar, aliases: dish.arAliases, cooking_notes: dish.notesAr, translation_status: "verified" },
  };
  const payload = {
    catalog_entries: [],
    locale_priority: ["en", "ar"],
    required_locales: ["en", "ar"],
    optional_locales: [],
    id: dish.slug,
    canonical_key: dish.key,
    dish_family_key: dish.family,
    variant_of: dish.variant,
    dish_type: dish.type,
    regions: dish.regions,
    translations,
    boiling_water_excluded: true,
    batch: {
      raw_or_input_batch_grams: rawBatch,
      cooked_batch_grams: rawBatch,
      default_serving_grams: dish.serving.grams,
      dominant_yield_type: "mixed",
      serving_units: [
        {
          unit_key: dish.serving.key,
          grams: dish.serving.grams,
          is_default: true,
          translations: { en: { label: dish.serving.en }, ar: { label: dish.serving.ar } },
        },
      ],
    },
    components,
    decomposed_sub_recipes: [],
  };
  const envelope = {
    schema_version: "2.2",
    mode: "ingest_new",
    usda_release_version: { ...USDA_RELEASE },
    missing_micronutrient_policy: "propagate_null_partial",
    payload,
    audit: {
      run_meta: {
        prompt_version: "2.2",
        model_id: "pipeline-runner",
        input_hash: createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
        retry_count: 0,
      },
      storage_plan: { ...STORAGE_PLAN, tables_affected: [...STORAGE_PLAN.tables_affected] },
      sources: [],
      resource_usage: { direct_search_queries: 0, chromium_install_invoked: false, chromium_pages_loaded: 0 },
      recipe_variance: dish.variance,
      migration_meta: null,
      dedup_decisions: [],
      blocking_question: null,
      validation_checks: { ...emptyValidation(), notes: ["cooked_batch_grams mirrors input batch weight; cooking yield not measured."] },
    },
  };
  const check = validateEnvelope(envelope);
  if (!check.ok) {
    allOk = false;
    console.error(`INVALID ${dish.key}:`, check.issues);
  }
  items.push({ item_id: dish.slug, source_urls: dish.sources, source_locale: "en", envelope });
}

// Dishes attempted but left awaiting_user_input: fewer than two verified sources.
const PENDING = [
  { item: "pending-ful-medames", key: "review.pending.ful-medames", question: "Ful Medames has only one verified public recipe source (196flavors.com); provide a second independent source or confirm its ratios." },
  { item: "pending-saltah", key: "review.pending.saltah", question: "Saltah has only one verified public recipe source (196flavors.com); provide a second independent source or confirm its ratios." },
  { item: "pending-machboos", key: "review.pending.machboos", question: "Machboos has only one verified recipe source (hungrypaprikas.com) with parsed ingredients; provide a second independent recipe source." },
  { item: "pending-couscous", key: "review.pending.couscous", question: "Moroccan Couscous has only one verified public recipe source (tasteofmaroc.com); provide a second independent recipe source." },
];
for (const p of PENDING) {
  items.push({
    item_id: p.item,
    canonical_key: p.key,
    question: p.question,
    reason_code: "awaiting_user_input",
  });
}

fs.mkdirSync("dish-pipeline-data/batches", { recursive: true });
fs.writeFileSync("dish-pipeline-data/batches/ingest-01.json", JSON.stringify({ mode: "ingest_new", items }, null, 2));
console.log(JSON.stringify({ ok: allOk, items: items.length, readyEnvelopes: DISHES.length, pending: PENDING.length, shareSums: items.filter((i) => i.envelope).map((i) => ({ key: i.envelope.payload.canonical_key, sum: i.envelope.payload.components.reduce((s, c) => s + c.share_pct, 0), grams: i.envelope.payload.batch.raw_or_input_batch_grams, comps: i.envelope.payload.components.length })) }, null, 2));
if (!allOk) process.exit(1);
