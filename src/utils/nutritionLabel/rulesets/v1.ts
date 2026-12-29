export interface NutrientRule {
  readonly id: string;
  readonly canonical: string;
  readonly aliases: readonly string[];
  readonly collisionGroup: string;
  readonly unit: "g" | "mg" | "kcal";
}

export interface NutritionRuleset {
  readonly version: string;
  readonly nutrients: readonly NutrientRule[];
  readonly units: Readonly<Record<string, string>>;
  readonly decimalSeparators: readonly string[];
  readonly thousandsSeparators: readonly string[];
}

const deepFreeze = <T>(value: T): T => {
  if (!value) return value;
  if (typeof value !== "object") return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
};

export const NUTRITION_RULESET_V1: NutritionRuleset = deepFreeze({
  version: "1.0.0",
  nutrients: [
    {
      id: "calories",
      canonical: "calories",
      aliases: ["energy", "calories", "kcal", "السعرات", "طاقة"],
      collisionGroup: "energy",
      unit: "kcal",
    },
    {
      id: "protein",
      canonical: "protein",
      aliases: ["protein", "بروتين", "البروتين"],
      collisionGroup: "protein",
      unit: "g",
    },
    {
      id: "carbohydrate",
      canonical: "carbohydrate",
      aliases: ["carbohydrate", "carbohydrates", "carbs", "كربوهيدرات"],
      collisionGroup: "carbohydrate",
      unit: "g",
    },
    {
      id: "fat",
      canonical: "fat",
      aliases: ["total fat", "fat", "دهون كلية", "الدهون"],
      collisionGroup: "fat",
      unit: "g",
    },
    {
      id: "saturated_fat",
      canonical: "saturated fat",
      aliases: ["saturated fat", "sat fat", "دهون مشبعة"],
      collisionGroup: "fat",
      unit: "g",
    },
    {
      id: "fiber",
      canonical: "fiber",
      aliases: ["dietary fiber", "fiber", "fibre", "ألياف"],
      collisionGroup: "fiber",
      unit: "g",
    },
    {
      id: "sugar",
      canonical: "sugar",
      aliases: ["sugars", "sugar", "سكر", "سكريات"],
      collisionGroup: "sugar",
      unit: "g",
    },
    {
      id: "added_sugar",
      canonical: "added sugar",
      aliases: ["added sugars", "added sugar", "سكر مضاف", "سكريات مضافة"],
      collisionGroup: "sugar",
      unit: "g",
    },
    {
      id: "sodium",
      canonical: "sodium",
      aliases: ["sodium", "صوديوم"],
      collisionGroup: "sodium_salt",
      unit: "mg",
    },
    {
      id: "salt",
      canonical: "salt",
      aliases: ["salt", "ملح"],
      collisionGroup: "sodium_salt",
      unit: "g",
    },
  ],
  units: {
    g: "g",
    gr: "g",
    gm: "g",
    جم: "g",
    غرام: "g",
    غ: "g",
    mg: "mg",
    ملغ: "mg",
    "ملجم": "mg",
    kg: "kg",
    kcal: "kcal",
    cal: "kcal",
    kj: "kJ",
    ug: "µg",
    mcg: "µg",
    μg: "µg",
    سعرة: "kcal",
    سعرةحرارية: "kcal",
  },
  decimalSeparators: [".", ",", "٫"],
  thousandsSeparators: [",", ".", "٬", " "],
});

export const getRuleset = (version: string): NutritionRuleset => {
  if (version === NUTRITION_RULESET_V1.version) return NUTRITION_RULESET_V1;
  throw new Error(`Unsupported nutrition ruleset version: ${version}`);
};
