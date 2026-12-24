export {
  ADDON_CATALOG_URL,
  INSTALLED_STANDALONE_WIDGETS_KEY,
  createAddonInstanceId,
  normalizeAddonScreenId,
  normalizeAddonErrorCode,
  isStaticWebRender,
  isValidAddonBase,
  isValidAddonTranslations,
  isValidInstalledAddonStatus,
} from "./addonManager/contracts";

export type {
  AddonTranslation,
  AddonDefinition,
  AddonRenderKind,
  AddonActionType,
  AddonAction,
  AddonSizing,
  AddonId,
  AddonSchemaVersion,
  AddonSize,
  AddonCatalogEntry,
  LoadedAddonCatalog,
  InstalledAddon,
  InstalledStandaloneWidget,
  AddonDeliveryTarget,
  InstalledEmbeddedData,
  AddonDeliveryDescriptor,
  AddonScreenPlacement,
  LoadedAddonDefinition,
  LoadAddonCatalogOptions,
  AddStandaloneAddonPlacementOptions,
  AddStandaloneAddonPlacementResult,
  AddonInstallState,
  AddonDownloadProgressMap,
  AddonErrorCode,
  AddonStoreItemStatusView,
} from "./addonManager/contracts";

export {
  withAddonStateLock,
  getAddonStorageItem,
  setAddonStorageItemIfChanged,
} from "./addonManager/storageAndTranslations";

export {
  getFallbackAddonCatalog,
  getFallbackAddonDefinition,
  resolveAddonDeliveryTarget,
  resolveAddonDefaultScreen,
  getAddonFileUrl,
  parseAddonCatalog,
  getCachedAddonCatalog,
  loadAddonCatalog,
  loadLiveAddonCatalog,
  checkAddonNetworkAvailability,
  getCachedAddonDefinition,
  fetchAddonDefinitionWithMetadata,
  fetchAddonDefinition,
  downloadAddon,
} from "./addonManager/catalogAndDownload";

export {
  parseAddonDefinition,
  ensureAddonsDirExists,
  auditInstalledAddons,
  getInstalledAddons,
  getInstalledEmbeddedData,
  removeAddon,
} from "./addonManager/inspectionAndAudit";

export {
  normalizeScreenPlacements,
  getAddonScreenPlacements,
  getInstalledStandaloneWidgets,
  getStandaloneWidgetsForMutation,
  getInstalledStandaloneWidgetsForScreen,
  addStandaloneAddonToScreen,
  removeStandaloneAddonFromScreen,
  updateStandaloneAddonPlacement,
  migrateStandaloneAddonPlacementInstanceId,
} from "./addonManager/placementsAndArchive";
