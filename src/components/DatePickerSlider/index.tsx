import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  addDays,
  eachDayOfInterval,
  format,
  isSameDay,
  startOfDay,
  subDays,
} from "date-fns";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useTranslation } from "react-i18next";
import { DatePickerSliderProps } from "./types";

const DatePickerSlider = ({
  daysAgo = 30,
  onDateChange,
}: DatePickerSliderProps) => {
  const { i18n } = useTranslation();
  const isRTL =
    typeof i18n.dir === "function"
      ? i18n.dir() === "rtl"
      : Boolean(i18n.language?.toLowerCase().startsWith("ar"));
  const flatListRef = useRef<FlatList<Date>>(null);
  const hasInitiallyCentered = useRef(false);
  const lastCenteredViewportWidth = useRef(0);
  const pendingPrependOffset = useRef<number | null>(null);
  const isExtendingPast = useRef(false);
  const isExtendingFuture = useRef(false);
  const [viewportWidth, setViewportWidth] = useState(0);
  const today = useMemo(() => startOfDay(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<Date>(today);

  const initialDates = useMemo(
    () =>
      eachDayOfInterval({
        start: subDays(today, daysAgo),
        end: addDays(today, daysAgo),
      }),
    [daysAgo, today],
  );
  const [dates, setDates] = useState<Date[]>(initialDates);

  const visibleItemCount =
    viewportWidth >= 900
      ? 9
      : viewportWidth >= 600
        ? 7
        : viewportWidth >= 360
          ? 5
          : 5;
  const gap = viewportWidth < 360 ? 4 : viewportWidth < 600 ? 6 : 8;
  const horizontalPadding = viewportWidth < 360 ? 8 : 12;
  const calculatedItemWidth =
    viewportWidth > 0
      ? (viewportWidth - horizontalPadding * 2 - gap * (visibleItemCount - 1)) /
        visibleItemCount
      : 56;
  const itemWidth = Math.max(40, Math.min(76, calculatedItemWidth));
  const itemHeight = viewportWidth < 400 ? 64 : 72;
  const step = itemWidth + gap;
  const contentSidePadding =
    viewportWidth > 0
      ? Math.max(0, (viewportWidth - itemWidth) / 2)
      : horizontalPadding;
  const getInitialCenteredOffset = useCallback(
    (index: number) =>
      Math.max(0, index * step - contentSidePadding - itemWidth / 4),
    [contentSidePadding, itemWidth, step],
  );
  const getPressedCenteredOffset = useCallback(
    (index: number) => Math.max(0, index * step),
    [step],
  );
  const handleSelectDate = (date: Date) => {
    const targetDate =
      isSameDay(date, selectedDate) && !isSameDay(date, today) ? today : date;
    const index = dates.findIndex((entry) => isSameDay(entry, targetDate));

    setSelectedDate(targetDate);
    onDateChange?.(targetDate);

    if (index >= 0) {
      try {
        flatListRef.current?.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0.5,
        });
      } catch {
        flatListRef.current?.scrollToOffset({
          offset: getPressedCenteredOffset(index),
          animated: true,
        });
      }
    }
  };

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const threshold = Math.max(step * 2, layoutMeasurement.width * 0.15);

      if (contentOffset.x <= threshold && !isExtendingPast.current) {
        isExtendingPast.current = true;
        pendingPrependOffset.current = contentOffset.x + step * 30;
        setDates((currentDates) => {
          const firstDate = currentDates[0];
          const previousDates = Array.from({ length: 30 }, (_, index) =>
            subDays(firstDate, 30 - index),
          );
          return [...previousDates, ...currentDates];
        });
        return;
      }

      const remainingScroll =
        contentSize.width - (contentOffset.x + layoutMeasurement.width);
      if (remainingScroll <= threshold && !isExtendingFuture.current) {
        isExtendingFuture.current = true;
        setDates((currentDates) => {
          const lastDate = currentDates[currentDates.length - 1];
          const nextDates = Array.from({ length: 30 }, (_, index) =>
            addDays(lastDate, index + 1),
          );
          return [...currentDates, ...nextDates];
        });
      }
    },
    [step],
  );

  useEffect(() => {
    if (pendingPrependOffset.current === null) {
      return;
    }

    const offset = pendingPrependOffset.current;
    pendingPrependOffset.current = null;
    isExtendingPast.current = false;
    requestAnimationFrame(() => {
      flatListRef.current?.scrollToOffset({
        offset,
        animated: false,
      });
    });
  }, [dates]);

  useEffect(() => {
    isExtendingFuture.current = false;
  }, [dates]);

  useEffect(() => {
    if (viewportWidth <= 0) {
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
        offset: getInitialCenteredOffset(todayIndex),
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
        offset: getPressedCenteredOffset(selectedIndex),
        animated: false,
      });
    }

    lastCenteredViewportWidth.current = viewportWidth;
  }, [
    dates,
    getInitialCenteredOffset,
    getPressedCenteredOffset,
    selectedDate,
    today,
    viewportWidth,
  ]);

  return (
    <View
      className="w-full"
      style={{
        alignSelf: "stretch",
        maxWidth: "100%",
        minWidth: 0,
        overflow: "hidden",
        width: "100%",
      }}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        setViewportWidth((currentWidth) =>
          Math.abs(currentWidth - nextWidth) < 1 ? currentWidth : nextWidth,
        );
      }}
    >
      <FlatList<Date>
        ref={flatListRef}
        data={dates}
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={handleScroll}
        initialScrollIndex={0}
        getItemLayout={(_, index) => ({
          length: step,
          offset: contentSidePadding + index * step,
          index,
        })}
        style={{ direction: "ltr", flexGrow: 0, minWidth: 0, width: "100%" }}
        contentContainerStyle={{
          alignItems: "center",
          direction: "ltr",
          gap,
          paddingHorizontal: contentSidePadding,
          paddingVertical: 4,
        }}
        keyExtractor={(date) => date.toISOString()}
        onScrollToIndexFailed={({ index }) => {
          flatListRef.current?.scrollToOffset({
            offset: getPressedCenteredOffset(index),
            animated: true,
          });
        }}
        renderItem={({ item: date }) => {
          const isSelected = isSameDay(date, selectedDate);
          const isCurrentToday = isSameDay(date, today);

          return (
            <Pressable
              key={date.toISOString()}
              accessibilityRole="button"
              accessibilityLabel={format(date, "PPPP", {
                locale: getDateLocale(i18n.language),
              })}
              accessibilityState={{ selected: isSelected }}
              onPress={() => handleSelectDate(date)}
              style={{
                direction: isRTL ? "rtl" : "ltr",
                height: itemHeight,
                width: itemWidth,
                transform: [{ translateY: isSelected ? -4 : 0 }],
                zIndex: isSelected ? 10 : 1,
              }}
              className={`items-center justify-center rounded-2xl border ${
                isSelected
                  ? "border-emerald-600 bg-emerald-600 shadow-md dark:border-emerald-500 dark:bg-emerald-500"
                  : isCurrentToday
                    ? "border-emerald-500/60 bg-emerald-100 dark:border-emerald-400/60 dark:bg-emerald-900/60"
                    : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
              }`}
            >
              <Text
                className={`text-[11px] font-semibold ${
                  isSelected
                    ? "text-white"
                    : isCurrentToday
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {format(date, "EEE", {
                  locale: getDateLocale(i18n.language),
                })}
              </Text>
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className={`mt-0.5 text-base font-extrabold ${
                  isSelected
                    ? "text-white"
                    : isCurrentToday
                      ? "text-emerald-800 dark:text-emerald-200"
                      : "text-gray-900 dark:text-white"
                }`}
              >
                {format(date, "dd")}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
};

export default DatePickerSlider;
