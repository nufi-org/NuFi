import {
  isRecord,
  isValidAddonId,
  isValidAddonScreen,
} from "../addonManager.validation";
import {
  ADDON_PLACEMENT_ARCHIVE_KEY,
  INSTALLED_STANDALONE_WIDGETS_KEY,
  MAX_ARCHIVED_ADDON_PLACEMENTS,
  createAddonInstanceId,
  normalizeAddonScreenId,
  type AddonScreenPlacement,
  type InstalledStandaloneWidget,
} from "./contracts";
import {
  getAddonStorageItem,
  setAddonStorageItemIfChanged,
} from "./storageAndTranslations";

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
