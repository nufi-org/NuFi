import Button from "@/src/components/Button";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { useLocalSearchParams, router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { runNutritionLabelLab } from "@/src/utils/nutritionLabel/labRuntime";
import {
  applyNutritionFieldReview,
  getFieldBasisId,
  getFieldsNeedingReview,
} from "@/src/utils/nutritionLabel";
import {
  listNutritionLabRecords,
  updateNutritionLabRecord,
} from "@/src/utils/nutritionLabel/labSessionStore";
import { buildNutritionReplayBundle } from "@/src/utils/nutritionLabel/replayBundle";
import { getNutritionLabArtifact } from "@/src/utils/nutritionLabel/labSessionStore";
import { saveNutritionReplayArchive } from "./saveReplayArchive";
import type { NutritionLabSessionRecord } from "@/src/utils/nutritionLabel/labSessions";
import type { NutritionBasisId, NutritionField } from "@/src/utils/nutritionLabel/types";
import type { NutritionLabelFlag } from "@/src/utils/nutritionLabel/types";

type LabTranslate = ReturnType<typeof useTranslation>["t"];

const FLAG_TRANSLATION_KEYS: Record<NutritionLabelFlag, string> = {
  partial_crop: "nutritionLabelLab.flags.partial_crop",
  glare_occluded: "nutritionLabelLab.flags.glare_occluded",
  missing: "nutritionLabelLab.flags.missing",
  layout_uncertain: "nutritionLabelLab.flags.layout_uncertain",
  ambiguous: "nutritionLabelLab.flags.ambiguous",
  column_order_suspect: "nutritionLabelLab.flags.column_order_suspect",
  consistency_mismatch: "nutritionLabelLab.flags.consistency_mismatch",
};
const NUTRIENT_TRANSLATION_KEYS: Record<string, string> = {
  calories: "nutritionLabelLab.nutrients.calories",
  protein: "nutritionLabelLab.nutrients.protein",
  carbohydrate: "nutritionLabelLab.nutrients.carbohydrate",
  fat: "nutritionLabelLab.nutrients.fat",
  saturated_fat: "nutritionLabelLab.nutrients.saturated_fat",
  fiber: "nutritionLabelLab.nutrients.fiber",
  sugar: "nutritionLabelLab.nutrients.sugar",
  added_sugar: "nutritionLabelLab.nutrients.added_sugar",
  sodium: "nutritionLabelLab.nutrients.sodium",
  salt: "nutritionLabelLab.nutrients.salt",
};

const BASIS_OPTIONS: NutritionBasisId[] = [
  "per_serving",
  "per_100g_100ml",
  "per_pack",
  "as_prepared",
];

export default function NutritionLabelLabScreen() {
  const { photo, sessionId: routeSessionId } = useLocalSearchParams<{
    photo?: string;
    sessionId?: string;
  }>();
  const { t, i18n } = useTranslation();
  const [labMode, setLabMode] = useState(false);
  const [record, setRecord] = useState<NutritionLabSessionRecord | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState("");
  const [exportLocation, setExportLocation] = useState("");
  const generatedSessionId = useMemo(() => Crypto.randomUUID(), []);
  const sessionId = routeSessionId || generatedSessionId;
  const reviewFields = useMemo(
    () => (record ? getFieldsNeedingReview(record.result.fields) : []),
    [record],
  );

  useEffect(() => {
    if (!getFeatureFlag("nutritionLabelLabEnabled")) return;
    let active = true;
    void listNutritionLabRecords(sessionId).then(
      (records) => {
        if (active) setRecord(records.at(-1) ?? null);
      },
      (loadError: unknown) => {
        if (active) {
          console.warn("Unable to load nutrition-label lab records.", loadError);
          setError(t("nutritionLabelLab.scanFailed"));
        }
      },
    );
    return () => {
      active = false;
    };
  }, [sessionId, t]);

  const runScan = async () => {
    if (!photo || isRunning || !labMode) return;
    setError("");
    setIsRunning(true);
    try {
      setRecord(
        await runNutritionLabelLab({
          photoUri: photo,
          sessionId,
          locale: i18n.language,
        }),
      );
    } catch (scanError) {
      console.warn("Offline nutrition-label scan failed.", scanError);
      setError(t("nutritionLabelLab.scanFailed"));
    } finally {
      setIsRunning(false);
    }
  };

  const applyReview = async (
    field: NutritionField,
    amountText: string,
    basisId: NutritionBasisId,
  ) => {
    if (!record) return;
    const amount = amountText.trim() === "" ? null : Number(amountText);
    if (amount !== null && !Number.isFinite(amount)) {
      setError(t("nutritionLabelLab.invalidAmount"));
      return;
    }
    const index = record.result.fields.findIndex(
      (candidate) =>
        candidate.nutrientId === field.nutrientId &&
        getFieldBasisId(candidate) === getFieldBasisId(field),
    );
    if (index < 0) return;
    const updatedField = applyNutritionFieldReview(field, amount, basisId);
    const updatedRecord = {
      ...record,
      result: {
        ...record.result,
        fields: record.result.fields.map((candidate, fieldIndex) =>
          fieldIndex === index ? updatedField : candidate,
        ),
      },
    };
    try {
      await updateNutritionLabRecord(
        record.sessionId,
        record.frameId,
        () => updatedRecord,
      );
      setRecord(updatedRecord);
    } catch (reviewError) {
      console.warn("Unable to save nutrition-label field review.", reviewError);
      setError(t("nutritionLabelLab.scanFailed"));
    }
  };

  const exportBundle = async () => {
    if (!record) return;
    try {
      const archive = await buildNutritionReplayBundle(
        record,
        getNutritionLabArtifact,
      );
      const location = await saveNutritionReplayArchive(
        archive,
        `nutrition-label-${record.sessionId}.zip`,
      );
      setExportLocation(location);
    } catch (exportError) {
      console.warn("Nutrition-label replay export failed.", exportError);
      setError(t("nutritionLabelLab.exportFailed"));
    }
  };

  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    return (
      <View className="flex-1 items-center justify-center p-6">
        <Text className="mb-4 text-center">{t("nutritionLabelLab.disabled")}</Text>
        <Button label={t("General.BACK")} onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white p-4 dark:bg-gray-900">
      <Text className="mb-2 text-xl font-bold text-black dark:text-white">
        {t("nutritionLabelLab.title")}
      </Text>
      <Text className="mb-4 text-gray-600 dark:text-gray-300">
        {t("nutritionLabelLab.shadowNotice")}
      </Text>
      <View className="mb-4 flex-row items-center justify-between">
        <Text className="flex-1 text-black dark:text-white">
          {t("nutritionLabelLab.toggle")}
        </Text>
        <Switch
          accessibilityLabel={t("nutritionLabelLab.toggle")}
          value={labMode}
          onValueChange={setLabMode}
        />
      </View>
      <Button
        label={
          isRunning
            ? t("nutritionLabelLab.scanning")
            : t("nutritionLabelLab.runScan")
        }
        disabled={!photo || !labMode || isRunning}
        onPress={() => void runScan()}
      />
      {error ? (
        <Text accessibilityRole="alert" className="my-3 text-red-700">
          {error}
        </Text>
      ) : null}
      {record ? (
        <>
          <Text className="my-3 text-sm text-gray-500">
            {t("nutritionLabelLab.scanMetadata", {
              engine: record.result.engineVersion,
              ruleset: record.result.rulesetVersion,
            })}
          </Text>
          {record.result.unsupportedScripts.length > 0 ? (
            <Text className="mb-3 text-amber-700">
              {t("nutritionLabelLab.unsupportedLanguage")}
            </Text>
          ) : null}
          {reviewFields.length === 0 ? (
            <Text className="my-3 text-gray-600 dark:text-gray-300">
              {t("nutritionLabelLab.noReviewFields")}
            </Text>
          ) : (
            reviewFields.map((field) => (
              <NutritionFieldReview
                key={`${field.nutrientId}:${getFieldBasisId(field)}`}
                field={field}
                t={t}
                onApply={applyReview}
              />
            ))
          )}
          <View className="my-4">
            <Button
              label={t("nutritionLabelLab.exportBundle")}
              onPress={() => void exportBundle()}
            />
          </View>
          {exportLocation ? (
            <Text className="mb-4 text-sm text-gray-600 dark:text-gray-300">
              {t("nutritionLabelLab.exportComplete")}: {exportLocation}
            </Text>
          ) : null}
        </>
      ) : null}
      <Button label={t("General.BACK")} onPress={() => router.back()} />
    </ScrollView>
  );
}

function NutritionFieldReview({
  field,
  t,
  onApply,
}: {
  field: NutritionField;
  t: LabTranslate;
  onApply: (
    field: NutritionField,
    amount: string,
    basisId: NutritionBasisId,
  ) => Promise<void>;
}) {
  const basisId = getFieldBasisId(field);
  const [amount, setAmount] = useState(
    field.observedAmount === null ? "" : String(field.observedAmount),
  );
  const [selectedBasis, setSelectedBasis] = useState(basisId);
  const basisIndex = BASIS_OPTIONS.indexOf(selectedBasis);
  const nextBasis = BASIS_OPTIONS[(basisIndex + 1) % BASIS_OPTIONS.length]!;
  return (
    <View className="mb-3 rounded-xl border border-gray-300 p-3 dark:border-gray-700">
      <Text className="mb-1 font-semibold text-black dark:text-white">
        {t(
          NUTRIENT_TRANSLATION_KEYS[field.nutrientId] ??
            "nutritionLabelLab.nutrients.unknown",
        )}
      </Text>
      <Text className="mb-2 text-sm text-gray-600 dark:text-gray-300">
        {t("nutritionLabelLab.fieldStatus", {
      status:
        field.status === "confirmed"
          ? t("nutritionLabelLab.status.confirmed")
          : field.status === "unconfirmed"
            ? t("nutritionLabelLab.status.unconfirmed")
            : t("nutritionLabelLab.status.missing"),
      flags:
        field.flags
          .map((flag) => t(FLAG_TRANSLATION_KEYS[flag]))
          .join(", ") || t("nutritionLabelLab.none"),
        })}
      </Text>
      <TextInput
        accessibilityLabel={t("nutritionLabelLab.amount")}
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
        placeholder={t("nutritionLabelLab.amount")}
        className="mb-2 rounded-lg border border-gray-300 px-3 py-2 text-black dark:text-white"
      />
      <View className="flex-row gap-2">
        <Button
          label={t("nutritionLabelLab.basis", {
            basis: getBasisLabel(selectedBasis, t),
          })}
          onPress={() => setSelectedBasis(nextBasis)}
        />
        <Button
          label={t("nutritionLabelLab.confirmField")}
          onPress={() => void onApply(field, amount, selectedBasis)}
        />
      </View>
    </View>
  );
}

const getBasisLabel = (basis: NutritionBasisId, t: LabTranslate): string => {
  switch (basis) {
    case "per_serving":
      return t("nutritionLabelLab.bases.per_serving");
    case "per_100g_100ml":
      return t("nutritionLabelLab.bases.per_100g_100ml");
    case "per_pack":
      return t("nutritionLabelLab.bases.per_pack");
    case "as_prepared":
      return t("nutritionLabelLab.bases.as_prepared");
    default:
      return t("nutritionLabelLab.bases.unknown");
  }
};
