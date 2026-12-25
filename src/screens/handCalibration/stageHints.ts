import type { HandCalibrationSession } from "@/src/types/handCalibration";

export const buildCardStageHint = (
  method: HandCalibrationSession["screenCalibration"]["method"],
  dwellMs: number,
): { key: string; params?: Record<string, number> } =>
  method === "card_touch"
    ? {
        key: "handCalibration.calibration.touchHint",
        params: { ms: dwellMs },
      }
    : { key: "handCalibration.flow.screenStepHint" };
