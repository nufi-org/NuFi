import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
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

const buildPreviousChunk = (firstDate: Date): Date[] =>
  Array.from({ length: EXTEND_CHUNK_DAYS }, (_, index) =>
    subDays(firstDate, EXTEND_CHUNK_DAYS - index),
  );

const buildNextChunk = (lastDate: Date): Date[] =>
  Array.from({ length: EXTEND_CHUNK_DAYS }, (_, index) =>
    addDays(lastDate, index + 1),
  );

export type UseDatePickerSliderParams = {
  daysAgo: number;
  onDateChange?: (date: Date) => void;
};

type DatePickerMetrics = ReturnType<typeof getDatePickerLayoutMetrics>;

interface DatePickerRuntimeRefs {
  flatListRef: MutableRefObject<FlatList<Date> | null>;
  isMountedRef: MutableRefObject<boolean>;
  isExtendingPast: MutableRefObject<boolean>;
  isExtendingFuture: MutableRefObject<boolean>;
  pendingPrependOffset: MutableRefObject<number | null>;
  prependRafId: MutableRefObject<number | null>;
  hasInitiallyCentered: MutableRefObject<boolean>;
  lastCenteredViewportWidth: MutableRefObject<number>;
  pendingResetDates: MutableRefObject<Date[] | null>;
}

const cancelPendingPrepend = ({
  pendingPrependOffset,
  prependRafId,
}: Pick<DatePickerRuntimeRefs, "pendingPrependOffset" | "prependRafId">): void => {
  if (prependRafId.current !== null) {
    cancelAnimationFrame(prependRafId.current);
    prependRafId.current = null;
  }
  pendingPrependOffset.current = null;
};

const useDatePickerRuntimeRefs = (): DatePickerRuntimeRefs => {
  const flatListRef = useRef<FlatList<Date>>(null);
  const isMountedRef = useRef(true);
  const isExtendingPast = useRef(false);
  const isExtendingFuture = useRef(false);
  const pendingPrependOffset = useRef<number | null>(null);
  const prependRafId = useRef<number | null>(null);
  const hasInitiallyCentered = useRef(false);
  const lastCenteredViewportWidth = useRef(0);
  const pendingResetDates = useRef<Date[] | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelPendingPrepend({ pendingPrependOffset, prependRafId });
      isExtendingPast.current = false;
      isExtendingFuture.current = false;
    };
  }, []);

  return {
    flatListRef,
    isMountedRef,
    isExtendingPast,
    isExtendingFuture,
    pendingPrependOffset,
    prependRafId,
    hasInitiallyCentered,
    lastCenteredViewportWidth,
    pendingResetDates,
  };
};

const useDatePickerState = (daysAgo: number) => {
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
  return {
    viewportWidth,
    setViewportWidth,
    today,
    selectedDate,
    setSelectedDate,
    dates,
    setDates,
    metrics,
  };
};

const useDatePickerMirrors = ({
  selectedDate,
  dates,
  onDateChange,
  metrics,
}: {
  selectedDate: Date;
  dates: Date[];
  onDateChange?: (date: Date) => void;
  metrics: DatePickerMetrics;
}) => {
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

  return { selectedDateRef, datesRef, onDateChangeRef, metricsRef };
};

const useDatePickerRangeReset = ({
  daysAgo,
  today,
  setSelectedDate,
  setDates,
  selectedDateRef,
  datesRef,
  runtimeRefs,
}: {
  daysAgo: number;
  today: Date;
  setSelectedDate: Dispatch<SetStateAction<Date>>;
  setDates: Dispatch<SetStateAction<Date[]>>;
  selectedDateRef: MutableRefObject<Date>;
  datesRef: MutableRefObject<Date[]>;
  runtimeRefs: DatePickerRuntimeRefs;
}) => {
  const prevDaysAgoRef = useRef(daysAgo);
  const {
    isExtendingPast: isExtendingPastRef,
    isExtendingFuture: isExtendingFutureRef,
    hasInitiallyCentered: hasInitiallyCenteredRef,
    lastCenteredViewportWidth: lastCenteredViewportWidthRef,
    pendingResetDates: pendingResetDatesRef,
    pendingPrependOffset: pendingPrependOffsetRef,
    prependRafId: prependRafIdRef,
  } = runtimeRefs;

  useEffect(() => {
    if (prevDaysAgoRef.current === daysAgo) return;
    prevDaysAgoRef.current = daysAgo;
    cancelPendingPrepend({
      pendingPrependOffset: pendingPrependOffsetRef,
      prependRafId: prependRafIdRef,
    });
    isExtendingPastRef.current = false;
    isExtendingFutureRef.current = false;
    hasInitiallyCenteredRef.current = false;
    lastCenteredViewportWidthRef.current = 0;
    setSelectedDate(today);
    selectedDateRef.current = today;
    const nextRange = buildDateRange(today, daysAgo);
    pendingResetDatesRef.current = nextRange;
    datesRef.current = nextRange;
    setDates(nextRange);
  }, [
    daysAgo, today, setSelectedDate, setDates, selectedDateRef, datesRef,
    isExtendingPastRef, isExtendingFutureRef, hasInitiallyCenteredRef,
    lastCenteredViewportWidthRef, pendingResetDatesRef, pendingPrependOffsetRef,
    prependRafIdRef,
  ]);
};

const resolveTargetDate = ({
  date,
  currentSelected,
  today,
}: {
  date: Date;
  currentSelected: Date;
  today: Date;
}): Date => {
  if (!isSameDay(date, currentSelected)) return date;
  if (isSameDay(date, today)) return date;
  return today;
};

const scrollToSelectedDate = ({
  flatListRef,
  index,
  metrics,
}: {
  flatListRef: DatePickerRuntimeRefs["flatListRef"];
  index: number;
  metrics: DatePickerMetrics;
}): void => {
  if (index < 0) return;
  try {
    flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
  } catch {
    flatListRef.current?.scrollToOffset({
      offset: getPressedCenteredOffset(index, metrics),
      animated: true,
    });
  }
};

const useDatePickerSelectionHandlers = ({
  today,
  setViewportWidth,
  setSelectedDate,
  selectedDateRef,
  datesRef,
  metricsRef,
  onDateChangeRef,
  runtimeRefs,
}: {
  today: Date;
  setViewportWidth: Dispatch<SetStateAction<number>>;
  setSelectedDate: Dispatch<SetStateAction<Date>>;
  selectedDateRef: MutableRefObject<Date>;
  datesRef: MutableRefObject<Date[]>;
  metricsRef: MutableRefObject<DatePickerMetrics>;
  onDateChangeRef: MutableRefObject<((date: Date) => void) | undefined>;
  runtimeRefs: DatePickerRuntimeRefs;
}) => {
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = event.nativeEvent.layout.width;
      setViewportWidth((currentWidth) =>
        Math.abs(currentWidth - nextWidth) < 1 ? currentWidth : nextWidth,
      );
    },
    [setViewportWidth],
  );

  const handleSelectDate = useCallback(
    (date: Date) => {
      const currentSelected = selectedDateRef.current;
      const currentDates = datesRef.current;
      const currentMetrics = metricsRef.current;
      const targetDate = resolveTargetDate({ date, currentSelected, today });
      const index = currentDates.findIndex((entry) => isSameDay(entry, targetDate));
      selectedDateRef.current = targetDate;
      setSelectedDate(targetDate);
      onDateChangeRef.current?.(targetDate);
      scrollToSelectedDate({ flatListRef: runtimeRefs.flatListRef, index, metrics: currentMetrics });
    },
    [today, onDateChangeRef, runtimeRefs, selectedDateRef, datesRef, metricsRef, setSelectedDate],
  );

  const handleScrollToIndexFailed = useCallback(
    ({ index }: { index: number }) => {
      runtimeRefs.flatListRef.current?.scrollToOffset({
        offset: getPressedCenteredOffset(index, metricsRef.current),
        animated: true,
      });
    },
    [metricsRef, runtimeRefs.flatListRef],
  );

  return { handleLayout, handleSelectDate, handleScrollToIndexFailed };
};

const hasInvalidScrollMetrics = ({
  contentOffsetX,
  layoutWidth,
  contentWidth,
}: {
  contentOffsetX: number;
  layoutWidth: number;
  contentWidth: number;
}): boolean => {
  if (!Number.isFinite(contentOffsetX)) return true;
  if (!Number.isFinite(layoutWidth)) return true;
  return !Number.isFinite(contentWidth);
};

const canStartPastExtension = ({
  contentOffsetX,
  threshold,
  firstDate,
  isExtendingPast,
  pendingPrependOffset,
  prependRafId,
}: {
  contentOffsetX: number;
  threshold: number;
  firstDate: Date | undefined;
  isExtendingPast: boolean;
  pendingPrependOffset: number | null;
  prependRafId: number | null;
}): boolean => {
  if (contentOffsetX > threshold) return false;
  if (!firstDate) return false;
  if (isExtendingPast) return false;
  if (pendingPrependOffset !== null) return false;
  return prependRafId === null;
};

const hasInvalidContentWidth = ({
  layoutWidth,
  contentWidth,
}: {
  layoutWidth: number;
  contentWidth: number;
}): boolean => {
  if (layoutWidth <= 0) return true;
  return contentWidth <= 0;
};

const canStartFutureExtension = ({
  remainingScroll,
  threshold,
  isExtendingFuture,
}: {
  remainingScroll: number;
  threshold: number;
  isExtendingFuture: boolean;
}): boolean => {
  if (remainingScroll > threshold) return false;
  return !isExtendingFuture;
};

const prependPastChunk = ({
  currentDates,
  runtimeRefs,
}: {
  currentDates: Date[];
  runtimeRefs: DatePickerRuntimeRefs;
}): Date[] => {
  const firstDate = currentDates[0];
  if (!firstDate) {
    runtimeRefs.isExtendingPast.current = false;
    runtimeRefs.pendingPrependOffset.current = null;
    return currentDates;
  }
  return [...buildPreviousChunk(firstDate), ...currentDates];
};

const appendFutureChunk = ({
  currentDates,
  runtimeRefs,
}: {
  currentDates: Date[];
  runtimeRefs: DatePickerRuntimeRefs;
}): Date[] => {
  const lastDate = currentDates[currentDates.length - 1];
  if (!lastDate) {
    runtimeRefs.isExtendingFuture.current = false;
    return currentDates;
  }
  return [...currentDates, ...buildNextChunk(lastDate)];
};

const handleDatePickerScroll = ({
  event,
  datesRef,
  metricsRef,
  setDates,
  runtimeRefs,
}: {
  event: NativeSyntheticEvent<NativeScrollEvent>;
  datesRef: MutableRefObject<Date[]>;
  metricsRef: MutableRefObject<DatePickerMetrics>;
  setDates: Dispatch<SetStateAction<Date[]>>;
  runtimeRefs: DatePickerRuntimeRefs;
}): void => {
  const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
  if (
    hasInvalidScrollMetrics({
      contentOffsetX: contentOffset.x,
      layoutWidth: layoutMeasurement.width,
      contentWidth: contentSize.width,
    })
  ) {
    return;
  }
  const snapshot = datesRef.current;
  if (snapshot.length < MIN_DATES_TO_EXTEND) return;
  const currentStep = metricsRef.current.step;
  const threshold = Math.max(currentStep * 2, layoutMeasurement.width * 0.15);
  if (
    canStartPastExtension({
      contentOffsetX: contentOffset.x,
      threshold,
      firstDate: snapshot[0],
      isExtendingPast: runtimeRefs.isExtendingPast.current,
      pendingPrependOffset: runtimeRefs.pendingPrependOffset.current,
      prependRafId: runtimeRefs.prependRafId.current,
    })
  ) {
    runtimeRefs.isExtendingPast.current = true;
    runtimeRefs.pendingPrependOffset.current =
      Math.max(0, contentOffset.x) + currentStep * EXTEND_CHUNK_DAYS;
    setDates((currentDates) => prependPastChunk({ currentDates, runtimeRefs }));
    return;
  }
  if (
    hasInvalidContentWidth({
      layoutWidth: layoutMeasurement.width,
      contentWidth: contentSize.width,
    })
  ) {
    return;
  }
  const remainingScroll =
    contentSize.width - (contentOffset.x + layoutMeasurement.width);
  const lastDate = snapshot[snapshot.length - 1];
  if (!lastDate) return;
  if (
    !canStartFutureExtension({
      remainingScroll,
      threshold,
      isExtendingFuture: runtimeRefs.isExtendingFuture.current,
    })
  ) {
    return;
  }
  runtimeRefs.isExtendingFuture.current = true;
  setDates((currentDates) => appendFutureChunk({ currentDates, runtimeRefs }));
};

const useDatePickerScrollHandler = ({
  datesRef,
  metricsRef,
  setDates,
  runtimeRefs,
}: {
  datesRef: MutableRefObject<Date[]>;
  metricsRef: MutableRefObject<DatePickerMetrics>;
  setDates: Dispatch<SetStateAction<Date[]>>;
  runtimeRefs: DatePickerRuntimeRefs;
}) => {
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      handleDatePickerScroll({ event, datesRef, metricsRef, setDates, runtimeRefs });
    },
    [datesRef, metricsRef, runtimeRefs, setDates],
  );
  return { handleScroll };
};

const useDatePickerChunkEffects = ({
  dates,
  runtimeRefs,
}: {
  dates: Date[];
  runtimeRefs: DatePickerRuntimeRefs;
}) => {
  const {
    pendingPrependOffset: pendingPrependOffsetRef,
    prependRafId: prependRafIdRef,
    isMountedRef,
    flatListRef,
    isExtendingPast: isExtendingPastRef,
    isExtendingFuture: isExtendingFutureRef,
  } = runtimeRefs;

  useEffect(() => {
    if (pendingPrependOffsetRef.current === null) return;
    if (prependRafIdRef.current !== null) {
      cancelAnimationFrame(prependRafIdRef.current);
      prependRafIdRef.current = null;
    }
    const offset = pendingPrependOffsetRef.current;
    pendingPrependOffsetRef.current = null;
    prependRafIdRef.current = requestAnimationFrame(() => {
      prependRafIdRef.current = null;
      if (!isMountedRef.current) {
        isExtendingPastRef.current = false;
        return;
      }
      flatListRef.current?.scrollToOffset({ offset, animated: false });
      isExtendingPastRef.current = false;
    });
  }, [dates, pendingPrependOffsetRef, prependRafIdRef, isMountedRef, flatListRef, isExtendingPastRef]);

  useEffect(() => {
    isExtendingFutureRef.current = false;
  }, [dates, isExtendingFutureRef]);
};

const isPrependInFlight = ({
  pendingPrependOffset,
  prependRafId,
}: Pick<DatePickerRuntimeRefs, "pendingPrependOffset" | "prependRafId">): boolean => {
  if (pendingPrependOffset.current !== null) return true;
  return prependRafId.current !== null;
};

const hasCenteredForViewport = ({
  hasInitiallyCentered,
  lastCenteredViewportWidth,
  viewportWidth,
}: {
  hasInitiallyCentered: boolean;
  lastCenteredViewportWidth: number;
  viewportWidth: number;
}): boolean => {
  if (!hasInitiallyCentered) return false;
  return lastCenteredViewportWidth === viewportWidth;
};

const centerInitialDate = ({
  dates,
  today,
  metrics,
  flatListRef,
}: {
  dates: Date[];
  today: Date;
  metrics: DatePickerMetrics;
  flatListRef: DatePickerRuntimeRefs["flatListRef"];
}): boolean => {
  const todayIndex = dates.findIndex((date) => isSameDay(date, today));
  if (todayIndex < 0) return false;
  flatListRef.current?.scrollToOffset({
    offset: getInitialCenteredOffset(todayIndex, metrics),
    animated: false,
  });
  return true;
};

const centerSelectedDate = ({
  dates,
  selectedDate,
  metrics,
  flatListRef,
}: {
  dates: Date[];
  selectedDate: Date;
  metrics: DatePickerMetrics;
  flatListRef: DatePickerRuntimeRefs["flatListRef"];
}): boolean => {
  const selectedIndex = dates.findIndex((date) => isSameDay(date, selectedDate));
  if (selectedIndex < 0) return false;
  flatListRef.current?.scrollToOffset({
    offset: getPressedCenteredOffset(selectedIndex, metrics),
    animated: false,
  });
  return true;
};

function shouldSkipCentering(params: {
  viewportWidth: number;
  dates: Date[];
  runtimeRefs: DatePickerRuntimeRefs;
}): boolean {
  const { viewportWidth, dates, runtimeRefs } = params;
  if (viewportWidth <= 0) return true;
  if (isPrependInFlight(runtimeRefs)) return true;
  const alreadyCentered = hasCenteredForViewport({
    hasInitiallyCentered: runtimeRefs.hasInitiallyCentered.current,
    lastCenteredViewportWidth: runtimeRefs.lastCenteredViewportWidth.current,
    viewportWidth,
  });
  if (alreadyCentered) return true;
  const pendingResetDates = runtimeRefs.pendingResetDates.current;
  if (pendingResetDates === null) return false;
  return dates !== pendingResetDates;
}

function centerTargetDate(params: {
  isInitial: boolean;
  dates: Date[];
  selectedDate: Date;
  today: Date;
  metrics: DatePickerMetrics;
  flatListRef: DatePickerRuntimeRefs["flatListRef"];
}): boolean {
  const { isInitial, dates, selectedDate, today, metrics, flatListRef } = params;
  if (isInitial) {
    return centerInitialDate({ dates, today, metrics, flatListRef });
  }
  return centerSelectedDate({ dates, selectedDate, metrics, flatListRef });
}

const runDatePickerCentering = ({
  viewportWidth,
  dates,
  metrics,
  selectedDate,
  today,
  runtimeRefs,
}: {
  viewportWidth: number;
  dates: Date[];
  metrics: DatePickerMetrics;
  selectedDate: Date;
  today: Date;
  runtimeRefs: DatePickerRuntimeRefs;
}): void => {
  if (shouldSkipCentering({ viewportWidth, dates, runtimeRefs })) return;
  runtimeRefs.pendingResetDates.current = null;
  const isInitial = !runtimeRefs.hasInitiallyCentered.current;
  const centered = centerTargetDate({
    isInitial,
    dates,
    selectedDate,
    today,
    metrics,
    flatListRef: runtimeRefs.flatListRef,
  });
  if (!centered) return;
  if (isInitial) runtimeRefs.hasInitiallyCentered.current = true;
  runtimeRefs.lastCenteredViewportWidth.current = viewportWidth;
};

const useDatePickerCenteringEffect = ({
  viewportWidth,
  dates,
  metrics,
  selectedDate,
  today,
  runtimeRefs,
}: {
  viewportWidth: number;
  dates: Date[];
  metrics: DatePickerMetrics;
  selectedDate: Date;
  today: Date;
  runtimeRefs: DatePickerRuntimeRefs;
}) => {
  useEffect(() => {
    runDatePickerCentering({
      viewportWidth,
      dates,
      metrics,
      selectedDate,
      today,
      runtimeRefs,
    });
  }, [dates, metrics, selectedDate, today, viewportWidth, runtimeRefs]);
};

export const useDatePickerSlider = ({
  daysAgo,
  onDateChange,
}: UseDatePickerSliderParams) => {
  const state = useDatePickerState(daysAgo);
  const runtimeRefs = useDatePickerRuntimeRefs();
  const mirrors = useDatePickerMirrors({
    selectedDate: state.selectedDate,
    dates: state.dates,
    onDateChange,
    metrics: state.metrics,
  });
  useDatePickerRangeReset({
    daysAgo,
    today: state.today,
    setSelectedDate: state.setSelectedDate,
    setDates: state.setDates,
    selectedDateRef: mirrors.selectedDateRef,
    datesRef: mirrors.datesRef,
    runtimeRefs,
  });
  const selectionHandlers = useDatePickerSelectionHandlers({
    today: state.today,
    setViewportWidth: state.setViewportWidth,
    setSelectedDate: state.setSelectedDate,
    selectedDateRef: mirrors.selectedDateRef,
    datesRef: mirrors.datesRef,
    metricsRef: mirrors.metricsRef,
    onDateChangeRef: mirrors.onDateChangeRef,
    runtimeRefs,
  });
  const { handleScroll } = useDatePickerScrollHandler({
    datesRef: mirrors.datesRef,
    metricsRef: mirrors.metricsRef,
    setDates: state.setDates,
    runtimeRefs,
  });
  useDatePickerChunkEffects({ dates: state.dates, runtimeRefs });
  useDatePickerCenteringEffect({
    viewportWidth: state.viewportWidth,
    dates: state.dates,
    metrics: state.metrics,
    selectedDate: state.selectedDate,
    today: state.today,
    runtimeRefs,
  });

  return {
    flatListRef: runtimeRefs.flatListRef,
    today: state.today,
    selectedDate: state.selectedDate,
    dates: state.dates,
    metrics: state.metrics,
    handleLayout: selectionHandlers.handleLayout,
    handleScroll,
    handleSelectDate: selectionHandlers.handleSelectDate,
    handleScrollToIndexFailed: selectionHandlers.handleScrollToIndexFailed,
  };
};
