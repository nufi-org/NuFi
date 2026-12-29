import type { Dispatch, MutableRefObject, ReactNode, SetStateAction } from "react";
import type React from "react";
import type {
  View,
  PanResponderGestureState,
  StyleProp,
  ViewStyle,
} from "react-native";
import type {
  Animated,
} from "react-native";
import type { LayoutItem } from "@/src/store/customizationStore";
import type {
  DragBoundsSnapshot,
  MeasuredElementInfo,
  RenderedBounds,
  RenderedShape,
} from "@/src/utils/itemBounds";
import type { GridDimensions, GridSpan } from "@/src/utils/layoutGrid";

export interface CustomizableGridItemProps {
  item: LayoutItem;
  grid: GridDimensions;
  editMode: boolean;
  selected: boolean;
  onSelect: () => void;
  isRTL: boolean;
  cellWidth: number;
  rowHeight: number;
  canMove: boolean;
  effectiveSpan?: GridSpan;
  engineBounds?: RenderedBounds | null;
  contentBoxWidth?: number;
  measurementEpoch?: number;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
  resolveTarget?: (
    item: LayoutItem,
    row: number,
    col: number,
  ) => { row: number; col: number };
  onDragPreview?: (
    item: LayoutItem,
    row: number,
    col: number,
    snapshot?: DragBoundsSnapshot,
  ) => void;
  onDragStart?: (item: LayoutItem, snapshot: DragBoundsSnapshot) => void;
  onDragMove?: (
    item: LayoutItem,
    row: number,
    col: number,
    snapshot?: DragBoundsSnapshot,
  ) => void;
  onDragEnd?: (item: LayoutItem) => void;
  onMove?: (item: LayoutItem, row: number, col: number) => boolean;
  onItemBoundsChange?: (
    instanceId: string,
    info: MeasuredElementInfo | null,
  ) => void;
  onShapeLayout?: (
    instanceId: string,
    info: MeasuredElementInfo | null,
  ) => void;
}

export interface GridItemNodeShapeAnalysis {
  shape: RenderedShape;
  hasIntrinsicSizing: boolean;
}

export interface GridItemLatestProps extends CustomizableGridItemProps {
  activeSpan: GridSpan;
  engineBounds: RenderedBounds | null;
  nodeShapeAnalysis: GridItemNodeShapeAnalysis;
  scrollBy: ((deltaY: number) => number) | null;
  windowHeight: number;
}

export interface GridItemMotionState {
  dragOffset: Animated.ValueXY;
  dragDelta: MutableRefObject<{ x: number; y: number }>;
  autoScrollFrame: MutableRefObject<number | null>;
  autoScrollDirection: MutableRefObject<-1 | 0 | 1>;
  autoScrollSpeed: MutableRefObject<number>;
  autoScrollOffset: MutableRefObject<number>;
  latestGesture: MutableRefObject<PanResponderGestureState | null>;
  isDraggingRef: MutableRefObject<boolean>;
  hasMovedDuringDrag: MutableRefObject<boolean>;
  lastSnappedDelta: MutableRefObject<{ row: number; col: number }>;
  contentRef: MutableRefObject<React.ComponentRef<typeof View> | null>;
  containerLayoutWidthRef: MutableRefObject<number>;
  directChildBoundsRef: MutableRefObject<RenderedBounds | null>;
  lastReportedInfoRef: MutableRefObject<MeasuredElementInfo | null>;
  previousPosition: MutableRefObject<{ row: number; col: number }>;
  contentBoundsRef: MutableRefObject<RenderedBounds | null>;
  measuredShapeRef: MutableRefObject<RenderedShape | null>;
  activeDragSnapshotRef: MutableRefObject<DragBoundsSnapshot | null>;
  isDragging: boolean;
  setIsDragging: Dispatch<SetStateAction<boolean>>;
  activeDragSnapshot: DragBoundsSnapshot | null;
  setActiveDragSnapshot: Dispatch<SetStateAction<DragBoundsSnapshot | null>>;
  contentBounds: RenderedBounds | null;
  setContentBounds: Dispatch<SetStateAction<RenderedBounds | null>>;
  measuredShape: RenderedShape | null;
  setMeasuredShape: Dispatch<SetStateAction<RenderedShape | null>>;
  itemCacheKey: string;
}
