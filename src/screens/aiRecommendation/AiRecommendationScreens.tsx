import BlobAnim from "@/src/assets/animations/blob.json";
import AiRecommendationView from "@/src/components/AIRecommendation";
import { FocusHighlightProvider } from "@/src/components/FocusHighlight";
import LottieView from "lottie-react-native";
import { useEffect, type ComponentRef } from "react";
import type { TFunction } from "i18next";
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

type LoggedFoodItem = {
  id: string | number;
  mealType: string;
  lowResImage?: string | null;
};

const RotatingImage = (props: {
  initialDegree?: number;
  uri?: string;
  boxSize: number;
}) => {
  const { initialDegree = 0, uri, boxSize } = props;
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

function AiIntroText(props: { t: TFunction }) {
  const { t } = props;
  return (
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
  );
}

export function AiRecommendationIntroScreen(props: {
  t: TFunction;
  introBoxSize: number;
  loggedFoods: LoggedFoodItem[];
  onSkip: () => void;
}) {
  const { t, introBoxSize, loggedFoods, onSkip } = props;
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
          style={{ position: "absolute", width: introBoxSize, height: introBoxSize }}
          webStyle={{ position: "absolute", width: introBoxSize, height: introBoxSize }}
        />
        {loggedFoods.slice(0, MAX_ROTATING_IMAGES).map((item, index) => (
          <RotatingImage
            key={`${item.id}-${item.mealType}-${index}`}
            initialDegree={index * (360 / MAX_ROTATING_IMAGES)}
            uri={item.lowResImage ?? undefined}
            boxSize={introBoxSize}
          />
        ))}
      </View>
      <AiIntroText t={t} />
      <Pressable
        testID="ai-recommendation-skip-intro"
        accessibilityRole="button"
        onPress={onSkip}
        className="mt-6 rounded-xl border border-gray-300 bg-white px-4 py-2 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">
          {t("aiRecommendation.skipIntro")}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

export function AiRecommendationReportScreen(props: {
  effectiveDate: string;
  focusSection: string | null | undefined;
  focusNonce: string | null;
  scrollViewRef: React.RefObject<ScrollViewInstance | null>;
  contentRef: React.RefObject<ComponentRef<typeof View> | null>;
}) {
  const { effectiveDate, focusSection, focusNonce, scrollViewRef, contentRef } =
    props;
  return (
    <SafeAreaView edges={["bottom"]} className="flex-1 bg-gray-50 dark:bg-zinc-950">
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
