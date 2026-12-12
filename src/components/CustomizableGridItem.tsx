import type { ReactNode } from "react";
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  GRID_COLUMNS,
  getGridColumnDeltaFromDrag,
  getGridColumnOffset,
  getGridRowDeltaFromDrag,
} from "@/src/utils/layoutGrid";

interface CustomizableGridItemProps {
  item: LayoutItem;
  editMode: boolean;
  selected: boolean;
  onSelect: () => void;
  isRTL: boolean;
  cellWidth: number;
  rowHeight: number;
  canMove: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
  resolveTarget?: (
    item: LayoutItem,
    row: number,
    col: number,
  ) => { row: number; col: number };
  onDragPreview?: (item: LayoutItem, row: number, col: number) => void;
  onDragEnd?: (item: LayoutItem) => void;
  onMove?: (item: LayoutItem, row: number, col: number) => boolean;
}

const animateToOrigin = (value: Animated.ValueXY) =>
  Animated.spring(value, {
    toValue: { x: 0, y: 0 },
    damping: 18,
    stiffness: 180,
    useNativeDriver: Platform.OS !== "web",
  }).start();

const CustomizableGridItem = ({
  item,
  editMode,
  selected,
  onSelect,
  isRTL,
  cellWidth,
  rowHeight,
  canMove,
  style,
  children,
  resolveTarget,
  onDragPreview,
  onDragEnd,
  onMove,
}: CustomizableGridItemProps) => {
  const { t } = useTranslation();
  const [dragOffset] = useState(() => new Animated.ValueXY());
  const dragDelta = useRef({ x: 0, y: 0 });
  const previousPosition = useRef({
    row: item.row ?? 0,
    col: item.col ?? 0,
  });
  const [isDragging, setIsDragging] = useState(false);

  useLayoutEffect(() => {
    const previous = previousPosition.current;
    const next = { row: item.row ?? 0, col: item.col ?? 0 };
    const moved = previous.row !== next.row || previous.col !== next.col;
    if (!moved) return;
    dragOffset.setValue({
      x:
        dragDelta.current.x -
        getGridColumnOffset(next.col - previous.col, cellWidth, isRTL),
      y: dragDelta.current.y - (next.row - previous.row) * rowHeight,
    });
    dragDelta.current = { x: 0, y: 0 };
    previousPosition.current = next;
    animateToOrigin(dragOffset);
  }, [cellWidth, dragOffset, isRTL, item.col, item.row, rowHeight]);

  const computeTargetCoordinates = useCallback(
    (gesture: PanResponderGestureState) => {
      const colSpan = Math.min(
        GRID_COLUMNS,
        Math.max(1, item.colSpan ?? GRID_COLUMNS),
      );
      const maxCol = Math.max(0, GRID_COLUMNS - colSpan);
      const row = Math.max(
        0,
        (item.row ?? 0) + getGridRowDeltaFromDrag(gesture.dy, rowHeight),
      );
      const col = Math.max(
        0,
        Math.min(
          maxCol,
          (item.col ?? 0) +
            getGridColumnDeltaFromDrag(gesture.dx, cellWidth, isRTL),
        ),
      );
      return { row, col };
    },
    [cellWidth, isRTL, item.col, item.colSpan, item.row, rowHeight],
  );

  const resetDrag = useCallback(() => {
    setIsDragging(false);
    dragDelta.current = { x: 0, y: 0 };
    onDragEnd?.(item);
    animateToOrigin(dragOffset);
  }, [dragOffset, item, onDragEnd]);

  const handleGrant = useCallback(() => {
    dragDelta.current = { x: 0, y: 0 };
    dragOffset.setValue({ x: 0, y: 0 });
    setIsDragging(true);
    onDragPreview?.(item, item.row ?? 0, item.col ?? 0);
  }, [dragOffset, item, onDragPreview]);

  const handleShouldMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) =>
      editMode &&
      selected &&
      canMove &&
      (Math.abs(gesture.dx) > 3 || Math.abs(gesture.dy) > 3),
    [canMove, editMode, selected],
  );

  const handleMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const { row, col } = computeTargetCoordinates(gesture);
      const deltaRow = row - (item.row ?? 0);
      const deltaCol = col - (item.col ?? 0);
      const snappedX = getGridColumnOffset(deltaCol, cellWidth, isRTL);
      const snappedY = deltaRow * rowHeight;

      dragDelta.current = { x: snappedX, y: snappedY };
      dragOffset.setValue({ x: snappedX, y: snappedY });
      onDragPreview?.(item, row, col);
    },
    [
      cellWidth,
      computeTargetCoordinates,
      dragOffset,
      isRTL,
      item,
      onDragPreview,
      rowHeight,
    ],
  );

  const handleRelease = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      setIsDragging(false);
      onDragEnd?.(item);
      const { row, col } = computeTargetCoordinates(gesture);
      const currentRow = item.row ?? 0;
      const currentCol = item.col ?? 0;
      const resolved = resolveTarget
        ? resolveTarget(item, row, col)
        : { row, col };
      const resolvesToSameSlot =
        resolved.row === currentRow && resolved.col === currentCol;

      if (
        !onMove ||
        resolvesToSameSlot ||
        !onMove(item, resolved.row, resolved.col)
      ) {
        dragDelta.current = { x: 0, y: 0 };
        animateToOrigin(dragOffset);
      }
    },
    [
      computeTargetCoordinates,
      dragOffset,
      item,
      onDragEnd,
      onMove,
      resolveTarget,
    ],
  );

  const dragResponder = useMemo(
    () =>
      // PanResponder stores these handlers for gesture events; it does not invoke them during render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onPanResponderGrant: handleGrant,
        onMoveShouldSetPanResponder: handleShouldMove,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: handleMove,
        onPanResponderRelease: handleRelease,
        onPanResponderTerminate: resetDrag,
      }),
    [handleGrant, handleMove, handleRelease, handleShouldMove, resetDrag],
  );

  if (!editMode) {
    return <View style={style}>{children}</View>;
  }

  return (
    <Animated.View
      testID={`grid-item-${item.instanceId}`}
      {...dragResponder.panHandlers}
      style={[
        style,
        { transform: dragOffset.getTranslateTransform() },
        styles.editableItem,
        isDragging ? styles.draggingItem : null,
      ]}
    >
      <View
        pointerEvents="none"
        className="flex-1 overflow-hidden p-1.5 opacity-90"
      >
        {children}
      </View>

      <Pressable
        testID={`customization-select-item-${item.instanceId}`}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={t("customization.selectItem", {
          item: item.widgetId,
        })}
        onPress={onSelect}
        style={StyleSheet.absoluteFill}
      />

      <View
        pointerEvents="none"
        className={`absolute inset-0 border-2 ${
          isDragging
            ? "border-emerald-400 bg-emerald-500/15"
            : selected
              ? "border-emerald-500 bg-emerald-500/15"
              : "border-emerald-500/40 bg-emerald-500/5"
        }`}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  editableItem: {
    zIndex: 1,
  },
  draggingItem: {
    zIndex: 25,
    elevation: 14,
  },
});

export default CustomizableGridItem;
