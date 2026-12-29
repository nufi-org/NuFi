import type { WheelPickerOption } from "@/src/utils/measurementUnits";
import { useCallback, useEffect, useMemo, useRef, type MutableRefObject } from "react";
import {
  FlatList,
  Platform,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import {
  resolveClampedWheelIndex,
  resolveSelectedWheelIndex,
  shouldCommitDragScroll,
  shouldSkipWheelSync,
} from "./verticalWheelPickerModel";

const useWheelTimers = (
  isProgrammaticScrollRef: MutableRefObject<boolean>,
) => {
  const webScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetProgrammaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearPendingTimers = useCallback(() => {
    if (webScrollTimerRef.current) {
      clearTimeout(webScrollTimerRef.current);
      webScrollTimerRef.current = null;
    }
    if (resetProgrammaticTimerRef.current) {
      clearTimeout(resetProgrammaticTimerRef.current);
      resetProgrammaticTimerRef.current = null;
    }
  }, []);
  const scheduleProgrammaticReset = useCallback(
    (delayMs: number) => {
      if (resetProgrammaticTimerRef.current) {
        clearTimeout(resetProgrammaticTimerRef.current);
      }
      resetProgrammaticTimerRef.current = setTimeout(() => {
        isProgrammaticScrollRef.current = false;
        resetProgrammaticTimerRef.current = null;
      }, delayMs);
    },
    [isProgrammaticScrollRef],
  );
  return { webScrollTimerRef, clearPendingTimers, scheduleProgrammaticReset };
};

const useWheelSyncEffect = ({
  unitKey,
  itemHeight,
  selectedIndex,
  listRef,
  isProgrammaticScrollRef,
  lastUnitKeyRef,
  skipNextEffectRef,
  clearPendingTimers,
  scheduleProgrammaticReset,
}: {
  unitKey: string;
  itemHeight: number;
  selectedIndex: number;
  listRef: MutableRefObject<FlatList<WheelPickerOption> | null>;
  isProgrammaticScrollRef: MutableRefObject<boolean>;
  lastUnitKeyRef: MutableRefObject<string>;
  skipNextEffectRef: MutableRefObject<boolean>;
  clearPendingTimers: () => void;
  scheduleProgrammaticReset: (delayMs: number) => void;
}) => {
  useEffect(() => {
    const unitChanged = lastUnitKeyRef.current !== unitKey;
    lastUnitKeyRef.current = unitKey;
    if (unitChanged) clearPendingTimers();
    if (shouldSkipWheelSync(skipNextEffectRef.current, unitChanged)) {
      skipNextEffectRef.current = false;
      return;
    }
    skipNextEffectRef.current = false;
    isProgrammaticScrollRef.current = true;
    const targetOffset = selectedIndex * itemHeight;
    const frame = requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
      scheduleProgrammaticReset(120);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    clearPendingTimers, itemHeight, scheduleProgrammaticReset,
    selectedIndex, unitKey, lastUnitKeyRef, listRef,
    isProgrammaticScrollRef, skipNextEffectRef,
  ]);
  useEffect(() => {
    return () => {
      clearPendingTimers();
    };
  }, [clearPendingTimers]);
};

const useWheelScrollHandlers = ({
  options,
  selectedValue,
  onValueChange,
  itemHeight,
  listRef,
  isProgrammaticScrollRef,
  skipNextEffectRef,
  webScrollTimerRef,
  commitOffset,
  scheduleProgrammaticReset,
}: {
  options: WheelPickerOption[];
  selectedValue: number;
  onValueChange: (value: number) => void;
  itemHeight: number;
  listRef: MutableRefObject<FlatList<WheelPickerOption> | null>;
  isProgrammaticScrollRef: MutableRefObject<boolean>;
  skipNextEffectRef: MutableRefObject<boolean>;
  webScrollTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  commitOffset: (offsetY: number, snapAnimated?: boolean) => void;
  scheduleProgrammaticReset: (delayMs: number) => void;
}) => {
  const handleMomentumScrollEnd = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    if (isProgrammaticScrollRef.current) return;
    commitOffset(event.nativeEvent.contentOffset.y);
  };
  const handleScrollEndDrag = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    if (isProgrammaticScrollRef.current) return;
    const velocityY = Math.abs(event.nativeEvent.velocity?.y ?? 0);
    if (shouldCommitDragScroll(velocityY, Platform.OS)) {
      commitOffset(event.nativeEvent.contentOffset.y);
    }
  };
  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Platform.OS !== "web" || isProgrammaticScrollRef.current) return;
    const offsetY = event.nativeEvent.contentOffset.y;
    if (webScrollTimerRef.current) {
      clearTimeout(webScrollTimerRef.current);
    }
    webScrollTimerRef.current = setTimeout(() => {
      if (!isProgrammaticScrollRef.current) {
        commitOffset(offsetY, true);
      }
    }, 100);
  };
  const handleItemPress = (index: number, value: number) => {
    isProgrammaticScrollRef.current = true;
    listRef.current?.scrollToOffset({
      offset: index * itemHeight,
      animated: true,
    });
    scheduleProgrammaticReset(180);
    if (value !== selectedValue) {
      skipNextEffectRef.current = true;
      onValueChange(value);
    }
  };
  return { handleMomentumScrollEnd, handleScrollEndDrag, handleScroll, handleItemPress };
};

export const useVerticalWheelPicker = ({
  options,
  selectedValue,
  onValueChange,
  unitKey,
  itemHeight,
}: {
  options: WheelPickerOption[];
  selectedValue: number;
  onValueChange: (value: number) => void;
  unitKey: string;
  itemHeight: number;
}) => {
  const listRef = useRef<FlatList<WheelPickerOption>>(null);
  const isProgrammaticScrollRef = useRef(false);
  const lastUnitKeyRef = useRef<string>(unitKey);
  const skipNextEffectRef = useRef<boolean>(false);
  const {
    webScrollTimerRef,
    clearPendingTimers,
    scheduleProgrammaticReset,
  } = useWheelTimers(isProgrammaticScrollRef);
  const selectedIndex = useMemo(
    () => resolveSelectedWheelIndex(options, selectedValue),
    [options, selectedValue],
  );

  const commitOffset = useCallback(
    (offsetY: number, snapAnimated = false) => {
      if (options.length === 0) return;
      const clampedIndex = resolveClampedWheelIndex(offsetY, itemHeight, options.length);
      if (snapAnimated) {
        isProgrammaticScrollRef.current = true;
        listRef.current?.scrollToOffset({
          offset: clampedIndex * itemHeight,
          animated: true,
        });
        scheduleProgrammaticReset(140);
      }
      const nextOption = options[clampedIndex];
      if (!nextOption) return;
      if (nextOption.value === selectedValue) return;
      skipNextEffectRef.current = true;
      onValueChange(nextOption.value);
    },
    [itemHeight, onValueChange, options, scheduleProgrammaticReset, selectedValue],
  );

  useWheelSyncEffect({
    unitKey, itemHeight, selectedIndex, listRef,
    isProgrammaticScrollRef, lastUnitKeyRef, skipNextEffectRef,
    clearPendingTimers,
    scheduleProgrammaticReset,
  });
  const handlers = useWheelScrollHandlers({
    options, selectedValue, onValueChange, itemHeight, listRef,
    isProgrammaticScrollRef, skipNextEffectRef,
    webScrollTimerRef,
    commitOffset, scheduleProgrammaticReset,
  });

  return {
    listRef,
    selectedIndex,
    containerHeight: itemHeight * 3,
    ...handlers,
  };
};
