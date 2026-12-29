import {
  isRecord,
  isValidAddonId,
  isValidAddonScreen,
} from "./addonManager.validation";
import {
  createAddonInstanceId,
  getAddonScreenPlacements,
  getAddonStorageItem,
  getStandaloneWidgetsForMutation,
  INSTALLED_STANDALONE_WIDGETS_KEY,
  normalizeAddonScreenId,
  normalizeScreenPlacements,
  resolveAddonDefaultScreen,
  setAddonStorageItemIfChanged,
  withAddonStateLock,
} from "./addonManager";
import type { AddonScreenPlacement, InstalledStandaloneWidget } from "./addonManager";

const ADDON_PLACEMENT_ARCHIVE_KEY = "@addon_placement_archive";
const MAX_ARCHIVED_ADDON_PLACEMENTS = 50;

export interface AddStandaloneAddonPlacementOptions {
  instanceId?: string;
  order?: number;
  size?: unknown;
  position?: { x: number; y: number };
}

export interface AddStandaloneAddonPlacementResult {
  screenId: string;
  instanceId: string;
  added: boolean;
  isDuplicate: boolean;
  warningKey?: string;
}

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

const isCompactSize = (
  size: unknown,
): size is "compact" | "half" | "full" =>
  size === "compact" || size === "half" || size === "full";

const archivePlacementSize = (
  size: unknown,
): Partial<Pick<ArchivedAddonPlacement, "z" | "w" | "h">> => {
  if (isCompactSize(size)) return { z: size };
  if (isRecord(size)) {
    const dimensions: Record<string, number> = {};
    if (typeof size.width === "number" && Number.isFinite(size.width)) {
      dimensions.w = size.width;
    }
    if (typeof size.height === "number" && Number.isFinite(size.height)) {
      dimensions.h = size.height;
    }
    return Object.keys(dimensions).length > 0 ? dimensions : {};
  }
  return {};
};

const toArchivedPlacement = (
  screenId: string,
  placement: AddonScreenPlacement,
): ArchivedAddonPlacement => ({
  s: screenId,
  o: placement.order,
  i: placement.instanceId,
  ...archivePlacementSize(placement.size),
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
    ([screenId, screenItems]: [string, AddonScreenPlacement[]]) =>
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
  await setAddonStorageItemIfChanged(
    ADDON_PLACEMENT_ARCHIVE_KEY,
    limitedArchive,
  );
};

const restorePlacementSize = (
  archived: ArchivedAddonPlacement,
): unknown | undefined => {
  if (isCompactSize(archived.z)) return archived.z;
  const dimensions: Record<string, number> = {};
  if (typeof archived.w === "number") dimensions.w = archived.w;
  if (typeof archived.h === "number") dimensions.h = archived.h;
  return Object.keys(dimensions).length > 0 ? dimensions : undefined;
};

const resolveArchivedScreenId = (params: { raw: unknown }): string | undefined => {
  if (typeof params.raw !== "string") return undefined;
  if (!isValidAddonScreen(params.raw)) return undefined;
  return normalizeAddonScreenId(params.raw);
};

const resolveArchivedInstanceId = (params: {
  raw: unknown;
  addonId: string;
}): string => {
  if (typeof params.raw === "string" && params.raw) return params.raw;
  return createAddonInstanceId(params.addonId);
};

const parseArchivedPlacement = (
  addonId: string,
  addedAt: number,
  archived: unknown,
): AddonScreenPlacement | undefined => {
  if (!isRecord(archived)) return undefined;
  const screenId = resolveArchivedScreenId({ raw: archived.s });
  if (!screenId) return undefined;
  if (typeof archived.o !== "number" || !Number.isFinite(archived.o)) {
    return undefined;
  }

  const typedArchived = archived as unknown as ArchivedAddonPlacement;
  const size = restorePlacementSize(typedArchived);
  const instanceId = resolveArchivedInstanceId({
    raw: archived.i,
    addonId,
  });

  return {
    instanceId,
    screenId,
    order: archived.o,
    position: { x: 0, y: archived.o },
    ...(size !== undefined ? { size } : {}),
    addedAt,
  };
};

export const restoreArchivedAddonPlacements = async (
  addonId: string,
): Promise<Record<string, AddonScreenPlacement[]> | undefined> => {
  const archive = await readAddonPlacementArchive();
  const record = archive[addonId];
  if (!record) return undefined;

  const placements: Record<string, AddonScreenPlacement[]> = {};
  for (const archived of record.p) {
    const placement = parseArchivedPlacement(addonId, record.t, archived);
    if (!placement) continue;
    placements[placement.screenId] ??= [];
    placements[placement.screenId].push(placement);
  }
  return placements;
};

export const removeAddonPlacementArchive = async (
  addonId: string,
): Promise<void> => {
  const archive = await readAddonPlacementArchive();
  if (!archive[addonId]) return;
  delete archive[addonId];
  await setAddonStorageItemIfChanged(ADDON_PLACEMENT_ARCHIVE_KEY, archive);
};

const getPlacementDuplicateInfo = (
  placements: AddonScreenPlacement[],
): { isDuplicate: boolean; warningKey?: string } => {
  const isDuplicate = placements.length > 0;
  return {
    isDuplicate,
    ...(isDuplicate ? { warningKey: "customization.duplicateAddonWarning" } : {}),
  };
};

const getRequestedPlacementInstanceId = (params: {
  addonId: string;
  options: AddStandaloneAddonPlacementOptions;
}): string =>
  params.options.instanceId ?? createAddonInstanceId(params.addonId);

const placementInstanceExists = (params: {
  placements: AddonScreenPlacement[];
  instanceId: string;
}): boolean =>
  params.placements.some(
    (placement) => placement.instanceId === params.instanceId,
  );

interface BuildScreenPlacementEntryOptions {
  targetScreen: string;
  instanceId: string;
  widgets: Record<string, InstalledStandaloneWidget>;
  widget: InstalledStandaloneWidget;
  placementOptions: AddStandaloneAddonPlacementOptions;
}

const resolvePlacementOrder = (params: {
  order: number | undefined;
  defaultOrder: number;
}): number => {
  const { order, defaultOrder } = params;
  if (typeof order !== "number") return defaultOrder;
  if (!Number.isInteger(order)) return defaultOrder;
  if (order < 0) return defaultOrder;
  return order;
};

const resolvePlacementSize = (params: {
  size: unknown;
  widget: InstalledStandaloneWidget;
}): unknown | undefined => {
  const { size, widget } = params;
  if (size !== undefined) return size;
  if (widget.size !== undefined) return widget.size;
  return widget.defaultSize;
};

const buildScreenPlacementEntry = ({
  targetScreen,
  instanceId,
  widgets,
  widget,
  placementOptions,
}: BuildScreenPlacementEntryOptions): AddonScreenPlacement => {
  const screenWidgets = Object.values(widgets).flatMap((candidate) =>
    getAddonScreenPlacements(candidate, targetScreen),
  );
  const order = resolvePlacementOrder({
    order: placementOptions.order,
    defaultOrder: screenWidgets.length,
  });
  const size = resolvePlacementSize({
    size: placementOptions.size,
    widget,
  });
  return {
    instanceId,
    screenId: targetScreen,
    order,
    position:
      placementOptions.position &&
      Number.isFinite(placementOptions.position.x) &&
      Number.isFinite(placementOptions.position.y)
        ? placementOptions.position
        : { x: 0, y: order },
    ...(size !== undefined ? { size } : {}),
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
  const updatedWidgets = {
    ...widgets,
    [addonId]: {
      ...widget,
      screenPlacements: {
        ...existingPlacements,
        [targetScreen]: [...currentPlacements, placement],
      },
    },
  };
  await setAddonStorageItemIfChanged(
    INSTALLED_STANDALONE_WIDGETS_KEY,
    updatedWidgets,
  );
};

const resolveTargetScreen = (
  widget: InstalledStandaloneWidget,
  requestedScreen?: string,
): string =>
  normalizeAddonScreenId(
    requestedScreen?.trim() || resolveAddonDefaultScreen(widget),
  );

const allowedTargetScreens = (widget: InstalledStandaloneWidget): string[] =>
  (widget.targetScreens?.length
    ? widget.targetScreens
    : [resolveAddonDefaultScreen(widget)]
  ).map(normalizeAddonScreenId);

export const addStandaloneAddonToScreen = async (
  addonId: string,
  screenId?: string,
  options: AddStandaloneAddonPlacementOptions = {},
): Promise<AddStandaloneAddonPlacementResult> =>
  withAddonStateLock(async () => {
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) {
      throw new Error("STANDALONE_ADDON_NOT_INSTALLED");
    }

    const targetScreen = resolveTargetScreen(widget, screenId);
    if (!allowedTargetScreens(widget).includes(targetScreen)) {
      throw new Error("ADDON_SCREEN_NOT_SUPPORTED");
    }

    const existingPlacements = normalizeScreenPlacements(
      widget.screenPlacements,
      addonId,
    );
    const currentPlacements = existingPlacements[targetScreen] ?? [];
    const requestedInstanceId = getRequestedPlacementInstanceId({
      addonId,
      options,
    });
    if (
      placementInstanceExists({
        placements: currentPlacements,
        instanceId: requestedInstanceId,
      })
    ) {
      return {
        screenId: targetScreen,
        instanceId: requestedInstanceId,
        added: false,
        ...getPlacementDuplicateInfo(currentPlacements),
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
      ...getPlacementDuplicateInfo(currentPlacements),
    };
  });
