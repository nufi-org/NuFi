import { add, eachDayOfInterval, format, sub } from "date-fns";
import { useMemo } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import Animated, {
  runOnJS,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { getDateLocale } from "@/src/i18n/dateLocale";
import { useSelectedLanguage } from "@/src/i18n";
import { useProportionalScale } from "@/src/utils/scaling";

function DateItem({
  date,
  languageCode,
  itemWidth,
  padding,
}: {
  date: Date;
  languageCode: string;
  itemWidth: number;
  padding: number;
}) {
  const { responsiveSize } = useProportionalScale();

  return (
    <View
      style={{
        marginHorizontal: padding / 2,
        width: itemWidth - 0.1,
        height: responsiveSize(96, { min: 88, max: 112 }),
      }}
    >
      <View className="flex-1 items-center justify-around rounded-lg border border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <Text className="text-xl font-bold text-black dark:text-white">
          {format(date, "dd")}
        </Text>
        <Text className="text-sm font-medium uppercase text-gray-500 dark:text-gray-400">
          {format(date, "EEE", { locale: getDateLocale(languageCode) })}
        </Text>
      </View>
    </View>
  );
}

const DatePicker = ({
  onDateChange,
}: {
  onDateChange: (date: Date) => void;
}) => {
  const languageCode = useSelectedLanguage();
  const { width } = useWindowDimensions();
  const { responsiveSize } = useProportionalScale();
  const itemCount = 5;
  const padding = responsiveSize(16, { min: 12, max: 20 });
  const totalPadding = padding * (itemCount + 1);
  const itemWidth = (width - totalPadding) / itemCount;
  const currentIndex = useSharedValue(0);

  const result: Date[] = useMemo(() => {
    const today = new Date();

    const year = today.getUTCFullYear();
    const month = today.getUTCMonth();
    const day = today.getUTCDate();

    const dateWithoutTime = new Date(Date.UTC(year, month, day));
    return eachDayOfInterval({
      start: sub(dateWithoutTime, { days: 30 }),
      end: add(dateWithoutTime, { days: 2 }),
    }).toReversed();
  }, []);

  const onDateChangeJS = () => {
    const selected = result[Math.round(currentIndex.value + 1)];
    if (selected) {
      onDateChange(selected);
    }
  };

  const scrollHandler = useAnimatedScrollHandler((event) => {
    const index = Math.floor(event.contentOffset.x / (itemWidth + padding / 2));
    currentIndex.value = Math.round(index);
  });

  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          width: itemWidth + 10,
          height: responsiveSize(106, { min: 96, max: 122 }),
          borderColor: "#9eddff",
          borderWidth: 3,
          borderRadius: 10,
          zIndex: 2,
          pointerEvents: "none",
        }}
      />
      <Animated.FlatList
        data={result}
        keyExtractor={(item) => item.toISOString()}
        renderItem={({ item }) => (
          <DateItem
            date={item}
            languageCode={languageCode}
            itemWidth={itemWidth}
            padding={padding}
          />
        )}
        horizontal
        decelerationRate="fast"
        inverted
        contentContainerStyle={{
          paddingHorizontal: padding / 2,
          paddingVertical: padding,
        }}
        snapToInterval={itemWidth + padding}
        showsHorizontalScrollIndicator={false}
        onScroll={scrollHandler}
        onMomentumScrollEnd={() => {
          runOnJS(onDateChangeJS)();
        }}
      />
    </View>
  );
};

export default DatePicker;
