import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { FocusHighlight } from "@/src/components/FocusHighlight";

const resolveSaveTone = (cooldownActive: boolean, canSave: boolean): string => {
  if (cooldownActive) return "bg-red-600 dark:bg-red-700";
  if (canSave) return "bg-sky-600 active:bg-sky-500";
  return "bg-slate-200 dark:bg-zinc-800";
};

const resolveSaveTextTone = (
  cooldownActive: boolean,
  canSave: boolean,
): string => {
  if (cooldownActive || canSave) return "text-white";
  return "text-slate-400 dark:text-zinc-500";
};

const resolveSaveLabel = ({
  t,
  cooldownActive,
  cooldownSecondsDisplay,
  volumeMl,
  formattedCurrentAmount,
}: {
  t: TFunction;
  cooldownActive: boolean;
  cooldownSecondsDisplay: string;
  volumeMl: number;
  formattedCurrentAmount: string;
}): string => {
  if (cooldownActive) {
    return t("home.addWater.labels.saveCooldown", {
      seconds: cooldownSecondsDisplay,
    });
  }
  if (volumeMl > 0) {
    return t("home.addWater.labels.saveWithAmount", {
      amount: formattedCurrentAmount,
    });
  }
  return t("home.addWater.labels.save");
};

export function BottomActionDock({
  cooldownActive,
  canSave,
  actionMinHeight,
  cooldownSecondsDisplay,
  volumeMl,
  formattedCurrentAmount,
  onUndoOrCancel,
  onFillHero,
  onSave,
}: {
  cooldownActive: boolean;
  canSave: boolean;
  actionMinHeight: number;
  cooldownSecondsDisplay: string;
  volumeMl: number;
  formattedCurrentAmount: string;
  onUndoOrCancel: () => void;
  onFillHero: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  const saveLabel = resolveSaveLabel({
    t,
    cooldownActive,
    cooldownSecondsDisplay,
    volumeMl,
    formattedCurrentAmount,
  });
  return (
    <View className="z-20 border-t border-slate-200/80 bg-white px-4 pb-3 pt-2.5 dark:border-zinc-800 dark:bg-zinc-950">
      <FocusHighlight id="water_intake" borderRadius={24}>
        <View className="flex-row items-center justify-center gap-2.5">
          <Pressable
            testID="add-water-undo-cancel-btn"
            accessibilityRole="button"
            accessibilityState={{ disabled: false }}
            onPress={onUndoOrCancel}
            style={{ minHeight: actionMinHeight }}
            className="items-center justify-center rounded-full bg-slate-100 px-4 active:opacity-80 dark:bg-zinc-800"
          >
            <Text className="text-center text-xs font-bold text-slate-700 dark:text-slate-200">
              {t("home.addWater.labels.undoCancel")}
            </Text>
          </Pressable>
          <Pressable
            testID="add-water-full-btn"
            accessibilityRole="button"
            onPress={onFillHero}
            style={{ minHeight: actionMinHeight }}
            className="items-center justify-center rounded-full bg-sky-100 px-4 active:opacity-80 dark:bg-sky-950"
          >
            <Text className="text-center text-xs font-bold text-sky-800 dark:text-sky-200">
              {t("home.addWater.labels.fillCup")}
            </Text>
          </Pressable>
          <Pressable
            testID="add-water-submit-btn"
            accessibilityRole="button"
            disabled={!canSave}
            accessibilityState={{ disabled: !canSave }}
            onPress={onSave}
            style={{ minHeight: actionMinHeight }}
            className={`flex-1 items-center justify-center rounded-full px-5 ${resolveSaveTone(cooldownActive, canSave)}`}
          >
            <Text
              className={`text-center text-sm font-extrabold ${resolveSaveTextTone(cooldownActive, canSave)}`}
            >
              {saveLabel}
            </Text>
          </Pressable>
        </View>
      </FocusHighlight>
    </View>
  );
}
