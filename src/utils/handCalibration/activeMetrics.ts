import type {
  HandCalibrationSession,
  HandMeasurementSet,
  HandSelectionSide,
  SecondaryHandMetrics,
} from "@/src/types/handCalibration";

export interface ResolveActiveMetricsOptions {
  /**
   * When explicitly false, a secondary-hand request remains on the dominant
   * hand even when secondary metrics are stored. Defaults to true.
   */
  secondaryConfirmed?: boolean;
}

export interface ResolvedActiveHandMetrics extends HandMeasurementSet {
  activeHand: HandSelectionSide;
  useSecondary: boolean;
  secondaryAvailable: boolean;
}

export const hasSecondaryHandMetrics = (
  secondary: SecondaryHandMetrics | undefined,
): boolean =>
  Boolean(
    secondary &&
      (secondary.palm || secondary.fist || secondary.thumb || secondary.cuppedHand),
  );

const isSecondaryHandActive = (
  requestedSide: HandSelectionSide,
  secondaryAvailable: boolean,
  secondaryConfirmed: boolean | undefined,
): boolean =>
  requestedSide === "secondary" && secondaryAvailable && secondaryConfirmed !== false;

const pickMetric = <T,>(useSecondary: boolean, secondaryMetric: T | undefined, dominant: T): T =>
  useSecondary && secondaryMetric ? secondaryMetric : dominant;

export const resolveActiveMetricsForHand = (
  session: Pick<HandCalibrationSession, "handMetrics">,
  requestedSide: HandSelectionSide = "dominant",
  options: ResolveActiveMetricsOptions = {},
): ResolvedActiveHandMetrics => {
  const { handMetrics } = session;
  const secondary = handMetrics.secondaryHandMetrics;
  const secondaryAvailable = hasSecondaryHandMetrics(secondary);
  const useSecondary = isSecondaryHandActive(
    requestedSide,
    secondaryAvailable,
    options.secondaryConfirmed,
  );

  return {
    activeHand: useSecondary ? "secondary" : "dominant",
    useSecondary,
    secondaryAvailable,
    palm: pickMetric(useSecondary, secondary?.palm, handMetrics.palm),
    fist: pickMetric(useSecondary, secondary?.fist, handMetrics.fist),
    thumb: pickMetric(useSecondary, secondary?.thumb, handMetrics.thumb),
    cuppedHand: pickMetric(useSecondary, secondary?.cuppedHand, handMetrics.cuppedHand),
  };
};
