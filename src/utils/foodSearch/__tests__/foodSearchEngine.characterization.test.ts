import {
  buildFoodSearchIndex,
  damerauLevenshtein,
  foldSimilarLetters,
  matchHistoryFoodItem,
  normalizeArabicText,
  normalizeSearchText,
  queryFoodSearchIndex,
  stripArabicDefiniteArticle,
  type FoodHabitSignal,
  type SearchableFoodInput,
} from "../../foodSearchEngine";

const SAMPLE_CATALOG: SearchableFoodInput[] = [
  {
    id: "ff-apple",
    fdcId: 1001,
    categoryId: 9,
    name_en: "Apples, raw",
    name_ar: "تفاح، نيء",
    aliases: ["تفاحة", "التفاح", "apple", "red apple"],
    energy: 52,
    protein: 0.26,
    carbohydrate: 13.8,
    fat: 0.17,
    source: "foundation",
    priority: 10,
  },
  {
    id: "sr-apple",
    fdcId: 1002,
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
    id: "fndds-apple-pie",
    fdcId: 1003,
    categoryId: 18,
    name_en: "Apple pie",
    name_ar: "فطيرة التفاح",
    aliases: ["pie", "dessert"],
    energy: 237,
    protein: 1.9,
    carbohydrate: 34,
    fat: 11,
    source: "fndds",
  },
  {
    id: "fndds-grilled-chicken",
    fdcId: 1004,
    categoryId: 5,
    name_en: "Grilled chicken",
    name_ar: "دجاج مشوي",
    aliases: ["فراخ مشوية", "chicken grilled"],
    energy: 165,
    protein: 31,
    carbohydrate: 0,
    fat: 3.6,
    source: "fndds",
  },
  {
    id: "sr-chicken-grilled",
    fdcId: 1005,
    categoryId: 5,
    name_en: "Chicken, grilled",
    name_ar: "مشوي دجاج",
    aliases: ["جاج", "فروج"],
    energy: 165,
    protein: 31,
    carbohydrate: 0,
    fat: 3.6,
    source: "sr_legacy",
  },
  {
    id: "sr-chicken-raw",
    fdcId: 1006,
    categoryId: 5,
    name_en: "Chicken, breast, raw",
    name_ar: "صدر دجاج نيء",
    aliases: ["فراخ", "chicken breast"],
    energy: 120,
    protein: 23,
    carbohydrate: 0,
    fat: 2.6,
    source: "sr_legacy",
  },
  {
    id: "ff-chicken-roasted",
    fdcId: 1007,
    categoryId: 5,
    name_en: "Chicken, breast, meat only, cooked, roasted",
    name_ar: "دجاج، صدر، مطبوخ، مشوي",
    aliases: ["دجاج مشوي بالفرن", "roasted chicken"],
    energy: 165,
    protein: 31,
    carbohydrate: 0,
    fat: 3.57,
    source: "foundation",
  },
  {
    id: "eggplant-raw",
    fdcId: 1008,
    categoryId: 11,
    name_en: "Eggplant, raw",
    name_ar: "باذنجان، نيء",
    aliases: ["برنجان", "بتنجان", "اسود", "aubergine"],
    energy: 25,
    protein: 0.98,
    carbohydrate: 5.88,
    fat: 0.18,
    source: "foundation",
  },
  {
    id: "tomato-raw",
    fdcId: 1009,
    categoryId: 11,
    name_en: "Tomatoes, red, ripe, raw",
    name_ar: "طماطم، أحمر، ناضج، نيء",
    aliases: ["بندورة", "قوطة", "طماطة", "مطيشة"],
    energy: 18,
    protein: 0.88,
    carbohydrate: 3.89,
    fat: 0.2,
    source: "sr_legacy",
  },
  {
    id: "peanut-butter",
    fdcId: 1010,
    categoryId: 12,
    name_en: "Peanut butter, smooth style",
    name_ar: "زبدة الفول السوداني",
    aliases: ["فول سوداني", "pb"],
    energy: 588,
    protein: 25,
    carbohydrate: 20,
    fat: 50,
    source: "foundation",
  },
  {
    id: "spaghetti",
    fdcId: 1011,
    categoryId: 20,
    name_en: "Spaghetti, cooked",
    name_ar: "سباغيتي مطبوخ",
    aliases: ["مكرونة", "pasta"],
    energy: 158,
    protein: 5.8,
    carbohydrate: 31,
    fat: 0.9,
    source: "sr_legacy",
  },
  {
    id: "falafel",
    fdcId: 1012,
    categoryId: 16,
    name_en: "Falafel, home-prepared",
    name_ar: "فلافل، محضّر منزلياً",
    aliases: ["طعمية", "طعميه"],
    energy: 333,
    protein: 13.3,
    carbohydrate: 31.8,
    fat: 17.8,
    source: "fndds",
  },
  {
    id: "green-apple-ar",
    fdcId: 1013,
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
    id: "dup-id-entry",
    fdcId: 1014,
    categoryId: 9,
    name_en: "Duplicate test food",
    name_ar: "طعام مكرر",
    aliases: ["pharma", "quick", "cycle", "zebra"],
    energy: 100,
    protein: 5,
    carbohydrate: 10,
    fat: 3,
  },
  {
    id: "dup-id-entry",
    fdcId: 1015,
    categoryId: 9,
    name_en: "Duplicate test food second",
    name_ar: "طعام مكرر ثاني",
    aliases: [],
    energy: 200,
    protein: 10,
    carbohydrate: 20,
    fat: 6,
  },
  {
    id: "phonetic-arabic",
    fdcId: 1016,
    categoryId: 11,
    name_en: "Cucumber, raw",
    name_ar: "خيار، طازج، نيء",
    aliases: ["ظريف", "ضرب", "صبر", "قمر", "حمص"],
    energy: 15,
    protein: 0.7,
    carbohydrate: 3.6,
    fat: 0.1,
    source: "foundation",
  },
];

describe("foodSearchEngine characterization tests", () => {
  describe("normalization helpers", () => {
    test("normalizeArabicText handles empty, diacritics, letters, and Arabic-Indic digits", () => {
      expect(
        {
          empty: normalizeArabicText(""),
          tashkeel: normalizeArabicText("تُفَّاحَةٌ مَشْوِيَّةٌ"),
          tatweel: normalizeArabicText("دجـــاج"),
          alef: normalizeArabicText("أإآٱرز"),
          taMarbuta: normalizeArabicText("بندورة وطماطة"),
          yaAndHamza: normalizeArabicText("مُوسَى رَئِيس مَسْؤُول"),
          digits: normalizeArabicText("٠١٢٣٤٥٦٧٨٩"),
          mixed: normalizeArabicText("250 جم حَمَصْ ٣ كوب"),
        },
      ).toMatchSnapshot();
    });

    test("stripArabicDefiniteArticle handles length, prefix, and script boundaries", () => {
      expect({
        empty: stripArabicDefiniteArticle(""),
        shortAl: stripArabicDefiniteArticle("ال"),
        threeChars: stripArabicDefiniteArticle("الب"),
        fourCharsAr: stripArabicDefiniteArticle("الار"),
        definiteWord: stripArabicDefiniteArticle("الدجاج"),
        indefiniteWord: stripArabicDefiniteArticle("دجاج"),
        englishStartsAl: stripArabicDefiniteArticle("almond"),
        englishShort: stripArabicDefiniteArticle("ale"),
        arabicNoAl: stripArabicDefiniteArticle("تفاح"),
      }).toMatchSnapshot();
    });

    test("normalizeSearchText handles punctuation, casing, Arabic normalization, and whitespace", () => {
      expect({
        empty: normalizeSearchText(""),
        englishPunct: normalizeSearchText("  Chicken, Breast (Meat-Only)! 'Roasted'  "),
        arabicPunct: normalizeSearchText("دجاج، صدر؛ مشوي؟ «طازج»"),
        quotesAndSlashes: normalizeSearchText('a"b`c/d\\e_f[g]{h}:i;j'),
        digits: normalizeSearchText("١٠٠٪ زيت زيتون"),
      }).toMatchSnapshot();
    });

    test("foldSimilarLetters collapses duplicates and folds Arabic & English phonetics", () => {
      expect({
        empty: foldSimilarLetters(""),
        repeatedEn: foldSimilarLetters("chikkken"),
        repeatedAr: foldSimilarLetters("جييييز"),
        arabicFolding: foldSimilarLetters("طصذضقح"),
        englishPhCkQu: foldSimilarLetters("pharma quick chicken"),
        englishCAndZ: foldSimilarLetters("citrus cycle pizza zebra"),
        mixed: foldSimilarLetters("صقور phillips"),
      }).toMatchSnapshot();
    });
  });

  describe("damerauLevenshtein", () => {
    test("computes exact and bounded distances including transpositions and edge cases", () => {
      const pairs: [string, string, number | undefined][] = [
        ["", "", undefined],
        ["", "abc", undefined],
        ["abc", "", undefined],
        ["", "abcd", 2],
        ["same", "same", undefined],
        ["ab", "ba", undefined],
        ["ca", "abc", undefined],
        ["chiken", "chicken", 3],
        ["appl", "apple", 1],
        ["abcdef", "ab", 2],
        ["xyz", "abc", 1],
        ["xyz", "abc", 3],
        ["تفاح", "تفاخ", 2],
        ["بتنجان", "باذنجان", 3],
        ["spagti", "spaghetti", 3],
        ["spagti", "spaghetti", 4],
      ];
      const results = pairs.map(([a, b, maxD]) => ({
        a,
        b,
        maxD: maxD ?? "default",
        dist: maxD === undefined ? damerauLevenshtein(a, b) : damerauLevenshtein(a, b, maxD),
      }));
      expect(results).toMatchSnapshot();
    });
  });

  describe("buildFoodSearchIndex invariants", () => {
    test("indexes entries, deduplicates idToEntry, and builds vocab maps cleanly", () => {
      const index = buildFoodSearchIndex(SAMPLE_CATALOG);
      expect({
        entryCount: index.entries.length,
        idToEntrySize: index.idToEntry.size,
        firstDupName: index.idToEntry.get("dup-id-entry")?.raw.name_en,
        tokenCount: index.tokenList.length,
        tokenMetaCount: index.tokenMeta.length,
        hasExactApple: index.tokenToEntries.has("apple"),
        appleEntries: index.tokenToEntries.get("apple"),
        alStrippedTofah: index.alStrippedToTokens.get("تفاح"),
        foldedFarma: index.foldedToTokens.get("farma"),
        nameLengthPenalties: index.entries.map((e) => ({
          id: e.raw.id,
          penalty: e.nameLengthPenalty,
        })),
      }).toMatchSnapshot();
    });

    test("handles empty catalog gracefully", () => {
      const emptyIndex = buildFoodSearchIndex([]);
      expect(emptyIndex.entries).toEqual([]);
      expect(emptyIndex.tokenList).toEqual([]);
      expect(queryFoodSearchIndex(emptyIndex, "apple")).toEqual({
        data: [],
        page: 1,
        pageSize: 20,
        total: 0,
        hasNextPage: false,
      });
    });
  });

  describe("queryFoodSearchIndex parity", () => {
    const index = buildFoodSearchIndex(SAMPLE_CATALOG);

    const simplify = (res: ReturnType<typeof queryFoodSearchIndex>) => ({
      page: res.page,
      pageSize: res.pageSize,
      total: res.total,
      hasNextPage: res.hasNextPage,
      items: res.data.map((d) => ({
        id: d.id,
        fdcId: d.fdcId,
        score: d.score,
      })),
    });

    test("empty query browse, filters, pagination, and pageSize=0", () => {
      expect({
        defaultBrowse: simplify(queryFoodSearchIndex(index, "")),
        whitespaceBrowse: simplify(queryFoodSearchIndex(index, "   , !  ")),
        page2Size5: simplify(queryFoodSearchIndex(index, "", { page: 2, pageSize: 5 })),
        offset3Size4: simplify(queryFoodSearchIndex(index, "", { offset: 3, pageSize: 4 })),
        pageSizeZero: simplify(queryFoodSearchIndex(index, "", { pageSize: 0 })),
        pageSizeClampedHigh: simplify(queryFoodSearchIndex(index, "", { pageSize: 500 })),
        categoryFilter: simplify(queryFoodSearchIndex(index, "", { categoryId: 5 })),
        excludedCategories: simplify(
          queryFoodSearchIndex(index, "", { excludedCategoryIds: [9, 5] }),
        ),
        excludedFoodIdsArray: simplify(
          queryFoodSearchIndex(index, "", {
            excludedFoodIds: ["ff-apple", "sr-apple"],
            categoryId: 9,
          }),
        ),
        excludedFoodIdsSet: simplify(
          queryFoodSearchIndex(index, "", {
            excludedFoodIds: new Set(["fndds-apple-pie", "green-apple-ar"]),
            categoryId: 9,
          }),
        ),
        customPredicate: simplify(
          queryFoodSearchIndex(index, "", {
            filterPredicate: (item) => item.protein >= 25,
          }),
        ),
      }).toMatchSnapshot();
    });

    test("single-word, multi-word, Arabic, alias, phonetic, and fuzzy rankings with exact scores", () => {
      const queries = [
        "apple",
        "apples",
        "apples, raw",
        "apple pie",
        "التفاح",
        "تفاحة",
        "تفاح اخضر",
        "الدجاج المشوى",
        "grilled chicken",
        "chicken grilled",
        "chicken grilled roasted",
        "chicken chicken grilled",
        "chiken",
        "grild chiken",
        "eggplant",
        "برنجان",
        "بتنجن",
        "بندورة",
        "طعميه",
        "farma",
        "kwik",
        "sebra",
        "حمس",
        "app",
        "gplan",
        "chicken raw",
        "peanut butter",
        "roasted chicken",
        "rosted chkn",
        "peanutbutter",
        "spagti",
      ];

      const results = Object.fromEntries(
        queries.map((q) => [q, simplify(queryFoodSearchIndex(index, q))]),
      );
      expect(results).toMatchSnapshot();
    });

    test("query filters combined with non-empty queries and pageSize=0", () => {
      expect({
        excludeCategory: simplify(
          queryFoodSearchIndex(index, "apple", { excludedCategoryIds: [9] }),
        ),
        onlyCategory: simplify(
          queryFoodSearchIndex(index, "apple", { categoryId: 18 }),
        ),
        excludeIds: simplify(
          queryFoodSearchIndex(index, "apple", {
            excludedFoodIds: new Set(["ff-apple", "sr-apple"]),
          }),
        ),
        predicate: simplify(
          queryFoodSearchIndex(index, "chicken", {
            filterPredicate: (item) => item.source === "foundation",
          }),
        ),
        pageSizeZero: simplify(queryFoodSearchIndex(index, "chicken", { pageSize: 0 })),
        offsetPage: simplify(
          queryFoodSearchIndex(index, "chicken", { offset: 1, pageSize: 2 }),
        ),
      }).toMatchSnapshot();
    });

    test("habitSignals boost parity for both Map and Record inputs", () => {
      const signalsRecord: Record<string, FoodHabitSignal> = {
        "sr-chicken-grilled": {
          totalCount: 10,
          withinTimeWindowCount: 5,
          sameMealOrderCount: 5,
          exactContextCount: 5,
        },
        "sr-chicken-raw": {
          totalCount: 3,
          withinTimeWindowCount: 2,
          sameMealOrderCount: 0,
          exactContextCount: 0,
        },
        "ff-chicken-roasted": {
          totalCount: 0,
          withinTimeWindowCount: 5,
          sameMealOrderCount: 5,
          exactContextCount: 5,
        },
      };
      const signalsMap = new Map(Object.entries(signalsRecord));

      const withRecord = simplify(
        queryFoodSearchIndex(index, "grilled chicken", {
          habitSignals: signalsRecord,
        }),
      );
      const withMap = simplify(
        queryFoodSearchIndex(index, "grilled chicken", {
          habitSignals: signalsMap,
        }),
      );
      expect(withMap).toEqual(withRecord);

      const singleWordBoost = simplify(
        queryFoodSearchIndex(index, "chicken", {
          habitSignals: signalsRecord,
        }),
      );
      expect({ withRecord, singleWordBoost }).toMatchSnapshot();
    });
  });

  describe("matchHistoryFoodItem parity", () => {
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
    const spaghetti = {
      name_en: "Spaghetti, cooked",
      name_ar: "سباغيتي مطبوخ",
      aliases: ["pasta"],
    };
    const eggplant = {
      name_en: "Eggplant, raw",
      name_ar: "باذنجان، نيء",
      aliases: ["بتنجان"],
    };
    const namedOnly = {
      name: "Oatmeal porridge",
    };

    const cases = [
      { label: "empty query", item: chicken, query: "" },
      { label: "punct query", item: chicken, query: " , ! " },
      { label: "exact en", item: chicken, query: "chicken" },
      { label: "plural en", item: chicken, query: "chickens" },
      { label: "arabic al-stripped", item: chicken, query: "الدجاج" },
      { label: "prefix", item: chicken, query: "ch" },
      { label: "al-stripped prefix", item: chicken, query: "الصد" },
      { label: "substring", item: chicken, query: "ast" },
      { label: "reverse prefix", item: spaghetti, query: "spaghettis" },
      { label: "reverse prefix dist<=3", item: chicken, query: "roasteds" },
      { label: "folded exact", item: eggplant, query: "بدنجان" },
      { label: "heavy typo multi-word", item: chicken, query: "rosted chkn" },
      { label: "same order alias", item: chicken, query: "فراخ جاج" },
      { label: "out of order alias+ar", item: chicken, query: "مشوي فراخ" },
      { label: "same order ar", item: chicken, query: "دجاج مشوي" },
      { label: "spaghetti heavy typo", item: spaghetti, query: "spagti" },
      { label: "spaghetti exact name", item: spaghetti, query: "spaghetti cooked" },
      { label: "compound joined en", item: peanutButter, query: "peanutbutter" },
      { label: "compound joined typo", item: peanutButter, query: "peanutbuter" },
      { label: "compound split", item: namedOnly, query: "oat meal" },
      { label: "compound exact name field", item: namedOnly, query: "oatmeal porridge" },
      { label: "arabic typo", item: eggplant, query: "بتنجن" },
      { label: "arabic dist2", item: eggplant, query: "باذنج" },
      { label: "folded dist2", item: { name_en: "pharmacy" }, query: "farmsi" },
      { label: "folded dist3", item: { name_en: "championship" }, query: "shampinshb" },
      { label: "non-match", item: peanutButter, query: "chocolate" },
      { label: "incomplete multi-word", item: peanutButter, query: "peanut banana" },
      { label: "short unrelated", item: spaghetti, query: "zz" },
      { label: "arabic joined", item: peanutButter, query: "زبدةالفولالسوداني" },
      { label: "arabic joined typo", item: peanutButter, query: "زبدتالفولالسوداني" },
      { label: "dist4 long word", item: { name_en: "strawberries" }, query: "stbreris" },
      { label: "exact en full", item: spaghetti, query: "Spaghetti, cooked" },
      { label: "prefix en full", item: peanutButter, query: "peanut butter" },
      { label: "substr en full", item: peanutButter, query: "smooth style" },
    ];

    test("matches all normal, fuzzy, compound, Arabic, and non-match cases identically", () => {
      const results = Object.fromEntries(
        cases.map(({ label, item, query }) => [
          label,
          matchHistoryFoodItem(item, query),
        ]),
      );
      expect(results).toMatchSnapshot();
    });
  });
});
