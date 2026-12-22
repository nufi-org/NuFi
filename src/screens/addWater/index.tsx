import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { translateText } from "@/src/i18n";
import useAddWater from "@/src/query/hooks/useAddWater";
import {
  getFirstParam,
  resolveAddWaterFocusSection,
} from "@/src/utils/navigation/focusTarget";
import { router, useLocalSearchParams } from "expo-router";
import LottieView from "lottie-react-native";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { PanResponder, Pressable, Text, TextInput, View } from "react-native";
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

const clamp = (value: number, lowerBound = 0, upperBound = 1) => {
  "worklet";
  return Math.min(Math.max(lowerBound, value), upperBound);
};

const AnimatedLottieView = Animated.createAnimatedComponent(LottieView);
const AnimatedText = Animated.createAnimatedComponent(TextInput);

const AddWater = () => {
  "use no memo";
  const { t } = useTranslation();
  const {
    date: routeDateParam,
    focusSection: focusSectionParam,
    focusTs: focusTsParam,
  } = useLocalSearchParams<{
    date?: string | string[];
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const routeDate = Array.isArray(routeDateParam)
    ? routeDateParam[0]
    : routeDateParam;
  const resolvedFocusSection = useMemo(
    () => resolveAddWaterFocusSection(focusSectionParam),
    [focusSectionParam],
  );
  const focusNonce = useMemo(() => {
    if (!resolvedFocusSection) return null;
    return getFirstParam(focusTsParam) ?? resolvedFocusSection;
  }, [focusTsParam, resolvedFocusSection]);

  const { mutate } = useAddWater();
  const { initializeForDay, getSubmitPayload, resetToNow } =
    useEntryTimestamp();

  useEffect(() => {
    initializeForDay(routeDate);
    return () => {
      resetToNow();
    };
  }, [initializeForDay, resetToNow, routeDate]);

  const glassRatio = useSharedValue(0);
  const glassHeight = useSharedValue(0);
  const bounceShareValue = useSharedValue(1);

  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (event) => {
      const value = clamp(1 - event.nativeEvent.locationY / glassHeight.value);

      glassRatio.value = value;
    },
    onPanResponderRelease: (event) => {
      const value = clamp(1 - event.nativeEvent.locationY / glassHeight.value);
      glassRatio.value = withTiming(value);

      bounceShareValue.value = withSequence(
        withSpring(1.2, {
          damping: 10,
          stiffness: 100,
        }),
        withSpring(1, {
          damping: 3,
          stiffness: 200,
        }),
      );
    },
  });

  const glassFillingProgress = useAnimatedProps(() => {
    return {
      progress: glassRatio.value,
    };
  });

  const AmountTextProp = useAnimatedProps(() => {
    return {
      text: `${Math.round(glassRatio.value * 250)} ml`,
      defaultValue: "0 ml",
    };
  });

  const bounceAnimation = useAnimatedStyle(() => {
    return {
      transform: [
        {
          scale: bounceShareValue.value,
        },
      ],
    };
  });

  return (
    <FocusHighlightProvider
      targetId={resolvedFocusSection ?? null}
      targetNonce={focusNonce}
    >
      <View className="flex-1 bg-white p-4 dark:bg-black">
        <View className="z-20 flex-row items-center justify-between gap-2 pb-2">
          <Text className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            {t("consumedAt.chipLabel")}
          </Text>
          <ConsumedAtChip testID="add-water-consumed-at-chip" />
        </View>

        <View className="absolute inset-x-0 bottom-0 z-10 flex-1 items-center justify-center pb-4">
          <FocusHighlight id="water_intake" borderRadius={18}>
            <View className="flex-row items-center justify-center gap-4 px-2 py-1">
              <Animated.View style={[bounceAnimation]}>
                <Pressable
                  testID="add-water-submit-btn"
                  onPress={() => {
                    const amount = Math.round(glassRatio.value * 250);
                    if (amount > 0) {
                      const payload = getSubmitPayload();
                      mutate({
                        amount,
                        date: payload.date,
                        consumedAt: payload.consumedAt,
                        timezone: payload.timezone,
                        utcOffsetMinutes: payload.utcOffsetMinutes,
                      });
                    }
                    resetToNow();
                    router.back();
                  }}
                  className="z-30 h-20 w-36 flex-col items-center justify-center rounded-2xl border-2 border-white bg-lime-500 active:bg-lime-400 dark:border-black"
                >
                  <AnimatedText
                    editable={false}
                    className="w-16 text-center text-xl font-semibold dark:text-white"
                    animatedProps={AmountTextProp}
                  />
                  <Text className="text-center text-sm font-semibold text-white dark:text-white">
                    {translateText("Add ")}
                  </Text>
                </Pressable>
              </Animated.View>
              <Pressable
                testID="add-water-full-btn"
                onPress={() => {
                  // Reanimated shared values are intentionally mutated in event handlers.
                  // eslint-disable-next-line react-hooks/immutability
                  glassRatio.value = 1;
                }}
                className="h-20 w-24 flex-col items-center justify-center rounded-2xl border-2 border-white bg-lime-500 active:bg-lime-400 dark:border-black"
              >
                <Text className="text-center text-xl font-semibold text-white dark:text-white">
                  {translateText("Full ")}
                </Text>
              </Pressable>
            </View>
          </FocusHighlight>
        </View>
        <View className="flex items-center justify-center p-0">
          <AnimatedLottieView
            {...panResponder.panHandlers}
            source={require("../../assets/animations/water.json")}
            style={{
              width: "100%",
              height: "90%",
              aspectRatio: 1,
            }}
            resizeMode="cover"
            onLayout={(event) => {
              // console.log(event.nativeEvent.layout);
              glassHeight.value = event.nativeEvent.layout.height;
            }}
            animatedProps={glassFillingProgress}
            autoPlay={false}
          />
        </View>
      </View>
    </FocusHighlightProvider>
  );
};

export default AddWater;
