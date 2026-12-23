import { FocusHighlightProvider } from "@/src/components/FocusHighlight";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import useAddWater from "@/src/query/hooks/useAddWater";
import {
  getFirstParam,
  resolveAddWaterFocusSection,
} from "@/src/utils/navigation/focusTarget";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo } from "react";
import { AddWaterView, type AddWaterSubmitPayload } from "./AddWaterView";

const AddWater = () => {
  "use no memo";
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

  const handleSave = ({ amount }: AddWaterSubmitPayload) => {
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
  };

  return (
    <FocusHighlightProvider
      targetId={resolvedFocusSection ?? null}
      targetNonce={focusNonce}
    >
      <AddWaterView onSave={handleSave} />
    </FocusHighlightProvider>
  );
};

export default AddWater;
