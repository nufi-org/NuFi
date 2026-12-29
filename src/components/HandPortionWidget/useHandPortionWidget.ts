import { useCallback, useMemo, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import { useGlobalSearchParams, useSegments } from "expo-router";
import { buildRouteHref } from "@/src/utils/navigation/routeOrigin";
import Storage from "@/src/storage";
import type {
  CatalogHandEligibilityInput,
  HandCalibrationSession,
  HandSelectionSide,
} from "@/src/types/handCalibration";
import {
  SHADOW_MODE_PROMOTION_CONFIG,
  buildPlatformStorageCandidates,
  evaluateHandPortionEstimate,
  loadHandCalibrationSession,
  resolveStorageFallback,
  saveHandCalibrationSession,
  type FoodMeasurementRef,
  type FoodPreparationState,
  type HandPortionEstimateResult,
} from "@/src/utils/handCalibration";

export type HandPortionSize = "compact" | "half" | "full";

export type EligibleHandPortionEstimate = HandPortionEstimateResult & {
  unit: NonNullable<HandPortionEstimateResult["unit"]>;
};

export type ScaleFeedback = {
  kind: "accepted" | "outlier" | "invalid";
  val?: string;
  code?: number;
};

const resolveHandCalibrationDriver = () =>
  resolveStorageFallback(
    buildPlatformStorageCandidates({
      isWeb: Platform.OS === "web",
      storageKey: "HAND_CALIBRATION_STATE",
      mmkvDriver: {
        getItem: () => Storage.getItem("HAND_CALIBRATION_STATE"),
        setItem: (value: string) =>
          Storage.setItem("HAND_CALIBRATION_STATE", value),
        removeItem: () => Storage.removeItem("HAND_CALIBRATION_STATE"),
      },
    }),
  ).driver;

const loadCurrentHandSessionSnapshot = () =>
  loadHandCalibrationSession(resolveHandCalibrationDriver(), {
    nowIso: new Date().toISOString(),
    fallbackProfileLabel: "Default Profile",
  });

const persistUncontrolledSession = (nextSession: HandCalibrationSession): void => {
  const { history } = loadCurrentHandSessionSnapshot();
  saveHandCalibrationSession(resolveHandCalibrationDriver(), nextSession, history, {
    nowIso: nextSession.updatedAt,
  });
};

export const useHandPortionTheme = () => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRtl = i18n.dir() === "rtl";
  return { t, isDark, isRtl, textAlign: isRtl ? ("right" as const) : ("left" as const) };
};

export const useHandPortionChrome = (size: HandPortionSize) => {
  const { i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRtl = i18n.dir() === "rtl";
  const segments = useSegments();
  const globalSearchParams = useGlobalSearchParams();
  const currentReturnTo = useMemo(
    () => buildRouteHref(segments, globalSearchParams),
    [segments, globalSearchParams],
  );
  const { width: screenWidth } = useWindowDimensions();
  const isCompact = size === "compact" || screenWidth < 360;
  const textAlign = isRtl ? ("right" as const) : ("left" as const);
  const cardPadding = Math.round(Math.min(18, Math.max(12, screenWidth * 0.036)));
  return { isDark, isRtl, isCompact, textAlign, cardPadding, currentReturnTo };
};

export const useHandPortionSessionController = ({
  sessionProp,
  onSessionChange,
}: {
  sessionProp?: HandCalibrationSession;
  onSessionChange?: (nextSession: HandCalibrationSession) => void;
}) => {
  const [uncontrolledSession, setUncontrolledSession] = useState<HandCalibrationSession>(
    () => sessionProp ?? loadCurrentHandSessionSnapshot().session,
  );
  const activeSession = sessionProp ?? uncontrolledSession;
  const commitSessionUpdate = useCallback(
    (nextSession: HandCalibrationSession) => {
      if (!sessionProp) {
        setUncontrolledSession(nextSession);
        persistUncontrolledSession(nextSession);
      }
      onSessionChange?.(nextSession);
    },
    [sessionProp, onSessionChange],
  );
  return { activeSession, commitSessionUpdate };
};

export const useHandPortionSelectionState = (foodId: string) => {
  const [quantity, setQuantity] = useState(1);
  const [prepState, setPrepState] = useState<FoodPreparationState>("cooked");
  const [handSide, setHandSide] = useState<HandSelectionSide>("dominant");
  const [secondaryConfirmed, setSecondaryConfirmed] = useState(false);
  const [pendingSecondaryConfirm, setPendingSecondaryConfirm] = useState(false);
  const [showScalePanel, setShowScalePanel] = useState(false);
  const [scaleGramsInput, setScaleGramsInput] = useState("");
  const [scaleFeedback, setScaleFeedback] = useState<ScaleFeedback | null>(null);
  const [lastFeedbackContext, setLastFeedbackContext] = useState(
    `${foodId}:${handSide}`,
  );
  const feedbackContext = `${foodId}:${handSide}`;
  if (lastFeedbackContext !== feedbackContext) {
    setLastFeedbackContext(feedbackContext);
    if (scaleFeedback !== null) {
      setScaleFeedback(null);
    }
  }
  return {
    quantity,
    setQuantity,
    prepState,
    setPrepState,
    handSide,
    setHandSide,
    secondaryConfirmed,
    setSecondaryConfirmed,
    pendingSecondaryConfirm,
    setPendingSecondaryConfirm,
    showScalePanel,
    setShowScalePanel,
    scaleGramsInput,
    setScaleGramsInput,
    scaleFeedback,
    setScaleFeedback,
  };
};

export type HandPortionSelectionController = ReturnType<
  typeof useHandPortionSelectionState
>;

export const useHandPortionEstimate = ({
  food,
  measurements,
  activeSession,
  quantity,
  prepState,
  handSide,
  secondaryConfirmed,
}: {
  food: CatalogHandEligibilityInput;
  measurements?: readonly FoodMeasurementRef[];
  activeSession: HandCalibrationSession;
  quantity: number;
  prepState: FoodPreparationState;
  handSide: HandSelectionSide;
  secondaryConfirmed: boolean;
}): HandPortionEstimateResult =>
  useMemo(
    () =>
      evaluateHandPortionEstimate({
        food,
        measurements,
        session: activeSession,
        quantity,
        preparationState: prepState,
        handSelection: handSide,
        secondaryHandConfirmed: secondaryConfirmed,
        explicitlyPromoted:
          SHADOW_MODE_PROMOTION_CONFIG.caliperGateVerified &&
          !SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked,
        nowIso: new Date().toISOString(),
      }),
    [food, measurements, activeSession, quantity, prepState, handSide, secondaryConfirmed],
  );

export const isEligibleHandPortionEstimate = (
  estimate: HandPortionEstimateResult,
): estimate is EligibleHandPortionEstimate =>
  estimate.eligible && estimate.unit !== null;
