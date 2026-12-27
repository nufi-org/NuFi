import {
  isRecord,
  isStandaloneWidgetIndexEntry,
  isValidAddonId,
  isValidAddonScreen,
} from "../addonManager.validation";
import {
  ADDON_PLACEMENT_ARCHIVE_KEY,
  INSTALLED_STANDALONE_WIDGETS_KEY,
  MAX_ARCHIVED_ADDON_PLACEMENTS,
  createAddonInstanceId,
  normalizeAddonScreenId,
  type AddStandaloneAddonPlacementOptions,
  type AddStandaloneAddonPlacementResult,
  type AddonScreenPlacement,
  type InstalledStandaloneWidget,
  resolveAddonDefaultScreen,
} from "./contracts";
import {
  getAddonStorageItem,
  setAddonStorageItemIfChanged,
  withAddonStateLock,
} from "./storageAndTranslations";
import {
  auditInstalledAddons,
  auditInstalledAddonsInternal,
  createAddonIndexes,
  readFastInstalledAddons,
  scheduleAddonAudit,
} from "./inspectionAndAudit";

interface ArchivedAddonPlacement {
  s: string;
  o: number;
  i: string;
  z?: "compact" | "half" | "full";
  w?: number;
  h?: number;
}

interface ArchivedAddonPlacementRecord {
  t: number;
  p: ArchivedAddonPlacement[];
}

const isPresetSize = (size: unknown): size is "compact" | "half" | "full" =>
  size === "compact" || size === "half" || size === "full";

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const getPlacementOrder = (
  rawPlacement: Record<string, unknown>,
  current: AddonScreenPlacement[],
): number =>
  isFiniteNumber(rawPlacement.order) ? rawPlacement.order : current.length;

const getPlacementPosition = (
  rawPlacement: Record<string, unknown>,
  order: number,
): { x: number; y: number } => {
  const position = rawPlacement.position;
  if (
    isRecord(position) &&
    typeof position.x === "number" &&
    typeof position.y === "number"
  ) {
    return { x: position.x, y: position.y };
  }
  if (
    typeof rawPlacement.x === "number" &&
    typeof rawPlacement.y === "number"
  ) {
    return { x: rawPlacement.x, y: rawPlacement.y };
  }
  return { x: 0, y: order };
};

interface NormalizeScreenPlacementOptions {
  rawPlacement: unknown;
  storedScreen: string;
  screenId: string;
  addonId: string;
  index: number;
  current: AddonScreenPlacement[];
}

const normalizeScreenPlacement = (
  options: NormalizeScreenPlacementOptions,
): AddonScreenPlacement | undefined => {
  const { rawPlacement, storedScreen, screenId, addonId, index, current } =
    options;
  if (!isRecord(rawPlacement)) return undefined;

  const order = getPlacementOrder(rawPlacement, current);
  const instanceId =
    typeof rawPlacement.instanceId === "string" &&
    rawPlacement.instanceId.length > 0
      ? rawPlacement.instanceId
      : `${addonId}:${screenId}:${storedScreen}:${index}`;
  if (current.some((placement) => placement.instanceId === instanceId)) {
    return undefined;
  }

  return {
    instanceId,
    screenId,
    order,
    position: getPlacementPosition(rawPlacement, order),
    ...(rawPlacement.size !== undefined ? { size: rawPlacement.size } : {}),
    addedAt: typeof rawPlacement.addedAt === "number" ? rawPlacement.addedAt : 0,
  };
};

export const normalizeScreenPlacements = (
  placements: unknown,
  addonId: string,
): Record<string, AddonScreenPlacement[]> => {
  if (!isRecord(placements)) return {};

  const normalized: Record<string, AddonScreenPlacement[]> = {};
  for (const [storedScreen, rawPlacements] of Object.entries(placements)) {
    if (!isValidAddonScreen(storedScreen)) continue;
    const screenId = normalizeAddonScreenId(storedScreen);
    const entries = Array.isArray(rawPlacements)
      ? rawPlacements
      : [rawPlacements];
    const current = normalized[screenId] ?? [];

    entries.forEach((rawPlacement, index) => {
      const placement = normalizeScreenPlacement({
        rawPlacement,
        storedScreen,
        screenId,
        addonId,
        index,
        current,
      });
      if (placement) current.push(placement);
    });

    if (current.length > 0) normalized[screenId] = current;
  }
  return normalized;
};

export const getAddonScreenPlacements = (
  widget: Pick<InstalledStandaloneWidget, "id" | "screenPlacements">,
  screenId: string,
): AddonScreenPlacement[] => {
  const normalizedScreen = normalizeAddonScreenId(screenId);
  return normalizeScreenPlacements(widget.screenPlacements, widget.id)[
    normalizedScreen
  ] ?? [];
};

const getPlacement = (
  widget: InstalledStandaloneWidget,
  screenId: string,
): AddonScreenPlacement[] => getAddonScreenPlacements(widget, screenId);

const getPlacementDuplicateInfo = (
  placements: AddonScreenPlacement[],
): { isDuplicate: boolean; warningKey?: string } => {
  const isDuplicate = placements.length > 0;
  return {
    isDuplicate,
    ...(isDuplicate ? { warningKey: "customization.duplicateAddonWarning" } : {}),
  };
};

export const getPreservedPlacement = (
  previous: InstalledStandaloneWidget | undefined,
  addonId: string,
) => {
  if (!previous) return {};
  return {
    ...(previous.position !== undefined ? { position: previous.position } : {}),
    ...(previous.size !== undefined ? { size: previous.size } : {}),
    ...(previous.screenPlacements !== undefined
      ? {
          screenPlacements: normalizeScreenPlacements(
            previous.screenPlacements,
            addonId,
          ),
        }
      : {}),
  };
};

const encodeArchivedPlacementSize = (
  size: unknown,
): Partial<Pick<ArchivedAddonPlacement, "z" | "w" | "h">> => {
  if (isPresetSize(size)) return { z: size };
  if (!isRecord(size)) return {};
  return {
    ...(isFiniteNumber(size.width) ? { w: size.width } : {}),
    ...(isFiniteNumber(size.height) ? { h: size.height } : {}),
  };
};

const toArchivedPlacement = (
  screenId: string,
  placement: AddonScreenPlacement,
): ArchivedAddonPlacement => ({
  s: screenId,
  o: placement.order,
  i: placement.instanceId,
  ...encodeArchivedPlacementSize(placement.size),
});

const readAddonPlacementArchive = async (): Promise<
  Record<string, ArchivedAddonPlacementRecord>
> => {
  try {
    const stored = await getAddonStorageItem(ADDON_PLACEMENT_ARCHIVE_KEY);
    if (!stored) return {};
    const parsed: unknown = JSON.parse(stored);
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([id, record]) =>
          isValidAddonId(id) &&
          isRecord(record) &&
          typeof record.t === "number" &&
          Array.isArray(record.p),
      ),
    ) as Record<string, ArchivedAddonPlacementRecord>;
  } catch (error) {
    console.warn("Could not read archived addon placements:", error);
    return {};
  }
};

export const archiveAddonPlacements = async (
  addonId: string,
  widget: InstalledStandaloneWidget | undefined,
): Promise<void> => {
  if (!widget) return;
  const placements = normalizeScreenPlacements(widget.screenPlacements, addonId);
  const compactPlacements = Object.entries(placements).flatMap(
    ([screenId, screenItems]) =>
      screenItems.map((placement) => toArchivedPlacement(screenId, placement)),
  );
  if (compactPlacements.length === 0) return;

  const archive = await readAddonPlacementArchive();
  archive[addonId] = { t: Date.now(), p: compactPlacements };
  const limitedArchive = Object.fromEntries(
    Object.entries(archive)
      .sort(([, left], [, right]) => left.t - right.t)
      .slice(-MAX_ARCHIVED_ADDON_PLACEMENTS),
  );
  await setAddonStorageItemIfChanged(ADDON_PLACEMENT_ARCHIVE_KEY, limitedArchive);
};

// Stage 1: validate archived record structure.
const isValidArchivedPlacementEntry = (
  archived: unknown,
): archived is ArchivedAddonPlacement =>
  isRecord(archived) &&
  typeof archived.s === "string" &&
  isValidAddonScreen(archived.s) &&
  isFiniteNumber(archived.o);

// Stage 2: decode archived size and map record to AddonScreenPlacement.
const decodeArchivedPlacementSize = (
  archived: ArchivedAddonPlacement,
): unknown => {
  if (isPresetSize(archived.z)) return archived.z;
  const hasWidth = typeof archived.w === "number";
  const hasHeight = typeof archived.h === "number";
  if (!hasWidth && !hasHeight) return undefined;
  return {
    ...(hasWidth ? { width: archived.w } : {}),
    ...(hasHeight ? { height: archived.h } : {}),
  };
};

const mapArchivedPlacement = (
  addonId: string,
  addedAt: number,
  archived: ArchivedAddonPlacement,
): AddonScreenPlacement => {
  const screenId = normalizeAddonScreenId(archived.s);
  const size = decodeArchivedPlacementSize(archived);
  const instanceId =
    typeof archived.i === "string" && archived.i
      ? archived.i
      : createAddonInstanceId(addonId);
  return {
    instanceId,
    screenId,
    order: archived.o,
    position: { x: 0, y: archived.o },
    ...(size !== undefined ? { size } : {}),
    addedAt,
  };
};

// Stage 3: merge mapped placements by screen while deduplicating instanceIds.
const mergeRestoredPlacements = (
  entries: AddonScreenPlacement[],
): Record<string, AddonScreenPlacement[]> => {
  const placements: Record<string, AddonScreenPlacement[]> = {};
  for (const placement of entries) {
    const existing = (placements[placement.screenId] ??= []);
    if (existing.some((item) => item.instanceId === placement.instanceId)) {
      continue;
    }
    existing.push(placement);
  }
  return placements;
};

export const restoreArchivedAddonPlacements = async (
  addonId: string,
): Promise<Record<string, AddonScreenPlacement[]> | undefined> => {
  const archive = await readAddonPlacementArchive();
  const record = archive[addonId];
  if (!record) return undefined;

  const mapped = record.p
    .filter(isValidArchivedPlacementEntry)
    .map((archived) => mapArchivedPlacement(addonId, record.t, archived));
  return mergeRestoredPlacements(mapped);
};

export const removeAddonPlacementArchive = async (
  addonId: string,
): Promise<void> => {
  const archive = await readAddonPlacementArchive();
  if (!archive[addonId]) return;
  delete archive[addonId];
  await setAddonStorageItemIfChanged(ADDON_PLACEMENT_ARCHIVE_KEY, archive);
};

export const readStoredStandaloneWidgets = async (): Promise<
  Record<string, InstalledStandaloneWidget>
> => {
  try {
    const data = await getAddonStorageItem(INSTALLED_STANDALONE_WIDGETS_KEY);
    if (!data) return {};
    const parsed: unknown = JSON.parse(data);
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([id, widget]) =>
          isValidAddonId(id) && isRecord(widget) && widget.id === id,
      ),
    ) as Record<string, InstalledStandaloneWidget>;
  } catch (error) {
    console.warn("Could not read installed standalone widgets:", error);
    throw new Error("INSTALLED_WIDGETS_READ_FAILED");
  }
};

const readFastStandaloneWidgetIndex = async (): Promise<
  Record<string, InstalledStandaloneWidget> | undefined
> => {
  try {
    const data = await getAddonStorageItem(INSTALLED_STANDALONE_WIDGETS_KEY);
    if (!data) return undefined;
    const parsed: unknown = JSON.parse(data);
    if (!isRecord(parsed)) return undefined;
    const widgets: Record<string, InstalledStandaloneWidget> = {};
    for (const [id, widget] of Object.entries(parsed)) {
      if (!isValidAddonId(id) || !isStandaloneWidgetIndexEntry(widget, id)) {
        return undefined;
      }
      widgets[id] = widget;
    }
    return widgets;
  } catch (error) {
    console.warn("Could not read the standalone addon cache:", error);
    return undefined;
  }
};

export const getInstalledStandaloneWidgets = async (): Promise<
  Record<string, InstalledStandaloneWidget>
> => {
  const cached = await readFastStandaloneWidgetIndex();
  if (cached) {
    void scheduleAddonAudit().catch((error) => {
      console.warn("Could not audit installed addons in the background:", error);
    });
    return cached;
  }
  const installed = await auditInstalledAddons();
  return createAddonIndexes(installed, await readStoredStandaloneWidgets())
    .standaloneWidgets;
};

export const getStandaloneWidgetsForMutation = async (): Promise<
  Record<string, InstalledStandaloneWidget>
> => {
  const installed =
    (await readFastInstalledAddons()) ??
    (await auditInstalledAddonsInternal());
  return createAddonIndexes(installed, await readStoredStandaloneWidgets())
    .standaloneWidgets;
};

const expandWidgetPlacementsForScreen = (
  widget: InstalledStandaloneWidget,
  normalizedScreen: string,
): InstalledStandaloneWidget[] => {
  const targetScreens = widget.targetScreens?.map(normalizeAddonScreenId);
  if (targetScreens?.length && !targetScreens.includes(normalizedScreen)) {
    return [];
  }
  const placements = getPlacement(widget, normalizedScreen);
  return placements.map((placement) => ({
    ...widget,
    instanceId: placement.instanceId,
    size: placement.size ?? widget.size ?? widget.defaultSize,
  }));
};

const getInstanceOrder = (
  widget: InstalledStandaloneWidget,
  normalizedScreen: string,
): number =>
  getPlacement(widget, normalizedScreen).find(
    (placement) => placement.instanceId === widget.instanceId,
  )?.order ?? 0;

export const getInstalledStandaloneWidgetsForScreen = async (
  screenId: string,
): Promise<InstalledStandaloneWidget[]> => {
  const widgets = await getInstalledStandaloneWidgets();
  const normalizedScreen = normalizeAddonScreenId(screenId);
  return Object.values(widgets)
    .flatMap((widget) => expandWidgetPlacementsForScreen(widget, normalizedScreen))
    .sort(
      (left, right) =>
        getInstanceOrder(left, normalizedScreen) -
        getInstanceOrder(right, normalizedScreen),
    );
};

interface BuildScreenPlacementEntryOptions {
  targetScreen: string;
  instanceId: string;
  widgets: Record<string, InstalledStandaloneWidget>;
  widget: InstalledStandaloneWidget;
  placementOptions: AddStandaloneAddonPlacementOptions;
}

const buildScreenPlacementEntry = ({
  targetScreen,
  instanceId,
  widgets,
  widget,
  placementOptions,
}: BuildScreenPlacementEntryOptions): AddonScreenPlacement => {
  const screenCount = Object.values(widgets).flatMap((candidate) =>
    getPlacement(candidate, targetScreen),
  ).length;
  const order =
    typeof placementOptions.order === "number" &&
    Number.isInteger(placementOptions.order) &&
    placementOptions.order >= 0
      ? placementOptions.order
      : screenCount;
  const resolvedSize =
    placementOptions.size ?? widget.size ?? widget.defaultSize;

  return {
    instanceId,
    screenId: targetScreen,
    order,
    position: { x: 0, y: order },
    ...(resolvedSize !== undefined ? { size: resolvedSize } : {}),
    addedAt: Date.now(),
  };
};

interface SaveScreenPlacementOptions {
  addonId: string;
  targetScreen: string;
  widgets: Record<string, InstalledStandaloneWidget>;
  widget: InstalledStandaloneWidget;
  existingPlacements: Record<string, AddonScreenPlacement[]>;
  currentPlacements: AddonScreenPlacement[];
  placement: AddonScreenPlacement;
}

const saveScreenPlacement = async ({
  addonId,
  targetScreen,
  widgets,
  widget,
  existingPlacements,
  currentPlacements,
  placement,
}: SaveScreenPlacementOptions): Promise<void> => {
  await setAddonStorageItemIfChanged(INSTALLED_STANDALONE_WIDGETS_KEY, {
    ...widgets,
    [addonId]: {
      ...widget,
      screenPlacements: {
        ...existingPlacements,
        [targetScreen]: [...currentPlacements, placement],
      },
    },
  });
};

const resolveValidatedTargetScreen = (
  widget: InstalledStandaloneWidget,
  screenId?: string,
): string => {
  const targetScreen = normalizeAddonScreenId(
    screenId?.trim() || resolveAddonDefaultScreen(widget),
  );
  const allowedScreens = (
    widget.targetScreens?.length
      ? widget.targetScreens
      : [resolveAddonDefaultScreen(widget)]
  ).map(normalizeAddonScreenId);
  if (!allowedScreens.includes(targetScreen)) {
    throw new Error("ADDON_SCREEN_NOT_SUPPORTED");
  }
  return targetScreen;
};

export const addStandaloneAddonToScreen = async (
  addonId: string,
  screenId?: string,
  options: AddStandaloneAddonPlacementOptions = {},
): Promise<AddStandaloneAddonPlacementResult> =>
  withAddonStateLock(async () => {
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) throw new Error("STANDALONE_ADDON_NOT_INSTALLED");

    const targetScreen = resolveValidatedTargetScreen(widget, screenId);
    const existingPlacements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = existingPlacements[targetScreen] ?? [];
    const duplicateInfo = getPlacementDuplicateInfo(currentPlacements);
    const requestedInstanceId =
      options.instanceId ?? createAddonInstanceId(addonId);

    if (
      currentPlacements.some(
        (placement) => placement.instanceId === requestedInstanceId,
      )
    ) {
      return {
        screenId: targetScreen,
        instanceId: requestedInstanceId,
        added: false,
        ...duplicateInfo,
      };
    }

    const placement = buildScreenPlacementEntry({
      targetScreen,
      instanceId: requestedInstanceId,
      widgets,
      widget,
      placementOptions: options,
    });
    await saveScreenPlacement({
      addonId,
      targetScreen,
      widgets,
      widget,
      existingPlacements,
      currentPlacements,
      placement,
    });
    return {
      screenId: targetScreen,
      instanceId: requestedInstanceId,
      added: true,
      ...duplicateInfo,
    };
  });

export const removeStandaloneAddonFromScreen = async (
  addonId: string,
  screenId: string,
  instanceId?: string,
): Promise<void> =>
  withAddonStateLock(async () => {
    if (!/^[a-z0-9_-]+$/.test(screenId.trim().toLowerCase())) return;
    const normalizedScreen = normalizeAddonScreenId(screenId);
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) return;

    const placements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = placements[normalizedScreen] ?? [];
    if (currentPlacements.length === 0) return;

    const latestPlacement = currentPlacements.reduce(
      (latest, placement) =>
        placement.addedAt >= latest.addedAt ? placement : latest,
      currentPlacements[0]!,
    );
    const removeInstanceId = instanceId ?? latestPlacement.instanceId;
    const remainingPlacements = currentPlacements.filter(
      (placement) => placement.instanceId !== removeInstanceId,
    );
    if (remainingPlacements.length > 0) {
      placements[normalizedScreen] = remainingPlacements;
    } else {
      delete placements[normalizedScreen];
    }
    await setAddonStorageItemIfChanged(INSTALLED_STANDALONE_WIDGETS_KEY, {
      ...widgets,
      [addonId]: { ...widget, screenPlacements: placements },
    });
  });

const applyPlacementUpdates = (
  placement: AddonScreenPlacement,
  updates: Pick<
    AddStandaloneAddonPlacementOptions,
    "order" | "size" | "position"
  >,
): AddonScreenPlacement => {
  const hasOrder =
    typeof updates.order === "number" &&
    Number.isInteger(updates.order) &&
    updates.order >= 0;
  const hasPosition =
    updates.position !== undefined &&
    Number.isFinite(updates.position.x) &&
    Number.isFinite(updates.position.y);

  return {
    ...placement,
    ...(hasOrder
      ? {
          order: updates.order!,
          position: { ...placement.position, y: updates.order! },
        }
      : {}),
    ...(updates.size !== undefined ? { size: updates.size } : {}),
    ...(hasPosition ? { position: updates.position! } : {}),
  };
};

export const updateStandaloneAddonPlacement = async (
  addonId: string,
  screenId: string,
  instanceId: string,
  updates: Pick<
    AddStandaloneAddonPlacementOptions,
    "order" | "size" | "position"
  >,
): Promise<void> =>
  withAddonStateLock(async () => {
    const normalizedScreen = normalizeAddonScreenId(screenId);
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) return;

    const placements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = placements[normalizedScreen] ?? [];
    const targetIndex = currentPlacements.findIndex(
      (placement) => placement.instanceId === instanceId,
    );
    if (targetIndex < 0) return;

    placements[normalizedScreen] = currentPlacements.map((placement, index) =>
      index === targetIndex ? applyPlacementUpdates(placement, updates) : placement,
    );
    await setAddonStorageItemIfChanged(INSTALLED_STANDALONE_WIDGETS_KEY, {
      ...widgets,
      [addonId]: { ...widget, screenPlacements: placements },
    });
  });

export const migrateStandaloneAddonPlacementInstanceId = async (
  addonId: string,
  screenId: string,
  previousInstanceId: string,
  instanceId: string,
): Promise<void> =>
  withAddonStateLock(async () => {
    const normalizedScreen = normalizeAddonScreenId(screenId);
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) return;

    const placements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = placements[normalizedScreen] ?? [];
    if (
      currentPlacements.some((placement) => placement.instanceId === instanceId)
    ) {
      return;
    }
    const index = currentPlacements.findIndex(
      (placement) => placement.instanceId === previousInstanceId,
    );
    if (index < 0) return;

    placements[normalizedScreen] = currentPlacements.map(
      (placement, itemIndex) =>
        itemIndex === index ? { ...placement, instanceId } : placement,
    );
    await setAddonStorageItemIfChanged(INSTALLED_STANDALONE_WIDGETS_KEY, {
      ...widgets,
      [addonId]: { ...widget, screenPlacements: placements },
    });
  });
