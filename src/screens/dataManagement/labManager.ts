import AsyncStorage from "@react-native-async-storage/async-storage";
import Storage from "@/src/storage";
import { clearStoredCalibrationState } from "@/src/screens/handCalibration/calibrationStorage";
import { resetUsdaDatabaseCache } from "@/src/utils/usda/usdaAssetAndChunkLoader";
import { clearAllNutritionLabRecords } from "@/src/utils/nutritionLabel/labSessionStore";
import type { DataOperationOutcome } from "./types";
import { createOutcome } from "./types";
import { prepareForDataMutation } from "./raceGuard";

export const NUTRITION_LAB_RECORDS_KEY = "@nufi/nutrition-label-lab/v1";

function errorMessageOr(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export const clearLabAndCalibrationData =
  async (): Promise<DataOperationOutcome> => {
    prepareForDataMutation();
    let deleted = 0;
    let failed = 0;
    let skipped = 0;
    const errors: string[] = [];

    try {
      const labResult = await clearAllNutritionLabRecords();
      deleted += labResult.deleted;
      failed += labResult.failed;
      if (labResult.error) errors.push(labResult.error);
    } catch (error) {
      failed += 1;
      errors.push(errorMessageOr(error, "lab_clear_failed"));
    }

    let hadCalibration = false;
    try {
      hadCalibration = Storage.getItem("HAND_CALIBRATION_STATE") !== undefined;
    } catch (error) {
      failed += 1;
      errors.push(
        errorMessageOr(error, "hand_calibration_read_failed"),
      );
    }
    try {
      clearStoredCalibrationState();
      Storage.removeItem("HAND_CALIBRATION_STATE");
      if (hadCalibration) deleted += 1;
    } catch (error) {
      failed += 1;
      errors.push(
        errorMessageOr(error, "hand_calibration_clear_failed"),
      );
    }

    try {
      await AsyncStorage.removeItem(NUTRITION_LAB_RECORDS_KEY);
    } catch {
      // The platform store may already be empty or unavailable.
    }

    try {
      resetUsdaDatabaseCache();
    } catch {
      skipped += 0;
    }

    return createOutcome({
      deleted,
      skipped,
      failed,
      ...(errors.length ? { errors } : {}),
    });
  };
