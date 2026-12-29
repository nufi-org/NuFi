import { useCallback, useRef, useState } from "react";
import type PagerView from "react-native-pager-view";
import { ONBOARDING_SLIDES } from "./constants";

export const useOnboardingPager = () => {
  const [activeStep, setActiveStep] = useState<number>(0);
  const pagerRef = useRef<PagerView>(null);

  const handleSkip = useCallback(() => {
    pagerRef.current?.setPage(ONBOARDING_SLIDES.length - 1);
  }, []);

  const handleNext = useCallback(() => {
    if (activeStep < ONBOARDING_SLIDES.length - 1) {
      pagerRef.current?.setPage(activeStep + 1);
    }
  }, [activeStep]);

  const handlePrev = useCallback(() => {
    if (activeStep > 0) {
      pagerRef.current?.setPage(activeStep - 1);
    }
  }, [activeStep]);

  return {
    activeStep,
    setActiveStep,
    pagerRef,
    isLastSlide: activeStep === ONBOARDING_SLIDES.length - 1,
    handleSkip,
    handleNext,
    handlePrev,
  };
};
