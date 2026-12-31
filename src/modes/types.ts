export const MODE_SCHEMA_VERSION = 1;

export const MODE_IDS = [
  "fast",
  "balanced",
  "precision",
  "medical",
  "custom",
] as const;

export const BASE_PRESET_IDS = [
  "fast",
  "balanced",
  "precision",
  "medical",
] as const;

export type ModeId = (typeof MODE_IDS)[number];
export type BasePresetId = (typeof BASE_PRESET_IDS)[number];
export type ModeDensity = "compact" | "comfortable" | "spacious";
export type ModeDetailLevel = "minimal" | "standard" | "detailed";
export type ModeMotion = "standard" | "reduced";

export interface ModeTokenOverrides {
  density?: ModeDensity;
  detailLevel?: ModeDetailLevel;
  targetSize?: number;
  fontScale?: number;
  lineHeightScale?: number;
  quickAdd?: boolean;
  showMacros?: boolean;
  showSecondaryInfo?: boolean;
  reducedMotion?: boolean;
}

export type ModeContextOrderKey =
  | "cardOrder"
  | "sectionOrder"
  | "actionPriority"
  | "fieldOrder";

export interface ModeContextOverride {
  cardOrder?: string[];
  sectionOrder?: string[];
  actionPriority?: string[];
  fieldOrder?: string[];
}

export interface ModeContextTokens {
  cardOrder: string[];
  sectionOrder: string[];
  actionPriority: string[];
  fieldOrder: string[];
  anchors: readonly string[];
  rationaleKey: string;
}

export interface ModesOverrides {
  customBase?: BasePresetId;
  customProfile?: ModeTokenOverrides;
  perMode: Partial<Record<ModeId, ModeTokenOverrides>>;
  context?: Partial<Record<ModeId, ModeContextOverride>>;
}

export interface PersistedModesState {
  schemaVersion: number;
  modeId: ModeId;
  basePreset: BasePresetId;
  overrides: ModesOverrides;
  updatedAt: string;
}

export interface ModeProfileConfig {
  density: ModeDensity;
  detailLevel: ModeDetailLevel;
  targetSize: number;
  fontScale: number;
  lineHeightScale: number;
  quickAdd: boolean;
  showMacros: boolean;
  showSecondaryInfo: boolean;
  reducedMotion: boolean;
}

export interface ModeSpacingTokens {
  xs: number;
  sm: number;
  md: number;
  lg: number;
  xl: number;
}

export interface NavigationSurfaceTokens {
  barMinHeight: number;
  itemMinHeight: number;
  iconScale: number;
  labelFontSize: number;
  labelLineHeight: number;
  paddingInline: number;
}

export interface SearchSurfaceTokens {
  barMinHeight: number;
  actionSize: number;
  iconSize: number;
  fontSize: number;
  gap: number;
  inlinePadding: number;
}

export interface ContentListSurfaceTokens {
  listPaddingTop: number;
  listPaddingBottom: number;
  sectionPaddingTop: number;
  sectionPaddingBottom: number;
  rowGap: number;
  skeletonRowHeight: number;
}

export interface ItemCardSurfaceTokens {
  cardPaddingInline: number;
  cardPaddingBlock: number;
  rowGap: number;
  thumbScale: number;
  titleFontScale: number;
  calorieFontScale: number;
  stepperSize: number;
  macroGap: number;
}

export interface ModalSurfaceTokens {
  padding: number;
  gap: number;
  minTargetSize: number;
  closeSize: number;
  scrollPaddingBottom: number;
}

export interface ShellWidgetSurfaceTokens {
  gap: number;
  sectionGap: number;
  padding: number;
  direction: "ltr" | "rtl";
  directionalIcons: "normal" | "flip";
  density: ModeDensity;
  reducedMotion: boolean;
  showDisclaimer: boolean;
}

export interface ModeSurfaces {
  navigation: NavigationSurfaceTokens;
  search: SearchSurfaceTokens;
  contentList: ContentListSurfaceTokens;
  itemCard: ItemCardSurfaceTokens;
  modal: ModalSurfaceTokens;
  shellWidgets: ShellWidgetSurfaceTokens;
}

export interface ModeTokens extends ModeProfileConfig {
  schemaVersion: number;
  modeId: ModeId;
  basePreset: BasePresetId;
  isCustomized: boolean;
  isActiveCustomized: boolean;
  customizedModeIds: ModeId[];
  isMedical: boolean;
  isRTL: boolean;
  isDark: boolean;
  direction: "ltr" | "rtl";
  motion: ModeMotion;
  focusRing: boolean;
  nonDragAlternatives: boolean;
  zeroRedundantEntry: boolean;
  autoConfirmNutrients: boolean;
  showMedicalDisclaimer: boolean;
  context: ModeContextTokens;
  spacing: ModeSpacingTokens;
  surfaces: ModeSurfaces;
}

export type ModeDiffKey =
  | "mode"
  | "density"
  | "detailLevel"
  | "targetSize"
  | "fontScale"
  | "lineHeightScale"
  | "quickAdd"
  | "showMacros"
  | "showSecondaryInfo"
  | "reducedMotion";

export interface ModeDiffEntry {
  key: ModeDiffKey;
  before: string | number | boolean;
  after: string | number | boolean;
}

export interface ModeEnvironment {
  isRTL: boolean;
  isDark: boolean;
}
