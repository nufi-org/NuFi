import { useLayoutEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { Platform, Pressable, View, type LayoutChangeEvent } from "react-native";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  buildGeometryOutlineStyle,
  isSvgGeometricShape,
  type DragBoundsSnapshot,
  type MeasuredElementInfo,
} from "@/src/utils/itemBounds";
import type { GridContext, GridSpan } from "@/src/utils/layoutGrid";
import CustomizableGridItem, {
  ShapeOutlineSvg,
} from "../CustomizableGridItem";
import type {
  GridCellRenderDescriptor,
  GridOverlayRenderModel,
} from "./useGridLayoutController";

interface GridPreviewOverlayProps {
  overlay: GridOverlayRenderModel;
}

export const GridPreviewOverlay = ({ overlay }: GridPreviewOverlayProps) => {
  const { snapshot, overlayRect, strokeColor, fillColor, dashed, testID } =
    overlay;
  if (snapshot && isSvgGeometricShape(snapshot.shape)) {
    return (
      <View
        testID={testID}
        style={{
          position: "absolute",
          ...overlayRect,
          ...(snapshot.shape.rotationDeg !== undefined
            ? {
                transform: [{ rotate: `${snapshot.shape.rotationDeg}deg` }],
              }
            : null),
        }}
      >
        <ShapeOutlineSvg
          width={overlayRect.width}
          height={overlayRect.height}
          shape={snapshot.shape}
          strokeColor={strokeColor}
          fillColor={fillColor}
        />
      </View>
    );
  }

  return (
    <View
      testID={testID}
      style={{
        position: "absolute",
        ...overlayRect,
        borderWidth: 2,
        ...(dashed ? { borderStyle: "dashed" as const } : null),
        ...(snapshot
          ? buildGeometryOutlineStyle(snapshot.geometry, strokeColor, fillColor)
          : {
              borderColor: strokeColor,
              backgroundColor: fillColor,
            }),
      }}
    />
  );
};

interface GridCoordinateGuidesProps {
  gridContext: GridContext;
  guideRowCount: number;
  overlays: GridOverlayRenderModel[];
  deselectLabel: string;
  onDeselect: () => void;
}

export const GridCoordinateGuides = ({
  gridContext,
  guideRowCount,
  overlays,
  deselectLabel,
  onDeselect,
}: GridCoordinateGuidesProps) => {
  const { grid, cellWidth, rowHeight, isRTL } = gridContext;

  return (
    <>
      <View
        pointerEvents="none"
        testID="coordinate-grid-lines"
        style={{ position: "absolute", inset: 0 }}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            inset: 0,
            borderWidth: 1,
            borderColor: "rgba(16, 185, 129, 0.35)",
          }}
        />
        {Array.from({ length: grid.columns }, (_, col) => (
          <View
            key={`grid-v-${col}`}
            testID={`grid-vertical-line-${col}`}
            style={{
              position: "absolute",
              ...(isRTL
                ? { right: col * cellWidth }
                : { left: col * cellWidth }),
              top: 0,
              bottom: 0,
              width: 1,
              backgroundColor:
                col === 0
                  ? "rgba(16, 185, 129, 0.4)"
                  : "rgba(16, 185, 129, 0.24)",
            }}
          />
        ))}
        {Array.from({ length: guideRowCount + 1 }, (_, row) => (
          <View
            key={`grid-h-${row}`}
            testID={`grid-horizontal-line-${row}`}
            style={{
              position: "absolute",
              top: row * rowHeight,
              left: 0,
              right: 0,
              height: 1,
              backgroundColor:
                row === 0 || row === grid.rows
                  ? "rgba(16, 185, 129, 0.42)"
                  : "rgba(16, 185, 129, 0.24)",
            }}
          />
        ))}
        {overlays.map((overlay) => (
          <GridPreviewOverlay key={overlay.testID} overlay={overlay} />
        ))}
      </View>

      <Pressable
        testID="grid-background-deselect"
        accessibilityRole="button"
        accessibilityLabel={deselectLabel}
        onPress={onDeselect}
        style={{ position: "absolute", inset: 0 }}
      />
    </>
  );
};

interface GridItemCellProps {
  descriptor: GridCellRenderDescriptor;
  gridContext: GridContext;
  measurementEpoch: number;
  canCommitMove: boolean;
  onSelectItem?: (item: LayoutItem | null) => void;
  resolveTarget: (
    item: LayoutItem,
    row: number,
    col: number,
  ) => { row: number; col: number };
  onDragPreview: (
    item: LayoutItem,
    row: number,
    col: number,
    snapshot?: DragBoundsSnapshot,
  ) => void;
  onDragEnd: () => void;
  onCommitItemMove: (
    item: LayoutItem,
    row: number,
    col: number,
  ) => boolean;
  onItemBoundsChange: (
    instanceId: string,
    info: MeasuredElementInfo | null,
  ) => void;
  onNormalItemLayout: (instanceId: string, event: LayoutChangeEvent) => void;
  children: ReactNode;
}

interface WebCellNode {
  getBoundingClientRect?: () => { width: number; height: number };
  offsetHeight?: number;
}

const buildWebCellLayoutEvent = (
  node: WebCellNode | null,
): LayoutChangeEvent | null => {
  if (!node) return null;
  if (typeof node.getBoundingClientRect !== "function") return null;
  const rect = node.getBoundingClientRect();
  const rawHeight = rect.height > 0 ? rect.height : (node.offsetHeight ?? 0);
  const height = Math.ceil(rawHeight);
  if (height <= 0) return null;
  return {
    nativeEvent: {
      layout: { x: 0, y: 0, width: rect.width, height },
    },
  } as LayoutChangeEvent;
};

export const GridItemCell = ({
  descriptor,
  gridContext,
  measurementEpoch,
  canCommitMove,
  onSelectItem,
  resolveTarget,
  onDragPreview,
  onDragEnd,
  onCommitItemMove,
  onItemBoundsChange,
  onNormalItemLayout,
  children,
}: GridItemCellProps) => {
  const {
    item,
    row,
    col,
    span,
    editMode,
    selected,
    canMove,
    engineBounds,
    contentBoxWidth,
    style,
  } = descriptor;

  const normalCellRef = useRef<ComponentRef<typeof View> | null>(null);
  const normalItemId = item.instanceId;

  useLayoutEffect(() => {
    if (Platform.OS !== "web") return;
    if (editMode) return;
    const node = normalCellRef.current as unknown as WebCellNode | null;
    const event = buildWebCellLayoutEvent(node);
    if (!event) return;
    onNormalItemLayout(normalItemId, event);
  }, [children, editMode, normalItemId, onNormalItemLayout, style]);

  if (!editMode) {
    return (
      <View
        ref={normalCellRef}
        testID={`grid-item-normal-${item.instanceId}`}
        style={style}
        onLayout={(event) => onNormalItemLayout(item.instanceId, event)}
      >
        {children}
      </View>
    );
  }

  return (
    <CustomizableGridItem
      item={{ ...item, row, col }}
      grid={gridContext.grid}
      editMode
      selected={selected}
      onSelect={() => onSelectItem?.(item)}
      isRTL={Boolean(gridContext.isRTL)}
      cellWidth={gridContext.cellWidth}
      rowHeight={gridContext.rowHeight}
      canMove={canMove}
      effectiveSpan={span as GridSpan}
      engineBounds={engineBounds}
      contentBoxWidth={contentBoxWidth}
      measurementEpoch={measurementEpoch}
      style={style}
      resolveTarget={resolveTarget}
      onDragPreview={onDragPreview}
      onDragEnd={onDragEnd}
      onMove={canCommitMove ? onCommitItemMove : undefined}
      onItemBoundsChange={onItemBoundsChange}
    >
      {children}
    </CustomizableGridItem>
  );
};
