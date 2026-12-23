import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_WATER_VESSELS,
  OVERFLOW_COOLDOWN_MS,
  RESTORE_FEEDBACK_MS,
  buildInitialCarouselOrder,
  cloneSnapshot,
  formatVolumeNumber,
  getHysteresisBoundaryState,
  getMaxPresetCapacityMl,
  getSessionLastLoggedVessel,
  getVesselById,
  getVesselFillRatio,
  isExtremeOverflow,
  parseManualWaterInput,
  recordSessionLoggedVessel,
  resolveAutoSwapForVolume,
  resolveOrderedVesselLayout,
  shouldUpdateLastValidSnapshot,
  swapSideVesselWithHero,
  type AutoSwapInfo,
  type HysteresisBoundaryState,
  type OrderedVesselLayout,
  type VesselCarouselOrder,
  type WaterDisplayUnit,
  type WaterDraftSnapshot,
  type WaterVesselId,
  type WaterVesselPreset,
} from "./waterLoggingLogic";
import {
  clampCustomVesselCapacity,
  clampVesselShape,
  createCustomVesselId,
  getDefaultVesselShape,
  loadWaterVesselPreferences,
  recordValidCommittedVesselLog,
  resolveStartingHeroVessel,
  saveWaterVesselPreferences,
  toCustomVesselPreset,
  type CustomWaterVessel,
  type HeroSelectionSource,
  type VesselShapeConfig,
  type WaterVesselPreferences,
} from "./waterVesselCustomization";

export type WaterValidationError = "invalid" | "nonPositive" | null;

export interface UseWaterLoggingDraftOptions {
  isRTL: boolean;
  initialUnit?: WaterDisplayUnit;
  cooldownDurationMs?: number;
  restoreFeedbackDurationMs?: number;
}

interface DraftOverridesSnapshot {
  capacityOverrides: Partial<Record<WaterVesselId, number>>;
  shapeOverrides: Partial<Record<WaterVesselId, VesselShapeConfig>>;
}

export interface CreateCustomVesselInput {
  baseTemplateId: WaterVesselPreset["silhouette"];
  name?: string;
  capacityMl: number;
  shape: VesselShapeConfig;
  persist?: boolean;
  selectAsHero?: boolean;
}

export interface UseWaterLoggingDraftResult {
  vessels: WaterVesselPreset[];
  customVessels: CustomWaterVessel[];
  orderedLayout: OrderedVesselLayout;
  heroVessel: WaterVesselPreset;
  heroShape: VesselShapeConfig;
  shapeOverrides: Partial<Record<WaterVesselId, VesselShapeConfig>>;
  capacityOverrides: Partial<Record<WaterVesselId, number>>;
  pinnedVesselId: WaterVesselId | null;
  heroSelectionSource: HeroSelectionSource;
  carouselOrder: VesselCarouselOrder;
  unit: WaterDisplayUnit;
  volumeMl: number;
  fillRatio: number;
  manualInputText: string;
  validationError: WaterValidationError;
  autoSwap: AutoSwapInfo | null;
  boundaryState: HysteresisBoundaryState;
  isOverflowActive: boolean;
  cooldownActive: boolean;
  cooldownRemainingMs: number;
  canSave: boolean;
  restoreFeedbackVisible: boolean;
  usedSessionHero: boolean;
  lastValidSnapshot: WaterDraftSnapshot;
  getVesselShape: (vesselId: WaterVesselId) => VesselShapeConfig;
  setUnit: (nextUnit: WaterDisplayUnit) => void;
  selectSideVessel: (vesselId: WaterVesselId) => void;
  selectBaseTemplate: (templateId: WaterVesselId) => void;
  createCustomVessel: (input: CreateCustomVesselInput) => CustomWaterVessel;
  updateCustomVessel: (
    vesselId: WaterVesselId,
    patch: {
      baseTemplateId?: WaterVesselPreset["silhouette"];
      name?: string;
      capacityMl?: number;
      shape?: VesselShapeConfig;
      persist?: boolean;
    },
  ) => void;
  deleteCustomVessel: (vesselId: WaterVesselId) => void;
  updateVesselCapacity: (
    vesselId: WaterVesselId,
    nextCapacityMl: number,
    options?: { persist?: boolean },
  ) => void;
  resetVesselCapacity: (vesselId: WaterVesselId) => void;
  updateVesselShape: (
    vesselId: WaterVesselId,
    patch: Partial<VesselShapeConfig>,
    options?: { persist?: boolean },
  ) => void;
  resetVesselShape: (vesselId: WaterVesselId) => void;
  togglePinPreferredVessel: (vesselId: WaterVesselId) => void;
  handleManualInputChange: (text: string) => void;
  handleDragVolumeMl: (
    nextMl: number,
    options?: { isStrongDownDrag?: boolean },
  ) => void;
  fillHeroCup: () => void;
  revertAutoSwap: () => void;
  undoOrCancelRestore: () => void;
  dismissRestoreFeedback: () => void;
  markLogSucceeded: (vesselId?: WaterVesselId, committedMl?: number) => void;
}

const buildVesselsList = (
  customVessels: readonly CustomWaterVessel[],
): WaterVesselPreset[] => [
  ...DEFAULT_WATER_VESSELS.map((vessel) => ({ ...vessel })),
  ...customVessels.map(toCustomVesselPreset),
];

const cloneOverridesSnapshot = (
  overrides: DraftOverridesSnapshot,
): DraftOverridesSnapshot => ({
  capacityOverrides: { ...overrides.capacityOverrides },
  shapeOverrides: Object.fromEntries(
    Object.entries(overrides.shapeOverrides).map(([k, v]) => [k, v ? { ...v } : v]),
  ) as Partial<Record<WaterVesselId, VesselShapeConfig>>,
});

export const useWaterLoggingDraft = ({
  isRTL,
  initialUnit = "ml",
  cooldownDurationMs = OVERFLOW_COOLDOWN_MS,
  restoreFeedbackDurationMs = RESTORE_FEEDBACK_MS,
}: UseWaterLoggingDraftOptions): UseWaterLoggingDraftResult => {
  const initialSetup = useMemo(() => {
    const prefs = loadWaterVesselPreferences();
    const startVessels = buildVesselsList(prefs.customVessels);
    const resolution = resolveStartingHeroVessel({
      vessels: startVessels,
      preferences: prefs,
      sessionVesselId: getSessionLastLoggedVessel(),
    });
    const startOrder = buildInitialCarouselOrder(
      startVessels,
      resolution.vesselId,
    );
    return {
      prefs,
      startVessels,
      startHeroId: resolution.vesselId,
      heroSelectionSource: resolution.source,
      startOrder,
    };
  }, []);

  const [capacityOverrides, setCapacityOverrides] = useState<
    Partial<Record<WaterVesselId, number>>
  >(initialSetup.prefs.capacityOverrides);
  const [shapeOverrides, setShapeOverrides] = useState<
    Partial<Record<WaterVesselId, VesselShapeConfig>>
  >(initialSetup.prefs.shapeOverrides);
  const [customVessels, setCustomVessels] = useState<CustomWaterVessel[]>(
    initialSetup.prefs.customVessels,
  );
  const [pinnedVesselId, setPinnedVesselId] = useState<WaterVesselId | null>(
    initialSetup.prefs.pinnedVesselId,
  );
  const [vessels, setVessels] = useState<WaterVesselPreset[]>(
    initialSetup.startVessels,
  );
  const [unit, setUnitState] = useState<WaterDisplayUnit>(initialUnit);
  const [volumeMl, setVolumeMl] = useState<number>(0);
  const [manualInputText, setManualInputText] = useState<string>("");
  const [validationError, setValidationError] =
    useState<WaterValidationError>(null);
  const [carouselOrder, setCarouselOrder] = useState<VesselCarouselOrder>(
    initialSetup.startOrder,
  );
  const [autoSwap, setAutoSwap] = useState<AutoSwapInfo | null>(null);
  const [lastValidSnapshot, setLastValidSnapshot] =
    useState<WaterDraftSnapshot>(() => ({
      volumeMl: 0,
      heroVesselId: initialSetup.startHeroId,
      carouselOrder: initialSetup.startOrder,
      autoSwap: null,
    }));
  const [cooldownActive, setCooldownActive] = useState<boolean>(false);
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState<number>(0);
  const [restoreFeedbackVisible, setRestoreFeedbackVisible] =
    useState<boolean>(false);

  const cooldownTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooldownTickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooldownEndAtRef = useRef<number | null>(null);

  const volumeMlRef = useRef<number>(volumeMl);
  const carouselOrderRef = useRef<VesselCarouselOrder>(carouselOrder);
  const autoSwapRef = useRef<AutoSwapInfo | null>(autoSwap);
  const vesselsRef = useRef<WaterVesselPreset[]>(vessels);
  const unitRef = useRef<WaterDisplayUnit>(unit);
  const lastValidSnapshotRef = useRef<WaterDraftSnapshot>(lastValidSnapshot);
  const prefsRef = useRef<WaterVesselPreferences>(initialSetup.prefs);
  const capacityOverridesRef = useRef(capacityOverrides);
  const shapeOverridesRef = useRef(shapeOverrides);
  const customVesselsRef = useRef<CustomWaterVessel[]>(customVessels);
  const lastValidOverridesRef = useRef<DraftOverridesSnapshot>({
    capacityOverrides: { ...initialSetup.prefs.capacityOverrides },
    shapeOverrides: cloneOverridesSnapshot({
      capacityOverrides: {},
      shapeOverrides: initialSetup.prefs.shapeOverrides,
    }).shapeOverrides,
  });

  useEffect(() => {
    volumeMlRef.current = volumeMl;
    carouselOrderRef.current = carouselOrder;
    autoSwapRef.current = autoSwap;
    vesselsRef.current = vessels;
    unitRef.current = unit;
    lastValidSnapshotRef.current = lastValidSnapshot;
    capacityOverridesRef.current = capacityOverrides;
    shapeOverridesRef.current = shapeOverrides;
    customVesselsRef.current = customVessels;
  }, [
    autoSwap,
    capacityOverrides,
    carouselOrder,
    customVessels,
    lastValidSnapshot,
    shapeOverrides,
    unit,
    vessels,
    volumeMl,
  ]);

  const persistPrefsPatch = useCallback(
    (patch: Partial<WaterVesselPreferences>) => {
      const next: WaterVesselPreferences = {
        ...prefsRef.current,
        ...patch,
      };
      prefsRef.current = next;
      saveWaterVesselPreferences(next);
    },
    [],
  );

  const clearCooldownTimers = useCallback(() => {
    if (cooldownTimeoutRef.current !== null) {
      clearTimeout(cooldownTimeoutRef.current);
      cooldownTimeoutRef.current = null;
    }
    if (cooldownTickRef.current !== null) {
      clearInterval(cooldownTickRef.current);
      cooldownTickRef.current = null;
    }
    cooldownEndAtRef.current = null;
    setCooldownActive(false);
    setCooldownRemainingMs(0);
  }, []);

  const clearFeedbackTimer = useCallback(() => {
    if (feedbackTimeoutRef.current !== null) {
      clearTimeout(feedbackTimeoutRef.current);
      feedbackTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearCooldownTimers();
      clearFeedbackTimer();
    };
  }, [clearCooldownTimers, clearFeedbackTimer]);

  const startOverflowCooldown = useCallback(() => {
    clearCooldownTimers();
    const endAt = Date.now() + cooldownDurationMs;
    cooldownEndAtRef.current = endAt;
    setCooldownActive(true);
    setCooldownRemainingMs(cooldownDurationMs);

    cooldownTickRef.current = setInterval(() => {
      if (cooldownEndAtRef.current === null) return;
      const remaining = Math.max(0, cooldownEndAtRef.current - Date.now());
      setCooldownRemainingMs(remaining);
      if (remaining <= 0 && cooldownTickRef.current !== null) {
        clearInterval(cooldownTickRef.current);
        cooldownTickRef.current = null;
      }
    }, 250);

    cooldownTimeoutRef.current = setTimeout(() => {
      clearCooldownTimers();
    }, cooldownDurationMs);
  }, [clearCooldownTimers, cooldownDurationMs]);

  const saveSnapshotIfValid = useCallback((candidate: WaterDraftSnapshot) => {
    if (!shouldUpdateLastValidSnapshot(candidate.volumeMl)) return;
    const cloned = cloneSnapshot(candidate);
    lastValidSnapshotRef.current = cloned;
    lastValidOverridesRef.current = cloneOverridesSnapshot({
      capacityOverrides: capacityOverridesRef.current,
      shapeOverrides: shapeOverridesRef.current,
    });
    setLastValidSnapshot(cloned);
  }, []);

  const setUnit = useCallback((nextUnit: WaterDisplayUnit) => {
    if (nextUnit === unitRef.current) return;
    unitRef.current = nextUnit;
    setUnitState(nextUnit);
    const currentMl = volumeMlRef.current;
    if (currentMl > 0) {
      setManualInputText(formatVolumeNumber(currentMl, nextUnit));
    }
  }, []);

  const selectSideVessel = useCallback(
    (vesselId: WaterVesselId) => {
      const prevOrder = carouselOrderRef.current;
      if (vesselId === prevOrder.heroId) return;
      const nextOrder = swapSideVesselWithHero(prevOrder, vesselId);
      carouselOrderRef.current = nextOrder;
      autoSwapRef.current = null;
      setCarouselOrder(nextOrder);
      setAutoSwap(null);

      saveSnapshotIfValid({
        volumeMl: volumeMlRef.current,
        heroVesselId: nextOrder.heroId,
        carouselOrder: nextOrder,
        autoSwap: null,
      });
    },
    [saveSnapshotIfValid],
  );

  const selectBaseTemplate = useCallback(
    (templateId: WaterVesselId) => {
      selectSideVessel(templateId);
    },
    [selectSideVessel],
  );

  const createCustomVessel = useCallback(
    (input: CreateCustomVesselInput): CustomWaterVessel => {
      const basePreset = getVesselById(
        DEFAULT_WATER_VESSELS,
        input.baseTemplateId,
      );
      const nextCustom: CustomWaterVessel = {
        id: createCustomVesselId(),
        baseTemplateId: input.baseTemplateId,
        name: input.name?.trim().slice(0, 28) || undefined,
        capacityMl: clampCustomVesselCapacity(
          input.capacityMl,
          basePreset.defaultCapacityMl,
        ),
        shape: clampVesselShape(input.shape, input.baseTemplateId),
      };
      const nextCustomList = [...customVesselsRef.current, nextCustom];
      const nextVessels = buildVesselsList(nextCustomList);

      customVesselsRef.current = nextCustomList;
      vesselsRef.current = nextVessels;
      setCustomVessels(nextCustomList);
      setVessels(nextVessels);

      if (input.persist !== false) {
        persistPrefsPatch({ customVessels: nextCustomList });
      }

      const prevHeroId = carouselOrderRef.current.heroId;
      const targetHeroId =
        input.selectAsHero !== false ? nextCustom.id : prevHeroId;
      const nextOrder = buildInitialCarouselOrder(nextVessels, targetHeroId);
      carouselOrderRef.current = nextOrder;
      autoSwapRef.current = null;
      setCarouselOrder(nextOrder);
      setAutoSwap(null);

      saveSnapshotIfValid({
        volumeMl: volumeMlRef.current,
        heroVesselId: nextOrder.heroId,
        carouselOrder: nextOrder,
        autoSwap: null,
      });

      return nextCustom;
    },
    [persistPrefsPatch, saveSnapshotIfValid],
  );

  const updateCustomVessel = useCallback(
    (
      vesselId: WaterVesselId,
      patch: {
        baseTemplateId?: WaterVesselPreset["silhouette"];
        name?: string;
        capacityMl?: number;
        shape?: VesselShapeConfig;
        persist?: boolean;
      },
    ) => {
      const idx = customVesselsRef.current.findIndex((v) => v.id === vesselId);
      if (idx === -1) return;
      const existing = customVesselsRef.current[idx];
      const nextBaseId = patch.baseTemplateId ?? existing.baseTemplateId;
      const basePreset = getVesselById(DEFAULT_WATER_VESSELS, nextBaseId);
      const updated: CustomWaterVessel = {
        ...existing,
        baseTemplateId: nextBaseId,
        name:
          patch.name !== undefined
            ? patch.name.trim().slice(0, 28) || undefined
            : existing.name,
        capacityMl:
          patch.capacityMl !== undefined
            ? clampCustomVesselCapacity(
                patch.capacityMl,
                basePreset.defaultCapacityMl,
              )
            : existing.capacityMl,
        shape:
          patch.shape !== undefined
            ? clampVesselShape(patch.shape, nextBaseId)
            : existing.shape,
      };
      const nextCustomList = [...customVesselsRef.current];
      nextCustomList[idx] = updated;
      const nextVessels = buildVesselsList(nextCustomList);

      customVesselsRef.current = nextCustomList;
      vesselsRef.current = nextVessels;
      setCustomVessels(nextCustomList);
      setVessels(nextVessels);

      if (patch.persist !== false) {
        persistPrefsPatch({ customVessels: nextCustomList });
      }
    },
    [persistPrefsPatch],
  );

  const deleteCustomVessel = useCallback(
    (vesselId: WaterVesselId) => {
      const nextCustomList = customVesselsRef.current.filter(
        (v) => v.id !== vesselId,
      );
      if (nextCustomList.length === customVesselsRef.current.length) return;
      const nextVessels = buildVesselsList(nextCustomList);

      customVesselsRef.current = nextCustomList;
      vesselsRef.current = nextVessels;
      setCustomVessels(nextCustomList);
      setVessels(nextVessels);

      const nextPinned =
        prefsRef.current.pinnedVesselId === vesselId
          ? null
          : prefsRef.current.pinnedVesselId;
      if (nextPinned !== prefsRef.current.pinnedVesselId) {
        setPinnedVesselId(nextPinned);
      }
      persistPrefsPatch({
        customVessels: nextCustomList,
        pinnedVesselId: nextPinned,
      });

      const currentHeroId = carouselOrderRef.current.heroId;
      const nextHeroId =
        currentHeroId === vesselId ? "standard_glass" : currentHeroId;
      const nextOrder = buildInitialCarouselOrder(nextVessels, nextHeroId);
      carouselOrderRef.current = nextOrder;
      autoSwapRef.current = null;
      setCarouselOrder(nextOrder);
      setAutoSwap(null);

      if (lastValidSnapshotRef.current.heroVesselId === vesselId) {
        const nextSnap: WaterDraftSnapshot = {
          ...lastValidSnapshotRef.current,
          heroVesselId: nextHeroId,
          carouselOrder: nextOrder,
          autoSwap: null,
        };
        lastValidSnapshotRef.current = nextSnap;
        setLastValidSnapshot(nextSnap);
      }
    },
    [persistPrefsPatch],
  );

  const updateVesselCapacity = useCallback(
    (
      vesselId: WaterVesselId,
      nextCapacityMl: number,
      options?: { persist?: boolean },
    ) => {
      if (customVesselsRef.current.some((v) => v.id === vesselId)) {
        updateCustomVessel(vesselId, {
          capacityMl: nextCapacityMl,
          persist: options?.persist,
        });
      }
    },
    [updateCustomVessel],
  );

  const resetVesselCapacity = useCallback(
    (vesselId: WaterVesselId) => {
      const custom = customVesselsRef.current.find((v) => v.id === vesselId);
      if (!custom) return;
      const basePreset = getVesselById(
        DEFAULT_WATER_VESSELS,
        custom.baseTemplateId,
      );
      updateCustomVessel(vesselId, { capacityMl: basePreset.defaultCapacityMl });
    },
    [updateCustomVessel],
  );

  const updateVesselShape = useCallback(
    (
      vesselId: WaterVesselId,
      patch: Partial<VesselShapeConfig>,
      options?: { persist?: boolean },
    ) => {
      const custom = customVesselsRef.current.find((v) => v.id === vesselId);
      if (!custom) return;
      const nextShape = clampVesselShape(
        { ...custom.shape, ...patch },
        custom.baseTemplateId,
      );
      updateCustomVessel(vesselId, {
        shape: nextShape,
        persist: options?.persist,
      });
    },
    [updateCustomVessel],
  );

  const resetVesselShape = useCallback(
    (vesselId: WaterVesselId) => {
      const custom = customVesselsRef.current.find((v) => v.id === vesselId);
      if (!custom) return;
      updateCustomVessel(vesselId, {
        shape: getDefaultVesselShape(custom.baseTemplateId),
      });
    },
    [updateCustomVessel],
  );

  const togglePinPreferredVessel = useCallback(
    (vesselId: WaterVesselId) => {
      const nextPinned =
        prefsRef.current.pinnedVesselId === vesselId ? null : vesselId;
      setPinnedVesselId(nextPinned);
      persistPrefsPatch({ pinnedVesselId: nextPinned });
    },
    [persistPrefsPatch],
  );

  const handleManualInputChange = useCallback(
    (text: string) => {
      setManualInputText(text);
      const activeUnit = unitRef.current;
      const parsed = parseManualWaterInput(text, activeUnit);

      if (!parsed.ok) {
        if (parsed.error === "empty") {
          setValidationError("nonPositive");
          clearCooldownTimers();
        } else {
          setValidationError(parsed.error);
        }
        return;
      }

      setValidationError(null);
      const nextMl = parsed.ml;
      volumeMlRef.current = nextMl;
      setVolumeMl(nextMl);

      if (isExtremeOverflow(nextMl)) {
        if (!cooldownEndAtRef.current) {
          startOverflowCooldown();
        }
        return;
      }

      if (cooldownEndAtRef.current !== null) {
        clearCooldownTimers();
      }

      const prevOrder = carouselOrderRef.current;
      const currentVessels = vesselsRef.current;
      const swapResult = resolveAutoSwapForVolume({
        volumeMl: nextMl,
        currentVesselId: prevOrder.heroId,
        vessels: currentVessels,
        source: "manual",
      });

      let nextOrder = prevOrder;
      let nextAutoSwap = autoSwapRef.current;

      if (swapResult.reason && swapResult.nextVesselId !== prevOrder.heroId) {
        nextOrder = swapSideVesselWithHero(prevOrder, swapResult.nextVesselId);
        nextAutoSwap = {
          fromVesselId: prevOrder.heroId,
          toVesselId: swapResult.nextVesselId,
          reason: swapResult.reason,
          previousOrder: prevOrder,
        };
        carouselOrderRef.current = nextOrder;
        autoSwapRef.current = nextAutoSwap;
        setCarouselOrder(nextOrder);
        setAutoSwap(nextAutoSwap);
      }

      saveSnapshotIfValid({
        volumeMl: nextMl,
        heroVesselId: nextOrder.heroId,
        carouselOrder: nextOrder,
        autoSwap: nextAutoSwap,
      });
    },
    [clearCooldownTimers, saveSnapshotIfValid, startOverflowCooldown],
  );

  const handleDragVolumeMl = useCallback(
    (nextMl: number, options?: { isStrongDownDrag?: boolean }) => {
      if (!Number.isFinite(nextMl)) return;
      const maxPreset = getMaxPresetCapacityMl(vesselsRef.current);
      const clampedMl = Math.min(maxPreset, Math.max(0, Math.round(nextMl)));

      if (cooldownEndAtRef.current !== null) {
        clearCooldownTimers();
      }

      setValidationError(null);
      volumeMlRef.current = clampedMl;
      setVolumeMl(clampedMl);
      setManualInputText(
        clampedMl > 0 ? formatVolumeNumber(clampedMl, unitRef.current) : "",
      );

      const prevOrder = carouselOrderRef.current;
      const swapResult = resolveAutoSwapForVolume({
        volumeMl: clampedMl,
        currentVesselId: prevOrder.heroId,
        vessels: vesselsRef.current,
        source: "drag",
        isStrongDownDrag: options?.isStrongDownDrag ?? false,
      });

      let nextOrder = prevOrder;
      let nextAutoSwap = autoSwapRef.current;

      if (swapResult.reason && swapResult.nextVesselId !== prevOrder.heroId) {
        nextOrder = swapSideVesselWithHero(prevOrder, swapResult.nextVesselId);
        nextAutoSwap = {
          fromVesselId: prevOrder.heroId,
          toVesselId: swapResult.nextVesselId,
          reason: swapResult.reason,
          previousOrder: prevOrder,
        };
        carouselOrderRef.current = nextOrder;
        autoSwapRef.current = nextAutoSwap;
        setCarouselOrder(nextOrder);
        setAutoSwap(nextAutoSwap);
      }

      saveSnapshotIfValid({
        volumeMl: clampedMl,
        heroVesselId: nextOrder.heroId,
        carouselOrder: nextOrder,
        autoSwap: nextAutoSwap,
      });
    },
    [clearCooldownTimers, saveSnapshotIfValid],
  );

  const fillHeroCup = useCallback(() => {
    const hero = getVesselById(
      vesselsRef.current,
      carouselOrderRef.current.heroId,
    );
    if (cooldownEndAtRef.current !== null) {
      clearCooldownTimers();
    }
    setValidationError(null);
    volumeMlRef.current = hero.capacityMl;
    setVolumeMl(hero.capacityMl);
    setManualInputText(formatVolumeNumber(hero.capacityMl, unitRef.current));

    saveSnapshotIfValid({
      volumeMl: hero.capacityMl,
      heroVesselId: hero.id,
      carouselOrder: carouselOrderRef.current,
      autoSwap: autoSwapRef.current,
    });
  }, [clearCooldownTimers, saveSnapshotIfValid]);

  const revertAutoSwap = useCallback(() => {
    const swap = autoSwapRef.current;
    if (!swap) return;
    carouselOrderRef.current = swap.previousOrder;
    autoSwapRef.current = null;
    setCarouselOrder(swap.previousOrder);
    setAutoSwap(null);

    saveSnapshotIfValid({
      volumeMl: volumeMlRef.current,
      heroVesselId: swap.previousOrder.heroId,
      carouselOrder: swap.previousOrder,
      autoSwap: null,
    });
  }, [saveSnapshotIfValid]);

  const dismissRestoreFeedback = useCallback(() => {
    clearFeedbackTimer();
    setRestoreFeedbackVisible(false);
  }, [clearFeedbackTimer]);

  const undoOrCancelRestore = useCallback(() => {
    clearCooldownTimers();
    const restored = cloneSnapshot(lastValidSnapshotRef.current);
    const restoredOverrides = cloneOverridesSnapshot(
      lastValidOverridesRef.current,
    );
    const restoredVessels = buildVesselsList(customVesselsRef.current);

    volumeMlRef.current = restored.volumeMl;
    carouselOrderRef.current = restored.carouselOrder;
    autoSwapRef.current = restored.autoSwap;
    capacityOverridesRef.current = restoredOverrides.capacityOverrides;
    shapeOverridesRef.current = restoredOverrides.shapeOverrides;
    vesselsRef.current = restoredVessels;

    setValidationError(null);
    setVolumeMl(restored.volumeMl);
    setCarouselOrder(restored.carouselOrder);
    setAutoSwap(restored.autoSwap);
    setCapacityOverrides(restoredOverrides.capacityOverrides);
    setShapeOverrides(restoredOverrides.shapeOverrides);
    setVessels(restoredVessels);
    setManualInputText(
      restored.volumeMl > 0
        ? formatVolumeNumber(restored.volumeMl, unitRef.current)
        : "",
    );

    clearFeedbackTimer();
    setRestoreFeedbackVisible(true);
    feedbackTimeoutRef.current = setTimeout(() => {
      setRestoreFeedbackVisible(false);
      feedbackTimeoutRef.current = null;
    }, restoreFeedbackDurationMs);
  }, [clearCooldownTimers, clearFeedbackTimer, restoreFeedbackDurationMs]);

  const markLogSucceeded = useCallback(
    (vesselId?: WaterVesselId, committedMl?: number) => {
      const targetVessel = vesselId ?? carouselOrderRef.current.heroId;
      const finalMl = committedMl ?? volumeMlRef.current;
      recordSessionLoggedVessel(targetVessel);
      const updatedPrefs = recordValidCommittedVesselLog(targetVessel, finalMl);
      prefsRef.current = updatedPrefs;
    },
    [],
  );

  const getVesselShape = useCallback(
    (vesselId: WaterVesselId): VesselShapeConfig => {
      const custom = customVessels.find((v) => v.id === vesselId);
      if (custom) return custom.shape;
      const preset = getVesselById(DEFAULT_WATER_VESSELS, vesselId);
      return getDefaultVesselShape(preset.silhouette);
    },
    [customVessels],
  );

  const orderedLayout = useMemo(
    () => resolveOrderedVesselLayout(vessels, carouselOrder, isRTL),
    [carouselOrder, isRTL, vessels],
  );

  const heroVessel = orderedLayout.hero;
  const heroShape = getVesselShape(heroVessel.id);
  const isOverflowActive = isExtremeOverflow(volumeMl);
  const fillRatio = getVesselFillRatio(volumeMl, heroVessel.capacityMl);
  const boundaryState = useMemo(
    () => getHysteresisBoundaryState(volumeMl, heroVessel, vessels),
    [heroVessel, vessels, volumeMl],
  );
  const canSave = volumeMl > 0 && validationError === null && !cooldownActive;

  return {
    vessels,
    customVessels,
    orderedLayout,
    heroVessel,
    heroShape,
    shapeOverrides,
    capacityOverrides,
    pinnedVesselId,
    heroSelectionSource: initialSetup.heroSelectionSource,
    carouselOrder,
    unit,
    volumeMl,
    fillRatio,
    manualInputText,
    validationError,
    autoSwap,
    boundaryState,
    isOverflowActive,
    cooldownActive,
    cooldownRemainingMs,
    canSave,
    restoreFeedbackVisible,
    usedSessionHero: initialSetup.heroSelectionSource === "session",
    lastValidSnapshot,
    getVesselShape,
    setUnit,
    selectSideVessel,
    selectBaseTemplate,
    createCustomVessel,
    updateCustomVessel,
    deleteCustomVessel,
    updateVesselCapacity,
    resetVesselCapacity,
    updateVesselShape,
    resetVesselShape,
    togglePinPreferredVessel,
    handleManualInputChange,
    handleDragVolumeMl,
    fillHeroCup,
    revertAutoSwap,
    undoOrCancelRestore,
    dismissRestoreFeedback,
    markLogSucceeded,
  };
};
