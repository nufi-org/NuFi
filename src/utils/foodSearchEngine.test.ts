import {
  normalizeArabicText,
  damerauLevenshtein,
  buildFoodSearchIndex,
  queryFoodSearchIndex,
  matchHistoryFoodItem,
  SearchableFoodInput,
} from "./foodSearchEngine";
import {
  getUsdaFoodDetails,
  searchAllFoods,
  localizeFoodDisplayName,
  getUsdaCategoryInfo,
  getAvailableFoodCategories,
  getStaticFoodCategories,
  getUsdaCategoriesMap,
} from "./usdaDatabase";

describe("Food Search Engine & USDA Dataset", () => {
  test("normalizeArabicText unifies letters and removes tashkeel", () => {
    expect(normalizeArabicText("تُفَّاحَةٌ")).toBe("تفاحه");
    expect(normalizeArabicText("إجَّاص")).toBe("اجاص");
    expect(normalizeArabicText("آيس كريم")).toBe("ايس كريم");
    expect(normalizeArabicText("طَمَاطِمْ")).toBe("طماطم");
    expect(normalizeArabicText("مُوسَى")).toBe("موسي");
    expect(normalizeArabicText("مَسْؤُول")).toBe("مسوول");
  });

  test("damerauLevenshtein computes bounded edit distance with transpositions", () => {
    expect(damerauLevenshtein("apple", "apple")).toBe(0);
    expect(damerauLevenshtein("apple", "aple")).toBe(1);
    expect(damerauLevenshtein("chiken", "chicken")).toBe(1);
    expect(damerauLevenshtein("egplant", "eggplant")).toBe(1);
    expect(damerauLevenshtein("تفاح", "تفاحه")).toBe(1);
    expect(
      damerauLevenshtein(
        normalizeArabicText("بندوره"),
        normalizeArabicText("بندورة"),
      ),
    ).toBe(0);
    expect(damerauLevenshtein("abc", "xyz", 1)).toBe(2);
  });

  test("queryFoodSearchIndex matches colloquial Arabic dialects and typos", () => {
    const sampleData: SearchableFoodInput[] = [
      {
        id: "usda-169228",
        categoryId: 11,
        name_en: "Eggplant, raw",
        name_ar: "باذنجان، نيء",
        aliases: ["باذنجان", "برنجان", "بتنجان", "اسود", "aubergine", "brinjal"],
        energy: 25,
        protein: 0.98,
        carbohydrate: 5.88,
        fat: 0.18,
      },
      {
        id: "usda-170457",
        categoryId: 11,
        name_en: "Tomatoes, red, ripe, raw",
        name_ar: "طماطم، أحمر، ناضج، نيء",
        aliases: ["طماطم", "بندورة", "قوطة", "طماطة", "مطيشة"],
        energy: 18,
        protein: 0.88,
        carbohydrate: 3.89,
        fat: 0.2,
      },
      {
        id: "usda-172455",
        categoryId: 16,
        name_en: "Falafel, home-prepared",
        name_ar: "فلافل، محضّر منزلياً",
        aliases: ["فلافل", "طعمية", "طعميه"],
        energy: 333,
        protein: 13.3,
        carbohydrate: 31.8,
        fat: 17.8,
      },
      {
        id: "usda-171075",
        categoryId: 5,
        name_en: "Chicken, breast, meat only, cooked, roasted",
        name_ar: "دجاج، صدر، اللحم فقط، مطبوخ، مشوي",
        aliases: ["دجاج", "فراخ", "فرخة", "جاج", "فروج", "poultry"],
        energy: 165,
        protein: 31.0,
        carbohydrate: 0,
        fat: 3.57,
      },
    ];

    const index = buildFoodSearchIndex(sampleData);

    // Exact Arabic name
    const res1 = queryFoodSearchIndex(index, "باذنجان");
    expect(res1.data[0].id).toBe("usda-169228");

    // Colloquial dialect aliases
    const resBrinjan = queryFoodSearchIndex(index, "برنجان");
    expect(resBrinjan.data[0].id).toBe("usda-169228");

    const resBandora = queryFoodSearchIndex(index, "بندورة");
    expect(resBandora.data[0].id).toBe("usda-170457");

    const resTaameya = queryFoodSearchIndex(index, "طعمية");
    expect(resTaameya.data[0].id).toBe("usda-172455");

    const resFarakh = queryFoodSearchIndex(index, "فراخ");
    expect(resFarakh.data[0].id).toBe("usda-171075");

    // English search & English typos
    const resEn = queryFoodSearchIndex(index, "eggplant");
    expect(resEn.data[0].id).toBe("usda-169228");

    const resTypoEn = queryFoodSearchIndex(index, "chiken");
    expect(resTypoEn.data[0].id).toBe("usda-171075");
  });

  test("searchAllFoods queries full merged USDA dataset offline with pagination", async () => {
    const result = await searchAllFoods({
      searchTerm: "eggplant",
      page: 1,
      pageSize: 5,
    });
    expect(result.total).toBeGreaterThan(0);
    expect(result.data.length).toBeGreaterThan(0);
    expect(result.data[0].name_en.toLowerCase()).toContain("eggplant");
    expect(result.data[0].name_ar.length).toBeGreaterThan(0);
    expect(result.data[0].source).toBe("foundation");

    // Pagination test
    const page2 = await searchAllFoods({
      searchTerm: "chicken",
      page: 2,
      pageSize: 5,
    });
    expect(page2.page).toBe(2);
    expect(page2.pageSize).toBe(5);
    expect(page2.total).toBeGreaterThan(5);
  });

  test("queryFoodSearchIndex gives subtle priority to Foundation items on exact raw-food queries", () => {
    const index = buildFoodSearchIndex([
      {
        id: "usda-sr",
        categoryId: 11,
        name_en: "Kale, raw",
        name_ar: "كيل، نيء",
        aliases: [],
        energy: 49,
        protein: 4.3,
        carbohydrate: 8.8,
        fat: 0.9,
        source: "sr_legacy",
      },
      {
        id: "usda-ff",
        categoryId: 11,
        name_en: "Kale, raw",
        name_ar: "كيل، نيء",
        aliases: [],
        energy: 43,
        protein: 2.9,
        carbohydrate: 4.4,
        fat: 1.5,
        source: "foundation",
      },
    ]);

    const res = queryFoodSearchIndex(index, "kale, raw");
    expect(res.data[0].id).toBe("usda-ff");
  });

  test("getUsdaFoodDetails resolves Foundation exact-match replacement with SR Legacy fallback", async () => {
    const details = await getUsdaFoodDetails("usda-169228");
    expect(details).not.toBeNull();
    expect(details?.id).toBe("usda-169228");
    expect(details?.food_source).toBe("foundation");
    // Updated from Foundation Atwater General Energy (2047)
    expect(details?.energy).toBe(26.1);
    expect(details?.name_ar).toContain("باذنجان");
    expect(Array.isArray(details?.additionalNutrients)).toBe(true);
    expect(details!.additionalNutrients!.length).toBeGreaterThan(25);
    // Retains SR Legacy micronutrient fallback (e.g. Vitamin B-6 1175)
    expect(details!.additionalNutrients!.some((n) => n.id === 1175 && n.amount > 0)).toBe(true);

    // Check portion sizes are deduplicated, preserved, and localized
    expect(details!.measurements.length).toBeGreaterThanOrEqual(3);
    const serving = details!.measurements[0];
    expect(serving.unit).toBeGreaterThan(0);
    expect(serving.description.length).toBeGreaterThan(0);
  });

  test("getUsdaFoodDetails resolves newly added Foundation Foods and SR Legacy-only foods", async () => {
    const grapeTomato = await getUsdaFoodDetails("usda-321360");
    expect(grapeTomato).not.toBeNull();
    expect(grapeTomato?.food_source).toBe("foundation");
    expect(grapeTomato?.energy).toBeGreaterThan(0);
    expect(grapeTomato?.name_ar?.length).toBeGreaterThan(0);
    expect(grapeTomato!.additionalNutrients!.length).toBeGreaterThan(15);

    const srApple = await getUsdaFoodDetails("usda-171688");
    expect(srApple).not.toBeNull();
    expect(srApple?.food_source).toBe("sr_legacy");
  });

  test("localization helpers format food names and categories correctly", () => {
    const food = { name_en: "Apple", name_ar: "تفاح" };
    expect(localizeFoodDisplayName(food, "ar")).toBe("تفاح");
    expect(localizeFoodDisplayName(food, "en")).toBe("Apple");

    const cat11 = getUsdaCategoryInfo(11, "ar");
    expect(cat11.name).toBe("الخضروات ومنتجاتها");
    const cat11En = getUsdaCategoryInfo(11, "en");
    expect(cat11En.name).toBe("Vegetables and Vegetable Products");
  });

  test("deduplication preserves primary Foundation/SR Legacy records and enriches unique FNDDS portions", async () => {
    // "Cream, heavy" exists in Foundation (fdcId=2346386) and FNDDS — must NOT be duplicated
    const creamRes = await searchAllFoods({
      searchTerm: "Cream, heavy",
      page: 1,
      pageSize: 10,
    });
    const exactCreams = creamRes.data.filter(
      (item) => item.name_en.toLowerCase() === "cream, heavy",
    );
    expect(exactCreams.length).toBe(1);
    expect(exactCreams[0].source).toBe("foundation");

    const creamDetails = await getUsdaFoodDetails("usda-2346386");
    expect(creamDetails).not.toBeNull();
    expect(creamDetails?.food_source).toBe("foundation");
    // Enriched with FNDDS portions (cup / fl oz) in addition to 15g serving
    expect(
      creamDetails!.measurements.some((m) =>
        m.description.toLowerCase().includes("cup"),
      ),
    ).toBe(true);

    // "Eggnog" exists in SR Legacy (fdcId=171258) and FNDDS — must stay sr_legacy
    const eggnogRes = await searchAllFoods({
      searchTerm: "Eggnog",
      page: 1,
      pageSize: 10,
    });
    const exactEggnogs = eggnogRes.data.filter(
      (item) => item.name_en.toLowerCase() === "eggnog",
    );
    expect(exactEggnogs.length).toBe(1);
    expect(exactEggnogs[0].source).toBe("sr_legacy");
  });

  test("getUsdaFoodDetails resolves FNDDS composite dishes with finite nutrients, Arabic labels, and >0 micronutrients", async () => {
    // FNDDS dish: Cheeseburger (McDonalds) (fdcId=2706892)
    const burger = await getUsdaFoodDetails("usda-2706892");
    expect(burger).not.toBeNull();
    expect(burger?.food_source).toBe("fndds");
    expect(Number.isFinite(burger?.energy)).toBe(true);
    expect(burger?.energy).toBeGreaterThan(0);
    expect(Number.isFinite(burger?.protein)).toBe(true);
    expect(Number.isFinite(burger?.carbohydrate)).toBe(true);
    expect(Number.isFinite(burger?.fat)).toBe(true);
    expect(burger?.name_ar?.length).toBeGreaterThan(0);
    expect(burger?.measurements.length).toBeGreaterThanOrEqual(2);
    expect(Array.isArray(detailsOrUndefined(burger)?.additionalNutrients)).toBe(true);
    expect(burger!.additionalNutrients!.every((n) => n.amount > 0)).toBe(true);

    // Search surfaces FNDDS composite dishes on meal/dish queries (both EN and AR)
    const dishEn = await searchAllFoods({
      searchTerm: "cheeseburger mcdonalds",
      page: 1,
      pageSize: 10,
    });
    expect(dishEn.data.length).toBeGreaterThan(0);
    expect(dishEn.data.some((d) => d.source === "fndds")).toBe(true);

    const dishAr = await searchAllFoods({
      searchTerm: "تشيز برجر",
      page: 1,
      pageSize: 10,
    });
    expect(dishAr.data.length).toBeGreaterThan(0);
    expect(dishAr.data.some((d) => d.source === "fndds")).toBe(true);
  });

  test("ranking prefers Foundation > SR Legacy over FNDDS composite dishes on single-ingredient queries", () => {
    const index = buildFoodSearchIndex([
      {
        id: "usda-fndds-dish",
        categoryId: 22,
        name_en: "Apple, baked",
        name_ar: "تفاح، مخبوز",
        aliases: [],
        energy: 95,
        protein: 0.3,
        carbohydrate: 24,
        fat: 0.2,
        source: "fndds",
      },
      {
        id: "usda-sr-raw",
        categoryId: 9,
        name_en: "Apples, raw",
        name_ar: "تفاح، نيء",
        aliases: [],
        energy: 52,
        protein: 0.26,
        carbohydrate: 13.8,
        fat: 0.17,
        source: "sr_legacy",
      },
      {
        id: "usda-ff-raw",
        categoryId: 9,
        name_en: "Apples, raw",
        name_ar: "تفاح، نيء",
        aliases: [],
        energy: 52,
        protein: 0.26,
        carbohydrate: 13.8,
        fat: 0.17,
        source: "foundation",
      },
    ]);

    const res = queryFoodSearchIndex(index, "apples");
    expect(res.data[0].id).toBe("usda-ff-raw");
    expect(res.data[1].id).toBe("usda-sr-raw");
    expect(res.data[2].id).toBe("usda-fndds-dish");
  });

  test("excludedCategoryIds hides excluded categories during browse and search", async () => {
    const index = buildFoodSearchIndex([
      {
        id: "fruit-1",
        categoryId: 9,
        name_en: "Apples, raw",
        name_ar: "تفاح، نيء",
        aliases: [],
        energy: 52,
        protein: 0.3,
        carbohydrate: 14,
        fat: 0.2,
      },
      {
        id: "dairy-1",
        categoryId: 1,
        name_en: "Milk, whole",
        name_ar: "حليب كامل الدسم",
        aliases: [],
        energy: 61,
        protein: 3.2,
        carbohydrate: 4.8,
        fat: 3.3,
      },
      {
        id: "baked-1",
        categoryId: 18,
        name_en: "Apple pie",
        name_ar: "فطيرة تفاح",
        aliases: [],
        energy: 237,
        protein: 1.9,
        carbohydrate: 34,
        fat: 11,
      },
    ]);

    // Empty browse excludes category 9
    const browseFiltered = queryFoodSearchIndex(index, "", {
      excludedCategoryIds: [9],
    });
    expect(browseFiltered.data.some((d) => d.categoryId === 9)).toBe(false);
    expect(browseFiltered.total).toBe(2);

    // Search query "apple" excludes Fruits (9) while keeping Baked Products (18)
    const searchFiltered = queryFoodSearchIndex(index, "apple", {
      excludedCategoryIds: [9],
    });
    expect(searchFiltered.data.map((d) => d.id)).toEqual(["baked-1"]);

    // Full dataset integration check
    const categories = await getAvailableFoodCategories();
    expect(categories.length).toBeGreaterThanOrEqual(20);
    expect(categories.some((c) => c.id === 9)).toBe(true);

    const noFruits = await searchAllFoods({
      searchTerm: "apple",
      page: 1,
      pageSize: 15,
      excludedCategoryIds: [9],
    });
    expect(noFruits.data.every((item) => item.categoryId !== 9)).toBe(true);

    const restoredFruits = await searchAllFoods({
      searchTerm: "apple",
      page: 1,
      pageSize: 15,
      excludedCategoryIds: [],
    });
    expect(restoredFruits.data.some((item) => item.categoryId === 9)).toBe(true);
  });

  test("dataset completely excludes alcoholic beverages, wine, beer, liquor, and category 28", async () => {
    const categoriesMap = getUsdaCategoriesMap();
    expect(categoriesMap["28"]).toBeUndefined();
    expect(categoriesMap["14"]?.icon).not.toBe("wine-outline");

    const staticCategories = getStaticFoodCategories();
    expect(staticCategories.some((c) => c.id === 28)).toBe(false);

    const availableCategories = await getAvailableFoodCategories();
    expect(availableCategories.some((c) => c.id === 28)).toBe(false);
    expect(availableCategories.length).toBe(25);

    const forbiddenTerms = [
      "wine",
      "beer",
      "whiskey",
      "vodka",
      "rum",
      "gin",
      "tequila",
      "champagne",
      "liqueur",
      "نبيذ",
      "خمر",
      "ويسكي",
      "فودكا",
      "كحول",
    ];

    for (const term of forbiddenTerms) {
      const res = await searchAllFoods({
        searchTerm: term,
        page: 1,
        pageSize: 50,
      });
      const nonVinegarRootBeer = res.data.filter(
        (item) =>
          !/\bvinegar\b/i.test(item.name_en) &&
          !/\broot beer\b/i.test(item.name_en) &&
          !/\bginger ale\b/i.test(item.name_en) &&
          !/\bproduced by alcohol extraction\b/i.test(item.name_en) &&
          !/\bno alcohol\b/i.test(item.name_en),
      );
      expect(nonVinegarRootBeer.filter((item) => item.categoryId === 28)).toEqual([]);
      expect(
        nonVinegarRootBeer.filter((item) =>
          /\b(alcoholic|wine|beer|whiskey|vodka|rum|gin|tequila|champagne|liqueur)\b/i.test(
            item.name_en,
          ),
        ),
      ).toEqual([]);
    }
  });

  test("multi-word queries require ALL words (AND logic) and match regardless of word order", () => {
    const index = buildFoodSearchIndex([
      {
        id: "only-chicken",
        categoryId: 5,
        name_en: "Chicken breast, raw",
        name_ar: "صدر دجاج نيء",
        aliases: [],
        energy: 120,
        protein: 23,
        carbohydrate: 0,
        fat: 2.6,
      },
      {
        id: "only-grilled",
        categoryId: 15,
        name_en: "Salmon, grilled",
        name_ar: "سمك سلمون مشوي",
        aliases: [],
        energy: 182,
        protein: 25,
        carbohydrate: 0,
        fat: 8.1,
      },
      {
        id: "any-order-chicken",
        categoryId: 5,
        name_en: "Chicken, grilled",
        name_ar: "دجاج، مشوي",
        aliases: [],
        energy: 165,
        protein: 31,
        carbohydrate: 0,
        fat: 3.6,
      },
      {
        id: "same-order-noncontig",
        categoryId: 5,
        name_en: "Grilled boneless chicken",
        name_ar: "مشوي بدون عظم دجاج",
        aliases: [],
        energy: 165,
        protein: 31,
        carbohydrate: 0,
        fat: 3.6,
      },
      {
        id: "same-order-exact",
        categoryId: 5,
        name_en: "Grilled chicken",
        name_ar: "مشوي دجاج",
        aliases: [],
        energy: 165,
        protein: 31,
        carbohydrate: 0,
        fat: 3.6,
      },
    ]);

    const res = queryFoodSearchIndex(index, "grilled chicken");
    const ids = res.data.map((item) => item.id);

    // Must NOT include single-word partial matches
    expect(ids).not.toContain("only-chicken");
    expect(ids).not.toContain("only-grilled");

    // Must include all items matching both words (regardless of order),
    // with exact/same-order ranked ahead of any-order
    expect(ids).toEqual([
      "same-order-exact",
      "same-order-noncontig",
      "any-order-chicken",
    ]);
  });

  test("handles per-word Arabic normalization (optional 'ال', أ/إ/آ, ة/ه, ى/ي) and multi-word fuzzy typos", () => {
    const index = buildFoodSearchIndex([
      {
        id: "ar-indef",
        categoryId: 5,
        name_en: "Chicken, grilled",
        name_ar: "دجاج مشوي",
        aliases: [],
        energy: 165,
        protein: 31,
        carbohydrate: 0,
        fat: 3.6,
      },
      {
        id: "ar-def",
        categoryId: 9,
        name_en: "Green apple",
        name_ar: "التفاح الأخضر",
        aliases: [],
        energy: 52,
        protein: 0.3,
        carbohydrate: 14,
        fat: 0.2,
      },
      {
        id: "ar-partial",
        categoryId: 5,
        name_en: "Chicken, boiled",
        name_ar: "دجاج مسلوق",
        aliases: [],
        energy: 150,
        protein: 29,
        carbohydrate: 0,
        fat: 3,
      },
    ]);

    // Optional "ال" on both words matching indefinite stored Arabic words
    const resAl = queryFoodSearchIndex(index, "الدجاج المشوى");
    expect(resAl.data.map((d) => d.id)).toEqual(["ar-indef"]);

    // Indefinite + letter variants matching definite stored Arabic words
    const resIndef = queryFoodSearchIndex(index, "تفاح اخضر");
    expect(resIndef.data.map((d) => d.id)).toEqual(["ar-def"]);

    // Multi-word fuzzy typo on both tokens ("grild chiken")
    const resFuzzy = queryFoodSearchIndex(index, "grild chiken");
    expect(resFuzzy.data.map((d) => d.id)).toEqual(["ar-indef"]);
  });

  test("ranks exact/same-order > any-order > fuzzy, and applies contextual frequency boost among comparable matches", () => {
    const index = buildFoodSearchIndex([
      {
        id: "same-order",
        categoryId: 5,
        name_en: "Grilled chicken",
        name_ar: "دجاج مشوي",
        aliases: [],
        energy: 165,
        protein: 31,
        carbohydrate: 0,
        fat: 3.6,
      },
      {
        id: "any-order",
        categoryId: 5,
        name_en: "Chicken, grilled",
        name_ar: "مشوي دجاج",
        aliases: [],
        energy: 165,
        protein: 31,
        carbohydrate: 0,
        fat: 3.6,
      },
      {
        id: "comparable-a",
        categoryId: 5,
        name_en: "Chicken, thigh, cooked",
        name_ar: "فخذ دجاج مطبوخ",
        aliases: [],
        energy: 195,
        protein: 25,
        carbohydrate: 0,
        fat: 10,
      },
      {
        id: "comparable-b",
        categoryId: 5,
        name_en: "Chicken, wing, cooked",
        name_ar: "جناح دجاج مطبوخ",
        aliases: [],
        energy: 210,
        protein: 23,
        carbohydrate: 0,
        fat: 13,
      },
      {
        id: "comparable-c",
        categoryId: 5,
        name_en: "Chicken, drumstick, cooked",
        name_ar: "دبوس دجاج مطبوخ",
        aliases: [],
        energy: 175,
        protein: 24,
        carbohydrate: 0,
        fat: 8,
      },
    ]);

    // 1. Even if "any-order" is eaten frequently in context, "same-order" remains ahead of "any-order"
    const orderedRes = queryFoodSearchIndex(index, "grilled chicken", {
      habitSignals: {
        "any-order": {
          totalCount: 10,
          withinTimeWindowCount: 10,
          sameMealOrderCount: 10,
          exactContextCount: 10,
        },
      },
    });
    expect(orderedRes.data.map((d) => d.id)).toEqual([
      "same-order",
      "any-order",
    ]);

    // 2. Among comparable text matches ("Chicken, ... cooked"), contextual frequency boost decides order
    const comparableRes = queryFoodSearchIndex(index, "chicken cooked", {
      habitSignals: {
        "comparable-b": {
          totalCount: 4,
          withinTimeWindowCount: 4,
          sameMealOrderCount: 4,
          exactContextCount: 4,
        },
        "comparable-c": {
          totalCount: 4,
          withinTimeWindowCount: 0,
          sameMealOrderCount: 0,
          exactContextCount: 0,
        },
      },
    });
    const comparableIds = comparableRes.data
      .map((d) => d.id)
      .filter((id) => id.startsWith("comparable-"));
    // comparable-b (in ±3h & mealOrder context) > comparable-c (frequent out of context) > comparable-a (never eaten)
    expect(comparableIds).toEqual([
      "comparable-b",
      "comparable-c",
      "comparable-a",
    ]);
  });

  test("matchHistoryFoodItem applies looser fuzzy typo & compound tolerance while remaining strictly query-relevant", () => {
    const chicken = {
      name_en: "Chicken, breast, meat only, cooked, roasted",
      name_ar: "دجاج، صدر، مطبوخ، مشوي",
      aliases: ["فراخ", "جاج"],
    };
    const peanutButter = {
      name_en: "Peanut butter, smooth style",
      name_ar: "زبدة الفول السوداني",
      aliases: [],
    };
    const salmon = {
      name_en: "Salmon, Atlantic, grilled",
      name_ar: "سمك سلمون مشوي",
      aliases: [],
    };
    const spaghetti = {
      name_en: "Spaghetti, cooked",
      name_ar: "سباغيتي مطبوخ",
      aliases: [],
    };
    const eggplant = {
      name_en: "Eggplant, raw",
      name_ar: "باذنجان، نيء",
      aliases: ["بتنجان"],
    };

    const catalogIndex = buildFoodSearchIndex([
      {
        id: "c-1",
        categoryId: 5,
        ...chicken,
        energy: 165,
        protein: 31,
        carbohydrate: 0,
        fat: 3.6,
      },
      {
        id: "c-2",
        categoryId: 12,
        ...peanutButter,
        energy: 588,
        protein: 25,
        carbohydrate: 20,
        fat: 50,
      },
      {
        id: "c-3",
        categoryId: 20,
        ...spaghetti,
        energy: 158,
        protein: 5.8,
        carbohydrate: 31,
        fat: 0.9,
      },
    ]);

    // General catalog rejects heavier typos & joined compound queries
    expect(queryFoodSearchIndex(catalogIndex, "rosted chkn").total).toBe(0);
    expect(queryFoodSearchIndex(catalogIndex, "spagti").total).toBe(0);
    expect(queryFoodSearchIndex(catalogIndex, "peanutbutter").total).toBe(0);

    // History matcher accepts them with looser fuzzy & word-order flexibility
    expect(matchHistoryFoodItem(chicken, "rosted chkn")).not.toBeNull();
    expect(matchHistoryFoodItem(chicken, "مشوي فراخ")).not.toBeNull();
    expect(matchHistoryFoodItem(spaghetti, "spagti")).not.toBeNull();
    expect(matchHistoryFoodItem(peanutButter, "peanutbutter")).not.toBeNull();
    expect(matchHistoryFoodItem(eggplant, "بتنجن")).not.toBeNull();

    // Strictly excludes unrelated items and incomplete multi-word matches
    expect(matchHistoryFoodItem(salmon, "rosted chkn")).toBeNull();
    expect(matchHistoryFoodItem(salmon, "grilled chicken")).toBeNull();
    expect(matchHistoryFoodItem(peanutButter, "chocolate")).toBeNull();
    expect(matchHistoryFoodItem(spaghetti, "banana")).toBeNull();
  });

  test("queryFoodSearchIndex supports excludedFoodIds and offset pagination", () => {
    const index = buildFoodSearchIndex([
      {
        id: "a",
        categoryId: 9,
        name_en: "Apple",
        name_ar: "تفاح",
        aliases: [],
        energy: 52,
        protein: 0.3,
        carbohydrate: 14,
        fat: 0.2,
      },
      {
        id: "b",
        categoryId: 9,
        name_en: "Apple juice",
        name_ar: "عصير تفاح",
        aliases: [],
        energy: 46,
        protein: 0.1,
        carbohydrate: 11,
        fat: 0.1,
      },
      {
        id: "c",
        categoryId: 9,
        name_en: "Apple pie",
        name_ar: "فطيرة تفاح",
        aliases: [],
        energy: 237,
        protein: 1.9,
        carbohydrate: 34,
        fat: 11,
      },
    ]);

    const page0 = queryFoodSearchIndex(index, "apple", {
      excludedFoodIds: ["a"],
      offset: 0,
      pageSize: 1,
    });
    expect(page0.total).toBe(2);
    expect(page0.data.map((d) => d.id)).toEqual(["c"]);
    expect(page0.hasNextPage).toBe(true);

    const page1 = queryFoodSearchIndex(index, "apple", {
      excludedFoodIds: ["a"],
      offset: 1,
      pageSize: 1,
    });
    expect(page1.total).toBe(2);
    expect(page1.data.map((d) => d.id)).toEqual(["b"]);
    expect(page1.hasNextPage).toBe(false);
  });
});

function detailsOrUndefined<T>(val: T | null): T | undefined {
  return val ?? undefined;
}
