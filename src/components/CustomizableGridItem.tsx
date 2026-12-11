import type { ReactNode } from "react";
import {
  Animated,
  PanResponder,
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
  getGridColumnDeltaFromDrag,
  getGridControlEdge,
  getGridColumnOffset,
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
  onMove?: (item: LayoutItem, row: number, col: number) => boolean;
  onHide?: (item: LayoutItem) => void;
  onResize?: (item: LayoutItem, size: WidgetSize) => boolean | void;
}

const animateToOrigin = (value: Animated.ValueXY) =>
  Animated.spring(value, {
    toValue: { x: 0, y: 0 },
    damping: 18,
    stiffness: 180,
    useNativeDriver: true,
  }).start();

const controlEdgeClasses = {
  left: "left-2",
  right: "right-2",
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

  const resetDrag = useCallback(() => animateToOrigin(dragOffset), [dragOffset]);
  const handleGrant = useCallback(() => {
    dragDelta.current = { x: 0, y: 0 };
    dragOffset.setValue({ x: 0, y: 0 });
  }, [dragOffset]);
  const handleShouldMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) =>
      editMode &&
      canMove &&
      (Math.abs(gesture.dx) > 3 || Math.abs(gesture.dy) > 3),
    [canMove, editMode],
  );
  const handleMove = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      dragDelta.current = { x: gesture.dx, y: gesture.dy };
      dragOffset.setValue({ x: gesture.dx, y: gesture.dy });
    },
    [dragOffset],
  );
  const handleRelease = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const row = Math.max(
        0,
        (item.row ?? 0) + Math.round(gesture.dy / Math.max(1, rowHeight)),
      );
      const col = Math.max(
        0,
        (item.col ?? 0) + getGridColumnDeltaFromDrag(gesture.dx, cellWidth, isRTL),
      );
      if (
        !onMove ||
        (row === (item.row ?? 0) && col === (item.col ?? 0)) ||
        !onMove(item, row, col)
      ) {
        resetDrag();
      }
    },
    [cellWidth, isRTL, item, onMove, resetDrag, rowHeight],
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
      style={[
        style,
        { transform: dragOffset.getTranslateTransform() },
        styles.editableItem,
      ]}
    >
      <View pointerEvents="none">{children}</View>
      {actions}
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {canMove ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("customization.dragItem")}
            {...dragResponder.panHandlers}
            className={`absolute ${leadingControlEdge} top-2 rounded-md bg-emerald-700 px-2 py-1`}
          >
            <Text className="text-xs font-semibold text-white">
              {t("customization.dragItem")}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("customization.hide")}
          disabled={!canHide}
          onPress={() => onHide?.(item)}
          className={`absolute ${trailingControlEdge} top-2 h-8 w-8 items-center justify-center rounded-full ${
            canHide ? "bg-red-600" : "bg-gray-400"
          }`}
        >
          <Text className="text-lg font-bold text-white">
            {t("customization.hideSymbol")}
          </Text>
        </Pressable>
        {resizeOptions.length > 1 ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("customization.resize")}
              onPress={() => setResizeMenuOpen((open) => !open)}
              className={`absolute ${trailingControlEdge} bottom-2 rounded-md bg-emerald-700 px-2 py-1`}
            >
              <Text className="text-xs font-semibold text-white">
                {t("customization.resize")}
              </Text>
            </Pressable>
            {resizeMenuOpen ? (
              <View
                className={`absolute ${trailingControlEdge} bottom-11 gap-1 rounded-lg bg-white p-2 shadow-lg dark:bg-zinc-900`}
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
                    className="rounded-md border border-gray-300 px-3 py-2 dark:border-zinc-600"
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
        className="absolute inset-0 rounded-xl border-2 border-emerald-500"
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  editableItem: {
    zIndex: 1,
  },
});

export default CustomizableGridItem;
