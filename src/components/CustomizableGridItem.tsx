import type { ReactNode } from "react";
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { LayoutItem } from "@/src/store/customizationStore";
import { useScreenScrollBy } from "@/src/components/ScreenView";
import {
  getGridColumnDeltaFromDrag,
  getGridColumnOffset,
  getGridRowDeltaFromDrag,
  type GridDimensions,
} from "@/src/utils/layoutGrid";

const AUTO_SCROLL_EDGE_SIZE = 72;
const AUTO_SCROLL_MAX_SPEED = 14;

interface CustomizableGridItemProps {
  item: LayoutItem;
  grid: GridDimensions;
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
  grid,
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
  const { height: windowHeight } = useWindowDimensions();
  const scrollBy = useScreenScrollBy();
  const [dragOffset] = useState(() => new Animated.ValueXY());
  const dragDelta = useRef({ x: 0, y: 0 });
  const autoScrollFrame = useRef<number | null>(null);
  const autoScrollDirection = useRef<-1 | 0 | 1>(0);
  const autoScrollSpeed = useRef(0);
  const autoScrollOffset = useRef(0);
  const latestGesture = useRef<PanResponderGestureState | null>(null);
  const previousPosition = useRef({
    row: item.row ?? 0,
    col: item.col ?? 0,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [contentBounds, setContentBounds] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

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
        grid.columns,
        Math.max(1, item.colSpan ?? grid.columns),
      );
      const maxCol = Math.max(0, grid.columns - colSpan);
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
    [cellWidth, grid.columns, isRTL, item.col, item.colSpan, item.row, rowHeight],
  );

  const stopAutoScroll = useCallback(() => {
    autoScrollDirection.current = 0;
    autoScrollSpeed.current = 0;
    if (autoScrollFrame.current !== null) {
      cancelAnimationFrame(autoScrollFrame.current);
      autoScrollFrame.current = null;
    }
  }, []);

  const updateDragPosition = useCallback(
    (gesture: PanResponderGestureState) => {
      const adjustedGesture = {
        ...gesture,
        dy: gesture.dy + autoScrollOffset.current,
      };
      const { row, col } = computeTargetCoordinates(adjustedGesture);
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

  const startAutoScroll = useCallback(() => {
    if (autoScrollFrame.current !== null || !scrollBy) return;

    const scrollFrame = () => {
      autoScrollFrame.current = null;
      const direction = autoScrollDirection.current;
      if (direction === 0) return;

      const delta = scrollBy(direction * autoScrollSpeed.current);
      if (delta === 0) {
        stopAutoScroll();
        return;
      }

      autoScrollOffset.current += delta;
      const gesture = latestGesture.current;
      if (gesture) updateDragPosition(gesture);
      if (autoScrollDirection.current !== 0) {
        autoScrollFrame.current = requestAnimationFrame(scrollFrame);
      }
    };

    autoScrollFrame.current = requestAnimationFrame(scrollFrame);
  }, [scrollBy, stopAutoScroll, updateDragPosition]);

  const updateAutoScroll = useCallback(
    (moveY: number) => {
      if (!scrollBy || !Number.isFinite(moveY)) {
        stopAutoScroll();
        return;
      }

      let direction: -1 | 0 | 1 = 0;
      let edgeDistance = 0;
      if (moveY <= AUTO_SCROLL_EDGE_SIZE) {
        direction = -1;
        edgeDistance = Math.max(0, moveY);
      } else if (moveY >= windowHeight - AUTO_SCROLL_EDGE_SIZE) {
        direction = 1;
        edgeDistance = Math.max(0, windowHeight - moveY);
      }

      if (direction === 0) {
        stopAutoScroll();
        return;
      }

      autoScrollDirection.current = direction;
      autoScrollSpeed.current = Math.max(
        2,
        Math.ceil(
          ((AUTO_SCROLL_EDGE_SIZE - edgeDistance) / AUTO_SCROLL_EDGE_SIZE) *
            AUTO_SCROLL_MAX_SPEED,
        ),
      );
      startAutoScroll();
    },
    [scrollBy, startAutoScroll, stopAutoScroll, windowHeight],
  );

  const resetDrag = useCallback(() => {
    stopAutoScroll();
    autoScrollOffset.current = 0;
    latestGesture.current = null;
    setIsDragging(false);
    dragDelta.current = { x: 0, y: 0 };
    onDragEnd?.(item);
    animateToOrigin(dragOffset);
  }, [dragOffset, item, onDragEnd, stopAutoScroll]);

  const handleGrant = useCallback(() => {
    stopAutoScroll();
    autoScrollOffset.current = 0;
    latestGesture.current = null;
    dragDelta.current = { x: 0, y: 0 };
    dragOffset.setValue({ x: 0, y: 0 });
    setIsDragging(true);
    onDragPreview?.(item, item.row ?? 0, item.col ?? 0);
  }, [dragOffset, item, onDragPreview, stopAutoScroll]);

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
      latestGesture.current = gesture;
      updateDragPosition(gesture);
      updateAutoScroll(gesture.moveY);
    },
    [updateAutoScroll, updateDragPosition],
  );

  const handleRelease = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      stopAutoScroll();
      setIsDragging(false);
      onDragEnd?.(item);
      const adjustedGesture = {
        ...gesture,
        dy: gesture.dy + autoScrollOffset.current,
      };
      const { row, col } = computeTargetCoordinates(adjustedGesture);
      const currentRow = item.row ?? 0;
      const currentCol = item.col ?? 0;
      const resolved = resolveTarget
        ? resolveTarget(item, row, col)
        : { row, col };
      const resolvesToSameSlot =
        resolved.row === currentRow && resolved.col === currentCol;

      const moved =
        Boolean(onMove) &&
        !resolvesToSameSlot &&
        Boolean(onMove?.(item, resolved.row, resolved.col));
      if (!moved) {
        dragDelta.current = { x: 0, y: 0 };
        animateToOrigin(dragOffset);
      }
      autoScrollOffset.current = 0;
      latestGesture.current = null;
    },
    [
      computeTargetCoordinates,
      dragOffset,
      item,
      onDragEnd,
      onMove,
      resolveTarget,
      stopAutoScroll,
    ],
  );

  useEffect(() => stopAutoScroll, [stopAutoScroll]);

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
        testID={`grid-item-content-${item.instanceId}`}
        pointerEvents="none"
        onLayout={(event) => {
          const { x, y, width, height } = event.nativeEvent.layout;
          if (width <= 0 || height <= 0) {
            setContentBounds(null);
            return;
          }
          setContentBounds((current) =>
            current?.x === x &&
            current.y === y &&
            current.width === width &&
            current.height === height
              ? current
              : { x, y, width, height },
          );
        }}
        style={styles.widgetContent}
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

      {contentBounds ? (
        <View
          testID={`grid-item-selection-outline-${item.instanceId}`}
          pointerEvents="none"
          className={`border-2 ${
            isDragging
              ? "border-emerald-400 bg-emerald-500/15"
              : selected
                ? "border-emerald-500 bg-emerald-500/15"
                : "border-emerald-500/40 bg-emerald-500/5"
          }`}
          style={[
            styles.selectionOutline,
            {
              left: contentBounds.x,
              top: contentBounds.y,
              width: contentBounds.width,
              height: contentBounds.height,
            },
          ]}
        />
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  editableItem: {
    zIndex: 1,
  },
  widgetContent: {
    opacity: 0.9,
  },
  selectionOutline: {
    position: "absolute",
    zIndex: 2,
  },
  draggingItem: {
    zIndex: 25,
    elevation: 14,
  },
});

export default CustomizableGridItem;
