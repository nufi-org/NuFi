import { memo, useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type {
  BodyFatInputMethod,
  CircumferenceSiteReadings,
} from "@/src/types/nutritionSystem";
import {
  MetricRow,
  NoticeBanner,
  NumericField,
  OptionChips,
  SectionCard,
  TextField,
} from "./FormControls";

type BfSiteKey = "neck" | "waist" | "hip";

const BodyFatSection = memo(function BodyFatSection() {
  const { t } = useTranslation();
  const profile = useNutritionSystemStore(
    useShallow((s) => ({
      sex: s.state.profile.sex,
      bodyFatMethod: s.state.profile.bodyFatMethod,
      directBodyFatPct: s.state.profile.directBodyFatPct,
      circumferences: s.state.profile.circumferences,
      visualAssessmentNotes: s.state.profile.visualAssessmentNotes,
      performanceNotes: s.state.profile.performanceNotes,
    })),
  );
  const bodyComp = useNutritionSystemStore((s) => s.plan.bodyComposition);
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);

  const [verifyOpen, setVerifyOpen] = useState<Record<BfSiteKey, boolean>>({
    neck: profile.circumferences.neck[1] !== null,
    waist: profile.circumferences.waist[1] !== null,
    hip: profile.circumferences.hip[1] !== null,
  });
  const [shapeOpen, setShapeOpen] = useState(
    profile.sex === "male"
      ? profile.circumferences.chest !== null ||
          profile.circumferences.thigh !== null
      : profile.circumferences.thigh !== null,
  );

  const updateSiteReading = useCallback(
    (site: BfSiteKey, index: 0 | 1, value: number | null) => {
      const current = [
        ...profile.circumferences[site],
      ] as CircumferenceSiteReadings;
      current[index] = value;
      updateProfile({
        circumferences: {
          ...profile.circumferences,
          [site]: current,
        },
      });
    },
    [profile.circumferences, updateProfile],
  );

  const bfMethodOptions = useMemo<
    { value: BodyFatInputMethod; label: string }[]
  >(
    () => [
      {
        value: "circumference",
        label: t("nutritionSystem.body.circumferenceMethod"),
      },
      { value: "direct", label: t("nutritionSystem.body.directMethod") },
    ],
    [t],
  );

  const bfSites: {
    key: BfSiteKey;
    label: string;
    avg: number | null;
    visible: boolean;
  }[] = [
    {
      key: "neck",
      label: t("nutritionSystem.body.sites.neck"),
      avg: bodyComp.circumferenceAverages.neckCm,
      visible: true,
    },
    {
      key: "waist",
      label: t("nutritionSystem.body.sites.waist"),
      avg: bodyComp.circumferenceAverages.waistCm,
      visible: true,
    },
    {
      key: "hip",
      label: t("nutritionSystem.body.sites.hip"),
      avg: bodyComp.circumferenceAverages.hipCm,
      visible: profile.sex === "female",
    },
  ];

  const kgUnit = t("nutritionSystem.summaryStrip.kgUnit");
  const bfPercentText =
    bodyComp.effectiveBodyFatPct !== null
      ? `${bodyComp.effectiveBodyFatPct}%`
      : "—";
  const lbmText = `${bodyComp.lbmKg} ${kgUnit}`;
  const fmText = `${bodyComp.fmKg} ${kgUnit}`;

  return (
    <SectionCard
      title={t("nutritionSystem.body.bfTitle")}
      subtitle={
        profile.bodyFatMethod === "circumference"
          ? profile.sex === "female"
            ? t("nutritionSystem.body.circumferenceHintFemale")
            : t("nutritionSystem.body.circumferenceHintMale")
          : undefined
      }
    >
      <OptionChips<BodyFatInputMethod>
        label={t("nutritionSystem.body.bfMethod")}
        value={profile.bodyFatMethod}
        onChange={(bodyFatMethod) => updateProfile({ bodyFatMethod })}
        options={bfMethodOptions}
      />

      {profile.bodyFatMethod === "direct" ? (
        <View className="gap-3">
          <NumericField
            label={t("nutritionSystem.body.directBfLabel")}
            value={profile.directBodyFatPct}
            decimal={true}
            min={3}
            max={65}
            placeholder="18.0"
            onChangeNumber={(directBodyFatPct) =>
              updateProfile({ directBodyFatPct })
            }
          />

          <View className="gap-1.5">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="flex-1 text-xs font-semibold text-gray-700 dark:text-gray-300">
                {t("nutritionSystem.body.directWaistLabel")}
              </Text>
              <Pressable
                onPress={() =>
                  setVerifyOpen((prev) => ({
                    ...prev,
                    waist: !(
                      verifyOpen.waist ||
                      profile.circumferences.waist[1] !== null
                    ),
                  }))
                }
                className="rounded-lg border border-gray-300 bg-white px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-800"
              >
                <Text className="text-[11px] font-semibold text-emerald-700 dark:text-lime-400">
                  {verifyOpen.waist || profile.circumferences.waist[1] !== null
                    ? t("nutritionSystem.body.hideVerifyReading")
                    : t("nutritionSystem.body.addVerifyReading")}
                </Text>
              </Pressable>
            </View>
            <View className="flex-row gap-2">
              <NumericField
                compact
                decimal
                value={profile.circumferences.waist[0]}
                placeholder={t("nutritionSystem.body.readingPlaceholder", {
                  num: 1,
                })}
                onChangeNumber={(val) => updateSiteReading("waist", 0, val)}
              />
              {verifyOpen.waist ||
              profile.circumferences.waist[1] !== null ? (
                <NumericField
                  compact
                  decimal
                  value={profile.circumferences.waist[1]}
                  placeholder={t("nutritionSystem.body.readingPlaceholder", {
                    num: 2,
                  })}
                  onChangeNumber={(val) => updateSiteReading("waist", 1, val)}
                />
              ) : null}
            </View>
            <Text className="text-[11px] text-gray-500 dark:text-gray-400">
              {t("nutritionSystem.body.directWaistHint")}
            </Text>
          </View>
        </View>
      ) : (
        <View className="gap-3">
          {bfSites
            .filter((row) => row.visible)
            .map((row) => {
              const showSecond =
                verifyOpen[row.key] ||
                profile.circumferences[row.key][1] !== null;

              return (
                <View key={row.key} className="gap-1.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      {row.label}
                    </Text>
                    <View className="flex-row items-center gap-2">
                      {row.avg !== null ? (
                        <Text className="text-xs font-bold text-emerald-700 dark:text-lime-400">
                          {t("nutritionSystem.body.siteAvg", {
                            val: row.avg,
                          })}
                        </Text>
                      ) : null}
                      <Pressable
                        onPress={() =>
                          setVerifyOpen((prev) => ({
                            ...prev,
                            [row.key]: !showSecond,
                          }))
                        }
                        className="rounded-lg border border-gray-300 bg-white px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-800"
                      >
                        <Text className="text-[11px] font-semibold text-emerald-700 dark:text-lime-400">
                          {showSecond
                            ? t("nutritionSystem.body.hideVerifyReading")
                            : t("nutritionSystem.body.addVerifyReading")}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <View className="flex-row gap-2">
                    <NumericField
                      compact
                      decimal
                      value={profile.circumferences[row.key][0]}
                      placeholder={t(
                        "nutritionSystem.body.readingPlaceholder",
                        { num: 1 },
                      )}
                      onChangeNumber={(val) =>
                        updateSiteReading(row.key, 0, val)
                      }
                    />
                    {showSecond ? (
                      <NumericField
                        compact
                        decimal
                        value={profile.circumferences[row.key][1]}
                        placeholder={t(
                          "nutritionSystem.body.readingPlaceholder",
                          { num: 2 },
                        )}
                        onChangeNumber={(val) =>
                          updateSiteReading(row.key, 1, val)
                        }
                      />
                    ) : null}
                  </View>

                  {showSecond ? (
                    <Text className="text-[11px] text-emerald-700 dark:text-lime-400">
                      {t("nutritionSystem.body.reading2RecommendedBadge")}
                    </Text>
                  ) : null}
                </View>
              );
            })}

          {/* Optional Chest / Thigh tracking (excluded from BF%) */}
          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <Pressable
              onPress={() => setShapeOpen((prev) => !prev)}
              className="flex-row items-center justify-between gap-2"
            >
              <Text className="flex-1 text-xs font-semibold text-gray-700 dark:text-gray-300">
                {t("nutritionSystem.body.optionalShapeTitle")}
              </Text>
              <Ionicons
                name={shapeOpen ? "chevron-up" : "chevron-down"}
                size={16}
                color="#6B7280"
              />
            </Pressable>

            {shapeOpen ? (
              <View className="mt-2.5 gap-2.5">
                <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                  {t("nutritionSystem.body.optionalShapeHint")}
                </Text>
                <View className="flex-row gap-2.5">
                  {profile.sex === "male" ? (
                    <View className="flex-1">
                      <NumericField
                        label={t("nutritionSystem.body.sites.chest")}
                        value={profile.circumferences.chest}
                        decimal
                        placeholder={t(
                          "nutritionSystem.body.optionalPlaceholder",
                        )}
                        onChangeNumber={(chest) =>
                          updateProfile({
                            circumferences: {
                              ...profile.circumferences,
                              chest,
                            },
                          })
                        }
                      />
                    </View>
                  ) : null}
                  <View className="flex-1">
                    <NumericField
                      label={t("nutritionSystem.body.sites.thigh")}
                      value={profile.circumferences.thigh}
                      decimal
                      placeholder={t(
                        "nutritionSystem.body.optionalPlaceholder",
                      )}
                      onChangeNumber={(thigh) =>
                        updateProfile({
                          circumferences: {
                            ...profile.circumferences,
                            thigh,
                          },
                        })
                      }
                    />
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        </View>
      )}

      <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
        <MetricRow
          label={t("nutritionSystem.body.resultsBfSource")}
          value={t(`nutritionSystem.body.sources.${bodyComp.bodyFatSource}`)}
        />
        <MetricRow
          label={t("nutritionSystem.summaryStrip.bodyFat")}
          value={bfPercentText}
          highlight
        />
        <MetricRow
          label={t("nutritionSystem.body.resultsLbm")}
          value={lbmText}
          highlight
        />
        <MetricRow
          label={t("nutritionSystem.body.resultsFm")}
          value={fmText}
          isLast={bodyComp.waistToHeightRatio === null}
        />
        {bodyComp.waistToHeightRatio !== null ? (
          <MetricRow
            label={t("nutritionSystem.body.waistToHeight")}
            value={String(bodyComp.waistToHeightRatio)}
            isLast
          />
        ) : null}
      </View>

      <TextField
        label={t("nutritionSystem.body.visualNotes")}
        value={profile.visualAssessmentNotes}
        onChangeText={(visualAssessmentNotes) =>
          updateProfile({ visualAssessmentNotes })
        }
        placeholder={t("nutritionSystem.body.visualNotesPlaceholder")}
      />
      <TextField
        label={t("nutritionSystem.body.performanceNotes")}
        value={profile.performanceNotes}
        onChangeText={(performanceNotes) =>
          updateProfile({ performanceNotes })
        }
        placeholder={t("nutritionSystem.body.performanceNotesPlaceholder")}
      />

      <NoticeBanner tone="info" body={t(bodyComp.accuracyLimitNoticeKey)} />
    </SectionCard>
  );
});

export default BodyFatSection;
