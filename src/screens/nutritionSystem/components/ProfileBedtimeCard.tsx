import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import BedtimePickerField from "@/src/components/BedtimePickerField";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { resolveCircadianSchedule } from "@/src/utils/aiRecommendations/circadianProfile";
import { CollapsibleCard } from "./FormControls";

interface ProfileBedtimeCardProps {
  focusId: "standard-bedtime" | "recommended-bedtime";
  testIDPrefix: string;
  expandTrigger?: string | null;
}

const ProfileBedtimeCard = memo(function ProfileBedtimeCard({
  focusId,
  testIDPrefix,
  expandTrigger,
}: ProfileBedtimeCardProps) {
  const { t } = useTranslation();
  const usualBedtime = useNutritionSystemStore(
    (s) => s.state.profile.usualBedtime,
  );
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);

  const deviceTimezone = useMemo(() => {
    try {
      return typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
        : null;
    } catch {
      return null;
    }
  }, []);

  const cityDefaultBedtime = useMemo(
    () => resolveCircadianSchedule({ timezone: deviceTimezone }).bedLocalTime,
    [deviceTimezone],
  );

  const summaryText = usualBedtime
    ? t("nutritionSystem.bedtime.customActive", { time: usualBedtime })
    : t("nutritionSystem.bedtime.inheritedFromCity", {
        time: cityDefaultBedtime,
      });

  return (
    <FocusHighlight id={focusId}>
      <CollapsibleCard
        testID={`${testIDPrefix}-collapsible`}
        title={t("nutritionSystem.bedtime.title")}
        subtitle={t("nutritionSystem.bedtime.profileSubtitle")}
        summary={summaryText}
        defaultExpanded={false}
        expandTrigger={expandTrigger}
      >
        <BedtimePickerField
          testIDPrefix={testIDPrefix}
          title={t("nutritionSystem.bedtime.title")}
          subtitle={t("nutritionSystem.bedtime.profileSubtitle")}
          value={usualBedtime ?? null}
          fallbackValue={cityDefaultBedtime}
          hasCustomValue={Boolean(usualBedtime)}
          sourceBadgeText={summaryText}
          resetLabel={t("nutritionSystem.bedtime.resetToCity", {
            time: cityDefaultBedtime,
          })}
          onChangeBedtime={(next) => updateProfile({ usualBedtime: next })}
        />
      </CollapsibleCard>
    </FocusHighlight>
  );
});

export default ProfileBedtimeCard;
