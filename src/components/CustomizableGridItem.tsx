import type { ReactNode } from "react";
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { LayoutItem, WidgetSize } from "@/src/store/customizationStore";
import {
  GRID_COLUMNS,
  getGridColumnDeltaFromDrag,
  getGridColumnOffset,
  getGridControlEdge,
  getGridRowDeltaFromDrag,
} from "@/src/utils/layoutGrid";

interface CustomizableGridItemProps {
  item: LayoutItem;
  editMode: boolean;
  isRTL: boolean;
  cellWidth: number;
  rowHeight: number;
  supportedSizes: WidgetSize[];
  canMove: boolean;
  canHide: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
  actions?: ReactNode;
  resolveTarget?: (
    item: LayoutItem,
    row: number,
    col: number,
  ) => { row: number; col: number };
  onDragPreview?: (item: LayoutItem, row: number, col: number) => void;
  onDragEnd?: (item: LayoutItem) => void;
  onMove?: (item: LayoutItem, row: number, col: number) => boolean;
  onHide?: (item: LayoutItem) => void;
  onResize?: (item: LayoutItem, size: WidgetSize) => boolean | void;
}

const animateToOrigin = (value: Animated.ValueXY) =>
  Animated.spring(value, {
    toValue: { x: 0, y: 0 },
    damping: 18,
    stiffness: 180,
    useNativeDriver: Platform.OS !== "web",
  }).start();

const controlEdgeClasses = {
  left: "left-1.5",
  right: "right-1.5",
};

const CustomizableGridItem = ({
  item,
  editMode,
  isRTL,
  cellWidth,
  rowHeight,
  supportedSizes,
  canMove,
  canHide,
  style,
  children,
  actions,
  resolveTarget,
  onDragPreview,
  onDragEnd,
  onMove,
  onHide,
  onResize,
}: CustomizableGridItemProps) => {
  const { t } = useTranslation();
  const [dragOffset] = useState(() => new Animated.ValueXY());
  const dragDelta = useRef({ x: 0, y: 0 });
  const previousPosition = useRef({
    row: item.row ?? 0,
    col: item.col ?? 0,
  });
  const [resizeMenuOpen, setResizeMenuOpen] = useState(false);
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
    setResizeMenuOpen(false);
    onDragPreview?.(item, item.row ?? 0, item.col ?? 0);
  }, [dragOffset, item, onDragPreview]);

  const handleShouldMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) =>
      editMode &&
      canMove &&
      (Math.abs(gesture.dx) > 3 || Math.abs(gesture.dy) > 3),
    [canMove, editMode],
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
        onStartShouldSetPanResponder: () => editMode && canMove,
        onPanResponderGrant: handleGrant,
        onMoveShouldSetPanResponder: handleShouldMove,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: handleMove,
        onPanResponderRelease: handleRelease,
        onPanResponderTerminate: resetDrag,
      }),
    [
      canMove,
      editMode,
      handleGrant,
      handleMove,
      handleRelease,
      handleShouldMove,
      resetDrag,
    ],
  );

  if (!editMode) {
    return <View style={style}>{children}</View>;
  }

  const resizeOptions = supportedSizes.filter(
    (size, index) => supportedSizes.indexOf(size) === index,
  );
  const leadingControlEdge =
    controlEdgeClasses[getGridControlEdge(isRTL, "leading")];
  const trailingControlEdge =
    controlEdgeClasses[getGridControlEdge(isRTL, "trailing")];

  return (
    <Animated.View
      testID={`grid-item-${item.instanceId}`}
      style={[
        style,
        { transform: dragOffset.getTranslateTransform() },
        styles.editableItem,
        isDragging ? styles.draggingItem : null,
      ]}
    >
      <View
        pointerEvents="none"
        className="flex-1 overflow-hidden p-1.5 pt-9 pb-10 opacity-90"
      >
        {children}
      </View>

      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {canMove ? (
          <View
            testID={`customization-drag-handle-${item.instanceId}`}
            accessible
            accessibilityRole="button"
            accessibilityLabel={t("customization.dragItem")}
            {...dragResponder.panHandlers}
            style={
              Platform.OS === "web" ? { cursor: "pointer" } : undefined
            }
            className={`absolute ${leadingControlEdge} top-1.5 rounded-md bg-emerald-700 px-2.5 py-1 shadow-sm`}
          >
            <Text selectable={false} className="text-xs font-semibold text-white">
              {t("customization.dragItem")}
            </Text>
          </View>
        ) : null}

        <Pressable
          testID={`customization-hide-button-${item.instanceId}`}
          accessibilityRole="button"
          accessibilityLabel={t("customization.hide")}
          disabled={!canHide}
          onPress={() => onHide?.(item)}
          className={`absolute ${trailingControlEdge} top-1.5 h-7 w-7 items-center justify-center rounded-full ${
            canHide ? "bg-red-600" : "bg-gray-400"
          }`}
        >
          <Text className="text-base font-bold text-white">
            {t("customization.hideSymbol")}
          </Text>
        </Pressable>

        {actions ? (
          <View
            pointerEvents="box-none"
            className={`absolute ${leadingControlEdge} bottom-1.5 max-w-[78%] flex-row flex-wrap items-center gap-1`}
          >
            {actions}
          </View>
        ) : null}

        {resizeOptions.length > 1 ? (
          <>
            <Pressable
              testID={`customization-resize-button-${item.instanceId}`}
              accessibilityRole="button"
              accessibilityLabel={t("customization.resize")}
              onPress={() => setResizeMenuOpen((open) => !open)}
              className={`absolute ${trailingControlEdge} bottom-1.5 rounded-md bg-emerald-700 px-2 py-1`}
            >
              <Text className="text-xs font-semibold text-white">
                {t("customization.resize")}
              </Text>
            </Pressable>
            {resizeMenuOpen ? (
              <View
                className={`absolute ${trailingControlEdge} bottom-10 z-30 gap-1 rounded-lg bg-white p-2 shadow-lg dark:bg-zinc-900`}
              >
                {resizeOptions.map((size) => (
                  <Pressable
                    key={size}
                    accessibilityRole="button"
                    disabled={size === item.size}
                    onPress={() => {
                      setResizeMenuOpen(false);
                      onResize?.(item, size);
                    }}
                    className="rounded-md border border-gray-300 px-3 py-1.5 dark:border-zinc-600"
                  >
                    <Text className="text-xs text-black dark:text-white">
                      {t(`customization.sizes.${size}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </View>

      <View
        pointerEvents="none"
        className={`absolute inset-0 border-2 ${
          isDragging
            ? "border-emerald-400 bg-emerald-500/15"
            : "border-emerald-500/80 bg-emerald-500/5"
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
