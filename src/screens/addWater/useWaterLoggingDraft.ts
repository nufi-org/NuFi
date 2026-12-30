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
  resolveDragCupContinuityMl,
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
import type { WaterCupSwitchDirection } from "./waterCupGestureMachine";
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
  handleDragVolumeMl: (nextMl: number) => void;
  commitDragCupSwitch: (
    targetVesselId: WaterVesselId,
    direction: WaterCupSwitchDirection,
  ) => { capacityMl: number; volumeMl: number } | null;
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

const buildInitialDraftSetup = () => {
  const prefs = loadWaterVesselPreferences();
  const startVessels = buildVesselsList(prefs.customVessels);
  const resolution = resolveStartingHeroVessel({
    vessels: startVessels,
    preferences: prefs,
    sessionVesselId: getSessionLastLoggedVessel(),
  });
  const startOrder = buildInitialCarouselOrder(startVessels, resolution.vesselId);
  return {
    prefs,
    startVessels,
    startHeroId: resolution.vesselId,
    heroSelectionSource: resolution.source,
    startOrder,
  };
};

type InitialDraftSetup = ReturnType<typeof buildInitialDraftSetup>;
type CustomVesselPatch = Parameters<
  UseWaterLoggingDraftResult["updateCustomVessel"]
>[1];

type TimeoutHandle = ReturnType<typeof setTimeout>;

interface CurrentRef<T> {
  current: T;
}

const clearTimerRef = (ref: CurrentRef<TimeoutHandle | null>) => {
  if (ref.current === null) return;
  clearTimeout(ref.current);
  ref.current = null;
};

const buildCreatedCustomVessel = (
  input: CreateCustomVesselInput,
): CustomWaterVessel => {
  const basePreset = getVesselById(DEFAULT_WATER_VESSELS, input.baseTemplateId);
  return {
    id: createCustomVesselId(),
    baseTemplateId: input.baseTemplateId,
    name: input.name?.trim().slice(0, 28) || undefined,
    capacityMl: clampCustomVesselCapacity(
      input.capacityMl,
      basePreset.defaultCapacityMl,
    ),
    shape: clampVesselShape(input.shape, input.baseTemplateId),
  };
};

const resolvePatchedName = ({
  name,
  existingName,
}: {
  name: string | undefined;
  existingName: string | undefined;
}): string | undefined => {
  if (name === undefined) return existingName;
  return name.trim().slice(0, 28) || undefined;
};

const resolvePatchedCapacity = ({
  capacityMl,
  existingCapacityMl,
  basePreset,
}: {
  capacityMl: number | undefined;
  existingCapacityMl: number;
  basePreset: WaterVesselPreset;
}): number => {
  if (capacityMl === undefined) return existingCapacityMl;
  return clampCustomVesselCapacity(capacityMl, basePreset.defaultCapacityMl);
};

const buildUpdatedCustomVessel = ({
  existing,
  patch,
}: {
  existing: CustomWaterVessel;
  patch: CustomVesselPatch;
}): CustomWaterVessel => {
  const nextBaseId = patch.baseTemplateId ?? existing.baseTemplateId;
  const basePreset = getVesselById(DEFAULT_WATER_VESSELS, nextBaseId);
  const shape =
    patch.shape === undefined
      ? existing.shape
      : clampVesselShape(patch.shape, nextBaseId);
  return {
    ...existing,
    baseTemplateId: nextBaseId,
    name: resolvePatchedName({ name: patch.name, existingName: existing.name }),
    capacityMl: resolvePatchedCapacity({
      capacityMl: patch.capacityMl,
      existingCapacityMl: existing.capacityMl,
      basePreset,
    }),
    shape,
  };
};

const resolveCanSave = ({
  volumeMl,
  validationError,
  cooldownActive,
}: {
  volumeMl: number;
  validationError: WaterValidationError;
  cooldownActive: boolean;
}): boolean => {
  if (volumeMl <= 0) return false;
  if (validationError !== null) return false;
  return !cooldownActive;
};

const useWaterDraftState = ({
  initialSetup,
  initialUnit,
}: {
  initialSetup: InitialDraftSetup;
  initialUnit: WaterDisplayUnit;
}) => {
  const [capacityOverrides, setCapacityOverrides] = useState<Partial<Record<WaterVesselId, number>>>(initialSetup.prefs.capacityOverrides);
  const [shapeOverrides, setShapeOverrides] = useState<Partial<Record<WaterVesselId, VesselShapeConfig>>>(initialSetup.prefs.shapeOverrides);
  const [customVessels, setCustomVessels] = useState<CustomWaterVessel[]>(initialSetup.prefs.customVessels);
  const [pinnedVesselId, setPinnedVesselId] = useState<WaterVesselId | null>(initialSetup.prefs.pinnedVesselId);
  const [vessels, setVessels] = useState<WaterVesselPreset[]>(initialSetup.startVessels);
  const [unit, setUnitState] = useState<WaterDisplayUnit>(initialUnit);
  const [volumeMl, setVolumeMl] = useState<number>(0);
  const [manualInputText, setManualInputText] = useState<string>("");
  const [validationError, setValidationError] = useState<WaterValidationError>(null);
  const [carouselOrder, setCarouselOrder] = useState<VesselCarouselOrder>(initialSetup.startOrder);
  const [autoSwap, setAutoSwap] = useState<AutoSwapInfo | null>(null);
  const [lastValidSnapshot, setLastValidSnapshot] = useState<WaterDraftSnapshot>(() => ({
    volumeMl: 0,
    heroVesselId: initialSetup.startHeroId,
    carouselOrder: initialSetup.startOrder,
    autoSwap: null,
  }));
  const values = {
    capacityOverrides,
    shapeOverrides,
    customVessels,
    pinnedVesselId,
    vessels,
    unit,
    volumeMl,
    manualInputText,
    validationError,
    carouselOrder,
    autoSwap,
    lastValidSnapshot,
  };
  const setters = {
    setCapacityOverrides,
    setShapeOverrides,
    setCustomVessels,
    setPinnedVesselId,
    setVessels,
    setUnitState,
    setVolumeMl,
    setManualInputText,
    setValidationError,
    setCarouselOrder,
    setAutoSwap,
    setLastValidSnapshot,
  };
  return { values, setters };
};

type WaterDraftValues = ReturnType<typeof useWaterDraftState>["values"];
type WaterDraftSetters = ReturnType<typeof useWaterDraftState>["setters"];

const useWaterDraftRefs = ({
  values,
  initialPrefs,
}: {
  values: WaterDraftValues;
  initialPrefs: WaterVesselPreferences;
}) => {
  const volumeMlRef = useRef<number>(values.volumeMl);
  const carouselOrderRef = useRef<VesselCarouselOrder>(values.carouselOrder);
  const autoSwapRef = useRef<AutoSwapInfo | null>(values.autoSwap);
  const vesselsRef = useRef<WaterVesselPreset[]>(values.vessels);
  const unitRef = useRef<WaterDisplayUnit>(values.unit);
  const lastValidSnapshotRef = useRef<WaterDraftSnapshot>(values.lastValidSnapshot);
  const prefsRef = useRef<WaterVesselPreferences>(initialPrefs);
  const capacityOverridesRef = useRef(values.capacityOverrides);
  const shapeOverridesRef = useRef(values.shapeOverrides);
  const customVesselsRef = useRef<CustomWaterVessel[]>(values.customVessels);
  const lastValidOverridesRef = useRef<DraftOverridesSnapshot>({
    capacityOverrides: { ...initialPrefs.capacityOverrides },
    shapeOverrides: cloneOverridesSnapshot({
      capacityOverrides: {},
      shapeOverrides: initialPrefs.shapeOverrides,
    }).shapeOverrides,
  });
  const {
    volumeMl,
    carouselOrder,
    autoSwap,
    vessels,
    unit,
    lastValidSnapshot,
    capacityOverrides,
    shapeOverrides,
    customVessels,
  } = values;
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
  }, [autoSwap, capacityOverrides, carouselOrder, customVessels, lastValidSnapshot, shapeOverrides, unit, vessels, volumeMl]);
  return {
    volumeMlRef,
    carouselOrderRef,
    autoSwapRef,
    vesselsRef,
    unitRef,
    lastValidSnapshotRef,
    prefsRef,
    capacityOverridesRef,
    shapeOverridesRef,
    customVesselsRef,
    lastValidOverridesRef,
  };
};

type WaterDraftRefs = ReturnType<typeof useWaterDraftRefs>;

const areArraysEqual = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length &&
  left.every((value, index) => value === right[index]);

const isSameCarouselOrder = (
  left: VesselCarouselOrder,
  right: VesselCarouselOrder,
): boolean =>
  left.heroId === right.heroId &&
  areArraysEqual(left.startIds, right.startIds) &&
  areArraysEqual(left.endIds, right.endIds);

const isSameAutoSwap = (
  left: AutoSwapInfo | null,
  right: AutoSwapInfo | null,
): boolean => {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.toVesselId === right.toVesselId &&
    left.fromVesselId === right.fromVesselId &&
    left.reason === right.reason &&
    isSameCarouselOrder(left.previousOrder, right.previousOrder)
  );
};

const isSameDraftSnapshot = (
  left: WaterDraftSnapshot,
  right: WaterDraftSnapshot,
): boolean =>
  left.volumeMl === right.volumeMl &&
  left.heroVesselId === right.heroVesselId &&
  isSameCarouselOrder(left.carouselOrder, right.carouselOrder) &&
  isSameAutoSwap(left.autoSwap, right.autoSwap);

const refreshLastValidOverrides = (
  refs: Pick<
    WaterDraftRefs,
    "lastValidOverridesRef" | "capacityOverridesRef" | "shapeOverridesRef"
  >,
) => {
  const previous = refs.lastValidOverridesRef.current;
  if (
    previous.capacityOverrides === refs.capacityOverridesRef.current &&
    previous.shapeOverrides === refs.shapeOverridesRef.current
  ) {
    return;
  }
  refs.lastValidOverridesRef.current = cloneOverridesSnapshot({
    capacityOverrides: refs.capacityOverridesRef.current,
    shapeOverrides: refs.shapeOverridesRef.current,
  });
};

const useWaterDraftPersistence = ({
  refs,
  setLastValidSnapshot,
}: {
  refs: WaterDraftRefs;
  setLastValidSnapshot: WaterDraftSetters["setLastValidSnapshot"];
}) => {
  const { prefsRef, lastValidSnapshotRef } = refs;
  const persistPrefsPatch = useCallback((patch: Partial<WaterVesselPreferences>) => {
    const next: WaterVesselPreferences = { ...prefsRef.current, ...patch };
    prefsRef.current = next;
    saveWaterVesselPreferences(next);
  }, [prefsRef]);
  const saveSnapshotIfValid = useCallback((candidate: WaterDraftSnapshot) => {
    if (!shouldUpdateLastValidSnapshot(candidate.volumeMl)) return;
    if (isSameDraftSnapshot(lastValidSnapshotRef.current, candidate)) return;
    const cloned = cloneSnapshot(candidate);
    lastValidSnapshotRef.current = cloned;
    refreshLastValidOverrides(refs);
    setLastValidSnapshot(cloned);
  }, [lastValidSnapshotRef, refs, setLastValidSnapshot]);
  return { persistPrefsPatch, saveSnapshotIfValid };
};

type WaterDraftPersistence = ReturnType<typeof useWaterDraftPersistence>;

const useOverflowCooldown = ({
  cooldownDurationMs,
}: {
  cooldownDurationMs: number;
}) => {
  const [cooldownActive, setCooldownActive] = useState<boolean>(false);
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState<number>(0);
  const tickRef = useRef<TimeoutHandle | null>(null);
  const endAtRef = useRef<number | null>(null);
  const clearCooldownTimers = useCallback(() => {
    clearTimerRef(tickRef);
    endAtRef.current = null;
    setCooldownActive(false);
    setCooldownRemainingMs(0);
  }, []);
  const startOverflowCooldown = useCallback(() => {
    clearCooldownTimers();
    endAtRef.current = Date.now() + cooldownDurationMs;
    setCooldownActive(true);
    setCooldownRemainingMs(cooldownDurationMs);
    const scheduleTick = () => {
      if (endAtRef.current === null) return;
      const remaining = Math.max(0, endAtRef.current - Date.now());
      if (remaining <= 0) {
        clearCooldownTimers();
        return;
      }
      setCooldownRemainingMs(remaining);
      tickRef.current = setTimeout(scheduleTick, Math.min(250, remaining));
    };
    tickRef.current = setTimeout(scheduleTick, Math.min(250, cooldownDurationMs));
  }, [clearCooldownTimers, cooldownDurationMs]);
  useEffect(() => clearCooldownTimers, [clearCooldownTimers]);
  return {
    values: { cooldownActive, cooldownRemainingMs },
    endAtRef,
    clearCooldownTimers,
    startOverflowCooldown,
  };
};

type OverflowCooldownController = ReturnType<typeof useOverflowCooldown>;

const useRestoreFeedback = ({
  restoreFeedbackDurationMs,
}: {
  restoreFeedbackDurationMs: number;
}) => {
  const [restoreFeedbackVisible, setRestoreFeedbackVisible] = useState<boolean>(false);
  const timeoutRef = useRef<TimeoutHandle | null>(null);
  const clearFeedbackTimer = useCallback(() => {
    clearTimerRef(timeoutRef);
  }, []);
  const showRestoreFeedback = useCallback(() => {
    clearFeedbackTimer();
    setRestoreFeedbackVisible(true);
    timeoutRef.current = setTimeout(() => {
      setRestoreFeedbackVisible(false);
      timeoutRef.current = null;
    }, restoreFeedbackDurationMs);
  }, [clearFeedbackTimer, restoreFeedbackDurationMs]);
  const dismissRestoreFeedback = useCallback(() => {
    clearFeedbackTimer();
    setRestoreFeedbackVisible(false);
  }, [clearFeedbackTimer]);
  useEffect(() => clearFeedbackTimer, [clearFeedbackTimer]);
  return {
    values: { restoreFeedbackVisible },
    clearFeedbackTimer,
    showRestoreFeedback,
    dismissRestoreFeedback,
  };
};

type RestoreFeedbackController = ReturnType<typeof useRestoreFeedback>;

interface WaterDraftContext {
  refs: WaterDraftRefs;
  setters: WaterDraftSetters;
  persistence: WaterDraftPersistence;
  cooldown: OverflowCooldownController;
  feedback: RestoreFeedbackController;
}

interface AutoSwapUpdate {
  nextOrder: VesselCarouselOrder;
  nextAutoSwap: AutoSwapInfo | null;
  changed: boolean;
}

const computeAutoSwapUpdate = ({
  volumeMl,
  prevOrder,
  autoSwap,
  vessels,
  source,
  isStrongDownDrag = false,
}: {
  volumeMl: number;
  prevOrder: VesselCarouselOrder;
  autoSwap: AutoSwapInfo | null;
  vessels: WaterVesselPreset[];
  source: "manual" | "drag";
  isStrongDownDrag?: boolean;
}): AutoSwapUpdate => {
  const swapResult = resolveAutoSwapForVolume({
    volumeMl,
    currentVesselId: prevOrder.heroId,
    vessels,
    source,
    isStrongDownDrag,
  });
  if (!swapResult.reason) {
    return { nextOrder: prevOrder, nextAutoSwap: autoSwap, changed: false };
  }
  if (swapResult.nextVesselId === prevOrder.heroId) {
    return { nextOrder: prevOrder, nextAutoSwap: autoSwap, changed: false };
  }
  const nextOrder = swapSideVesselWithHero(prevOrder, swapResult.nextVesselId);
  const nextAutoSwap: AutoSwapInfo = {
    fromVesselId: prevOrder.heroId,
    toVesselId: swapResult.nextVesselId,
    reason: swapResult.reason,
    previousOrder: prevOrder,
  };
  return { nextOrder, nextAutoSwap, changed: true };
};

const applyAutoSwapChange = ({
  update,
  carouselOrderRef,
  autoSwapRef,
  setCarouselOrder,
  setAutoSwap,
}: {
  update: AutoSwapUpdate;
  carouselOrderRef: WaterDraftRefs["carouselOrderRef"];
  autoSwapRef: WaterDraftRefs["autoSwapRef"];
  setCarouselOrder: WaterDraftSetters["setCarouselOrder"];
  setAutoSwap: WaterDraftSetters["setAutoSwap"];
}) => {
  if (!update.changed) return;
  carouselOrderRef.current = update.nextOrder;
  autoSwapRef.current = update.nextAutoSwap;
  setCarouselOrder(update.nextOrder);
  setAutoSwap(update.nextAutoSwap);
};

const useWaterUnitAction = (ctx: WaterDraftContext) => {
  const { unitRef, volumeMlRef } = ctx.refs;
  const { setUnitState, setManualInputText } = ctx.setters;
  const setUnit = useCallback((nextUnit: WaterDisplayUnit) => {
    if (nextUnit === unitRef.current) return;
    unitRef.current = nextUnit;
    setUnitState(nextUnit);
    const currentMl = volumeMlRef.current;
    if (currentMl <= 0) return;
    setManualInputText(formatVolumeNumber(currentMl, nextUnit));
  }, [setManualInputText, setUnitState, unitRef, volumeMlRef]);
  return { setUnit };
};

const useVesselSelectionActions = (ctx: WaterDraftContext) => {
  const { carouselOrderRef, autoSwapRef, volumeMlRef } = ctx.refs;
  const { setCarouselOrder, setAutoSwap } = ctx.setters;
  const { saveSnapshotIfValid } = ctx.persistence;
  const selectSideVessel = useCallback((vesselId: WaterVesselId) => {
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
  }, [autoSwapRef, carouselOrderRef, saveSnapshotIfValid, setAutoSwap, setCarouselOrder, volumeMlRef]);
  const selectBaseTemplate = useCallback((templateId: WaterVesselId) => {
    selectSideVessel(templateId);
  }, [selectSideVessel]);
  return { selectSideVessel, selectBaseTemplate };
};

const useCreateCustomVesselAction = (ctx: WaterDraftContext) => {
  const { customVesselsRef, vesselsRef, carouselOrderRef, autoSwapRef, volumeMlRef } = ctx.refs;
  const { setCustomVessels, setVessels, setCarouselOrder, setAutoSwap } = ctx.setters;
  const { persistPrefsPatch, saveSnapshotIfValid } = ctx.persistence;
  const createCustomVessel = useCallback((input: CreateCustomVesselInput): CustomWaterVessel => {
    const nextCustom = buildCreatedCustomVessel(input);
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
    const targetHeroId = input.selectAsHero !== false ? nextCustom.id : prevHeroId;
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
  }, [autoSwapRef, carouselOrderRef, customVesselsRef, persistPrefsPatch, saveSnapshotIfValid, setAutoSwap, setCarouselOrder, setCustomVessels, setVessels, vesselsRef, volumeMlRef]);
  return { createCustomVessel };
};

const useUpdateCustomVesselAction = (ctx: WaterDraftContext) => {
  const { customVesselsRef, vesselsRef } = ctx.refs;
  const { setCustomVessels, setVessels } = ctx.setters;
  const { persistPrefsPatch } = ctx.persistence;
  const updateCustomVessel = useCallback((vesselId: WaterVesselId, patch: CustomVesselPatch) => {
    const idx = customVesselsRef.current.findIndex((v) => v.id === vesselId);
    if (idx === -1) return;
    const updated = buildUpdatedCustomVessel({
      existing: customVesselsRef.current[idx],
      patch,
    });
    const nextCustomList = [...customVesselsRef.current];
    nextCustomList[idx] = updated;
    const nextVessels = buildVesselsList(nextCustomList);
    customVesselsRef.current = nextCustomList;
    vesselsRef.current = nextVessels;
    setCustomVessels(nextCustomList);
    setVessels(nextVessels);
    if (patch.persist === false) return;
    persistPrefsPatch({ customVessels: nextCustomList });
  }, [customVesselsRef, persistPrefsPatch, setCustomVessels, setVessels, vesselsRef]);
  return { updateCustomVessel };
};

const useDeleteCustomVesselAction = (ctx: WaterDraftContext) => {
  const { customVesselsRef, vesselsRef, prefsRef, carouselOrderRef, autoSwapRef, lastValidSnapshotRef } = ctx.refs;
  const { setCustomVessels, setVessels, setPinnedVesselId, setCarouselOrder, setAutoSwap, setLastValidSnapshot } = ctx.setters;
  const { persistPrefsPatch } = ctx.persistence;
  const deleteCustomVessel = useCallback((vesselId: WaterVesselId) => {
    const nextCustomList = customVesselsRef.current.filter((v) => v.id !== vesselId);
    if (nextCustomList.length === customVesselsRef.current.length) return;
    const nextVessels = buildVesselsList(nextCustomList);
    customVesselsRef.current = nextCustomList;
    vesselsRef.current = nextVessels;
    setCustomVessels(nextCustomList);
    setVessels(nextVessels);
    const nextPinned = prefsRef.current.pinnedVesselId === vesselId ? null : prefsRef.current.pinnedVesselId;
    if (nextPinned !== prefsRef.current.pinnedVesselId) {
      setPinnedVesselId(nextPinned);
    }
    persistPrefsPatch({ customVessels: nextCustomList, pinnedVesselId: nextPinned });
    const currentHeroId = carouselOrderRef.current.heroId;
    const nextHeroId = currentHeroId === vesselId ? "standard_glass" : currentHeroId;
    const nextOrder = buildInitialCarouselOrder(nextVessels, nextHeroId);
    carouselOrderRef.current = nextOrder;
    autoSwapRef.current = null;
    setCarouselOrder(nextOrder);
    setAutoSwap(null);
    if (lastValidSnapshotRef.current.heroVesselId !== vesselId) return;
    const nextSnap: WaterDraftSnapshot = {
      ...lastValidSnapshotRef.current,
      heroVesselId: nextHeroId,
      carouselOrder: nextOrder,
      autoSwap: null,
    };
    lastValidSnapshotRef.current = nextSnap;
    setLastValidSnapshot(nextSnap);
  }, [autoSwapRef, carouselOrderRef, customVesselsRef, lastValidSnapshotRef, persistPrefsPatch, prefsRef, setAutoSwap, setCarouselOrder, setCustomVessels, setLastValidSnapshot, setPinnedVesselId, setVessels, vesselsRef]);
  return { deleteCustomVessel };
};

const useVesselCapacityActions = (ctx: WaterDraftContext) => {
  const { customVesselsRef } = ctx.refs;
  const { updateCustomVessel } = useUpdateCustomVesselAction(ctx);
  const updateVesselCapacity = useCallback((vesselId: WaterVesselId, nextCapacityMl: number, options?: { persist?: boolean }) => {
    if (customVesselsRef.current.some((v) => v.id === vesselId)) {
      updateCustomVessel(vesselId, {
        capacityMl: nextCapacityMl,
        persist: options?.persist,
      });
    }
  }, [customVesselsRef, updateCustomVessel]);
  const resetVesselCapacity = useCallback((vesselId: WaterVesselId) => {
    const custom = customVesselsRef.current.find((v) => v.id === vesselId);
    if (!custom) return;
    const basePreset = getVesselById(DEFAULT_WATER_VESSELS, custom.baseTemplateId);
    updateCustomVessel(vesselId, { capacityMl: basePreset.defaultCapacityMl });
  }, [customVesselsRef, updateCustomVessel]);
  return { updateVesselCapacity, resetVesselCapacity };
};

const useVesselShapeActions = (ctx: WaterDraftContext) => {
  const { customVesselsRef } = ctx.refs;
  const { updateCustomVessel } = useUpdateCustomVesselAction(ctx);
  const updateVesselShape = useCallback((vesselId: WaterVesselId, patch: Partial<VesselShapeConfig>, options?: { persist?: boolean }) => {
    const custom = customVesselsRef.current.find((v) => v.id === vesselId);
    if (!custom) return;
    const nextShape = clampVesselShape({ ...custom.shape, ...patch }, custom.baseTemplateId);
    updateCustomVessel(vesselId, {
      shape: nextShape,
      persist: options?.persist,
    });
  }, [customVesselsRef, updateCustomVessel]);
  const resetVesselShape = useCallback((vesselId: WaterVesselId) => {
    const custom = customVesselsRef.current.find((v) => v.id === vesselId);
    if (!custom) return;
    updateCustomVessel(vesselId, {
      shape: getDefaultVesselShape(custom.baseTemplateId),
    });
  }, [customVesselsRef, updateCustomVessel]);
  return { updateVesselShape, resetVesselShape };
};

const useVesselPinAction = (ctx: WaterDraftContext) => {
  const { prefsRef } = ctx.refs;
  const { setPinnedVesselId } = ctx.setters;
  const { persistPrefsPatch } = ctx.persistence;
  const togglePinPreferredVessel = useCallback((vesselId: WaterVesselId) => {
    const nextPinned = prefsRef.current.pinnedVesselId === vesselId ? null : vesselId;
    setPinnedVesselId(nextPinned);
    persistPrefsPatch({ pinnedVesselId: nextPinned });
  }, [persistPrefsPatch, prefsRef, setPinnedVesselId]);
  return { togglePinPreferredVessel };
};

type ManualParseFailureError = Extract<
  ReturnType<typeof parseManualWaterInput>,
  { ok: false }
>["error"];

const applyManualParseFailure = ({
  error,
  setValidationError,
  clearCooldownTimers,
}: {
  error: ManualParseFailureError;
  setValidationError: WaterDraftSetters["setValidationError"];
  clearCooldownTimers: () => void;
}) => {
  if (error === "empty") {
    setValidationError("nonPositive");
    clearCooldownTimers();
    return;
  }
  setValidationError(error);
};

const startOverflowCooldownIfIdle = ({
  endAtRef,
  startOverflowCooldown,
}: {
  endAtRef: CurrentRef<number | null>;
  startOverflowCooldown: () => void;
}) => {
  if (endAtRef.current !== null) return;
  startOverflowCooldown();
};

const useManualWaterInputAction = (ctx: WaterDraftContext) => {
  const { unitRef, volumeMlRef, carouselOrderRef, autoSwapRef, vesselsRef } = ctx.refs;
  const { setManualInputText, setValidationError, setVolumeMl, setCarouselOrder, setAutoSwap } = ctx.setters;
  const { saveSnapshotIfValid } = ctx.persistence;
  const { endAtRef, clearCooldownTimers, startOverflowCooldown } = ctx.cooldown;
  const handleManualInputChange = useCallback((text: string) => {
    setManualInputText(text);
    const parsed = parseManualWaterInput(text, unitRef.current);
    if (!parsed.ok) {
      applyManualParseFailure({
        error: parsed.error,
        setValidationError,
        clearCooldownTimers,
      });
      return;
    }
    setValidationError(null);
    const nextMl = parsed.ml;
    volumeMlRef.current = nextMl;
    setVolumeMl(nextMl);
    if (isExtremeOverflow(nextMl)) {
      startOverflowCooldownIfIdle({ endAtRef, startOverflowCooldown });
      return;
    }
    if (endAtRef.current !== null) clearCooldownTimers();
    const update = computeAutoSwapUpdate({
      volumeMl: nextMl,
      prevOrder: carouselOrderRef.current,
      autoSwap: autoSwapRef.current,
      vessels: vesselsRef.current,
      source: "manual",
    });
    applyAutoSwapChange({ update, carouselOrderRef, autoSwapRef, setCarouselOrder, setAutoSwap });
    saveSnapshotIfValid({
      volumeMl: nextMl,
      heroVesselId: update.nextOrder.heroId,
      carouselOrder: update.nextOrder,
      autoSwap: update.nextAutoSwap,
    });
  }, [autoSwapRef, carouselOrderRef, clearCooldownTimers, endAtRef, saveSnapshotIfValid, setAutoSwap, setCarouselOrder, setManualInputText, setValidationError, setVolumeMl, startOverflowCooldown, unitRef, vesselsRef, volumeMlRef]);
  return { handleManualInputChange };
};

const useDragCupSwitchAction = (ctx: WaterDraftContext) => {
  const { unitRef, volumeMlRef, carouselOrderRef, autoSwapRef, vesselsRef } = ctx.refs;
  const { setManualInputText, setValidationError, setVolumeMl, setCarouselOrder, setAutoSwap } = ctx.setters;
  const { saveSnapshotIfValid } = ctx.persistence;
  const { endAtRef, clearCooldownTimers } = ctx.cooldown;
  const commitDragCupSwitch = useCallback((
    targetVesselId: WaterVesselId,
    direction: WaterCupSwitchDirection,
  ) => {
    const targetVessel = vesselsRef.current.find((vessel) => vessel.id === targetVesselId);
    if (!targetVessel) return null;
    const prevOrder = carouselOrderRef.current;
    if (prevOrder.heroId === targetVessel.id) return null;
    if (endAtRef.current !== null) clearCooldownTimers();
    const nextOrder = swapSideVesselWithHero(prevOrder, targetVessel.id);
    const nextVolume = resolveDragCupContinuityMl({
      currentMl: volumeMlRef.current,
      nextCapacityMl: targetVessel.capacityMl,
    });
    const nextAutoSwap: AutoSwapInfo = {
      fromVesselId: prevOrder.heroId,
      toVesselId: targetVessel.id,
      reason: direction === "up" ? "drag_up" : "drag_down",
      previousOrder: prevOrder,
    };
    carouselOrderRef.current = nextOrder;
    autoSwapRef.current = nextAutoSwap;
    volumeMlRef.current = nextVolume;
    setValidationError(null);
    setVolumeMl(nextVolume);
    setManualInputText(nextVolume > 0 ? formatVolumeNumber(nextVolume, unitRef.current) : "");
    setCarouselOrder(nextOrder);
    setAutoSwap(nextAutoSwap);
    saveSnapshotIfValid({
      volumeMl: nextVolume,
      heroVesselId: nextOrder.heroId,
      carouselOrder: nextOrder,
      autoSwap: nextAutoSwap,
    });
    return { capacityMl: targetVessel.capacityMl, volumeMl: nextVolume };
  }, [autoSwapRef, carouselOrderRef, clearCooldownTimers, endAtRef, saveSnapshotIfValid, setAutoSwap, setCarouselOrder, setManualInputText, setValidationError, setVolumeMl, unitRef, vesselsRef, volumeMlRef]);
  return { commitDragCupSwitch };
};

const useDragVolumeAction = (ctx: WaterDraftContext) => {
  const { unitRef, volumeMlRef, carouselOrderRef, autoSwapRef, vesselsRef } = ctx.refs;
  const { setManualInputText, setValidationError, setVolumeMl } = ctx.setters;
  const { saveSnapshotIfValid } = ctx.persistence;
  const { endAtRef, clearCooldownTimers } = ctx.cooldown;
  const handleDragVolumeMl = useCallback((nextMl: number) => {
    if (!Number.isFinite(nextMl)) return;
    const maxPreset = getMaxPresetCapacityMl(vesselsRef.current);
    const clampedMl = Math.min(maxPreset, Math.max(0, Math.round(nextMl)));
    if (clampedMl === volumeMlRef.current) {
      if (endAtRef.current !== null) clearCooldownTimers();
      setValidationError(null);
      return;
    }
    if (endAtRef.current !== null) clearCooldownTimers();
    setValidationError(null);
    volumeMlRef.current = clampedMl;
    setVolumeMl(clampedMl);
    setManualInputText(clampedMl > 0 ? formatVolumeNumber(clampedMl, unitRef.current) : "");
    saveSnapshotIfValid({
      volumeMl: clampedMl,
      heroVesselId: carouselOrderRef.current.heroId,
      carouselOrder: carouselOrderRef.current,
      autoSwap: autoSwapRef.current,
    });
  }, [autoSwapRef, carouselOrderRef, clearCooldownTimers, endAtRef, saveSnapshotIfValid, setManualInputText, setValidationError, setVolumeMl, unitRef, vesselsRef, volumeMlRef]);
  return { handleDragVolumeMl };
};

const useFillHeroCupAction = (ctx: WaterDraftContext) => {
  const { unitRef, volumeMlRef, carouselOrderRef, autoSwapRef, vesselsRef } = ctx.refs;
  const { setManualInputText, setValidationError, setVolumeMl } = ctx.setters;
  const { saveSnapshotIfValid } = ctx.persistence;
  const { endAtRef, clearCooldownTimers } = ctx.cooldown;
  const fillHeroCup = useCallback(() => {
    const hero = getVesselById(vesselsRef.current, carouselOrderRef.current.heroId);
    if (endAtRef.current !== null) clearCooldownTimers();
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
  }, [autoSwapRef, carouselOrderRef, clearCooldownTimers, endAtRef, saveSnapshotIfValid, setManualInputText, setValidationError, setVolumeMl, unitRef, vesselsRef, volumeMlRef]);
  return { fillHeroCup };
};

const useRevertAutoSwapAction = (ctx: WaterDraftContext) => {
  const { volumeMlRef, carouselOrderRef, autoSwapRef } = ctx.refs;
  const { setCarouselOrder, setAutoSwap } = ctx.setters;
  const { saveSnapshotIfValid } = ctx.persistence;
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
  }, [autoSwapRef, carouselOrderRef, saveSnapshotIfValid, setAutoSwap, setCarouselOrder, volumeMlRef]);
  return { revertAutoSwap };
};

const useUndoRestoreAction = (ctx: WaterDraftContext) => {
  const {
    unitRef,
    volumeMlRef,
    carouselOrderRef,
    autoSwapRef,
    capacityOverridesRef,
    shapeOverridesRef,
    vesselsRef,
    lastValidSnapshotRef,
    lastValidOverridesRef,
    customVesselsRef,
  } = ctx.refs;
  const {
    setValidationError,
    setVolumeMl,
    setCarouselOrder,
    setAutoSwap,
    setCapacityOverrides,
    setShapeOverrides,
    setVessels,
    setManualInputText,
  } = ctx.setters;
  const { clearCooldownTimers } = ctx.cooldown;
  const { showRestoreFeedback } = ctx.feedback;
  const undoOrCancelRestore = useCallback(() => {
    clearCooldownTimers();
    const restored = cloneSnapshot(lastValidSnapshotRef.current);
    const restoredOverrides = cloneOverridesSnapshot(lastValidOverridesRef.current);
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
    showRestoreFeedback();
  }, [autoSwapRef, capacityOverridesRef, carouselOrderRef, clearCooldownTimers, customVesselsRef, lastValidOverridesRef, lastValidSnapshotRef, setAutoSwap, setCapacityOverrides, setCarouselOrder, setManualInputText, setShapeOverrides, setValidationError, setVessels, setVolumeMl, shapeOverridesRef, showRestoreFeedback, unitRef, vesselsRef, volumeMlRef]);
  return { undoOrCancelRestore };
};

const useWaterLogActions = (ctx: WaterDraftContext) => {
  const { volumeMlRef, carouselOrderRef, prefsRef } = ctx.refs;
  const markLogSucceeded = useCallback((vesselId?: WaterVesselId, committedMl?: number) => {
    const targetVessel = vesselId ?? carouselOrderRef.current.heroId;
    const finalMl = committedMl ?? volumeMlRef.current;
    recordSessionLoggedVessel(targetVessel);
    prefsRef.current = recordValidCommittedVesselLog(targetVessel, finalMl);
  }, [carouselOrderRef, prefsRef, volumeMlRef]);
  return { markLogSucceeded };
};

const useWaterDraftActions = (ctx: WaterDraftContext) => {
  const unitActions = useWaterUnitAction(ctx);
  const selectionActions = useVesselSelectionActions(ctx);
  const createActions = useCreateCustomVesselAction(ctx);
  const updateActions = useUpdateCustomVesselAction(ctx);
  const deleteActions = useDeleteCustomVesselAction(ctx);
  const capacityActions = useVesselCapacityActions(ctx);
  const shapeActions = useVesselShapeActions(ctx);
  const pinActions = useVesselPinAction(ctx);
  const manualInputActions = useManualWaterInputAction(ctx);
  const dragCupSwitchActions = useDragCupSwitchAction(ctx);
  const dragActions = useDragVolumeAction(ctx);
  const fillActions = useFillHeroCupAction(ctx);
  const revertActions = useRevertAutoSwapAction(ctx);
  const undoActions = useUndoRestoreAction(ctx);
  const logActions = useWaterLogActions(ctx);
  return {
    ...unitActions,
    ...selectionActions,
    ...createActions,
    ...updateActions,
    ...deleteActions,
    ...capacityActions,
    ...shapeActions,
    ...pinActions,
    ...manualInputActions,
    ...dragCupSwitchActions,
    ...dragActions,
    ...fillActions,
    ...revertActions,
    ...undoActions,
    ...logActions,
  };
};

const useWaterDraftComputed = ({
  values,
  initialSetup,
  isRTL,
  cooldownActive,
}: {
  values: WaterDraftValues;
  initialSetup: InitialDraftSetup;
  isRTL: boolean;
  cooldownActive: boolean;
}) => {
  const { vessels, customVessels, carouselOrder, volumeMl, validationError } = values;
  const getVesselShape = useCallback((vesselId: WaterVesselId): VesselShapeConfig => {
    const custom = customVessels.find((v) => v.id === vesselId);
    if (custom) return custom.shape;
    const preset = getVesselById(DEFAULT_WATER_VESSELS, vesselId);
    return getDefaultVesselShape(preset.silhouette);
  }, [customVessels]);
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
  const canSave = resolveCanSave({ volumeMl, validationError, cooldownActive });
  return {
    orderedLayout,
    heroVessel,
    heroShape,
    isOverflowActive,
    fillRatio,
    boundaryState,
    canSave,
    getVesselShape,
    heroSelectionSource: initialSetup.heroSelectionSource,
    usedSessionHero: initialSetup.heroSelectionSource === "session",
  };
};

export const useWaterLoggingDraft = ({
  isRTL,
  initialUnit = "ml",
  cooldownDurationMs = OVERFLOW_COOLDOWN_MS,
  restoreFeedbackDurationMs = RESTORE_FEEDBACK_MS,
}: UseWaterLoggingDraftOptions): UseWaterLoggingDraftResult => {
  const initialSetup = useMemo(() => buildInitialDraftSetup(), []);
  const state = useWaterDraftState({ initialSetup, initialUnit });
  const refs = useWaterDraftRefs({ values: state.values, initialPrefs: initialSetup.prefs });
  const persistence = useWaterDraftPersistence({ refs, setLastValidSnapshot: state.setters.setLastValidSnapshot });
  const cooldown = useOverflowCooldown({ cooldownDurationMs });
  const feedback = useRestoreFeedback({ restoreFeedbackDurationMs });
  const ctx: WaterDraftContext = { refs, setters: state.setters, persistence, cooldown, feedback };
  const actions = useWaterDraftActions(ctx);
  const computed = useWaterDraftComputed({
    values: state.values,
    initialSetup,
    isRTL,
    cooldownActive: cooldown.values.cooldownActive,
  });
  return {
    ...state.values,
    ...cooldown.values,
    ...feedback.values,
    ...computed,
    ...actions,
    dismissRestoreFeedback: feedback.dismissRestoreFeedback,
  };
};
