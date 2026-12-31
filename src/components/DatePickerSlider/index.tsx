import { useCallback, useMemo } from "react";
import { FlatList, useWindowDimensions, View } from "react-native";
import { format, isSameDay } from "date-fns";
import { useTranslation } from "react-i18next";
import { getDateLocale } from "@/src/i18n/dateLocale";
import { DatePickerDayItem } from "./DatePickerDayItem";
import { DatePickerSliderProps } from "./types";
import { useDatePickerSlider } from "./useDatePickerSlider";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { getDatePickerLayoutMetrics } from "./layoutMetrics";

const keyExtractor = (date: Date) => format(date, "yyyy-MM-dd");

const DatePickerSlider = ({
  daysAgo = 30,
  onDateChange,
}: DatePickerSliderProps) => {
  const { i18n } = useTranslation();
  const isRTL =
    typeof i18n.dir === "function"
      ? i18n.dir() === "rtl"
      : Boolean(i18n.language?.toLowerCase().startsWith("ar"));
  const dateLocale = useMemo(
    () => getDateLocale(i18n.language),
    [i18n.language],
  );
  const { width: windowWidth } = useWindowDimensions();
  const tokens = useModeTokens();
  const reservedHeight = useMemo(
    () =>
      getDatePickerLayoutMetrics(Math.max(0, windowWidth - 24)).itemHeight + 8,
    [windowWidth],
  );

  const {
    flatListRef,
    today,
    selectedDate,
    dates,
    metrics,
    handleLayout,
    handleScroll,
    handleSelectDate,
    handleScrollToIndexFailed,
  } = useDatePickerSlider({ daysAgo, onDateChange });

  const getItemLayout = useCallback(
    (_: ArrayLike<Date> | null | undefined, index: number) => ({
      length: metrics.itemWidth,
      offset: metrics.contentSidePadding + index * metrics.step,
      index,
    }),
    [metrics.contentSidePadding, metrics.itemWidth, metrics.step],
  );

  const renderItem = useCallback(
    ({ item: date }: { item: Date }) => (
      <DatePickerDayItem
        date={date}
        isSelected={isSameDay(date, selectedDate)}
        isCurrentToday={isSameDay(date, today)}
        isRTL={isRTL}
        locale={dateLocale}
        itemWidth={metrics.itemWidth}
        itemHeight={metrics.itemHeight}
        onPress={() => handleSelectDate(date)}
      />
    ),
    [
      dateLocale,
      handleSelectDate,
      isRTL,
      metrics.itemHeight,
      metrics.itemWidth,
      selectedDate,
      today,
    ],
  );

  return (
    <View
      className="w-full"
      style={{
        alignSelf: "stretch",
        maxWidth: "100%",
        minWidth: 0,
        overflow: "hidden",
        width: "100%",
        height: reservedHeight,
        direction: tokens.direction,
      }}
      onLayout={handleLayout}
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
        getItemLayout={getItemLayout}
        style={{ direction: "ltr", flexGrow: 0, minWidth: 0, width: "100%" }}
        contentContainerStyle={{
          alignItems: "center",
          direction: "ltr",
          gap: metrics.gap,
          paddingHorizontal: metrics.contentSidePadding,
          paddingVertical: tokens.spacing.xs,
        }}
        keyExtractor={keyExtractor}
        onScrollToIndexFailed={handleScrollToIndexFailed}
        renderItem={renderItem}
      />
    </View>
  );
};

export default DatePickerSlider;
