import Stepper from "@/src/components/Stepper";
import { useColorScheme } from "nativewind";
import { useCallback, useMemo } from "react";
import { View } from "react-native";
import PagerView from "react-native-pager-view";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  OnboardingFooterActions,
  OnboardingHeaderBar,
  OnboardingIntroSlide,
} from "./components/OnboardingChrome";
import { OnboardingMeasurementsSlide } from "./components/OnboardingMeasurementsSlide";
import { ONBOARDING_SLIDES } from "./constants";
import { useOnboardingFlow } from "./useOnboardingFlow";

const STEP_LABELS = ONBOARDING_SLIDES.map((_, index) => (index + 1).toString());

const Onboarding = () => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const flow = useOnboardingFlow();
  const { pagerRef, setActiveStep } = flow;

  const handlePageSelected = useCallback(
    (event: { nativeEvent: { position: number } }) => {
      setActiveStep(event.nativeEvent.position);
    },
    [setActiveStep],
  );

  const slides = useMemo(
    () =>
      ONBOARDING_SLIDES.map((slide, index) =>
        slide.isMeasurements ? (
          <OnboardingMeasurementsSlide
            key={slide.id || index}
            slide={slide}
            gender={flow.gender}
            activityLevel={flow.activityLevel}
            goal={flow.goal}
            goalPace={flow.goalPace}
            weightUnit={flow.weightUnit}
            heightUnit={flow.heightUnit}
            ageUnit={flow.ageUnit}
            weightOptions={flow.weightOptions}
            heightOptions={flow.heightOptions}
            ageOptions={flow.ageOptions}
            selectedWeightDisplayValue={flow.selectedWeightDisplayValue}
            selectedHeightDisplayValue={flow.selectedHeightDisplayValue}
            selectedAgeDisplayValue={flow.selectedAgeDisplayValue}
            activeUnitSelector={flow.activeUnitSelector}
            onToggleUnitSelector={flow.toggleUnitSelector}
            onGenderSelect={flow.handleGenderSelect}
            onWeightSelect={flow.handleWeightSelect}
            onHeightSelect={flow.handleHeightSelect}
            onAgeSelect={flow.handleAgeSelect}
            onWeightUnitChange={flow.handleWeightUnitChange}
            onHeightUnitChange={flow.handleHeightUnitChange}
            onAgeUnitChange={flow.handleAgeUnitChange}
            onActivitySelect={flow.handleActivitySelect}
            onGoalSelect={flow.handleGoalSelect}
            onGoalPaceSelect={flow.handleGoalPaceSelect}
          />
        ) : (
          <OnboardingIntroSlide key={slide.id || index} slide={slide} />
        ),
      ),
    [flow],
  );

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
      <View
        style={{ direction: flow.isRTL ? "rtl" : "ltr" }}
        className="flex-1 bg-white dark:bg-black"
      >
        <View className="flex-1 px-4 pb-3 pt-2">
          <OnboardingHeaderBar
            activeStep={flow.activeStep}
            totalSteps={ONBOARDING_SLIDES.length}
            isLastSlide={flow.isLastSlide}
            isRTL={flow.isRTL}
            isDark={isDark}
            onSkip={flow.handleSkip}
          />

          <PagerView
            testID="onboarding-pager"
            ref={pagerRef}
            initialPage={0}
            style={{ flex: 1 }}
            onPageSelected={handlePageSelected}
          >
            {slides}
          </PagerView>

          <View className="items-center pt-2">
            <Stepper steps={STEP_LABELS} activeStep={flow.activeStep} />
          </View>

          <OnboardingFooterActions
            activeStep={flow.activeStep}
            isLastSlide={flow.isLastSlide}
            isSubmitting={flow.isSubmitting}
            isRTL={flow.isRTL}
            isDark={isDark}
            onPrev={flow.handlePrev}
            onNext={flow.handleNext}
            onFinish={flow.handleFinishAndStart}
          />
        </View>
      </View>
    </SafeAreaView>
  );
};

export default Onboarding;
