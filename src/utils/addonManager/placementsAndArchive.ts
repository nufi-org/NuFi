import {
  isRecord,
  isStandaloneWidgetIndexEntry,
  isValidAddonId,
} from "../addonManager.validation";
import {
  INSTALLED_STANDALONE_WIDGETS_KEY,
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
import {
  normalizeScreenPlacements,
  readStoredStandaloneWidgets,
} from "./standalonePlacementState";

export {
  archiveAddonPlacements,
  getPreservedPlacement,
  normalizeScreenPlacements,
  readStoredStandaloneWidgets,
  removeAddonPlacementArchive,
  restoreArchivedAddonPlacements,
} from "./standalonePlacementState";


export const getAddonScreenPlacements = (
  ...args: [
    widget: Pick<InstalledStandaloneWidget, "id" | "screenPlacements">,
    screenId: string,
  ]
): AddonScreenPlacement[] => {
  const [widget, screenId] = args;
  const normalizedScreen = normalizeAddonScreenId(screenId);
  return normalizeScreenPlacements(widget.screenPlacements, widget.id)[
    normalizedScreen
  ] ?? [];
};

const getPlacement = ({
  widget,
  screenId,
}: {
  widget: InstalledStandaloneWidget;
  screenId: string;
}): AddonScreenPlacement[] => getAddonScreenPlacements(widget, screenId);

const getPlacementDuplicateInfo = (
  placements: AddonScreenPlacement[],
): { isDuplicate: boolean; warningKey?: string } => {
  const isDuplicate = placements.length > 0;
  return {
    isDuplicate,
    ...(isDuplicate ? { warningKey: "customization.duplicateAddonWarning" } : {}),
  };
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

const expandWidgetPlacementsForScreen = ({
  widget,
  normalizedScreen,
}: {
  widget: InstalledStandaloneWidget;
  normalizedScreen: string;
}): InstalledStandaloneWidget[] => {
  const targetScreens = widget.targetScreens?.map(normalizeAddonScreenId);
  if (targetScreens?.length && !targetScreens.includes(normalizedScreen)) {
    return [];
  }
  const placements = getPlacement({ widget, screenId: normalizedScreen });
  return placements.map((placement) => ({
    ...widget,
    instanceId: placement.instanceId,
    size: placement.size ?? widget.size ?? widget.defaultSize,
  }));
};

const getInstanceOrder = ({
  widget,
  normalizedScreen,
}: {
  widget: InstalledStandaloneWidget;
  normalizedScreen: string;
}): number =>
  getPlacement({ widget, screenId: normalizedScreen }).find(
    (placement) => placement.instanceId === widget.instanceId,
  )?.order ?? 0;

export const getInstalledStandaloneWidgetsForScreen = async (
  ...args: [screenId: string]
): Promise<InstalledStandaloneWidget[]> => {
  const [screenId] = args;
  const widgets = await getInstalledStandaloneWidgets();
  const normalizedScreen = normalizeAddonScreenId(screenId);
  return Object.values(widgets)
    .flatMap((widget) =>
      expandWidgetPlacementsForScreen({ widget, normalizedScreen }),
    )
    .sort(
      (left, right) =>
        getInstanceOrder({ widget: left, normalizedScreen }) -
        getInstanceOrder({ widget: right, normalizedScreen }),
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
    getPlacement({ widget: candidate, screenId: targetScreen }),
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

const resolveValidatedTargetScreen = ({
  widget,
  screenId,
}: {
  widget: InstalledStandaloneWidget;
  screenId?: string;
}): string => {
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
  ...args: [
    addonId: string,
    screenId?: string,
    options?: AddStandaloneAddonPlacementOptions,
  ]
): Promise<AddStandaloneAddonPlacementResult> =>
  withAddonStateLock(async () => {
    const [addonId, screenId, options = {}] = args;
    const widgets = await getStandaloneWidgetsForMutation();
    const widget = widgets[addonId];
    if (!widget) throw new Error("STANDALONE_ADDON_NOT_INSTALLED");

    const targetScreen = resolveValidatedTargetScreen({ widget, screenId });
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
  ...args: [addonId: string, screenId: string, instanceId?: string]
): Promise<void> =>
  withAddonStateLock(async () => {
    const [addonId, screenId, instanceId] = args;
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

interface PlacementMutationContext {
  widgets: Record<string, InstalledStandaloneWidget>;
  widget: InstalledStandaloneWidget;
  placements: Record<string, AddonScreenPlacement[]>;
  normalizedScreen: string;
  currentPlacements: AddonScreenPlacement[];
}

interface UpdateScreenPlacementsOptions {
  addonId: string;
  screenId: string;
  applyUpdate: (context: PlacementMutationContext) => boolean;
}

const persistPlacementsMutation = async ({
  addonId,
  widgets,
  widget,
  placements,
}: {
  addonId: string;
  widgets: Record<string, InstalledStandaloneWidget>;
  widget: InstalledStandaloneWidget;
  placements: Record<string, AddonScreenPlacement[]>;
}): Promise<void> => {
  await setAddonStorageItemIfChanged(INSTALLED_STANDALONE_WIDGETS_KEY, {
    ...widgets,
    [addonId]: { ...widget, screenPlacements: placements },
  });
};

const updateScreenPlacements = async ({
  addonId,
  screenId,
  applyUpdate,
}: UpdateScreenPlacementsOptions): Promise<void> =>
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
    const changed = applyUpdate({
      widgets,
      widget,
      placements,
      normalizedScreen,
      currentPlacements,
    });
    if (!changed) return;
    await persistPlacementsMutation({ addonId, widgets, widget, placements });
  });

const findPlacementIndex = ({
  placements,
  instanceId,
}: {
  placements: AddonScreenPlacement[];
  instanceId: string;
}): number =>
  placements.findIndex((placement) => placement.instanceId === instanceId);

export const updateStandaloneAddonPlacement = async (
  ...args: [
    addonId: string,
    screenId: string,
    instanceId: string,
    updates: Pick<
      AddStandaloneAddonPlacementOptions,
      "order" | "size" | "position"
    >,
  ]
): Promise<void> => {
  const [addonId, screenId, instanceId, updates] = args;
  return updateScreenPlacements({
    addonId,
    screenId,
    applyUpdate: ({
      placements,
      normalizedScreen,
      currentPlacements,
    }: PlacementMutationContext): boolean => {
      const targetIndex = findPlacementIndex({
        placements: currentPlacements,
        instanceId,
      });
      if (targetIndex < 0) return false;
      placements[normalizedScreen] = currentPlacements.map((placement, index) =>
        index === targetIndex
          ? applyPlacementUpdates(placement, updates)
          : placement,
      );
      return true;
    },
  });
};

export const migrateStandaloneAddonPlacementInstanceId = async (
  ...args: [
    addonId: string,
    screenId: string,
    previousInstanceId: string,
    instanceId: string,
  ]
): Promise<void> => {
  const [addonId, screenId, previousInstanceId, instanceId] = args;
  return updateScreenPlacements({
    addonId,
    screenId,
    applyUpdate: ({
      placements,
      normalizedScreen,
      currentPlacements,
    }: PlacementMutationContext): boolean => {
      const hasTargetInstance =
        findPlacementIndex({ placements: currentPlacements, instanceId }) >= 0;
      if (hasTargetInstance) return false;
      const sourceIndex = findPlacementIndex({
        placements: currentPlacements,
        instanceId: previousInstanceId,
      });
      if (sourceIndex < 0) return false;
      placements[normalizedScreen] = currentPlacements.map((placement, index) =>
        index === sourceIndex ? { ...placement, instanceId } : placement,
      );
      return true;
    },
  });
};
