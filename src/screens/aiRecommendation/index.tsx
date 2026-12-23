import BlobAnim from "@/src/assets/animations/blob.json";
import AiRecommendationView from "@/src/components/AIRecommendation";
import { FocusHighlightProvider } from "@/src/components/FocusHighlight";
import useMeals from "@/src/query/hooks/useMeals";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import {
  getFirstParam,
  resolveAiRecommendationFocusSection,
} from "@/src/utils/navigation/focusTarget";
import { useProportionalScale } from "@/src/utils/scaling";
import { useLocalSearchParams } from "expo-router";
import LottieView from "lottie-react-native";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import Animated, {
  Easing,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

const MAX_ROTATING_IMAGES = 5;

const RotatingImage = ({
  initialDegree = 0,
  uri,
  boxSize,
}: {
  initialDegree?: number;
  uri?: string;
  boxSize: number;
}) => {
  const degree = useSharedValue(initialDegree);
  const thumbSize = Math.round(Math.max(40, Math.min(68, boxSize * 0.28)));

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${degree.value}deg` }],
  }));

  useEffect(() => {
    degree.value = withRepeat(
      withTiming(initialDegree + 360, {
        duration: 3000,
        easing: Easing.linear,
      }),
      -1,
    );
  }, [degree, initialDegree]);

  return (
    <Animated.View
      style={[
        {
          justifyContent: "center",
          alignItems: "center",
          width: boxSize,
          height: boxSize,
          position: "absolute",
          top: 0,
        },
        animatedStyle,
      ]}
    >
      {uri ? (
        <Animated.Image
          entering={SlideInDown.delay(initialDegree * 2)}
          source={{ uri }}
          style={{
            width: thumbSize,
            height: thumbSize,
            borderWidth: 1,
            borderColor: "#10B981",
            borderRadius: thumbSize / 2,
            marginTop: boxSize - thumbSize * 1.35,
            backgroundColor: "white",
          }}
        />
      ) : null}
    </Animated.View>
  );
};

const AiRecommendationScreen = () => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const params = useLocalSearchParams<{
    startDate?: string;
    endDate?: string;
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const focusSection = resolveAiRecommendationFocusSection(params.focusSection);
  const focusNonce = getFirstParam(params.focusTs) ?? (focusSection ?? null);
  const [showReport, setShowReport] = useState(() => Boolean(focusSection));
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);

  const todayIso = formatLocalDateKey(new Date());
  const effectiveDate =
    params.startDate && /^\d{4}-\d{2}-\d{2}/.test(params.startDate)
      ? params.startDate.slice(0, 10)
      : todayIso;
  const effectiveEndDate =
    params.endDate && /^\d{4}-\d{2}-\d{2}/.test(params.endDate)
      ? params.endDate.slice(0, 10)
      : effectiveDate;

  const { meals } = useMeals({
    startDate: effectiveDate,
    endDate: effectiveEndDate,
  });

  const loggedFoods = Object.entries(meals).flatMap(([mealType, items]) =>
    items.map((item) => ({ ...item, mealType })),
  );

  useEffect(() => {
    if (focusSection) {
      return;
    }
    const timer = setTimeout(() => {
      setShowReport(true);
    }, 950);
    return () => clearTimeout(timer);
  }, [focusSection]);

  const introBoxSize = Math.round(
    responsiveSize(220, { min: 150, max: 240 }),
  );

  if (focusSection || showReport) {
    return (
      <SafeAreaView
        edges={["bottom"]}
        className="flex-1 bg-gray-50 dark:bg-zinc-950"
      >
        <ScrollView
          ref={scrollViewRef}
          testID="ai-recommendation-scroll"
          showsVerticalScrollIndicator={false}
          contentContainerClassName="w-full max-w-3xl self-center p-4 pb-24"
        >
          <View ref={contentRef} collapsable={false}>
            <FocusHighlightProvider
              scrollViewRef={scrollViewRef}
              contentRef={contentRef}
              targetId={focusSection ?? null}
              targetNonce={focusNonce}
            >
              <AiRecommendationView date={effectiveDate} />
            </FocusHighlightProvider>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["bottom"]}
      className="flex-1 items-center justify-center bg-gray-50 p-6 dark:bg-zinc-950"
    >
      <View
        style={{
          width: introBoxSize,
          height: introBoxSize,
          borderRadius: 24,
          overflow: "hidden",
        }}
        className="items-center justify-center"
      >
        <LottieView
          source={BlobAnim}
          autoPlay
          loop
          speed={2.5}
          style={{
            position: "absolute",
            width: introBoxSize,
            height: introBoxSize,
          }}
          webStyle={{
            position: "absolute",
            width: introBoxSize,
            height: introBoxSize,
          }}
        />
        {loggedFoods.slice(0, MAX_ROTATING_IMAGES).map((item, index) => (
          <RotatingImage
            key={`${item.id}-${item.mealType}-${index}`}
            initialDegree={index * (360 / MAX_ROTATING_IMAGES)}
            uri={item.lowResImage}
            boxSize={introBoxSize}
          />
        ))}
      </View>

      <View className="mt-5 max-w-md items-center gap-1.5">
        <Text className="text-center text-xl font-extrabold text-gray-950 dark:text-white">
          {t("aiRecommendation.title")}
        </Text>
        <Text className="text-center text-sm text-gray-600 dark:text-gray-400">
          {t("aiRecommendation.description")}
        </Text>
        <Text className="text-center text-xs font-medium text-emerald-700 dark:text-emerald-400">
          {t("aiRecommendation.description2")}
        </Text>
      </View>

      <Pressable
        testID="ai-recommendation-skip-intro"
        accessibilityRole="button"
        onPress={() => setShowReport(true)}
        className="mt-6 rounded-xl border border-gray-300 bg-white px-4 py-2 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">
          {t("aiRecommendation.skipIntro")}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
};

export default AiRecommendationScreen;
