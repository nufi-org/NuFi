import type { FoodItem } from "../voiceMatcher";
import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import {
  extractAllMealSlotsWithPositions,
  extractTimeOfDayFromTranscript,
  parseVoiceMealTranscript,
  registerVoiceLocalePack,
  resolveMealSlotFromReference,
  resolveMealSlotOverrideUpdate,
  resolveTimeOverrideUpdate,
  scoreFoodAgainstQuery,
  withVoiceFoodParts,
  type VoiceConfiguredMealSlot,
  type VoiceLocalePack,
} from "../voiceMealParser";

const TEST_CATALOG: FoodItem[] = [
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
      {
        id: "m-apple-medium",
        type: "piece",
        unit: 182,
        description: "1 medium apple (182g)",
        description_en: "1 medium apple (182g)",
        description_ar: "تفاحة متوسطة (182 غرام)",
      },
      {
        id: "m-apple-g",
        type: "gram",
        unit: 1,
        description: "1 g",
      },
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
      {
        id: "m-egg-medium",
        type: "piece",
        unit: 44,
        description: "1 medium egg (44g)",
        description_en: "1 medium egg (44g)",
        description_ar: "بيضة متوسطة (44 غرام)",
      },
      {
        id: "m-egg-g",
        type: "gram",
        unit: 1,
        description: "1 g",
      },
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
  },
  {
    id: "local-rice",
    name: "White rice, cooked",
    name_en: "White rice, cooked",
    name_ar: "أرز أبيض",
    calories: 130,
    protein: 2.7,
    carbs: 28,
    fat: 0.3,
  },
  {
    id: "local-missing-nutrition",
    name: "Mystery berry",
    name_en: "Mystery berry",
    name_ar: "توت غامض",
    calories: Number.NaN,
    protein: 0,
    carbs: 0,
    fat: 0,
    measurements: [
      {
        id: "m-berry-medium",
        type: "piece",
        unit: 20,
        description: "1 medium berry",
      },
    ],
  },
];

const QUANTITY_EDGE_CATALOG: FoodItem[] = [
  {
    id: "quantity-apple",
    name: "Apple",
    name_en: "Apple",
    name_ar: "تفاحة",
    calories: 52,
    protein: 0.3,
    carbs: 13.8,
    fat: 0.2,
    measurements: [
      {
        id: "quantity-apple-medium",
        type: "piece",
        unit: 150,
        description: "1 medium apple",
        description_en: "1 medium apple",
        description_ar: "تفاحة متوسطة",
      },
      { id: "quantity-apple-gram", type: "gram", unit: 1, description: "1 g" },
    ],
  },
  {
    id: "quantity-soup",
    name: "Soup",
    name_en: "Soup",
    name_ar: "شوربة",
    calories: 130,
    protein: 2.7,
    carbs: 28,
    fat: 0.3,
    measurements: [
      {
        id: "quantity-soup-serving",
        type: "serving",
        unit: 160,
        description: "bowl of soup",
        description_en: "bowl of soup",
        description_ar: "وعاء شوربة",
      },
      {
        id: "quantity-soup-cup",
        type: "cup",
        unit: 195,
        description: "1 cup soup",
        description_en: "1 cup soup",
        description_ar: "كوب شوربة",
      },
      { id: "quantity-soup-gram", type: "gram", unit: 1, description: "1 g" },
    ],
  },
];

describe("voiceMealParser quantity parsing edge matrix", () => {
  it.each([
    {
      label: "English default piece",
      phrase: "apples",
      foodId: "quantity-apple",
      unit: "piece",
      portionId: "quantity-apple-medium",
    },
    {
      label: "default serving",
      phrase: "soup",
      foodId: "quantity-soup",
      unit: "serving",
      portionId: "quantity-soup-serving",
    },
  ])("selects the default portion: $label", ({ phrase, foodId, unit, portionId }) => {
    const result = parseVoiceMealTranscript(phrase, QUANTITY_EDGE_CATALOG, "en");
    const item = result.items.find((candidate) => candidate.matched_meal_id === foodId);
    expect(item?.unit).toBe(unit);
    expect(item?.matched_portion?.id).toBe(portionId);
  });

  it("normalizes mixed Arabic-English quantity input without changing item bindings", () => {
    const result = parseVoiceMealTranscript(
      "٢ تفاحات and 1 cup soup",
      QUANTITY_EDGE_CATALOG,
      "en",
    );
    expect(result.items.find((item) => item.matched_meal_id === "quantity-apple")).toMatchObject({
      quantity: 2,
      unit: "piece",
    });
    expect(result.items.find((item) => item.matched_meal_id === "quantity-soup")).toMatchObject({
      quantity: 1,
      unit: "cup",
      matched_portion: { id: "quantity-soup-cup" },
    });
  });
});

const createRegressionLocalePack = (): VoiceLocalePack => ({
  code: "zz-regression",
  digitMap: {},
  catalogAliases: {},
  countableHints: ["nib", "nibs"],
  weightHints: [],
  wordQuantities: {},
  multiplierSuffixes: {},
  compoundFractions: [],
  dualForms: {},
  unitKeywords: {},
  multiWordUnits: [],
  sizeModifiers: {},
  conjunctionWords: [],
  correctionMarkers: [],
  negationMarkers: [],
  wholeNegationPhrases: [],
  rangeConnectors: [],
  numberJoiners: [],
  multiWordFillers: [],
  singleWordFillers: [],
  quantityConnectors: [],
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
  followUpCommands: { addPrefixes: [], removePrefixes: [] },
  sharedDishRules: [],
  subPartRules: [
    {
      key: "cacao_nib",
      parentIds: ["usda-990001"],
      targetId: "usda-990002",
      tokens: ["nib", "nibs"],
      explicitPhrases: ["cacao nib", "cacao nibs"],
      defaultUnit: "piece",
    },
  ],
  timeOfDayPhrases: [{ phrase: "sunbreak", period: "dawn" }],
});

describe("voiceMealParser hardening — locale-neutral contracts", () => {
  it("keeps FOOD_CATALOG untouched while exposing derived food parts via withVoiceFoodParts", () => {
    expect(FOOD_CATALOG.length).toBe(6);
    const extended = withVoiceFoodParts(TEST_CATALOG);
    expect(extended.some((f) => f.id === "local-egg-white")).toBe(true);
    expect(extended.some((f) => f.id === "local-egg-yolk")).toBe(true);
  });

  it("binds sub-parts bidirectionally without corrupting unrelated compound foods like white rice", () => {
    const forward = parseVoiceMealTranscript(
      "1 egg and 2 whites and 3 yolks",
      TEST_CATALOG,
      "en",
    );
    expect(forward.items.find((i) => i.matched_meal_id === "local-egg")?.quantity).toBe(1);
    const fwdWhite = forward.items.find((i) => i.matched_meal_id === "local-egg-white");
    const fwdYolk = forward.items.find((i) => i.matched_meal_id === "local-egg-yolk");
    expect(fwdWhite).toMatchObject({
      quantity: 2,
      unit: "piece",
      parent_context_id: "local-egg",
      sub_part_key: "egg_white",
      resolved_from_context: true,
    });
    expect(fwdYolk).toMatchObject({
      quantity: 3,
      unit: "piece",
      parent_context_id: "local-egg",
      sub_part_key: "egg_yolk",
      resolved_from_context: true,
    });

    const reverse = parseVoiceMealTranscript(
      "2 whites and 3 yolks and 1 egg",
      TEST_CATALOG,
      "en",
    );
    expect(reverse.items.find((i) => i.matched_meal_id === "local-egg-white")?.parent_context_id).toBe("local-egg");
    expect(reverse.items.find((i) => i.matched_meal_id === "local-egg-yolk")?.parent_context_id).toBe("local-egg");

    const compoundSafe = parseVoiceMealTranscript(
      "1 1/2 cups white rice and 2 eggs",
      TEST_CATALOG,
      "en",
    );
    expect(compoundSafe.items.find((i) => i.matched_meal_id === "local-rice")?.quantity).toBe(1.5);
    expect(compoundSafe.items.find((i) => i.matched_meal_id === "local-egg-white")).toBeUndefined();
  });

  it("defaults clear countable items to medium size without false confirmation, while keeping confirmation for missing nutrition", () => {
    const clearApple = parseVoiceMealTranscript("1 apple", TEST_CATALOG, "en");
    expect(clearApple.items[0]).toMatchObject({
      matched_meal_id: "local-apple",
      quantity: 1,
      unit: "piece",
      size_defaulted: true,
      resolved_size: "medium",
      needs_verification: false,
    });

    const missingNutr = parseVoiceMealTranscript("2 mystery berry", TEST_CATALOG, "en");
    expect(missingNutr.items[0].needs_verification).toBe(true);
  });

  it("resolves dynamic user-ordered meal slots (7+ slots, meal 1 distinct from breakfast)", () => {
    const customSlots: VoiceConfiguredMealSlot[] = [
      { id: "slot-early-custom", label: "Early Fuel" },
      { id: "breakfast", semanticType: "breakfast", label: "Breakfast" },
      { id: "slot-mid-morning", label: "Mid Morning" },
      { id: "lunch", semanticType: "lunch", label: "Lunch" },
      { id: "slot-pre", semanticType: "pre_workout", label: "Pre Workout" },
      { id: "dinner", semanticType: "dinner", label: "Dinner" },
      { id: "slot-late-7", label: "Late Casein" },
    ];

    expect(resolveMealSlotFromReference("meal 1", customSlots)).toBe("slot-early-custom");
    expect(resolveMealSlotFromReference("first meal", customSlots)).toBe("slot-early-custom");
    expect(resolveMealSlotFromReference("breakfast", customSlots)).toBe("breakfast");
    expect(resolveMealSlotFromReference("meal 2", customSlots)).toBe("breakfast");
    expect(resolveMealSlotFromReference("meal 7", customSlots)).toBe("slot-late-7");
    expect(resolveMealSlotFromReference("meal #7", customSlots)).toBe("slot-late-7");
    expect(resolveMealSlotFromReference("meal 8", customSlots)).toBeUndefined();

    const multi = extractAllMealSlotsWithPositions("meal 1 eggs and dinner chicken", customSlots);
    expect(multi.map((m) => m.slotId)).toEqual(["slot-early-custom", "dinner"]);
  });

  it("keeps the longest configured slot match and ignores empty or out-of-range references", () => {
    const configuredSlots: VoiceConfiguredMealSlot[] = [
      { id: "custom-meal-1", label: "Meal 1" },
      { id: "snack-am", label: "Snack AM" },
    ];

    expect(
      extractAllMealSlotsWithPositions(
        "Meal 1 eggs and meal 99, plus Snack AM yogurt",
        configuredSlots,
      ),
    ).toEqual([
      {
        slotId: "custom-meal-1",
        startIndex: 0,
        endIndex: 6,
        matchedPhrase: "meal 1",
      },
      {
        slotId: "snack-am",
        startIndex: 29,
        endIndex: 37,
        matchedPhrase: "snack am",
      },
    ]);
    expect(extractAllMealSlotsWithPositions("   ", configuredSlots)).toEqual(
      [],
    );
  });

  it("persists manual meal-slot and time overrides independently unless new utterance explicitly differs", () => {
    const sameSlot = resolveMealSlotOverrideUpdate({
      currentSlotId: "lunch",
      isManuallyOverridden: true,
      nextDetectedSlotId: "lunch",
    });
    expect(sameSlot).toEqual({ slotId: "lunch", isManuallyOverridden: true });

    const missingSlot = resolveMealSlotOverrideUpdate({
      currentSlotId: "lunch",
      isManuallyOverridden: true,
      nextDetectedSlotId: undefined,
    });
    expect(missingSlot).toEqual({ slotId: "lunch", isManuallyOverridden: true });

    const differentSlot = resolveMealSlotOverrideUpdate({
      currentSlotId: "lunch",
      isManuallyOverridden: true,
      nextDetectedSlotId: "dinner",
    });
    expect(differentSlot).toEqual({ slotId: "dinner", isManuallyOverridden: false });

    expect(
      resolveTimeOverrideUpdate({
        currentTime: "evening",
        isManuallyOverridden: true,
        nextTime: undefined,
      }),
    ).toEqual({ time: "evening", isManuallyOverridden: true });

    expect(
      resolveTimeOverrideUpdate({
        currentTime: "evening",
        isManuallyOverridden: true,
        nextTime: "morning",
      }),
    ).toEqual({ time: "morning", isManuallyOverridden: false });
  });

  it("keeps meal slot and clock/time-of-day as independent channels and tags multi-meal utterances", () => {
    const res = parseVoiceMealTranscript(
      "for breakfast 2 eggs at 8:30 pm",
      TEST_CATALOG,
      "en",
    );
    expect(res.detected_meal_time).toBe("breakfast");
    expect(res.detected_meal_times).toEqual(["breakfast"]);
    expect(res.detected_time_of_day).toBe("evening");
    expect(res.detected_time_clock).toEqual({ hour: 20, minute: 30 });

    const multi = parseVoiceMealTranscript(
      "for lunch 150g chicken and for dinner 1 apple",
      TEST_CATALOG,
      "en",
    );
    expect(multi.detected_meal_times).toEqual(["lunch", "dinner"]);
    expect(multi.items.find((i) => i.matched_meal_id === "local-chicken")?.meal_slot).toBe("lunch");
    expect(multi.items.find((i) => i.matched_meal_id === "local-apple")?.meal_slot).toBe("dinner");
  });

  it("bounds candidate alternatives to at most 5 and boosts parent/sub-part matches", () => {
    const manyEggFoods: FoodItem[] = [
      ...withVoiceFoodParts(TEST_CATALOG),
      { id: "egg-a", name: "Egg scramble", calories: 149, protein: 10, carbs: 1.6, fat: 11 },
      { id: "egg-b", name: "Egg omelet", calories: 154, protein: 11, carbs: 0.6, fat: 12 },
      { id: "egg-c", name: "Egg poached", calories: 143, protein: 12.5, carbs: 0.7, fat: 9.5 },
      { id: "egg-d", name: "Egg fried", calories: 196, protein: 13.6, carbs: 0.8, fat: 14.8 },
    ];
    const scored = scoreFoodAgainstQuery("egg", manyEggFoods, {
      maxAlternatives: 5,
      parentContextId: "local-egg",
      subPartKey: "egg_white",
    });
    expect(scored.alternatives.length).toBeLessThanOrEqual(5);
    expect(scored.alternatives.some((a) => a.id === "local-egg-white")).toBe(true);
  });
});

describe("voiceMealParser hardening — Arabic reference anchors", () => {
  it("parses 'بيضة و 1 بياض و3 صفار' and reverse order as independent reviewable items", () => {
    const forward = parseVoiceMealTranscript(
      "بيضة و 1 بياض و3 صفار",
      TEST_CATALOG,
      "ar",
    );
    expect(forward.items.length).toBe(3);
    expect(forward.items.find((i) => i.matched_meal_id === "local-egg")?.unit).toBe("piece");
    expect(forward.items.find((i) => i.matched_meal_id === "local-egg-white")).toMatchObject({
      quantity: 1,
      unit: "piece",
      parent_context_id: "local-egg",
      sub_part_key: "egg_white",
      resolved_from_context: true,
      needs_verification: false,
    });
    expect(forward.items.find((i) => i.matched_meal_id === "local-egg-yolk")).toMatchObject({
      quantity: 3,
      unit: "piece",
      parent_context_id: "local-egg",
      sub_part_key: "egg_yolk",
      resolved_from_context: true,
      needs_verification: false,
    });

    const reversed = parseVoiceMealTranscript(
      "1 بياض و3 صفار وبيضة",
      TEST_CATALOG,
      "ar",
    );
    expect(reversed.items.find((i) => i.matched_meal_id === "local-egg-white")?.parent_context_id).toBe("local-egg");
    expect(reversed.items.find((i) => i.matched_meal_id === "local-egg-yolk")?.parent_context_id).toBe("local-egg");
  });

  it("handles '1 تفاحة' medium default without false confirmation and keeps countable units for plurals", () => {
    const oneApple = parseVoiceMealTranscript("1 تفاحة", TEST_CATALOG, "ar");
    expect(oneApple.items[0]).toMatchObject({
      matched_meal_id: "local-apple",
      quantity: 1,
      unit: "piece",
      size_defaulted: true,
      resolved_size: "medium",
      needs_verification: false,
    });

    const fiveApples = parseVoiceMealTranscript("خمس تفاحات", TEST_CATALOG, "ar");
    expect(fiveApples.items[0]).toMatchObject({
      matched_meal_id: "local-apple",
      quantity: 5,
      unit: "piece",
    });
  });

  it("routes 'الإفطار 5 بيضات مساءً' to breakfast + evening independently without cross-blocking", () => {
    const res = parseVoiceMealTranscript(
      "الإفطار 5 بيضات مساءً",
      TEST_CATALOG,
      "ar",
    );
    expect(res.detected_meal_time).toBe("breakfast");
    expect(res.detected_meal_times).toEqual(["breakfast"]);
    expect(res.detected_time_of_day).toBe("evening");
    expect(extractTimeOfDayFromTranscript("الإفطار 5 بيضات مساءً")?.period).toBe("evening");
    expect(res.items[0]).toMatchObject({
      matched_meal_id: "local-egg",
      quantity: 5,
      unit: "piece",
      meal_slot: "breakfast",
    });
  });
});

describe("voiceMealParser regression — unseen foods, sub-parts, fractions, plurals, and custom slots", () => {
  const UNSEEN_CATALOG: FoodItem[] = [
    {
      id: "usda-169118",
      name: "Pear",
      name_en: "Pear",
      name_ar: "كمثرى",
      calories: 57,
      protein: 0.4,
      carbs: 15,
      fat: 0.1,
      measurements: [
        {
          id: "m-pear-med",
          type: "piece",
          unit: 178,
          description: "1 medium pear (178g)",
          description_en: "1 medium pear (178g)",
          description_ar: "كمثرى متوسطة (178 غرام)",
        },
        { id: "m-pear-g", type: "gram", unit: 1, description: "1 g" },
      ],
    },
    {
      id: "usda-169910",
      name: "Mango",
      name_en: "Mango",
      name_ar: "مانجو",
      calories: 60,
      protein: 0.8,
      carbs: 15,
      fat: 0.4,
      measurements: [
        {
          id: "m-mango-pc",
          type: "piece",
          unit: 207,
          description: "1 medium mango (207g)",
          description_en: "1 medium mango (207g)",
          description_ar: "مانجو متوسطة (207 غرام)",
        },
        { id: "m-mango-g", type: "gram", unit: 1, description: "1 g" },
      ],
    },
    {
      id: "usda-171705",
      name: "Avocado",
      name_en: "Avocado",
      name_ar: "أفوكادو",
      calories: 160,
      protein: 2,
      carbs: 8.5,
      fat: 14.7,
      measurements: [
        {
          id: "m-avo-pc",
          type: "piece",
          unit: 150,
          description: "1 medium avocado (150g)",
          description_en: "1 medium avocado (150g)",
          description_ar: "حبة متوسطة (150 غرام)",
        },
        { id: "m-avo-g", type: "gram", unit: 1, description: "1 g" },
      ],
    },
    {
      id: "usda-169097",
      name: "Orange",
      name_en: "Orange",
      name_ar: "برتقال",
      calories: 47,
      protein: 0.9,
      carbs: 12,
      fat: 0.1,
      measurements: [
        {
          id: "m-orange-pc",
          type: "piece",
          unit: 131,
          description: "1 medium orange (131g)",
          description_en: "1 medium orange (131g)",
          description_ar: "برتقالة متوسطة (131 غرام)",
        },
        { id: "m-orange-g", type: "gram", unit: 1, description: "1 g" },
      ],
    },
    {
      id: "usda-169928",
      name: "Peach",
      name_en: "Peach",
      name_ar: "خوخ",
      calories: 39,
      protein: 0.9,
      carbs: 10,
      fat: 0.3,
      measurements: [
        {
          id: "m-peach-pc",
          type: "piece",
          unit: 150,
          description: "1 medium peach (150g)",
          description_en: "1 medium peach (150g)",
          description_ar: "خوخة متوسطة (150 غرام)",
        },
        { id: "m-peach-g", type: "gram", unit: 1, description: "1 g" },
      ],
    },
    {
      id: "usda-990001",
      name: "Cacao pod",
      name_en: "Cacao pod",
      name_ar: "ثمرة كاكاو",
      calories: 228,
      protein: 20,
      carbs: 58,
      fat: 14,
      measurements: [
        { id: "m-cacao-pc", type: "piece", unit: 100, description: "1 whole pod (100g)" },
        { id: "m-cacao-g", type: "gram", unit: 1, description: "1 g" },
      ],
    },
    {
      id: "usda-990002",
      name: "Cacao nib",
      name_en: "Cacao nib",
      name_ar: "حبيبات كاكاو",
      calories: 600,
      protein: 14,
      carbs: 34,
      fat: 46,
      measurements: [
        { id: "m-nib-pc", type: "piece", unit: 15, description: "1 portion (15g)" },
        { id: "m-nib-g", type: "gram", unit: 1, description: "1 g" },
      ],
    },
    {
      id: "usda-990003",
      name: "White bread",
      name_en: "White bread",
      name_ar: "خبز أبيض",
      calories: 265,
      protein: 9,
      carbs: 49,
      fat: 3.2,
    },
    {
      id: "usda-990004",
      name: "Nib sauce",
      name_en: "Nib sauce",
      name_ar: "صلصة",
      calories: 180,
      protein: 2,
      carbs: 10,
      fat: 14,
    },
    {
      id: "usda-990005",
      name: "Incomplete plum",
      name_en: "Incomplete plum",
      name_ar: "برقوق غير مكتمل",
      calories: Number.NaN,
      protein: 0.7,
      carbs: 11,
      fat: 0.3,
      measurements: [{ id: "m-plum-pc", type: "piece", unit: 66, description: "1 medium plum (66g)" }],
    },
  ];

  it("defaults unseen countable foods to medium size without false confirmation and handles plurals and fractions", () => {
    const pearEn = parseVoiceMealTranscript("1 pear", UNSEEN_CATALOG, "en");
    expect(pearEn.items[0]).toMatchObject({
      matched_meal_id: "usda-169118",
      quantity: 1,
      unit: "piece",
      size_defaulted: true,
      resolved_size: "medium",
      needs_verification: false,
    });

    const mangoes = parseVoiceMealTranscript("3 mangoes", UNSEEN_CATALOG, "en");
    expect(mangoes.items[0]).toMatchObject({
      matched_meal_id: "usda-169910",
      quantity: 3,
      unit: "piece",
      size_defaulted: true,
      resolved_size: "medium",
      needs_verification: false,
    });

    const avocados = parseVoiceMealTranscript("1 1/2 avocados", UNSEEN_CATALOG, "en");
    expect(avocados.items[0]).toMatchObject({
      matched_meal_id: "usda-171705",
      quantity: 1.5,
      unit: "piece",
      needs_verification: false,
    });

    const pearAr = parseVoiceMealTranscript("1 كمثرى", UNSEEN_CATALOG, "ar");
    expect(pearAr.items[0]).toMatchObject({
      matched_meal_id: "usda-169118",
      quantity: 1,
      unit: "piece",
      size_defaulted: true,
      resolved_size: "medium",
      needs_verification: false,
    });

    const orangesAr = parseVoiceMealTranscript("4 برتقالات", UNSEEN_CATALOG, "ar");
    expect(orangesAr.items[0]).toMatchObject({
      matched_meal_id: "usda-169097",
      quantity: 4,
      unit: "piece",
    });

    const peachFraction = parseVoiceMealTranscript("خوخة ونص", UNSEEN_CATALOG, "ar");
    expect(peachFraction.items[0]).toMatchObject({
      matched_meal_id: "usda-169928",
      quantity: 1.5,
      unit: "piece",
    });

    const invalidNutrition = parseVoiceMealTranscript("1 incomplete plum", UNSEEN_CATALOG, "en");
    expect(invalidNutrition.items[0].needs_verification).toBe(true);
  });

  it("supports unseen sub-parts via runtime locale pack, respects rawTokens.every guard, and derives parent hints from catalog FoodItem", () => {
    registerVoiceLocalePack(createRegressionLocalePack());
    const bound = parseVoiceMealTranscript("1 cacao pod and 2 nibs", UNSEEN_CATALOG, "en");
    expect(bound.items.find((i) => i.matched_meal_id === "usda-990002")).toMatchObject({
      quantity: 2,
      unit: "piece",
      parent_context_id: "usda-990001",
      sub_part_key: "cacao_nib",
      resolved_from_context: true,
    });
    const nonHijacked = parseVoiceMealTranscript(
      "1 cacao pod and 1 nib sauce and 2 white bread",
      UNSEEN_CATALOG,
      "en",
    );
    expect(nonHijacked.items.some((i) => i.matched_meal_id === "usda-990004")).toBe(true);
    expect(nonHijacked.items.some((i) => i.matched_meal_id === "usda-990003")).toBe(true);
    expect(nonHijacked.items.some((i) => i.matched_meal_id === "usda-990002")).toBe(false);
    const scored = scoreFoodAgainstQuery("cacao", UNSEEN_CATALOG, {
      parentContextId: "usda-990001",
      maxAlternatives: 5,
    });
    expect(scored.best?.food.id).toBe("usda-990001");
    expect(scored.alternatives.some((a) => a.id === "usda-990002")).toBe(true);
    expect(extractTimeOfDayFromTranscript("1 pear at sunbreak")?.period).toBe("dawn");
  });

  it("routes custom-ordered slots (with a user-added slot BEFORE breakfast) and Arabic tanween clock times without leaking unconfigured IDs", () => {
    const customOrder: VoiceConfiguredMealSlot[] = [
      { id: "slot-pre-breakfast-0", label: "Dawn Fuel" },
      { id: "breakfast", semanticType: "breakfast", label: "Breakfast" },
      { id: "lunch", semanticType: "lunch", label: "Lunch" },
      { id: "snack", semanticType: "snack", label: "Snack" },
      { id: "slot-evening-5", label: "Late Refuel" },
    ];

    const meal1 = parseVoiceMealTranscript(
      "meal 1 2 pears",
      UNSEEN_CATALOG,
      "en",
      { configuredMealSlots: customOrder },
    );
    expect(meal1.detected_meal_times).toEqual(["slot-pre-breakfast-0"]);
    expect(meal1.detected_meal_time).toBeUndefined();
    expect(meal1.items[0]).toMatchObject({
      matched_meal_id: "usda-169118",
      quantity: 2,
      unit: "piece",
      meal_slot: "slot-pre-breakfast-0",
    });

    const meal2 = parseVoiceMealTranscript(
      "meal 2 1 mango",
      UNSEEN_CATALOG,
      "en",
      { configuredMealSlots: customOrder },
    );
    expect(meal2.detected_meal_times).toEqual(["breakfast"]);
    expect(meal2.detected_meal_time).toBe("breakfast");

    // Unconfigured semantic slot ("dinner" removed by user) must NOT leak a ghost ID
    expect(resolveMealSlotFromReference("dinner", customOrder)).toBeUndefined();

    // Arabic tanween clock time ("الساعة 6 مساءً") decouples cleanly from meal 1
    const arTanween = parseVoiceMealTranscript(
      "الوجبة 1 2 كمثرى الساعة 6 مساءً",
      UNSEEN_CATALOG,
      "ar",
      { configuredMealSlots: customOrder },
    );
    expect(arTanween.detected_meal_times).toEqual(["slot-pre-breakfast-0"]);
    expect(arTanween.detected_time_clock).toEqual({ hour: 18, minute: 0 });
    expect(arTanween.detected_time_of_day).toBe("evening");
    expect(arTanween.items[0]).toMatchObject({
      matched_meal_id: "usda-169118",
      quantity: 2,
      unit: "piece",
      meal_slot: "slot-pre-breakfast-0",
    });

    // A custom slot label that collides with a catalog food name must not erase the sole food item
    const foodLabelSlots: VoiceConfiguredMealSlot[] = [
      { id: "slot-pear", label: "Pear" },
      { id: "breakfast", semanticType: "breakfast", label: "Breakfast" },
    ];
    const foodLabelParse = parseVoiceMealTranscript(
      "1 pear",
      UNSEEN_CATALOG,
      "en",
      { configuredMealSlots: foodLabelSlots },
    );
    expect(foodLabelParse.items[0]).toMatchObject({
      matched_meal_id: "usda-169118",
      quantity: 1,
      unit: "piece",
    });
  });
});

describe("bounded regex safety", () => {
  it("keeps normal fraction parsing while surviving adversarial whitespace and digits", () => {
    const normal = parseVoiceMealTranscript(
      "1 and a half apples",
      TEST_CATALOG,
      "en",
    );
    expect(normal.items.length).toBeGreaterThan(0);

    const adversarialInputs = [
      `${"9".repeat(12000)} and a half`,
      " ".repeat(12000),
      `تفاح${" ".repeat(8000)}و${" ".repeat(8000)}نص`,
      `${"تفاح ".repeat(4000)}و`,
    ];
    for (const transcript of adversarialInputs) {
      const parsed = parseVoiceMealTranscript(transcript, TEST_CATALOG, "ar");
      expect(Array.isArray(parsed.items)).toBe(true);
    }
  });
});
