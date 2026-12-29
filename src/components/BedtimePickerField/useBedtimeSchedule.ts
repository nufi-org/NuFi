import { useMemo } from "react";
import { resolveCircadianSchedule } from "@/src/utils/aiRecommendations/circadianProfile";
import { getDeviceTimezone } from "./bedtimeModel";

interface UseBedtimeScheduleParams {
  value?: string | null;
  fallbackValue?: string | null;
}

export const useBedtimeSchedule = ({
  value,
  fallbackValue,
}: UseBedtimeScheduleParams) => {
  const deviceTimezone = useMemo(() => getDeviceTimezone(), []);
  const effectiveCandidate = value ?? fallbackValue ?? null;
  const resolvedSchedule = useMemo(
    () =>
      resolveCircadianSchedule({
        timezone: deviceTimezone,
        usualBedtime: effectiveCandidate,
      }),
    [deviceTimezone, effectiveCandidate],
  );
  return {
    resolvedSchedule,
    displayedHHMM: resolvedSchedule.bedLocalTime,
  };
};
