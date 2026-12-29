import {
  FOOD_CONTAINER_KEYS,
  addonNameFromDefinition,
  buildRecordSlug,
  extractCandidatesFromAddon,
  isPotentialFoodRecord,
  normalizeContainerKey,
  resolveRecordId,
} from "./foodCandidates";

describe("foodCandidates", () => {
  it("normalizes container keys", () => {
    expect(normalizeContainerKey({ key: "Food-Items_List" })).toBe(
      "fooditemslist",
    );
    expect(normalizeContainerKey({ key: "  DRINKS " })).toBe("drinks");
    expect(FOOD_CONTAINER_KEYS.has("foods")).toBe(true);
  });

  it("detects potential food records across container forms", () => {
    expect(isPotentialFoodRecord({ value: null, containerKey: "foods" })).toBe(false);
    expect(isPotentialFoodRecord({ value: { calories: 10 }, containerKey: "foods" })).toBe(
      false,
    );
    expect(
      isPotentialFoodRecord({
        value: { name_en: "Apple" },
        containerKey: "foods",
      }),
    ).toBe(true);
    expect(
      isPotentialFoodRecord({
        value: { name: { ar: "تفاح" } },
        containerKey: "recipe",
      }),
    ).toBe(false);
    expect(
      isPotentialFoodRecord({
        value: { name: { ar: "تفاح" }, calories: 10 },
        containerKey: "custom",
      }),
    ).toBe(true);
    expect(
      isPotentialFoodRecord({
        value: { title: "Tea", serving: "1 cup" },
        containerKey: "drinks",
      }),
    ).toBe(true);
    expect(
      isPotentialFoodRecord({
        value: { translationKey: "tea", description: "hot" },
        containerKey: "meals",
      }),
    ).toBe(true);
    expect(
      isPotentialFoodRecord({
        value: { foodName: "Rice", energy: 0 },
        containerKey: "custom",
      }),
    ).toBe(true);
  });

  it("extracts candidates from root, array containers, and nested containers", () => {
    expect(extractCandidatesFromAddon("addon", null)).toEqual([]);

    const rootCandidate = extractCandidatesFromAddon("a1", {
      id: "fd1",
      name: "Oats",
      name_ar: "شوفان",
      calories: 100,
      config: {
        id: "fd1",
        name: "Oats",
        calories: 100,
      },
    });
    expect(rootCandidate).toHaveLength(1);
    expect(rootCandidate[0]).toMatchObject({
      addonId: "a1",
      containerKey: "root",
      rawIndex: 0,
      path: "config",
    });

    const nested = extractCandidatesFromAddon("a2", {
      title: "My Addon",
      config: {
        data: {
          foods: [
            { id: "f1", name: "Apple", name_en: "Apple" },
            { id: "f2", name: "Banana", calories: 90 },
            "ignored",
            null,
          ],
        },
        stuff: [{ name: "Mystery", protein: 5 }],
        translations: { foods: [{ name: "Translated", calories: 1 }] },
        image: { foods: [{ name: "Icon", calories: 1 }] },
      },
    });
    expect(nested.map((candidate) => candidate.value.name ?? candidate.value.name_en)).toEqual(
      ["Apple", "Banana", "Mystery"],
    );
    expect(nested.every((candidate) => candidate.addonName === "My Addon")).toBe(
      true,
    );
    expect(nested[0]).toMatchObject({
      containerKey: "foods",
      rawIndex: 0,
      path: "config.data.foods",
    });
  });

  it("deduplicates shared objects and traverses wrapper records within depth limit", () => {
    const shared = { id: "shared", name: "Shared", calories: 10 };
    const addon = {
      config: {
        foods: [shared, shared],
        wrapper: { foods: [shared, { id: "other", name: "Other", kcal: 20 }] },
      },
    };
    const candidates = extractCandidatesFromAddon("a3", addon);
    expect(candidates.map((candidate) => candidate.value.id)).toEqual([
      "shared",
      "other",
    ]);

    const directRecord = extractCandidatesFromAddon("a4", {
      config: {
        recipe: { id: "r1", name: "Soup", description: "hot", calories: 50 },
      },
    });
    expect(directRecord).toHaveLength(1);
    expect(directRecord[0]).toMatchObject({
      containerKey: "recipe",
      path: "config.recipe.r1",
      rawIndex: 0,
    });

    const directNameObject = extractCandidatesFromAddon("a5", {
      config: {
        drinks: { id: 7, name: { en: "Juice", ar: "عصير" }, serving: "1 cup" },
      },
    });
    expect(directNameObject).toHaveLength(1);
    expect(directNameObject[0].path).toBe("config.drinks.7");

    let deep: Record<string, unknown> = { foods: [{ name: "TooDeep", calories: 1 }] };
    for (let index = 0; index < 8; index += 1) {
      deep = { data: deep };
    }
    expect(extractCandidatesFromAddon("a6", { config: deep })).toEqual([]);
  });

  it("resolves addon names from translations and fallbacks", () => {
    expect(
      addonNameFromDefinition({
        translations: {
          en: {
            foods: { title: "Translated Title" },
          },
        },
      }),
    ).toBe("Translated Title");
    expect(
      addonNameFromDefinition({
        translations: {
          en: {
            foods: { name: "Nested Name" },
          },
        },
      }),
    ).toBe("Nested Name");
    expect(
      addonNameFromDefinition({
        translations: { en: { title: "Direct Title", name: "Direct Name" } },
      }),
    ).toBe("Direct Title");
    expect(
      addonNameFromDefinition({
        translations: { en: { name: "Direct Name" } },
      }),
    ).toBe("Direct Name");
    expect(addonNameFromDefinition({ name: "Plain" })).toBe("Plain");
    expect(addonNameFromDefinition({ id: "id-only" })).toBe("id-only");
    expect(addonNameFromDefinition({})).toBeUndefined();

    const fromTitle = extractCandidatesFromAddon("a7", {
      title: "Addon Title",
      config: { foods: [{ name: "Food", calories: 1 }] },
    });
    expect(fromTitle[0].addonName).toBe("Addon Title");

    const fromIdFallback = extractCandidatesFromAddon("a8", {
      config: { foods: [{ name: "Food", calories: 1 }] },
    });
    expect(fromIdFallback[0].addonName).toBeUndefined();
  });

  it("builds slugs safely", () => {
    expect(buildRecordSlug({ slugSource: undefined })).toBe("");
    expect(buildRecordSlug({ slugSource: "" })).toBe("");
    expect(buildRecordSlug({ slugSource: "  Hello, World!  " })).toBe(
      "hello-world",
    );
    expect(buildRecordSlug({ slugSource: "---Tea___Time---" })).toBe(
      "tea-time",
    );
    expect(buildRecordSlug({ slugSource: "عصير برتقال" })).toBe("عصير-برتقال");
    expect(buildRecordSlug({ slugSource: "a".repeat(80) })).toHaveLength(48);
    expect(buildRecordSlug({ slugSource: "---" })).toBe("");
  });

  it("resolves record ids from explicit ids, containers, slugs, and fallbacks", () => {
    const base = {
      containerKey: "foods",
      addonId: "addon",
      rawIndex: 0,
      occurrenceIndex: 0,
    };
    expect(resolveRecordId({ ...base, value: { id: "  explicit " } })).toBe(
      "explicit",
    );
    expect(resolveRecordId({ ...base, value: { id: "   " } })).toBe("addon_0");
    expect(resolveRecordId({ ...base, value: { id: 12 } })).toBe("12");
    expect(resolveRecordId({ ...base, value: { id: Number.NaN } })).toBe(
      "addon_0",
    );
    expect(
      resolveRecordId({
        ...base,
        containerKey: "Food-Items",
        rawIndex: 3,
        value: {},
      }),
    ).toBe("addon_fooditems_3");
    const slugBase = { ...base, containerKey: "meals" };
    expect(
      resolveRecordId({
        ...slugBase,
        value: { translationKey: "My Food" },
      }),
    ).toBe("addon_my-food");
    expect(resolveRecordId({ ...slugBase, value: { name_en: "Green Tea" } })).toBe(
      "addon_green-tea",
    );
    expect(resolveRecordId({ ...slugBase, value: { key: "Key Name" } })).toBe(
      "addon_key-name",
    );
    expect(resolveRecordId({ ...slugBase, value: { slug: "Slug Name" } })).toBe(
      "addon_slug-name",
    );
    expect(
      resolveRecordId({
        ...base,
        containerKey: "Meals",
        rawIndex: 0,
        occurrenceIndex: 4,
        value: {},
      }),
    ).toBe("addon_meals_4");
    expect(
      resolveRecordId({
        ...base,
        containerKey: "Custom-List",
        rawIndex: 0,
        occurrenceIndex: 2,
        value: {},
      }),
    ).toBe("addon_customlist_2");
  });
});
