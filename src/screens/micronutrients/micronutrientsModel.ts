import type {
  MicronutrientAnalyzedItem,
} from "@/src/types/nutritionSystem";

export {
  INTERACTION_SEVERITY_STYLES,
  STATUS_VISUAL_CONFIG,
  parseStrictIsoDate,
  shiftIsoDate,
  useMicronutrientsController,
} from "./micronutrientsController";

export type FocusFilterKey =
  | "all"
  | "needs_attention"
  | "exertion"
  | "weekly_baseline";
export type KindFilterKey = "all" | "vitamins" | "minerals";

export interface StatusTileVisualConfig {
  id: "critical" | "attention" | "optimal" | "no_data";
  cardClass: string;
  countClass: string;
  labelClass: string;
  labelKey: string;
  focusTarget: FocusFilterKey;
  resetKind: boolean;
}

export interface MicronutrientsHeaderModel {
  title: string;
  subtitle: string;
  tierBadge: string;
  hydrationPill: string;
  prevLabel: string;
  nextLabel: string;
  prevChevron: "chevron-back" | "chevron-forward";
  nextChevron: "chevron-back" | "chevron-forward";
  chevronSize: number;
  chevronColor: string;
  calendarColor: string;
  formattedDateLabel: string;
  isToday: boolean;
  todayChipLabel: string;
  onPrevDay: () => void;
  onNextDay: () => void;
  onJumpToday: () => void;
}

export interface MicronutrientsBannersModel {
  showUnloggedDay: boolean;
  unloggedTitle: string;
  unloggedBody: string;
  unloggedIconColor: string;
  showUnderloggedDay: boolean;
  underloggedTitle: string;
  underloggedBody: string;
  underloggedActionCta: string;
  underloggedIconColor: string;
  onReviewUnderlogged: () => void;
  showMedicalReview: boolean;
  medicalTitle: string;
  medicalBody: string;
}

export interface MicronutrientsDriversModel {
  title: string;
  editInputsCta: string;
  dayContextLine: string;
  driverLabels: { key: string; text: string }[];
  onEditInputs: () => void;
}

export interface MicronutrientsCompletenessModel {
  title: string;
  scoreLabel: string;
  scorePct: number;
  windowSummary: string;
  supplementOnlyNote: string | null;
  partialLoggingNote: string | null;
  underloggedWindowNote: string | null;
  missingInputs: { key: string; text: string }[];
  activityFallback: {
    title: string;
    body: string;
    onPress: () => void;
  } | null;
}

export interface MicronutrientsSummaryTile {
  id: string;
  cardClass: string;
  countClass: string;
  labelClass: string;
  count: number;
  label: string;
  onPress: () => void;
}

export interface MicronutrientsSummaryModel {
  visible: boolean;
  tiles: MicronutrientsSummaryTile[];
}

export interface MicronutrientsInteractionViewItem {
  id: string;
  containerClass: string;
  titleClass: string;
  title: string;
  body: string;
}

export interface MicronutrientsInteractionsModel {
  visible: boolean;
  title: string;
  items: MicronutrientsInteractionViewItem[];
}

export interface MicronutrientsItemsModel {
  focusChips: { key: FocusFilterKey; label: string; active: boolean }[];
  kindChips: { key: KindFilterKey; label: string; active: boolean }[];
  items: MicronutrientAnalyzedItem[];
  emptyTitle: string;
  emptyBody: string;
  onSelectFocus: (key: FocusFilterKey) => void;
  onSelectKind: (key: KindFilterKey) => void;
}

export interface MicronutrientsSectionsModel {
  focusTargetId: string | null;
  focusNonce: string | null;
  header: MicronutrientsHeaderModel;
  banners: MicronutrientsBannersModel;
  drivers: MicronutrientsDriversModel;
  completeness: MicronutrientsCompletenessModel;
  summary: MicronutrientsSummaryModel;
  interactions: MicronutrientsInteractionsModel;
  itemsSection: MicronutrientsItemsModel;
  clinicalNotice: string;
}
