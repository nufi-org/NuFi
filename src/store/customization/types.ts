import type {
  CustomizableWidget,
  WidgetIntegration,
  WidgetSizing,
} from "@/src/screens/customization/builtInRegistry";
import type { AddonRenderKind } from "@/src/utils/addonManager";
import type {
  GridPushPlacement,
  GridResolution,
  GridSpan,
} from "@/src/utils/layoutGrid";

export type CustomizationScreenId =
  | "home"
  | "foods"
  | "transformation"
  | "achievements"
  | "profile"
  | (string & {});

export type WidgetSize = "compact" | "half" | "full";
export type WidgetSource = "builtin" | "addon";

export interface LayoutItem {
  instanceId: string;
  widgetId: string;
  capabilityPrefix: string;
  source: WidgetSource;
  size: WidgetSize;
  visible: boolean;
  order: number;
  locked?: boolean;
  row?: number;
  col?: number;
  colSpan?: number;
  rowSpan?: number;
  sizing?: WidgetSizing;
  renderKind?: AddonRenderKind;
  capabilities?: string[];
  dataSources?: string[];
  targetScreens?: string[];
  integration?: WidgetIntegration;
}

export type LayoutPermissionItem = Pick<LayoutItem, "locked" | "capabilities">;

export type ConflictStrategy =
  | "replace"
  | "keep_both"
  | "another_screen"
  | "cancel";

export type AddItemResult =
  | { status: "added"; item: LayoutItem }
  | { status: "conflict"; item: LayoutItem; screenId: string }
  | { status: "duplicate"; item: LayoutItem }
  | { status: "unsupported_screen" }
  | { status: "cancelled" };

export interface DraftHistoryEntry {
  past: LayoutItem[][];
  future: LayoutItem[][];
}

export interface CustomizationState {
  layouts: Record<string, LayoutItem[]>;
  gridResolution: GridResolution;
  draftLayouts: Record<string, LayoutItem[]> | null;
  draftHistory: Record<string, DraftHistoryEntry>;
  measuredSpans: Record<string, Record<string, GridSpan>>;
  isEditing: boolean;
  beginEditing: () => void;
  cancelEditing: () => void;
  undoDraft: (screenId: string) => void;
  redoDraft: (screenId: string) => void;
  sanitizeDraftLayouts: () => void;
  saveEditing: () => void;
  setGridResolution: (resolution: GridResolution) => void;
  setMeasuredItemSpan: (
    screenId: string,
    instanceId: string,
    span: GridSpan,
  ) => void;
  resetDraftScreen: (screenId: string) => void;
  moveGridItem: (
    screenId: string,
    instanceId: string,
    row: number,
    col: number,
    widget?: CustomizableWidget,
  ) => boolean;
  applyGridMove: (
    screenId: string,
    instanceId: string,
    row: number,
    col: number,
    pushedItems: GridPushPlacement[],
    span?: GridSpan,
    widget?: CustomizableWidget,
  ) => boolean;
  resizeGridItem: (
    screenId: string,
    instanceId: string,
    size: WidgetSize,
    widget: CustomizableWidget,
  ) => boolean;
  addItem: (
    screenId: string,
    widget: CustomizableWidget,
    placement?: {
      order?: number;
      size?: unknown;
      instanceId?: string;
      row?: number;
      col?: number;
      checkPrefixConflict?: boolean;
    },
  ) => AddItemResult;
  resolveConflictAndAdd: (
    screenId: string,
    widget: CustomizableWidget,
    strategy: ConflictStrategy,
    conflictInstanceId?: string,
    targetScreen?: string,
  ) => AddItemResult;
  replaceItem: (
    screenId: string,
    instanceId: string,
    widget: CustomizableWidget,
  ) => AddItemResult;
  rollbackReplacement: (
    screenId: string,
    replacementInstanceId: string,
    originalItem: LayoutItem,
  ) => void;
  removeItem: (screenId: string, instanceId: string) => void;
  removeAddonFromLayouts: (widgetId: string) => void;
  moveItem: (screenId: string, instanceId: string, order: number) => void;
  resizeItem: (
    screenId: string,
    instanceId: string,
    size: WidgetSize,
    widget: CustomizableWidget,
  ) => void;
  toggleVisibility: (screenId: string, instanceId: string) => void;
  resetScreenToDefault: (screenId: string) => void;
  resetAllLayouts: () => void;
}
