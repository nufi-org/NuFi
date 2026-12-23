import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  eachDayOfInterval,
  isSameDay,
  startOfDay,
  subDays,
} from "date-fns";
import type {
  FlatList,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import {
  getDatePickerLayoutMetrics,
  getInitialCenteredOffset,
  getPressedCenteredOffset,
} from "./layoutMetrics";

export const EXTEND_CHUNK_DAYS = 30;
const MIN_DATES_TO_EXTEND = 2;

const buildDateRange = (anchorDay: Date, daysAgo: number): Date[] => {
  const safeDaysAgo = Math.max(0, Math.floor(daysAgo));
  return eachDayOfInterval({
    start: subDays(anchorDay, safeDaysAgo),
    end: addDays(anchorDay, safeDaysAgo),
  });
};

export type UseDatePickerSliderParams = {
  daysAgo: number;
  onDateChange?: (date: Date) => void;
};

export const useDatePickerSlider = ({
  daysAgo,
  onDateChange,
}: UseDatePickerSliderParams) => {
  const flatListRef = useRef<FlatList<Date>>(null);
  const hasInitiallyCentered = useRef(false);
  const lastCenteredViewportWidth = useRef(0);
  const pendingPrependOffset = useRef<number | null>(null);
  const prependRafId = useRef<number | null>(null);
  const isExtendingPast = useRef(false);
  const isExtendingFuture = useRef(false);
  const isMountedRef = useRef(true);
  const prevDaysAgoRef = useRef(daysAgo);

  const [viewportWidth, setViewportWidth] = useState(0);
  const today = useMemo(() => startOfDay(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<Date>(today);
  const [dates, setDates] = useState<Date[]>(() =>
    buildDateRange(today, daysAgo),
  );

  const metrics = useMemo(
    () => getDatePickerLayoutMetrics(viewportWidth),
    [viewportWidth],
  );

  // Mirror frequently read values in refs so callbacks stay stable without stale closures
  const selectedDateRef = useRef(selectedDate);
  const datesRef = useRef(dates);
  const onDateChangeRef = useRef(onDateChange);
  const metricsRef = useRef(metrics);

  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  useEffect(() => {
    datesRef.current = dates;
  }, [dates]);

  useEffect(() => {
    onDateChangeRef.current = onDateChange;
  }, [onDateChange]);

  useEffect(() => {
    metricsRef.current = metrics;
  }, [metrics]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (prependRafId.current !== null) {
        cancelAnimationFrame(prependRafId.current);
        prependRafId.current = null;
      }
      pendingPrependOffset.current = null;
      isExtendingPast.current = false;
      isExtendingFuture.current = false;
    };
  }, []);

  // Reset range and centering flag if external `daysAgo` prop changes
  useEffect(() => {
    if (prevDaysAgoRef.current === daysAgo) {
      return;
    }
    prevDaysAgoRef.current = daysAgo;

    if (prependRafId.current !== null) {
      cancelAnimationFrame(prependRafId.current);
      prependRafId.current = null;
    }
    pendingPrependOffset.current = null;
    isExtendingPast.current = false;
    isExtendingFuture.current = false;
    hasInitiallyCentered.current = false;
    lastCenteredViewportWidth.current = 0;

    setSelectedDate(today);
    selectedDateRef.current = today;
    const nextRange = buildDateRange(today, daysAgo);
    datesRef.current = nextRange;
    setDates(nextRange);
  }, [daysAgo, today]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    setViewportWidth((currentWidth) =>
      Math.abs(currentWidth - nextWidth) < 1 ? currentWidth : nextWidth,
    );
  }, []);

  const handleSelectDate = useCallback(
    (date: Date) => {
      const currentSelected = selectedDateRef.current;
      const currentDates = datesRef.current;
      const currentMetrics = metricsRef.current;

      const targetDate =
        isSameDay(date, currentSelected) && !isSameDay(date, today)
          ? today
          : date;
      const index = currentDates.findIndex((entry) =>
        isSameDay(entry, targetDate),
      );

      selectedDateRef.current = targetDate;
      setSelectedDate(targetDate);
      onDateChangeRef.current?.(targetDate);

      if (index >= 0) {
        try {
          flatListRef.current?.scrollToIndex({
            index,
            animated: true,
            viewPosition: 0.5,
          });
        } catch {
          flatListRef.current?.scrollToOffset({
            offset: getPressedCenteredOffset(index, currentMetrics),
            animated: true,
          });
        }
      }
    },
    [today],
  );

  const handleScrollToIndexFailed = useCallback(
    ({ index }: { index: number }) => {
      flatListRef.current?.scrollToOffset({
        offset: getPressedCenteredOffset(index, metricsRef.current),
        animated: true,
      });
    },
    [],
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      if (
        !Number.isFinite(contentOffset.x) ||
        !Number.isFinite(layoutMeasurement.width) ||
        !Number.isFinite(contentSize.width)
      ) {
        return;
      }

      const currentDatesSnapshot = datesRef.current;
      if (currentDatesSnapshot.length < MIN_DATES_TO_EXTEND) {
        return;
      }

      const currentStep = metricsRef.current.step;
      const threshold = Math.max(currentStep * 2, layoutMeasurement.width * 0.15);

      if (
        contentOffset.x <= threshold &&
        Boolean(currentDatesSnapshot[0]) &&
        !isExtendingPast.current &&
        pendingPrependOffset.current === null &&
        prependRafId.current === null
      ) {
        isExtendingPast.current = true;
        pendingPrependOffset.current =
          Math.max(0, contentOffset.x) + currentStep * EXTEND_CHUNK_DAYS;
        setDates((currentDates) => {
          const firstDate = currentDates[0];
          if (!firstDate) {
            isExtendingPast.current = false;
            pendingPrependOffset.current = null;
            return currentDates;
          }
          const previousDates = Array.from(
            { length: EXTEND_CHUNK_DAYS },
            (_, index) => subDays(firstDate, EXTEND_CHUNK_DAYS - index),
          );
          return [...previousDates, ...currentDates];
        });
        return;
      }

      if (layoutMeasurement.width <= 0 || contentSize.width <= 0) {
        return;
      }

      const remainingScroll =
        contentSize.width - (contentOffset.x + layoutMeasurement.width);
      if (
        remainingScroll <= threshold &&
        Boolean(currentDatesSnapshot[currentDatesSnapshot.length - 1]) &&
        !isExtendingFuture.current
      ) {
        isExtendingFuture.current = true;
        setDates((currentDates) => {
          const lastDate = currentDates[currentDates.length - 1];
          if (!lastDate) {
            isExtendingFuture.current = false;
            return currentDates;
          }
          const nextDates = Array.from(
            { length: EXTEND_CHUNK_DAYS },
            (_, index) => addDays(lastDate, index + 1),
          );
          return [...currentDates, ...nextDates];
        });
      }
    },
    [],
  );

  useEffect(() => {
    if (pendingPrependOffset.current === null) {
      return;
    }
    if (prependRafId.current !== null) {
      cancelAnimationFrame(prependRafId.current);
      prependRafId.current = null;
    }

    const offset = pendingPrependOffset.current;
    pendingPrependOffset.current = null;

    prependRafId.current = requestAnimationFrame(() => {
      prependRafId.current = null;
      if (!isMountedRef.current) {
        isExtendingPast.current = false;
        return;
      }
      flatListRef.current?.scrollToOffset({
        offset,
        animated: false,
      });
      isExtendingPast.current = false;
    });
  }, [dates]);

  useEffect(() => {
    isExtendingFuture.current = false;
  }, [dates]);

  useEffect(() => {
    if (viewportWidth <= 0) {
      return;
    }
    if (pendingPrependOffset.current !== null || prependRafId.current !== null) {
      return;
    }
    if (
      hasInitiallyCentered.current &&
      lastCenteredViewportWidth.current === viewportWidth
    ) {
      return;
    }

    if (!hasInitiallyCentered.current) {
      const todayIndex = dates.findIndex((date) => isSameDay(date, today));
      if (todayIndex < 0) {
        return;
      }

      flatListRef.current?.scrollToOffset({
        offset: getInitialCenteredOffset(todayIndex, metrics),
        animated: false,
      });
      hasInitiallyCentered.current = true;
    } else {
      const selectedIndex = dates.findIndex((date) =>
        isSameDay(date, selectedDate),
      );
      if (selectedIndex < 0) {
        return;
      }

      flatListRef.current?.scrollToOffset({
        offset: getPressedCenteredOffset(selectedIndex, metrics),
        animated: false,
      });
    }

    lastCenteredViewportWidth.current = viewportWidth;
  }, [dates, metrics, selectedDate, today, viewportWidth]);

  return {
    flatListRef,
    today,
    selectedDate,
    dates,
    metrics,
    handleLayout,
    handleScroll,
    handleSelectDate,
    handleScrollToIndexFailed,
  };
};
