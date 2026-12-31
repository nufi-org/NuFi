import {
  BASE_PRESET_IDS,
  MODE_IDS,
  MODE_SCHEMA_VERSION,
  type PersistedModesState,
} from "../types";
import {
  applyMedicalFloors,
  applyModeOverride,
  createDefaultModesState,
  MODE_PRESETS,
} from "../presets";
import {
  diffModeTokens,
  getCustomizedModeIds,
  resolveModeConfig,
  resolveModeTokens,
} from "../resolveMode";
import {
  TARGET_SIZE_BOUNDS,
  sanitizeModeOverride,
  sanitizePersistedModesState,
} from "../validation";
import {
  loadPersistedModesState,
  parsePersistedModesState,
  resolveResumeSync,
  savePersistedModesState,
  type ModesStorageAdapter,
} from "../persistence";
import {
  buildCustomBaseState,
  buildCustomProfileState,
  buildModeSwitchState,
  buildOverrideState,
  buildResetActiveState,
  buildResetAllState,
  buildContextOverrideState,
} from "../transitions";
import {
  resolveModeContext,
  sanitizeModeContextOverride,
} from "../ordering";
import { createModesStore } from "../store";

const ENV_LTR = { isRTL: false, isDark: false };
const ENV_RTL = { isRTL: true, isDark: false };

function createMemoryAdapter(initial?: string) {
  let raw = initial;
  let quarantined: string | undefined;
  const adapter: ModesStorageAdapter = {
    read: () => raw,
    write: (value) => {
      raw = value;
    },
    remove: () => {
      raw = undefined;
    },
    quarantine: (value) => {
      quarantined = value;
    },
  };
  return {
    adapter,
    read: () => raw,
    quarantined: () => quarantined,
  };
}

describe("modes core: presets and schema", () => {
  it("exposes exactly five modes and four base presets with medical floor locked", () => {
    expect(MODE_IDS).toEqual(["fast", "balanced", "precision", "medical", "custom"]);
    expect(BASE_PRESET_IDS).toEqual(["fast", "balanced", "precision", "medical"]);
    expect(MODE_PRESETS.fast).toMatchObject({
      density: "compact",
      detailLevel: "minimal",
      showMacros: false,
      showSecondaryInfo: false,
      quickAdd: true,
    });
    expect(MODE_PRESETS.precision.detailLevel).toBe("detailed");
    expect(MODE_PRESETS.medical).toMatchObject({
      density: "spacious",
      targetSize: 48,
      reducedMotion: true,
    });
  });

  it("persists exact top-level schema fields only", () => {
    const state = createDefaultModesState("2026-01-01T00:00:00.000Z");
    expect(Object.keys(state).sort()).toEqual(
      ["basePreset", "modeId", "overrides", "schemaVersion", "updatedAt"],
    );
    expect(state).toMatchObject({
      schemaVersion: MODE_SCHEMA_VERSION,
      modeId: "balanced",
      basePreset: "balanced",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  });
});

describe("modes core: token resolution and precedence", () => {
  it("resolves preset tokens for every selectable mode", () => {
    for (const modeId of MODE_IDS) {
      const state = buildModeSwitchState(createDefaultModesState(), modeId);
      const tokens = resolveModeTokens(state, ENV_LTR);
      expect(tokens.modeId).toBe(modeId);
      expect(tokens.schemaVersion).toBe(1);
      expect(tokens.focusRing).toBe(true);
      expect(tokens.nonDragAlternatives).toBe(true);
      expect(tokens.zeroRedundantEntry).toBe(true);
      expect(tokens.autoConfirmNutrients).toBe(false);
      expect(tokens.surfaces.navigation.itemMinHeight).toBeGreaterThanOrEqual(44);
      expect(tokens.surfaces.modal.closeSize).toBeGreaterThanOrEqual(36);
    }
  });

  it("applies preset then overrides then RTL line-height then medical floors", () => {
    const base = createDefaultModesState();
    const overridden = buildOverrideState(
      buildModeSwitchState(base, "fast"),
      "fast",
      {
        density: "spacious",
        targetSize: 40,
        lineHeightScale: 1.2,
      },
    );
    const tokens = resolveModeTokens(overridden, ENV_RTL);
    expect(tokens.density).toBe("spacious");
    expect(tokens.targetSize).toBe(40);
    expect(tokens.isRTL).toBe(true);
    expect(tokens.direction).toBe("rtl");
    expect(tokens.spacing).toEqual({ xs: 6, sm: 12, md: 16, lg: 22, xl: 32 });
    expect(tokens.lineHeightScale).toBeCloseTo(1.32, 2);
    expect(tokens.surfaces.shellWidgets.directionalIcons).toBe("flip");

    const medical = buildOverrideState(
      buildModeSwitchState(base, "medical"),
      "medical",
      { targetSize: 20, lineHeightScale: 1.1, reducedMotion: false },
    );
    const medicalTokens = resolveModeTokens(medical, ENV_LTR);
    expect(medicalTokens.isMedical).toBe(true);
    expect(medicalTokens.showMedicalDisclaimer).toBe(true);
    expect(medicalTokens.targetSize).toBe(44);
    expect(medicalTokens.lineHeightScale).toBe(1.5);
    expect(medicalTokens.reducedMotion).toBe(true);
    expect(medicalTokens.surfaces.modal.minTargetSize).toBe(44);
  });

  it("keeps logical spacing identical in RTL and only mirrors direction", () => {
    const state = buildOverrideState(createDefaultModesState(), "balanced", {
      density: "comfortable",
    });
    const ltr = resolveModeTokens(state, ENV_LTR);
    const rtl = resolveModeTokens(state, ENV_RTL);
    expect(rtl.spacing).toEqual(ltr.spacing);
    expect(rtl.surfaces.itemCard).toEqual(ltr.surfaces.itemCard);
    expect(rtl.surfaces.search).toEqual(ltr.surfaces.search);
    expect(rtl.direction).toBe("rtl");
    expect(ltr.direction).toBe("ltr");
    expect(rtl.surfaces.shellWidgets.direction).toBe("rtl");
    expect(rtl.surfaces.shellWidgets.directionalIcons).toBe("flip");
    expect(ltr.surfaces.shellWidgets.directionalIcons).toBe("normal");
  });

  it("clamps sanitized out-of-bounds overrides", () => {
    expect(
      sanitizeModeOverride({
        targetSize: 999,
        fontScale: 0.1,
        lineHeightScale: 9,
        density: "spacious",
        showMacros: "yes",
      }),
    ).toEqual({
      targetSize: TARGET_SIZE_BOUNDS.max,
      fontScale: 0.9,
      lineHeightScale: 1.8,
      density: "spacious",
    });
    expect(applyMedicalFloors({ ...MODE_PRESETS.medical, targetSize: 10 }).targetSize).toBe(44);
    expect(applyModeOverride(MODE_PRESETS.fast, { detailLevel: "detailed" }).detailLevel).toBe(
      "detailed",
    );
  });

  it("tracks customized mode ids and produces a diff preview", () => {
    const state = buildOverrideState(createDefaultModesState(), "balanced", {
      targetSize: 48,
      showMacros: false,
    });
    expect(getCustomizedModeIds(state)).toEqual(["balanced"]);
    const before = resolveModeTokens(createDefaultModesState(), ENV_LTR);
    const after = resolveModeTokens(state, ENV_LTR);
    const diff = diffModeTokens(before, after);
    expect(diff.map((entry) => entry.key)).toEqual(["targetSize", "showMacros"]);
    expect(diff[0]).toEqual({ key: "targetSize", before: 40, after: 48 });
    expect(resolveModeConfig(state).isActiveCustomized).toBe(true);
  });
});

describe("modes core: state transitions and reset", () => {
  it("switches modes, stores custom base, overrides, and resets active/all", () => {
    const base = createDefaultModesState("2026-01-01T00:00:00.000Z");
    const custom = buildModeSwitchState(base, "custom");
    expect(custom.modeId).toBe("custom");
    expect(custom.basePreset).toBe("balanced");
    expect(custom.overrides.customBase).toBe("balanced");

    const precisionBase = buildCustomBaseState(custom, "precision");
    expect(precisionBase.overrides.customBase).toBe("precision");
    expect(precisionBase.basePreset).toBe("precision");

    const withOverride = buildCustomProfileState(precisionBase, {
      density: "compact",
      showSecondaryInfo: false,
    });
    expect(getCustomizedModeIds(withOverride)).toContain("custom");
    const resetCustom = buildResetActiveState(withOverride);
    expect(resetCustom.overrides.customProfile).toBeUndefined();
    expect(resetCustom.overrides.customBase).toBe("precision");

    const withFastOverride = buildOverrideState(resetCustom, "fast", {
      targetSize: 44,
    });
    const resetAll = buildResetAllState(withFastOverride);
    expect(resetAll.overrides).toEqual({ perMode: {}, customBase: "balanced" });
    expect(resetAll.modeId).toBe("custom");
  });

  it("ignores invalid mode ids and base presets", () => {
    const base = createDefaultModesState();
    expect(buildModeSwitchState(base, "bogus" as never)).toBe(base);
    expect(buildCustomBaseState(base, "bogus" as never)).toBe(base);
  });

  it("handles rapid mode-switch stress with the final persisted state winning", () => {
    const memory = createMemoryAdapter();
    const store = createModesStore(memory.adapter);
    const sequence = ["fast", "medical", "custom", "precision", "balanced"] as const;
    for (let index = 0; index < 200; index += 1) {
      store.getState().switchMode(sequence[index % sequence.length]);
    }
    const finalSequence = sequence[199 % sequence.length];
    expect(store.getState().state.modeId).toBe(finalSequence);
    const persisted = JSON.parse(memory.read() ?? "{}") as PersistedModesState;
    expect(persisted.modeId).toBe(finalSequence);
    expect(persisted.schemaVersion).toBe(1);
  });

  it("rejects stale background-resume payloads older than local state", () => {
    const local: PersistedModesState = {
      ...createDefaultModesState("2026-01-01T10:00:00.000Z"),
      modeId: "precision",
      basePreset: "precision",
      overrides: { perMode: { precision: { targetSize: 52 } } },
    };
    const stale = {
      ...createDefaultModesState("2026-01-01T09:00:00.000Z"),
      modeId: "fast" as const,
    };
    const newer = {
      ...createDefaultModesState("2026-01-01T11:00:00.000Z"),
      modeId: "medical" as const,
    };
    expect(resolveResumeSync(local, stale)).toBe(local);
    expect(resolveResumeSync(local, newer)).toBe(newer);
  });

  it("applies a fresh storage-event payload even when the adapter cache is stale", () => {
    const staleRaw = JSON.stringify({
      ...createDefaultModesState("2026-01-01T00:00:00.000Z"),
      modeId: "fast",
      basePreset: "fast",
    });
    const freshRaw = JSON.stringify({
      ...createDefaultModesState("2026-01-02T00:00:00.000Z"),
      modeId: "medical",
      basePreset: "medical",
    });
    const memory = createMemoryAdapter(staleRaw);
    const store = createModesStore(memory.adapter);
    store.getState().loadFromStorage();
    expect(store.getState().state.modeId).toBe("fast");

    store.getState().syncFromStorage(freshRaw);
    expect(store.getState().state.modeId).toBe("medical");

    store.getState().syncFromStorage();
    expect(store.getState().state.modeId).toBe("medical");
  });
});

describe("modes core: persistence and migration", () => {
  it("parses empty, valid, migrated legacy, and invalid payloads", () => {
    expect(parsePersistedModesState(undefined).status).toBe("empty");
    expect(parsePersistedModesState(undefined).state.modeId).toBe("balanced");

    const valid = createDefaultModesState("2026-01-01T00:00:00.000Z");
    expect(parsePersistedModesState(JSON.stringify(valid)).status).toBe("valid");

    const legacy = parsePersistedModesState(
      JSON.stringify({ mode: "precision", updatedAt: "2025-05-05T00:00:00.000Z" }),
      "2026-01-01T00:00:00.000Z",
    );
    expect(legacy.status).toBe("migrated");
    expect(legacy.state).toMatchObject({
      schemaVersion: 1,
      modeId: "precision",
      basePreset: "precision",
      updatedAt: "2025-05-05T00:00:00.000Z",
    });

    const malformed = parsePersistedModesState("{not-json");
    expect(malformed.status).toBe("invalid");
    expect(malformed.shouldQuarantine).toBe(true);
    expect(malformed.state.modeId).toBe("balanced");

    const future = parsePersistedModesState(JSON.stringify({ schemaVersion: 99 }));
    expect(future.status).toBe("invalid");
    expect(future.shouldQuarantine).toBe(true);
  });

  it("quarantines malformed storage and rewrites migrated legacy state", () => {
    const invalidMemory = createMemoryAdapter("{broken");
    const invalidState = loadPersistedModesState(invalidMemory.adapter, "2026-01-01T00:00:00.000Z");
    expect(invalidState.modeId).toBe("balanced");
    expect(invalidMemory.quarantined()).toBe("{broken");
    expect(invalidMemory.read()).toBeUndefined();

    const legacyMemory = createMemoryAdapter(JSON.stringify({ modeId: "fast" }));
    const migrated = loadPersistedModesState(legacyMemory.adapter, "2026-01-01T00:00:00.000Z");
    expect(migrated.modeId).toBe("fast");
    expect(JSON.parse(legacyMemory.read() ?? "{}").schemaVersion).toBe(1);
  });

  it("round-trips overrides and sanitizes bad persisted fields", () => {
    const memory = createMemoryAdapter();
    const state = buildOverrideState(
      buildModeSwitchState(createDefaultModesState("2026-01-01T00:00:00.000Z"), "custom"),
      "custom",
      { targetSize: 55, density: "compact" },
    );
    expect(savePersistedModesState(state, memory.adapter)).toBe(true);
    const loaded = loadPersistedModesState(memory.adapter, "2026-01-02T00:00:00.000Z");
    expect(loaded.modeId).toBe("custom");
    expect(loaded.overrides.perMode.custom).toEqual({
      targetSize: 55,
      density: "compact",
    });

    const sanitized = sanitizePersistedModesState(
      {
        modeId: "medical",
        basePreset: "fast",
        overrides: { perMode: { medical: { targetSize: "bad", showMacros: false } } },
      },
      "2026-01-01T00:00:00.000Z",
    );
    expect(sanitized).not.toBeNull();
    expect(sanitized?.basePreset).toBe("medical");
    expect(sanitized?.overrides.perMode.medical).toEqual({ showMacros: false });
    expect(sanitizePersistedModesState({ modeId: "unknown" }, "2026-01-01T00:00:00.000Z")).toBeNull();
  });
});

describe("modes core: context ordering, overrides, reset and migration", () => {
  it("resolves per-preset context recipes with spatial anchors and custom rationale", () => {
    expect(resolveModeContext("fast", "fast", undefined)).toMatchObject({
      cardOrder: ["primary", "stepper", "macro"],
      sectionOrder: ["calorie", "status", "macros"],
      actionPriority: ["voice", "camera", "filter", "secondary", "favorite"],
      fieldOrder: ["fiber", "satFat"],
      rationaleKey: "modes.context.rationales.fast",
    });
    expect(resolveModeContext("precision", "precision", undefined)).toMatchObject({
      sectionOrder: ["macros", "calorie", "status"],
      fieldOrder: ["satFat", "fiber"],
    });
    expect(resolveModeContext("precision", "custom", undefined).rationaleKey).toBe(
      "modes.context.rationales.custom",
    );
    expect(resolveModeContext("medical", "medical", undefined).anchors).toEqual([
      "home-header",
      "home-daily-targets",
      "home-overview",
      "home-meals",
      "home-water",
    ]);
  });

  it("sanitizes invalid or duplicate context order overrides", () => {
    expect(
      sanitizeModeContextOverride({
        sectionOrder: ["status", "bogus", "status", "calorie"],
        actionPriority: "camera",
        fieldOrder: [1, "fiber", "fiber"],
        cardOrder: [],
      }),
    ).toEqual({ sectionOrder: ["status", "calorie"], fieldOrder: ["fiber"] });
    expect(sanitizeModeContextOverride(null)).toEqual({});
  });

  it("merges context overrides ahead of recipe items while preserving anchors", () => {
    const resolved = resolveModeContext("precision", "precision", {
      sectionOrder: ["status", "calorie"],
      actionPriority: ["camera", "filter"],
    });
    expect(resolved.sectionOrder).toEqual(["status", "calorie", "macros"]);
    expect(resolved.actionPriority).toEqual([
      "camera",
      "filter",
      "voice",
      "secondary",
      "favorite",
    ]);
    expect(resolved.anchors).toEqual([
      "home-header",
      "home-daily-targets",
      "home-overview",
      "home-meals",
      "home-water",
    ]);
  });

  it("stores context overrides without losing token overrides and resets them cleanly", () => {
    const base = buildOverrideState(
      buildModeSwitchState(createDefaultModesState("2026-01-01T00:00:00.000Z"), "precision"),
      "precision",
      { targetSize: 48 },
    );
    const withContext = buildContextOverrideState(base, "precision", {
      sectionOrder: ["status", "calorie", "macros"],
      fieldOrder: ["fiber", "satFat"],
    });
    expect(withContext.overrides.perMode.precision).toEqual({ targetSize: 48 });
    expect(withContext.overrides.context?.precision).toEqual({
      sectionOrder: ["status", "calorie", "macros"],
      fieldOrder: ["fiber", "satFat"],
    });
    expect(getCustomizedModeIds(withContext)).toContain("precision");
    expect(resolveModeTokens(withContext, ENV_LTR).context.sectionOrder).toEqual([
      "status",
      "calorie",
      "macros",
    ]);

    const resetActive = buildResetActiveState(withContext);
    expect(resetActive.overrides.perMode.precision).toBeUndefined();
    expect(resetActive.overrides.context).toBeUndefined();
    expect(resolveModeTokens(resetActive, ENV_LTR).context.sectionOrder).toEqual([
      "macros",
      "calorie",
      "status",
    ]);

    const customState = buildContextOverrideState(
      buildModeSwitchState(createDefaultModesState("2026-01-01T00:00:00.000Z"), "custom"),
      "custom",
      { cardOrder: ["stepper", "primary"] },
    );
    expect(customState.basePreset).toBe("balanced");
    expect(resolveModeTokens(customState, ENV_LTR).context.cardOrder).toEqual([
      "stepper",
      "primary",
      "macro",
    ]);
    expect(buildResetAllState(customState).overrides.context).toBeUndefined();
  });

  it("sanitizes persisted context and quarantines invalid payloads, then recovers", () => {
    const sanitized = sanitizePersistedModesState(
      {
        modeId: "medical",
        basePreset: "fast",
        overrides: {
          perMode: { medical: { targetSize: "bad" } },
          context: {
            medical: {
              sectionOrder: ["bogus", "status", "status"],
              cardOrder: "bad",
            },
            unknown: { sectionOrder: ["status"] },
          },
        },
      },
      "2026-01-01T00:00:00.000Z",
    );
    expect(sanitized?.overrides.context).toEqual({
      medical: { sectionOrder: ["status"] },
    });

    const memory = createMemoryAdapter("{bad-json");
    const recovered = loadPersistedModesState(memory.adapter, "2026-01-01T00:00:00.000Z");
    expect(recovered.modeId).toBe("balanced");
    expect(memory.quarantined()).toBe("{bad-json");
    expect(memory.read()).toBeUndefined();

    const persisted = JSON.stringify({
      ...createDefaultModesState("2026-01-01T00:00:00.000Z"),
      modeId: "precision",
      basePreset: "precision",
      overrides: { perMode: {}, context: { precision: { fieldOrder: ["fiber"] } } },
    });
    memory.adapter.write?.(persisted);
    const loaded = loadPersistedModesState(memory.adapter, "2026-01-02T00:00:00.000Z");
    expect(loaded.overrides.context).toEqual({ precision: { fieldOrder: ["fiber"] } });
  });
});
