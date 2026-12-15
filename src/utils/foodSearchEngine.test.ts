import {
  normalizeArabicText,
  damerauLevenshtein,
  buildFoodSearchIndex,
  queryFoodSearchIndex,
  SearchableFoodInput,
} from "./foodSearchEngine";
import {
  getUsdaFoodDetails,
  searchAllFoods,
  localizeFoodDisplayName,
  getUsdaCategoryInfo,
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

  test("searchAllFoods queries full 7,793 USDA dataset offline with pagination", async () => {
    const result = await searchAllFoods({
      searchTerm: "eggplant",
      page: 1,
      pageSize: 5,
    });
    expect(result.total).toBeGreaterThan(0);
    expect(result.data.length).toBeGreaterThan(0);
    expect(result.data[0].name_en.toLowerCase()).toContain("eggplant");
    expect(result.data[0].name_ar.length).toBeGreaterThan(0);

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

  test("getUsdaFoodDetails resolves all micro and macro nutrients without loss", async () => {
    const details = await getUsdaFoodDetails("usda-169228");
    expect(details).not.toBeNull();
    expect(details?.id).toBe("usda-169228");
    expect(details?.energy).toBe(25);
    expect(details?.name_ar).toContain("باذنجان");
    expect(Array.isArray(details?.additionalNutrients)).toBe(true);
    expect(details!.additionalNutrients!.length).toBeGreaterThan(20);

    // Check portion sizes are preserved and localized
    expect(details!.measurements.length).toBeGreaterThanOrEqual(2);
    const serving = details!.measurements[0];
    expect(serving.unit).toBeGreaterThan(0);
    expect(serving.description.length).toBeGreaterThan(0);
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
});
