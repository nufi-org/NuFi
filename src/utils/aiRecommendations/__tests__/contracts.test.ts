import {
  ADVISOR_CONTRACT_VERSIONS,
  RULESET_VERSION,
  SCHEMA_VERSION,
  TAXONOMY_VERSION,
  buildAdvisorCacheKey,
  buildAdvisorQueryKey,
  buildLookupCacheKey,
  canonicalStableStringify,
  clearReferenceLookupCache,
  getDeprecatedFieldCounters,
  invalidateStaleReferenceLookupCache,
  invalidateVersionedAdvisorCache,
  isCacheEnvelopeCurrent,
  lookupFoodClassification,
  parseFoodReferenceLookupPayload,
  parsePersistedAdvisorPayload,
  resetDeprecatedFieldCounters,
  resolveWithExternalLookupCache,
  serializeAdvisorCacheEnvelope,
  type AIRecommendation,
} from "@/src/utils/aiRecommendations";

describe("Phase 2 Advisor Contracts, Expand-Contract Parsers, Cache Versioning & Telemetry", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
    resetDeprecatedFieldCounters();
  });

  it("Gate 1 — parses legacy un-enveloped v1 payloads cleanly without data loss and tracks deprecated-field reads", () => {
    const legacyV1Payload = {
      date: "2026-12-18",
      timeOfDayPhase: "morning",
      comments: "Balanced first meal.",
      sequenceFact: "Meal 1 of 1 at 09:00.",
      "healthiness-point": 7,
      suggestions: "Add vegetables later.",
      foodImpacts: [
        {
          id: "legacy-1",
          name: "Plain Yogurt",
          mealTime: "breakfast",
          qualityTier: "whole_nutrient_dense",
          impactTone: "positive",
          lookupStatus: "verified",
          groundingStatus: "verified",
          novaGroup: 1,
          lookupSource: "FAO 2019 (Monteiro et al.)",
          lookupNote: "Minimally processed.",
          cookingAndNutrientNotes: [],
          positiveHighlights: ["Good protein"],
          calories: 140,
          protein: 14,
          carbs: 12,
          fat: 3,
          fiber: 0,
          sugars: 8,
          sodiumMg: 70,
          saturatedFat: 1.5,
          qualityReasons: [],
          personalImpact: "Good fit.",
        },
      ],
      foodQualitySummary: {
        totalFoodItems: 1,
        wholeCount: 1,
        moderateCount: 0,
        cautionCount: 0,
        ultraProcessedCount: 0,
        contextDependentCount: 0,
        lowConfidenceCount: 0,
        unverifiedCount: 0,
        supplementCount: 0,
        groundingStatus: "verified",
        wholeCaloriesPct: 100,
        processedCaloriesPct: 0,
        fiberPer1000Kcal: 0,
        freeSugarPctOfEnergy: 0,
        satFatPctOfEnergy: 9,
        transFatGrams: 0,
        sodiumMg: 70,
        potassiumMg: 200,
        caffeineMg: 0,
        alcoholG: 0,
        omega3G: 0,
      },
      recommendations: [],
      historySummary: "Steady.",
      historyInsights: {
        recentDaysCount: 1,
        recentEntriesCount: 1,
        uniqueFoodsCount: 1,
        diversityCategoriesCount: 1,
        ultraProcessedDaysCount: 0,
        ultraProcessedSharePct: 0,
        lowProduceDaysCount: 0,
        hasFishInHistory: false,
        repeatedFoods: [],
      },
      targetsSnapshot: {
        caloriesTarget: 2000,
        caloriesConsumed: 140,
        proteinTarget: 130,
        proteinConsumed: 14,
        carbsTarget: 220,
        carbsConsumed: 12,
        fatTarget: 65,
        fatConsumed: 3,
        fiberTarget: 28,
        fiberConsumed: 0,
        waterTargetMl: 2200,
        waterConsumedMl: 400,
        caffeineMg: 0,
        caffeineLimitMg: 400,
      },
      inputsActiveCount: 3,
    };

    const parsed = parsePersistedAdvisorPayload(JSON.stringify(legacyV1Payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.migratedFromLegacy).toBe(true);
    // Legacy fields preserved without data loss
    expect(parsed.data["healthiness-point"]).toBe(7);
    expect(parsed.data.comments).toBe("Balanced first meal.");
    expect(parsed.data.targetsSnapshot.caloriesTarget).toBe(2000);
    expect(parsed.data.inputsActiveCount).toBe(3);

    // Conservative defaults for missing Phase 3-4 contract slots (never full_day!)
    expect(parsed.data.evaluationScope).toBe("day_plan");
    expect(parsed.data.dailyContext.timeBindingApplied).toBe(false);
    expect(parsed.data.dailyContext.timeBasis).toBe("time_unverified");
    expect(parsed.data.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.data.taxonomyVersion).toBe(TAXONOMY_VERSION);
    expect(parsed.data.rulesetVersion).toBe(RULESET_VERSION);
    expect(parsed.data.diagnostics.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.data.diagnostics.taxonomyVersion).toBe(TAXONOMY_VERSION);
    expect(parsed.data.diagnostics.rulesetVersion).toBe(RULESET_VERSION);

    // Deprecated-field telemetry recorded accurately
    const counters = getDeprecatedFieldCounters();
    expect(counters["healthiness-point"]).toBe(1);
    expect(counters.timeOfDayPhase).toBe(1);
    expect(counters.processedCaloriesPct).toBe(1);
    expect(counters.qualityTier).toBe(1);
    expect(counters.lookupStatus).toBe(1);
    expect(counters.groundingStatus).toBe(1);
  });

  it("Gate 2 — enforces conservative missing-data defaults and blocks ungrounded verified_item / NOVA 4 promotions", () => {
    // Missing dataType + missing ingredients + forged NOVA 4 on needs_ingredient_check
    const forgedLookup = parseFoodReferenceLookupPayload({
      lookupStatus: "verified",
      novaGroup: 4,
      sourceName: "Legacy Rule",
      sourceNoteKey: "aiRecommendation.lookup.industrialUpfNote",
      isContextDependent: false,
      recordGroundingStatus: "needs_ingredient_check",
    });
    expect(forgedLookup.ok).toBe(true);
    if (!forgedLookup.ok) return;

    expect(forgedLookup.data.dataType).toBe("unknown");
    expect(forgedLookup.data.ingredientsInspected).toBe(false);
    expect(forgedLookup.data.ingredientCompleteness).toBe("missing");
    expect(forgedLookup.data.preparationOrigin).toBe("unknown_origin");
    expect(forgedLookup.data.recordGroundingStatus).toBe("needs_ingredient_check");
    expect(forgedLookup.data.novaGroup).toBeNull();
    expect(forgedLookup.data.suppressVerifiedBadge).toBe(true);
    expect(forgedLookup.data.lookupStatus).toBe("context_dependent");

    // Branded item without inspected ingredients claiming verified_item + NOVA 4
    const brandedUninspected = parseFoodReferenceLookupPayload({
      lookupStatus: "verified",
      novaGroup: 4,
      dataType: "branded",
      ingredientsInspected: false,
      recordGroundingStatus: "verified_item",
      preparationOrigin: "commercial_standard",
      referenceCitation: "FAO 2019 (Monteiro et al.)",
      schemaVersion: SCHEMA_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      rulesetVersion: RULESET_VERSION,
    });
    expect(brandedUninspected.ok).toBe(true);
    if (!brandedUninspected.ok) return;

    expect(brandedUninspected.migratedFromLegacy).toBe(false);
    expect(brandedUninspected.data.recordGroundingStatus).toBe("needs_ingredient_check");
    expect(brandedUninspected.data.novaGroup).toBeNull();
    expect(brandedUninspected.data.suppressVerifiedBadge).toBe(true);

    // Unknown origin cannot be promoted to verified_item
    const unknownOrigin = parseFoodReferenceLookupPayload({
      lookupStatus: "verified",
      novaGroup: 1,
      preparationOrigin: "unknown_origin",
      recordGroundingStatus: "verified_item",
      ingredientsInspected: true,
    });
    expect(unknownOrigin.ok).toBe(true);
    if (!unknownOrigin.ok) return;
    expect(unknownOrigin.data.recordGroundingStatus).toBe("ambiguous");

    // lookupFoodClassification attaches decoupled version & source identity fields
    const classified = lookupFoodClassification({
      name: "Apple juice, canned or bottled, unsweetened, with added ascorbic acid",
      categoryId: 9,
      dataType: "sr_legacy",
      fdcId: 167771,
    });
    expect(classified.schemaVersion).toBe(SCHEMA_VERSION);
    expect(classified.taxonomyVersion).toBe(TAXONOMY_VERSION);
    expect(classified.rulesetVersion).toBe(RULESET_VERSION);
    expect(classified.fdcId).toBe(167771);
    expect(classified.dataType).toBe("sr_legacy");
    expect(classified.ingredientsInspected).toBe(false);
    expect(classified.ingredientCompleteness).toBe("missing");
    expect(classified.referenceCitation).toBeTruthy();
  });

  it("Gate 3 — guarantees deterministic serialization and multi-version cache-key invalidation", () => {
    const a = canonicalStableStringify({ z: 1, a: { c: 3, b: 2 } });
    const b = canonicalStableStringify({ a: { b: 2, c: 3 }, z: 1 });
    expect(a).toBe(b);

    const baseKey = buildAdvisorCacheKey({
      date: "2026-12-20",
      language: "ar",
      stateUpdatedAt: "2026-12-20T00:00:00Z",
      usageSignalsRevision: 4,
    });
    expect(
      buildAdvisorCacheKey({
        date: "2026-12-20",
        language: "ar",
        stateUpdatedAt: "2026-12-20T00:00:00Z",
        usageSignalsRevision: 4,
      }),
    ).toBe(baseKey);

    expect(
      buildAdvisorCacheKey({
        date: "2026-12-20",
        language: "ar",
        stateUpdatedAt: "2026-12-20T00:00:00Z",
        usageSignalsRevision: 4,
        schemaVersion: "2.1.0",
      }),
    ).not.toBe(baseKey);

    expect(
      buildAdvisorCacheKey({
        date: "2026-12-20",
        language: "ar",
        stateUpdatedAt: "2026-12-20T00:00:00Z",
        usageSignalsRevision: 4,
        taxonomyVersion: "2026.12.p2",
      }),
    ).not.toBe(baseKey);

    expect(
      buildAdvisorCacheKey({
        date: "2026-12-20",
        language: "ar",
        stateUpdatedAt: "2026-12-20T00:00:00Z",
        usageSignalsRevision: 4,
        rulesetVersion: "2026.12.r99",
      }),
    ).not.toBe(baseKey);

    expect(
      buildAdvisorQueryKey({
        date: "2026-12-20",
        language: "en",
        stateUpdatedAt: "t1",
        usageSignalsRevision: 1,
      }),
    ).toEqual([
      "aiRecommendation",
      SCHEMA_VERSION,
      TAXONOMY_VERSION,
      RULESET_VERSION,
      "2026-12-20",
      "en",
      "t1",
      1,
    ]);

    const lookupBase = buildLookupCacheKey({ name: "Cottage Cheese", categoryId: 1 });
    expect(
      buildLookupCacheKey({
        name: "Cottage Cheese",
        categoryId: 1,
        rulesetVersion: "2026.12.r99",
      }),
    ).not.toBe(lookupBase);

    // Envelope serialization determinism + strict stale-version rejection
    const minimalPayload = {
      date: "2026-12-20",
      timeOfDayPhase: "morning",
      evaluationScope: "day_plan",
      dailyContext: {
        evaluationScope: "day_plan",
        verdictMode: "opening_plan",
        timeBindingApplied: false,
        timeBasis: "time_unverified",
      },
      diagnostics: {
        evaluationScope: "day_plan",
        verdictMode: "opening_plan",
        timeBindingApplied: false,
        timeBasis: "time_unverified",
      },
      comments: "Opening plan",
      sequenceFact: "Unverified",
      "healthiness-point": null,
      suggestions: "Log first meal.",
      foodImpacts: [],
      recommendations: [],
      inputsActiveCount: 0,
    } as unknown as AIRecommendation;

    const envA = serializeAdvisorCacheEnvelope(minimalPayload, {
      date: "2026-12-20",
      language: "en",
    });
    const envB = serializeAdvisorCacheEnvelope(minimalPayload, {
      date: "2026-12-20",
      language: "en",
    });
    expect(envA).toBe(envB);

    expect(
      parsePersistedAdvisorPayload(envA, { strictVersionCheck: true }).ok,
    ).toBe(true);
    expect(
      parsePersistedAdvisorPayload(envA, {
        strictVersionCheck: true,
        expectedVersions: {
          ...ADVISOR_CONTRACT_VERSIONS,
          schemaVersion: "3.0.0",
        },
      }).ok,
    ).toBe(false);

    // Idempotent cache eviction across any of the 3 versions
    const cache = new Map([
      ["old-schema", { schemaVersion: "1.0.0", taxonomyVersion: TAXONOMY_VERSION, rulesetVersion: RULESET_VERSION }],
      ["old-tax", { schemaVersion: SCHEMA_VERSION, taxonomyVersion: "old", rulesetVersion: RULESET_VERSION }],
      ["old-rules", { schemaVersion: SCHEMA_VERSION, taxonomyVersion: TAXONOMY_VERSION, rulesetVersion: "old" }],
      ["current", { ...ADVISOR_CONTRACT_VERSIONS }],
    ]);
    expect(isCacheEnvelopeCurrent(cache.get("current"))).toBe(true);
    expect(isCacheEnvelopeCurrent(cache.get("old-rules"))).toBe(false);
    expect(invalidateVersionedAdvisorCache(cache)).toBe(3);
    expect(invalidateVersionedAdvisorCache(cache)).toBe(0);
    expect(cache.size).toBe(1);

    // External lookup cache attaches full version triple
    const ext = resolveWithExternalLookupCache(
      () => ({
        lookupStatus: "verified",
        novaGroup: 1,
        sourceName: "USDA",
        sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
        isContextDependent: false,
      }),
      { name: "Apple", categoryId: 9, dataType: "foundation", fdcId: 123 },
    );
    expect(ext?.schemaVersion).toBe(SCHEMA_VERSION);
    expect(ext?.taxonomyVersion).toBe(TAXONOMY_VERSION);
    expect(ext?.rulesetVersion).toBe(RULESET_VERSION);
    expect(invalidateStaleReferenceLookupCache()).toBe(0);
  });

  it("Gate 4 — keeps decoupled nutritionalCaveats separate from industrial processing status", () => {
    const parsed = parseFoodReferenceLookupPayload({
      lookupStatus: "verified",
      novaGroup: 1,
      dataType: "sr_legacy",
      fdcId: 167771,
      ingredientsInspected: true,
      ingredientCompleteness: "complete",
      preparationOrigin: "whole_or_minimal",
      recordGroundingStatus: "verified_item",
      referenceCitation: "FAO 2019 (Monteiro et al.) / WHO 2023",
      nutritionalCaveats: [
        {
          kind: "liquid_sugar",
          noteKey: "aiRecommendation.lookup.unsweetenedJuiceNote",
          severity: "info",
        },
        {
          kind: "cooking_method",
          noteKey: "aiRecommendation.cookingNotes.homemadeFryingFatNote",
          severity: "caution",
        },
      ],
      schemaVersion: SCHEMA_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      rulesetVersion: RULESET_VERSION,
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.novaGroup).toBe(1);
    expect(parsed.data.preparationOrigin).toBe("whole_or_minimal");
    expect(parsed.data.recordGroundingStatus).toBe("verified_item");
    expect(parsed.data.nutritionalCaveats).toHaveLength(2);
    expect(parsed.data.nutritionalCaveats?.[0].kind).toBe("liquid_sugar");
    expect(parsed.data.nutritionalCaveats?.[1].kind).toBe("cooking_method");
  });

  it("normalizes persisted daily-context fields and falls back safely for partial payloads", () => {
    const parsed = parsePersistedAdvisorPayload({
      evaluationScope: "partial_day",
      dailyContext: {
        timeBindingApplied: true,
        timeBasis: "local_clock",
        detectedTimezoneOffsets: ["+03:00", 3],
        appliedPrecedenceOrder: ["clinical_guardrails"],
        suppressedCaveats: [],
        sourceBasisCaveats: [],
        signalCounts: {
          critical: 1,
          caution: 2,
          info: 3,
          dataGaps: 0,
          unverified: 0,
        },
        unmappedInputs: ["unknown_food", 4],
      },
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.dailyContext).toMatchObject({
      evaluationScope: "partial_day",
      verdictMode: "provisional",
      timeBindingApplied: true,
      timeBasis: "local_clock",
      detectedTimezoneOffsets: ["+03:00"],
      appliedPrecedenceOrder: ["clinical_guardrails"],
      suppressedCaveats: [],
      sourceBasisCaveats: [],
      signalCounts: {
        critical: 1,
        caution: 2,
        info: 3,
        dataGaps: 0,
        unverified: 0,
      },
      unmappedInputs: ["unknown_food"],
    });

    const partial = parsePersistedAdvisorPayload({
      evaluationScope: "partial_day",
      dailyContext: {
        timeBindingApplied: "yes",
        timeBasis: "invalid_basis",
        detectedTimezoneOffsets: "not-an-array",
        appliedPrecedenceOrder: "not-an-array",
        suppressedCaveats: "not-an-array",
        sourceBasisCaveats: {},
        signalCounts: [],
        unmappedInputs: [null, "needs_mapping"],
      },
      diagnostics: {
        appliedPrecedenceOrder: ["from_diagnostics"],
        suppressedCaveats: [],
        sourceBasisCaveats: [],
        signalCounts: {
          critical: 0,
          caution: 0,
          info: 0,
          dataGaps: 1,
          unverified: 1,
        },
      },
    });

    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    expect(partial.data.dailyContext).toMatchObject({
      evaluationScope: "partial_day",
      verdictMode: "provisional",
      timeBindingApplied: false,
      timeBasis: "time_unverified",
      detectedTimezoneOffsets: [],
      appliedPrecedenceOrder: ["from_diagnostics"],
      suppressedCaveats: [],
      sourceBasisCaveats: [],
      signalCounts: {
        critical: 0,
        caution: 0,
        info: 0,
        dataGaps: 1,
        unverified: 1,
      },
      unmappedInputs: ["needs_mapping"],
    });
    expect(parsePersistedAdvisorPayload(null).ok).toBe(false);
  });
});
