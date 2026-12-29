import {
  computeVoiceItemMultiplier,
  detectMealTimeFromTranscript,
  detectPreparationCueSuggestions,
  detectRepeatMealIntent,
  parseVoiceFollowUpEdit,
  parseVoiceMealTranscript,
  registerVoiceLocalePack,
  type VoiceLocalePack,
} from "../voiceMealParser";
import type { FoodItem } from "../voiceMatcher";

const ADVANCED_CATALOG: FoodItem[] = [
  {
    id: "local-apple",
    name: "Apple",
    name_en: "Apple",
    name_ar: "تفاح",
    calories: 52,
    protein: 0.3,
    carbs: 13.8,
    fat: 0.2,
    measurements: [
      { id: "m-apple-small", type: "piece", unit: 149, description: "Small apple", description_en: "Small apple", description_ar: "تفاحة صغيرة" },
      { id: "m-apple-med", type: "piece", unit: 182, description: "Medium apple", description_en: "Medium apple", description_ar: "تفاحة متوسطة" },
      { id: "m-apple-large", type: "piece", unit: 223, description: "Large apple", description_en: "Large apple", description_ar: "تفاحة كبيرة" },
    ],
  },
  {
    id: "local-banana",
    name: "Banana",
    name_en: "Banana",
    name_ar: "موز",
    calories: 89,
    protein: 1.1,
    carbs: 22.8,
    fat: 0.3,
    measurements: [
      { id: "m-banana-small", type: "piece", unit: 101, description: "Small banana", description_en: "Small banana", description_ar: "موزة صغيرة" },
      { id: "m-banana-large", type: "piece", unit: 136, description: "Large banana", description_en: "Large banana", description_ar: "موزة كبيرة" },
    ],
  },
  {
    id: "local-egg",
    name: "Egg, boiled",
    name_en: "Egg, boiled",
    name_ar: "بيض مسلوق",
    calories: 155,
    protein: 12.6,
    carbs: 1.1,
    fat: 10.6,
    measurements: [
      { id: "m-egg-large", type: "piece", unit: 50, description: "Large egg", description_en: "Large egg", description_ar: "بيضة كبيرة" },
    ],
  },
  {
    id: "local-rice",
    name: "White rice, cooked",
    name_en: "White rice, cooked",
    name_ar: "أرز أبيض مطبوخ",
    calories: 130,
    protein: 2.7,
    carbs: 28,
    fat: 0.3,
    measurements: [
      { id: "m-rice-cup", type: "cup", unit: 195, description: "1 cup", description_en: "1 cup cooked", description_ar: "كوب مطبوخ" },
      { id: "m-rice-tbsp", type: "tablespoon", unit: 12, description: "1 tbsp", description_en: "1 tablespoon", description_ar: "ملعقة كبيرة" },
    ],
  },
  {
    id: "local-oil",
    name: "Olive oil",
    name_en: "Olive oil",
    name_ar: "زيت زيتون",
    calories: 884,
    protein: 0,
    carbs: 0,
    fat: 100,
    measurements: [
      { id: "m-oil-tsp", type: "teaspoon", unit: 4.5, description: "1 tsp", description_en: "1 teaspoon", description_ar: "ملعقة صغيرة" },
      { id: "m-oil-tbsp", type: "tablespoon", unit: 14, description: "1 tbsp", description_en: "1 tablespoon", description_ar: "ملعقة كبيرة" },
    ],
  },
  {
    id: "local-bread",
    name: "Whole wheat bread",
    name_en: "Whole wheat bread",
    name_ar: "خبز قمح كامل",
    calories: 247,
    protein: 13,
    carbs: 41,
    fat: 3.4,
    measurements: [
      { id: "m-bread-slice", type: "slice", unit: 28, description: "1 slice", description_en: "1 slice", description_ar: "شريحة" },
    ],
  },
  {
    id: "local-whey",
    name: "Whey protein powder",
    name_en: "Whey protein powder",
    name_ar: "واي بروتين",
    calories: 400,
    protein: 80,
    carbs: 8,
    fat: 4,
    measurements: [
      { id: "m-whey-scoop", type: "scoop", unit: 30, description: "1 scoop", description_en: "1 scoop", description_ar: "سكوب" },
    ],
  },
  {
    id: "local-coffee",
    name: "Black coffee",
    name_en: "Black coffee",
    name_ar: "قهوة سادة",
    calories: 2,
    protein: 0.1,
    carbs: 0,
    fat: 0,
    measurements: [
      { id: "m-coffee-cup", type: "cup", unit: 240, description: "1 cup", description_en: "1 cup", description_ar: "كوب" },
    ],
  },
  {
    id: "local-chicken",
    name: "Chicken breast, cooked",
    name_en: "Chicken breast, cooked",
    name_ar: "صدر دجاج مطبوخ",
    calories: 165,
    protein: 31,
    carbs: 0,
    fat: 3.6,
    measurements: [
      { id: "m-chicken-oz", type: "ounce", unit: 28.35, description: "1 oz", description_en: "1 oz", description_ar: "أونصة" },
    ],
  },
  {
    id: "local-milk",
    name: "Whole milk",
    name_en: "Whole milk",
    name_ar: "حليب كامل الدسم",
    calories: 61,
    protein: 3.2,
    carbs: 4.8,
    fat: 3.3,
    measurements: [
      { id: "m-milk-bottle", type: "bottle", unit: 500, description: "1 bottle", description_en: "1 bottle", description_ar: "زجاجة" },
    ],
  },
  {
    id: "local-tuna",
    name: "Tuna canned",
    name_en: "Tuna canned",
    name_ar: "تونة معلبة",
    calories: 116,
    protein: 26,
    carbs: 0,
    fat: 0.8,
    measurements: [
      { id: "m-tuna-can", type: "can", unit: 140, description: "1 can", description_en: "1 can", description_ar: "علبة" },
    ],
  },
  {
    id: "local-mac-cheese",
    name: "Mac and cheese",
    name_en: "Mac and cheese",
    name_ar: "مكرونة بالجبنة",
    calories: 164,
    protein: 6.4,
    carbs: 18,
    fat: 7.2,
  },
  {
    id: "local-shawarma",
    name: "Chicken shawarma",
    name_en: "Chicken shawarma",
    name_ar: "شاورما دجاج",
    calories: 240,
    protein: 18,
    carbs: 20,
    fat: 9,
  },
  {
    id: "local-warak-enab",
    name: "Stuffed grape leaves",
    name_en: "Stuffed grape leaves",
    name_ar: "ورق عنب",
    calories: 140,
    protein: 3.1,
    carbs: 22,
    fat: 4.5,
  },
];

const expectParsedUnit = ({
  items,
  mealId,
  unit,
  grams,
  multiplier,
}: {
  items: ReturnType<typeof parseVoiceMealTranscript>["items"];
  mealId: string;
  unit: string;
  grams: number;
  multiplier: number;
}) => {
  const item = items.find((entry) => entry.matched_meal_id === mealId);
  expect(item?.unit).toBe(unit);
  expect(item?.matched_portion?.unit).toBe(grams);
  expect(computeVoiceItemMultiplier(item!)).toBeCloseTo(multiplier, 2);
};

describe("voiceMealParser advanced real-world coverage (AR + EN + extensible locales)", () => {
  it("binds spoken units to real FoodMeasurement gram weights", () => {
    const res = parseVoiceMealTranscript(
      "1 cup white rice and 1 tbsp olive oil and 2 slices whole wheat bread",
      ADVANCED_CATALOG,
      "en",
    );
    expectParsedUnit({
      items: res.items,
      mealId: "local-rice",
      unit: "cup",
      grams: 195,
      multiplier: 1.95,
    });
    expectParsedUnit({
      items: res.items,
      mealId: "local-oil",
      unit: "tablespoon",
      grams: 14,
      multiplier: 0.14,
    });
    expectParsedUnit({
      items: res.items,
      mealId: "local-bread",
      unit: "slice",
      grams: 28,
      multiplier: 0.56,
    });
  });

  it("binds spoken size modifiers to real FoodMeasurement gram weights", () => {
    const res = parseVoiceMealTranscript(
      "2 large bananas",
      ADVANCED_CATALOG,
      "en",
    );
    const banana = res.items.find((i) => i.matched_meal_id === "local-banana");
    expect(banana?.quantity).toBe(2);
    expect(banana?.matched_portion?.unit).toBe(136);
    expect(computeVoiceItemMultiplier(banana!)).toBeCloseTo(2.72, 2);

    const eggsRes = parseVoiceMealTranscript("2 eggs", ADVANCED_CATALOG, "en");
    const eggItem = eggsRes.items.find((i) => i.matched_meal_id === "local-egg");
    expect(eggItem?.unit).toBe("piece");
    expect(eggItem?.matched_portion?.unit).toBe(50);
    expect(computeVoiceItemMultiplier(eggItem!)).toBeCloseTo(1, 2);
  });

  it("supports new units across English (tsp, ml, oz, lb, scoop, bottle, can, pack)", () => {
    const enRes = parseVoiceMealTranscript(
      "1 tsp olive oil and 250ml milk and 2 scoops whey protein and 1 can tuna and 4 oz chicken breast",
      ADVANCED_CATALOG,
      "en",
    );
    expect(enRes.items.find((i) => i.matched_meal_id === "local-oil")?.unit).toBe("teaspoon");
    expect(enRes.items.find((i) => i.matched_meal_id === "local-milk")?.unit).toBe("milliliter");
    expect(enRes.items.find((i) => i.matched_meal_id === "local-whey")?.unit).toBe("scoop");
    expect(enRes.items.find((i) => i.matched_meal_id === "local-tuna")?.unit).toBe("can");
    expect(enRes.items.find((i) => i.matched_meal_id === "local-chicken")?.unit).toBe("ounce");
  });

  it("supports new units across Arabic (tsp, scoop, bottle, can)", () => {
    const arRes = parseVoiceMealTranscript(
      "ملعقة صغيرة زيت زيتون و2 سكوب واي بروتين وزجاجة حليب وعلبة تونة",
      ADVANCED_CATALOG,
      "ar",
    );
    expect(arRes.items.find((i) => i.matched_meal_id === "local-oil")?.unit).toBe("teaspoon");
    expect(arRes.items.find((i) => i.matched_meal_id === "local-whey")?.unit).toBe("scoop");
    expect(arRes.items.find((i) => i.matched_meal_id === "local-milk")?.unit).toBe("bottle");
    expect(arRes.items.find((i) => i.matched_meal_id === "local-tuna")?.unit).toBe("can");
  });

  it("parses fractions, mixed numbers, ranges, colloquial quantities, and compound spoken numbers", () => {
    const enFrac = parseVoiceMealTranscript(
      "1 1/2 cups white rice and 2-3 eggs and twenty five grams olive oil and half a dozen eggs",
      ADVANCED_CATALOG,
      "en",
    );
    expect(enFrac.items.find((i) => i.matched_meal_id === "local-rice")?.quantity).toBe(1.5);
    expect(enFrac.items.find((i) => i.matched_meal_id === "local-oil")?.quantity).toBe(25);
    // Two egg segments merge or latest quantity sums cleanly; range midpoint recorded if present
    const eggRange = parseVoiceMealTranscript("150 to 200g chicken breast", ADVANCED_CATALOG, "en");
    expect(eggRange.items[0].quantity).toBe(175);
    expect(eggRange.items[0].quantity_range).toEqual({ min: 150, max: 200 });
    expect(eggRange.items[0].needs_verification).toBe(true);

    const arFrac = parseVoiceMealTranscript(
      "كوبين ونص أرز أبيض وتلاتة إلا ربع تفاح ونص كيلو صدر دجاج",
      ADVANCED_CATALOG,
      "ar",
    );
    expect(arFrac.items.find((i) => i.matched_meal_id === "local-rice")?.quantity).toBe(2.5);
    expect(arFrac.items.find((i) => i.matched_meal_id === "local-apple")?.quantity).toBeCloseTo(2.75, 2);
    expect(arFrac.items.find((i) => i.matched_meal_id === "local-chicken")?.quantity).toBe(500);
  });

  it("handles Arabic ranges and definite article (ال) cleanly", () => {
    const res = parseVoiceMealTranscript(
      "من 2 إلى 3 بيضات و التفاح",
      ADVANCED_CATALOG,
      "ar",
    );
    const eggs = res.items.find((i) => i.matched_meal_id === "local-egg");
    expect(eggs?.quantity).toBe(2.5);
    expect(eggs?.quantity_range).toEqual({ min: 2, max: 3 });

    const apple = res.items.find((i) => i.matched_meal_id === "local-apple");
    expect(apple?.matched_meal_id).toBe("local-apple");
  });

  it("handles inline negations and whole-utterance negations in both languages", () => {
    const enWhole = parseVoiceMealTranscript("I didn't eat anything", ADVANCED_CATALOG, "en");
    expect(enWhole.items).toHaveLength(0);
    expect(enWhole.status).toBe("empty_transcript");

    const arWhole = parseVoiceMealTranscript("ما أكلت شي", ADVANCED_CATALOG, "ar");
    expect(arWhole.items).toHaveLength(0);
    expect(arWhole.status).toBe("empty_transcript");

    const enInline = parseVoiceMealTranscript("black coffee without sugar", ADVANCED_CATALOG, "en");
    expect(enInline.items[0].matched_meal_id).toBe("local-coffee");
    expect(enInline.items[0].excluded_modifiers).toEqual(["sugar"]);

    const arInline = parseVoiceMealTranscript("شاورما دجاج بدون مايونيز", ADVANCED_CATALOG, "ar");
    expect(arInline.items[0].matched_meal_id).toBe("local-shawarma");
    expect(arInline.items[0].excluded_modifiers).toEqual(["مايونيز"]);
  });

  it("handles self-corrections including unit-only and food-swap corrections", () => {
    const unitFix = parseVoiceMealTranscript(
      "2 tsp olive oil no I mean tablespoons",
      ADVANCED_CATALOG,
      "en",
    );
    expect(unitFix.items).toHaveLength(1);
    expect(unitFix.items[0].matched_meal_id).toBe("local-oil");
    expect(unitFix.items[0].unit).toBe("tablespoon");
    expect(unitFix.items[0].was_self_corrected).toBe(true);

    const foodSwap = parseVoiceMealTranscript(
      "apple no I mean banana",
      ADVANCED_CATALOG,
      "en",
    );
    expect(foodSwap.items).toHaveLength(1);
    expect(foodSwap.items[0].matched_meal_id).toBe("local-banana");
    expect(foodSwap.items[0].was_self_corrected).toBe(true);

    const arFoodSwap = parseVoiceMealTranscript(
      "تفاح لا قصدي موزة",
      ADVANCED_CATALOG,
      "ar",
    );
    expect(arFoodSwap.items).toHaveLength(1);
    expect(arFoodSwap.items[0].matched_meal_id).toBe("local-banana");
    expect(arFoodSwap.items[0].was_self_corrected).toBe(true);
  });

  it("protects compound dishes, collapses elongated characters, and handles code-switching", () => {
    const mixed = parseVoiceMealTranscript(
      "يعني اممم اكلت mac and cheese و تفااااح و ورق عنب و 200g chicken breast",
      ADVANCED_CATALOG,
    );
    const ids = mixed.items.map((i) => i.matched_meal_id);
    expect(ids).toContain("local-mac-cheese");
    expect(ids).toContain("local-apple");
    expect(ids).toContain("local-warak-enab");
    expect(ids).toContain("local-chicken");
  });

  it("handles long weird noisy utterances safely without dropping valid items", () => {
    const longText =
      "please um like I would like to log for my lunch around 150 grams chicken breast, plus 1 and a half cups white rice, uh also 1 can tuna, and maybe 1 cup black coffee without sugar, and 1 large apple, and 2 scoops whey protein";
    const res = parseVoiceMealTranscript(longText, ADVANCED_CATALOG, "en");
    const ids = res.items.map((i) => i.matched_meal_id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "local-chicken",
        "local-rice",
        "local-tuna",
        "local-coffee",
        "local-apple",
        "local-whey",
      ]),
    );
    expect(res.items.find((i) => i.matched_meal_id === "local-rice")?.quantity).toBe(1.5);
    expect(res.items.find((i) => i.matched_meal_id === "local-coffee")?.excluded_modifiers).toEqual(["sugar"]);
  });

  it("supports registering a custom locale pack via registerVoiceLocalePack", () => {
    const customPack: VoiceLocalePack = {
      code: "es",
      catalogAliases: { "local-apple": ["manzana"] },
      countableHints: ["manzana"],
      weightHints: [],
      wordQuantities: { dos: 2 },
      multiplierSuffixes: {},
      compoundFractions: [],
      dualForms: {},
      unitKeywords: { taza: { unit: "cup" } },
      multiWordUnits: [],
      sizeModifiers: {},
      conjunctionWords: ["y"],
      correctionMarkers: [],
      negationMarkers: ["sin"],
      wholeNegationPhrases: [],
      rangeConnectors: ["a"],
      numberJoiners: [],
      multiWordFillers: [],
      singleWordFillers: [],
      quantityConnectors: ["de"],
      unitAliasesForPortionMatch: {},
      sizeAliasesForPortionMatch: {
        small: [],
        medium: [],
        large: [],
        extra_large: [],
      },
      mealTimePhrases: [],
      repeatMealPhrases: [],
      preparationCueRules: [],
      followUpCommands: { addPrefixes: ["agregar"], removePrefixes: ["quitar"] },
      sharedDishRules: [],
    };
    expect(() => registerVoiceLocalePack(customPack)).not.toThrow();
  });

  it("extracts explicit meal slot routing intent in both Arabic and English", () => {
    expect(detectMealTimeFromTranscript("على الفطور 2 بيض")).toBe("breakfast");
    expect(detectMealTimeFromTranscript("اتغديت صدر دجاج و رز")).toBe("lunch");
    expect(detectMealTimeFromTranscript("على السحور شوفان وتمر")).toBe("snack");
    expect(detectMealTimeFromTranscript("1 banana post workout")).toBe("post_workout");
    expect(detectMealTimeFromTranscript("black coffee as a drink")).toBe("drink");
  });

  it("detects repeat meal and routine intent in Arabic and English", () => {
    expect(detectRepeatMealIntent("same as yesterday")).toEqual({
      scope: "yesterday",
    });
    expect(detectRepeatMealIntent("نفس فطور امس")).toEqual({
      scope: "yesterday",
      mealTime: "breakfast",
    });
    expect(detectRepeatMealIntent("فطوري المعتاد")).toEqual({
      scope: "usual",
      mealTime: "breakfast",
    });
  });

  it("suggests hidden cooking/dressing/sweetener calories only when not negated or already logged", () => {
    const coffeeRes = parseVoiceMealTranscript("1 cup coffee", ADVANCED_CATALOG, "en");
    const coffeeCues = detectPreparationCueSuggestions(coffeeRes.items, "1 cup coffee");
    expect(coffeeCues.map((c) => c.id)).toContain("hot-drink-sugar");

    const plainCoffee = parseVoiceMealTranscript(
      "coffee without sugar",
      ADVANCED_CATALOG,
      "en",
    );
    expect(
      detectPreparationCueSuggestions(plainCoffee.items, "coffee without sugar"),
    ).toHaveLength(0);

    const sadaCoffee = parseVoiceMealTranscript("قهوة سادة", ADVANCED_CATALOG, "ar");
    expect(detectPreparationCueSuggestions(sadaCoffee.items, "قهوة سادة")).toHaveLength(0);

    const friedChicken = parseVoiceMealTranscript("صدور دجاج مقلي", ADVANCED_CATALOG, "ar");
    expect(
      detectPreparationCueSuggestions(friedChicken.items, "صدور دجاج مقلي").map((c) => c.id),
    ).toContain("cooking-oil-fried-ar");
  });

  it("decomposes unmatched shared dishes like kabsa scaled by fraction", () => {
    const kabsaRes = parseVoiceMealTranscript("ربع صينية كبسة", ADVANCED_CATALOG, "ar");
    expect(kabsaRes.status).toBe("ready_for_review");
    const ids = kabsaRes.items.map((i) => i.matched_meal_id);
    expect(ids).toContain("local-rice");
    expect(ids).toContain("local-chicken");
    const ricePart = kabsaRes.items.find((i) => i.matched_meal_id === "local-rice");
    expect(ricePart?.quantity).toBe(45); // 180g * 0.25
  });

  it("applies incremental add/remove follow-up commands in Arabic and English", () => {
    const initial = parseVoiceMealTranscript("2 eggs", ADVANCED_CATALOG, "en").items;
    const afterAdd = parseVoiceFollowUpEdit("أضف موزة", initial, ADVANCED_CATALOG, "ar");
    expect(afterAdd.action).toBe("added");
    expect(afterAdd.items.map((i) => i.matched_meal_id)).toEqual([
      "local-egg",
      "local-banana",
    ]);

    const afterRemove = parseVoiceFollowUpEdit(
      "remove eggs",
      afterAdd.items,
      ADVANCED_CATALOG,
      "en",
    );
    expect(afterRemove.action).toBe("removed");
    expect(afterRemove.items.map((i) => i.matched_meal_id)).toEqual(["local-banana"]);
  });

  const customFruitCatalog: FoodItem[] = [
    ...ADVANCED_CATALOG,
    {
      id: "usda-mango",
      name: "Mango, raw",
      name_en: "Mango, raw",
      name_ar: "مانجو",
      calories: 60,
      protein: 0.8,
      carbs: 15,
      fat: 0.4,
      measurements: [
        { id: "m-mango-piece", type: "piece", unit: 207, description: "1 mango (207g)", description_ar: "حبة مانجو (207غ)" },
      ],
    },
    {
      id: "usda-fig",
      name: "Fig, raw",
      name_en: "Fig, raw",
      name_ar: "تين",
      calories: 74,
      protein: 0.8,
      carbs: 19,
      fat: 0.3,
    },
    {
      id: "usda-pear",
      name: "Pear, raw",
      name_en: "Pear, raw",
      name_ar: "كمثرى",
      calories: 57,
      protein: 0.4,
      carbs: 15,
      fat: 0.1,
    },
  ];

  it("enforces countable and fraction precedence for Arabic fruit anchors", () => {
    const singleApple = parseVoiceMealTranscript("تفاحة", customFruitCatalog, "ar");
    expect(singleApple.items[0].matched_meal_id).toBe("local-apple");
    expect(singleApple.items[0].unit).toBe("piece");
    expect(singleApple.items[0].quantity).toBe(1);
    expect(singleApple.items[0].matched_portion?.id).toBe("m-apple-med");

    const oneApple = parseVoiceMealTranscript("تفاحة واحدة", customFruitCatalog, "ar");
    expect(oneApple.items[0].matched_meal_id).toBe("local-apple");
    expect(oneApple.items[0].unit).toBe("piece");
    expect(oneApple.items[0].quantity).toBe(1);
    expect(oneApple.items[0].raw_name).not.toContain("واحده");

    const fiveApples = parseVoiceMealTranscript("خمس تفاحات", customFruitCatalog, "ar");
    expect(fiveApples.items[0].matched_meal_id).toBe("local-apple");
    expect(fiveApples.items[0].unit).toBe("piece");
    expect(fiveApples.items[0].quantity).toBe(5);

    const fiveAndHalfSpaced = parseVoiceMealTranscript(
      "خمسة و نص تفاحات",
      customFruitCatalog,
      "ar",
    );
    expect(fiveAndHalfSpaced.items[0].unit).toBe("piece");
    expect(fiveAndHalfSpaced.items[0].quantity).toBe(5.5);

    const appleAndHalf = parseVoiceMealTranscript("تفاحة ونص", customFruitCatalog, "ar");
    expect(appleAndHalf.items[0].unit).toBe("piece");
    expect(appleAndHalf.items[0].quantity).toBe(1.5);

    const appleAndHalfAndBanana = parseVoiceMealTranscript(
      "تفاحة و نص و موزة",
      customFruitCatalog,
      "ar",
    );
    expect(appleAndHalfAndBanana.items).toHaveLength(2);
    expect(appleAndHalfAndBanana.items[0].quantity).toBe(1.5);
    expect(appleAndHalfAndBanana.items[0].unit).toBe("piece");
    expect(appleAndHalfAndBanana.items[1].unit).toBe("piece");
  });

  it("enforces correction and generalizable countable-unit precedence", () => {
    const correctedToOne = parseVoiceMealTranscript(
      "200 جم تفاح لا خليها واحدة",
      customFruitCatalog,
      "ar",
    );
    expect(correctedToOne.items[0].quantity).toBe(1);
    expect(correctedToOne.items[0].unit).toBe("piece");

    const onePear = parseVoiceMealTranscript("كمثرى واحدة", customFruitCatalog, "ar");
    expect(onePear.items[0].matched_meal_id).toBe("usda-pear");
    expect(onePear.items[0].quantity).toBe(1);
    expect(onePear.items[0].unit).toBe("piece");
    expect(onePear.items[0].raw_name).toBe("كمثري");

    const fiveFigs = parseVoiceMealTranscript("5 figs", customFruitCatalog, "en");
    expect(fiveFigs.items[0].matched_meal_id).toBe("usda-fig");
    expect(fiveFigs.items[0].quantity).toBe(5);
    expect(fiveFigs.items[0].unit).toBe("piece");

    const halfMango = parseVoiceMealTranscript("1/2 mango", customFruitCatalog, "en");
    expect(halfMango.items[0].matched_meal_id).toBe("usda-mango");
    expect(halfMango.items[0].quantity).toBe(0.5);
    expect(halfMango.items[0].unit).toBe("piece");
    expect(halfMango.items[0].matched_portion?.id).toBe("m-mango-piece");

    const halfBanana = parseVoiceMealTranscript("half of a banana", customFruitCatalog, "en");
    expect(halfBanana.items[0].matched_meal_id).toBe("local-banana");
    expect(halfBanana.items[0].quantity).toBe(0.5);
    expect(halfBanana.items[0].unit).toBe("piece");
    expect(halfBanana.items[0].raw_name).toBe("banana");
  });

  it("keeps explicit mass and volume untouched", () => {
    const explicitMassAr = parseVoiceMealTranscript("200 جم تفاح", customFruitCatalog, "ar");
    expect(explicitMassAr.items[0].quantity).toBe(200);
    expect(explicitMassAr.items[0].unit).toBe("gram");

    const explicitVolEn = parseVoiceMealTranscript("250ml milk", customFruitCatalog, "en");
    expect(explicitVolEn.items[0].quantity).toBe(250);
    expect(explicitVolEn.items[0].unit).toBe("milliliter");
  });

});
