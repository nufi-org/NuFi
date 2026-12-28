import React, { useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import ScreenView from "@/src/components/ScreenView";
import CatalogPickerModal, {
  type CatalogPickerFood,
} from "@/src/components/CatalogPickerModal";
import useInsertMeal, {
  type InsertMealVariables,
} from "@/src/query/hooks/useInsertMeal";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  createCustomRecipe,
  deleteCustomRecipe,
  evaluateRecipeLive,
  getCustomRecipeById,
  logCustomRecipeNow,
  syncCustomRecipeWithLive,
  updateCustomRecipe,
  type CustomRecipe,
  type LiveRecipeEvaluation,
  type RecipeComponentSnapshot,
  type RecipeCreateInput,
  type RecipeType,
  type RecipeUnit,
} from "@/src/utils/customRecipes";
import { removeFavorite } from "@/src/utils/favorites";

type BuilderComponent = {
  key: string;
  foodId: string;
  quantity: string;
  unit: RecipeUnit;
  snapshot?: RecipeComponentSnapshot;
};

const parsePositive = (value: string): number | null => {
  const parsed = Number(value.replace(",", ".").trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const formatValue = (value: number): string => {
  if (!Number.isFinite(value)) return "0";
  return Math.round(value * 10) / 10 === Math.round(value)
    ? String(Math.round(value))
    : value.toFixed(1);
};

const snapshotFromPicker = (
  food: CatalogPickerFood,
): RecipeComponentSnapshot => ({
  foodId: food.id,
  name: food.name_en || food.name_ar || food.id,
  name_en: food.name_en,
  name_ar: food.name_ar,
  aliases: food.aliases,
  energy: food.energy,
  protein: food.protein,
  carbohydrate: food.carbohydrate,
  fat: food.fat,
  categoryId: food.categoryId,
  image: food.image,
});

export default function CustomBuilderScreen() {
  const params = useLocalSearchParams<{
    type?: string;
    recipeId?: string;
  }>();
  const recipeType: RecipeType = params.type === "drink" ? "drink" : "food";
  const initialRecipe = useMemo(
    () =>
      typeof params.recipeId === "string" && params.recipeId
        ? getCustomRecipeById(params.recipeId)
        : undefined,
    [params.recipeId],
  );

  const { t, i18n } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  const isRTL = i18n.dir(language) === "rtl";
  const isAr = language.startsWith("ar");
  const { insertMealAsync, isPending } = useInsertMeal();

  const [savedRecipe, setSavedRecipe] = useState<CustomRecipe | undefined>(
    initialRecipe,
  );
  const [name, setName] = useState(initialRecipe?.name ?? "");
  const [servingsText, setServingsText] = useState(
    String(initialRecipe?.servings ?? 1),
  );
  const [volumeText, setVolumeText] = useState(
    initialRecipe?.volumeMl !== undefined ? String(initialRecipe.volumeMl) : "",
  );
  const [components, setComponents] = useState<BuilderComponent[]>(() =>
    (initialRecipe?.components ?? []).map((component, index) => ({
      key: component.id || `${component.foodId}-${index}`,
      foodId: component.foodId,
      quantity: String(component.quantity),
      unit: component.unit,
      snapshot: initialRecipe?.componentSnapshots.find(
        (snapshot) => snapshot.foodId === component.foodId,
      ),
    })),
  );
  const [mealTime, setMealTime] = useState<string>(
    recipeType === "drink" ? "drink" : "breakfast",
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"add" | "swap">("add");
  const [swapKey, setSwapKey] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<LiveRecipeEvaluation | null>(
    null,
  );
  const [evaluating, setEvaluating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const syncFromRecipe = useCallback((recipe: CustomRecipe) => {
    setSavedRecipe(recipe);
    setName(recipe.name);
    setServingsText(String(recipe.servings));
    setVolumeText(
      recipe.volumeMl !== undefined ? String(recipe.volumeMl) : "",
    );
    setComponents(
      recipe.components.map((component, index) => ({
        key: component.id || `${component.foodId}-${index}`,
        foodId: component.foodId,
        quantity: String(component.quantity),
        unit: component.unit,
        snapshot: recipe.componentSnapshots.find(
          (snapshot) => snapshot.foodId === component.foodId,
        ),
      })),
    );
    setDirty(false);
  }, []);

  const parsedServings = parsePositive(servingsText);
  const parsedVolume = volumeText.trim() ? parsePositive(volumeText) : null;
  const volumeInvalid = volumeText.trim().length > 0 && parsedVolume === null;
  const invalidQuantityIndex = components.findIndex(
    (component) => parsePositive(component.quantity) === null,
  );

  let validationErrorKey: string | null = null;
  if (!name.trim()) validationErrorKey = "favorites.builder.errors.nameRequired";
  else if (components.length === 0)
    validationErrorKey = "favorites.builder.errors.noComponents";
  else if (parsedServings === null)
    validationErrorKey = "favorites.builder.errors.invalidServings";
  else if (volumeInvalid)
    validationErrorKey = "favorites.builder.errors.invalidVolume";
  else if (invalidQuantityIndex >= 0)
    validationErrorKey = "favorites.builder.errors.invalidQuantity";
  else if (!evaluation)
    validationErrorKey = "favorites.builder.errors.calculating";
  else if (evaluation.hasMissing)
    validationErrorKey = "favorites.builder.errors.missingMacros";

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (
        components.length === 0 ||
        parsedServings === null ||
        invalidQuantityIndex >= 0 ||
        volumeInvalid
      ) {
        setEvaluation(null);
        setEvaluating(false);
        return;
      }
      const snapshotsByFood = new Map<string, RecipeComponentSnapshot>();
      for (const snapshot of savedRecipe?.componentSnapshots ?? []) {
        if (!snapshotsByFood.has(snapshot.foodId)) {
          snapshotsByFood.set(snapshot.foodId, snapshot);
        }
      }
      for (const component of components) {
        if (component.snapshot && !snapshotsByFood.has(component.foodId)) {
          snapshotsByFood.set(component.foodId, component.snapshot);
        }
      }
      const tempRecipe = {
        type: recipeType,
        servings: parsedServings,
        volumeMl: parsedVolume ?? undefined,
        components: components.map((component, index) => ({
          id: component.key || `${component.foodId}-${index}`,
          foodId: component.foodId,
          quantity: parsePositive(component.quantity) ?? 0,
          unit: component.unit,
        })),
        componentSnapshots: Array.from(snapshotsByFood.values()),
      };
      setEvaluating(true);
      try {
        const result = await evaluateRecipeLive(tempRecipe);
        if (!cancelled) setEvaluation(result);
      } catch {
        if (!cancelled) setEvaluation(null);
      } finally {
        if (!cancelled) setEvaluating(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    components,
    invalidQuantityIndex,
    parsedServings,
    parsedVolume,
    recipeType,
    savedRecipe,
    volumeInvalid,
  ]);

  const resolveComponentName = useCallback(
    (component: BuilderComponent, index: number): string => {
      const resolved = evaluation?.resolved.get(component.foodId);
      if (resolved) {
        return isAr
          ? resolved.name_ar || resolved.name || component.foodId
          : resolved.name_en || resolved.name || component.foodId;
      }
      const snapshot =
        component.snapshot ??
        savedRecipe?.componentSnapshots.find(
          (item) => item.foodId === component.foodId,
        );
      if (snapshot) {
        return isAr
          ? snapshot.name_ar || snapshot.name || component.foodId
          : snapshot.name_en || snapshot.name || component.foodId;
      }
      return component.foodId || String(index);
    },
    [evaluation, isAr, savedRecipe],
  );

  const updateComponent = useCallback(
    (key: string, patch: Partial<BuilderComponent>) => {
      setComponents((prev) =>
        prev.map((component) =>
          component.key === key ? { ...component, ...patch } : component,
        ),
      );
      setDirty(true);
      setNotice(null);
    },
    [],
  );

  const handleRemoveComponent = useCallback((key: string) => {
    setComponents((prev) => prev.filter((component) => component.key !== key));
    setDirty(true);
    setNotice(null);
  }, []);

  const openAddPicker = useCallback(() => {
    setPickerMode("add");
    setSwapKey(null);
    setPickerOpen(true);
  }, []);

  const openSwapPicker = useCallback((key: string) => {
    setPickerMode("swap");
    setSwapKey(key);
    setPickerOpen(true);
  }, []);

  const handlePickerSelect = useCallback(
    (food: CatalogPickerFood) => {
      const snapshot = snapshotFromPicker(food);
      if (pickerMode === "swap" && swapKey) {
        setComponents((prev) =>
          prev.map((component) =>
            component.key === swapKey
              ? {
                  ...component,
                  foodId: food.id,
                  snapshot,
                }
              : component,
          ),
        );
      } else {
        setComponents((prev) => [
          ...prev,
          {
            key: `${food.id}-${Date.now().toString(36)}-${prev.length}`,
            foodId: food.id,
            quantity: "100",
            unit: "g",
            snapshot,
          },
        ]);
      }
      setDirty(true);
      setNotice(null);
      setPickerOpen(false);
      setSwapKey(null);
    },
    [pickerMode, swapKey],
  );

  const buildInput = useCallback((): RecipeCreateInput | null => {
    if (
      !name.trim() ||
      components.length === 0 ||
      parsedServings === null ||
      invalidQuantityIndex >= 0 ||
      volumeInvalid
    ) {
      return null;
    }
    return {
      type: recipeType,
      name: name.trim(),
      servings: parsedServings,
      ...(recipeType === "drink" && parsedVolume !== null
        ? { volumeMl: parsedVolume }
        : {}),
      components: components.map((component, index) => ({
        id: component.key || `${component.foodId}-${index}`,
        foodId: component.foodId,
        quantity: parsePositive(component.quantity) ?? 0,
        unit: component.unit,
      })),
    };
  }, [
    components,
    invalidQuantityIndex,
    name,
    parsedServings,
    parsedVolume,
    recipeType,
    volumeInvalid,
  ]);

  const handleSave = useCallback(async (): Promise<CustomRecipe | null> => {
    const input = buildInput();
    if (!input) {
      if (validationErrorKey) setErrorMessage(t(validationErrorKey));
      return null;
    }
    if (evaluation?.hasMissing) {
      setErrorMessage(t("favorites.builder.errors.missingMacros"));
      return null;
    }
    setBusy(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      const outcome = savedRecipe?.id
        ? await updateCustomRecipe(savedRecipe.id, input)
        : await createCustomRecipe(input);
      if (!outcome.ok) {
        setErrorMessage(t(`favorites.builder.errors.${outcome.error}`, {
          defaultValue: outcome.error,
        }));
        return null;
      }
      syncFromRecipe(outcome.recipe);
      setNotice(t("favorites.builder.messages.saved"));
      return outcome.recipe;
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : t("favorites.builder.errors.writeFailed"),
      );
      return null;
    } finally {
      setBusy(false);
    }
  }, [
    buildInput,
    evaluation,
    savedRecipe,
    syncFromRecipe,
    t,
    validationErrorKey,
  ]);

  const handleSync = useCallback(async () => {
    if (!savedRecipe?.id) return;
    setBusy(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      const outcome = await syncCustomRecipeWithLive(savedRecipe.id);
      if (!outcome.ok) {
        setErrorMessage(
          t(`favorites.builder.errors.${outcome.error}`, {
            defaultValue: outcome.error,
          }),
        );
        return;
      }
      syncFromRecipe(outcome.recipe);
      setNotice(t("favorites.builder.messages.synced"));
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : t("favorites.builder.errors.syncFailed"),
      );
    } finally {
      setBusy(false);
    }
  }, [savedRecipe, syncFromRecipe, t]);

  const handleLogNow = useCallback(async () => {
    if (validationErrorKey) {
      setErrorMessage(t(validationErrorKey));
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      let recipeToLog = savedRecipe;
      if (!recipeToLog || dirty) {
        const input = buildInput();
        if (!input) {
          setErrorMessage(t("favorites.builder.errors.invalidForm"));
          return;
        }
        const outcome = recipeToLog?.id
          ? await updateCustomRecipe(recipeToLog.id, input)
          : await createCustomRecipe(input);
        if (!outcome.ok) {
          setErrorMessage(
            t(`favorites.builder.errors.${outcome.error}`, {
              defaultValue: outcome.error,
            }),
          );
          return;
        }
        recipeToLog = outcome.recipe;
        syncFromRecipe(outcome.recipe);
      }
      const logOutcome = await logCustomRecipeNow({
        recipe: recipeToLog,
        mealTime,
        date: new Date(),
        insert: (input) => insertMealAsync(input as InsertMealVariables),
      });
      if (!logOutcome.ok) {
        setErrorMessage(
          t(`favorites.builder.errors.${logOutcome.error}`, {
            defaultValue: logOutcome.error,
          }),
        );
        return;
      }
      setNotice(t("favorites.builder.messages.logged"));
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : t("favorites.builder.errors.logFailed"),
      );
    } finally {
      setBusy(false);
    }
  }, [
    buildInput,
    dirty,
    insertMealAsync,
    mealTime,
    savedRecipe,
    syncFromRecipe,
    t,
    validationErrorKey,
  ]);

  const handleDelete = useCallback(() => {
    if (!savedRecipe?.id) return;
    Alert.alert(
      t("favorites.builder.deleteConfirmTitle"),
      t("favorites.builder.deleteConfirmBody", { name: savedRecipe.name }),
      [
        { text: t("favorites.builder.actions.cancel"), style: "cancel" },
        {
          text: t("favorites.builder.actions.delete"),
          style: "destructive",
          onPress: () => {
            deleteCustomRecipe(savedRecipe.id);
            removeFavorite(savedRecipe.type, savedRecipe.id);
            router.back();
          },
        },
      ],
    );
  }, [savedRecipe, t]);

  const totals = evaluation?.complete ? evaluation : null;
  const hasDrift = Boolean(evaluation?.hasDrift && savedRecipe);
  const mealTimeOptions = useMemo(
    () =>
      recipeType === "drink"
        ? ["drink", "snack"]
        : ["breakfast", "lunch", "dinner", "snack"],
    [recipeType],
  );

  const titleKey =
    recipeType === "drink"
      ? "favorites.builder.titleDrink"
      : "favorites.builder.titleMeal";
  const busyAny = busy || isPending;

  const renderMacroLine = (
    labelKey: string,
    macros: { energy: number; protein: number; carbohydrate: number; fat: number },
  ) => (
    <View className="gap-1">
      <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
        {t(labelKey)}
      </Text>
      <Text className="text-sm font-bold text-zinc-900 dark:text-white">
        {t("favorites.builder.totals.macroLine", {
          energy: formatValue(macros.energy),
          protein: formatValue(macros.protein),
          carbs: formatValue(macros.carbohydrate),
          fat: formatValue(macros.fat),
        })}
      </Text>
    </View>
  );

  return (
    <ScreenView scrollable padding>
      <View
        testID="custom-builder-screen"
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="gap-4 pb-12"
      >
        <View className="gap-1">
          <Text className="text-2xl font-bold text-zinc-900 dark:text-white">
            {t(titleKey)}
          </Text>
          <Text className="text-sm text-zinc-600 dark:text-zinc-300">
            {t(
              recipeType === "drink"
                ? "favorites.builder.introDrink"
                : "favorites.builder.introMeal",
            )}
          </Text>
        </View>

        {notice ? (
          <View
            testID="builder-notice"
            accessibilityRole="alert"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40"
          >
            <Text className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
              {notice}
            </Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View
            testID="builder-error"
            accessibilityRole="alert"
            className="rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/40"
          >
            <Text className="text-sm font-semibold text-red-800 dark:text-red-200">
              {errorMessage}
            </Text>
          </View>
        ) : null}

        <View className="gap-2 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
          <Text className="text-sm font-bold text-zinc-900 dark:text-white">
            {t("favorites.builder.fields.detailsTitle")}
          </Text>
          <View className="gap-1">
            <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {t("favorites.builder.fields.name")}
            </Text>
            <TextInput
              testID="builder-name-input"
              value={name}
              onChangeText={(value) => {
                setName(value);
                setDirty(true);
                setNotice(null);
              }}
              placeholder={t("favorites.builder.fields.namePlaceholder")}
              placeholderTextColor="#94A3B8"
              className="min-h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              style={{ textAlign: isRTL ? "right" : "left" }}
            />
          </View>
          <View className="flex-row gap-3">
            <View className="flex-1 gap-1">
              <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                {t("favorites.builder.fields.servings")}
              </Text>
              <TextInput
                testID="builder-servings-input"
                value={servingsText}
                onChangeText={(value) => {
                  setServingsText(value);
                  setDirty(true);
                  setNotice(null);
                }}
                keyboardType="decimal-pad"
                className="min-h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                style={{
                  textAlign: isRTL ? "right" : "left",
                  writingDirection: "ltr",
                }}
              />
            </View>
            {recipeType === "drink" ? (
              <View className="flex-1 gap-1">
                <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t("favorites.builder.fields.volumeMl")}
                </Text>
                <TextInput
                  testID="builder-volume-input"
                  value={volumeText}
                  onChangeText={(value) => {
                    setVolumeText(value);
                    setDirty(true);
                    setNotice(null);
                  }}
                  placeholder={t("favorites.builder.fields.volumePlaceholder")}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  className="min-h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                  style={{
                    textAlign: isRTL ? "right" : "left",
                    writingDirection: "ltr",
                  }}
                />
              </View>
            ) : null}
          </View>
          <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {t("favorites.builder.fields.servingsHint")}
          </Text>
          {recipeType === "drink" ? (
            <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {t("favorites.builder.fields.volumeHint")}
            </Text>
          ) : null}
        </View>

        <View className="gap-2 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 text-sm font-bold text-zinc-900 dark:text-white">
              {t("favorites.builder.components.title")}
            </Text>
            <Pressable
              testID="builder-add-component"
              accessibilityRole="button"
              accessibilityLabel={t("favorites.builder.components.add")}
              onPress={openAddPicker}
              className="flex-row items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2"
            >
              <Ionicons name="add" size={responsiveSize(16)} color="#FFFFFF" />
              <Text className="text-xs font-bold text-white">
                {t("favorites.builder.components.add")}
              </Text>
            </Pressable>
          </View>

          {components.length === 0 ? (
            <Text className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              {t("favorites.builder.components.empty")}
            </Text>
          ) : (
            components.map((component, index) => {
              const isMissing = Boolean(
                evaluation?.missingComponentIds.includes(component.foodId),
              );
              const isChanged = Boolean(
                evaluation?.changedComponentIds.includes(component.foodId),
              );
              return (
                <View
                  key={component.key}
                  testID={`builder-component-${index}`}
                  className={`gap-2 rounded-xl border p-3 ${
                    isMissing || isChanged
                      ? "border-amber-300 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30"
                      : "border-zinc-200 dark:border-zinc-700"
                  }`}
                >
                  <View className="flex-row items-start justify-between gap-2">
                    <Text
                      className="min-w-0 flex-1 text-sm font-semibold text-zinc-900 dark:text-white"
                      style={{ textAlign: isRTL ? "right" : "left" }}
                    >
                      {resolveComponentName(component, index)}
                    </Text>
                    <View className="flex-row items-center gap-1">
                      <Pressable
                        testID={`builder-component-swap-${index}`}
                        accessibilityRole="button"
                        accessibilityLabel={t("favorites.builder.components.swap")}
                        hitSlop={6}
                        onPress={() => openSwapPicker(component.key)}
                        className="rounded-lg border border-zinc-200 px-2 py-1.5 dark:border-zinc-700"
                      >
                        <Text className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                          {t("favorites.builder.components.swap")}
                        </Text>
                      </Pressable>
                      <Pressable
                        testID={`builder-component-remove-${index}`}
                        accessibilityRole="button"
                        accessibilityLabel={t("favorites.builder.components.remove")}
                        hitSlop={6}
                        onPress={() => handleRemoveComponent(component.key)}
                        className="rounded-lg border border-rose-200 px-2 py-1.5 dark:border-rose-900"
                      >
                        <Ionicons
                          name="trash-outline"
                          size={responsiveSize(15)}
                          color="#E11D48"
                        />
                      </Pressable>
                    </View>
                  </View>

                  {isMissing ? (
                    <Text
                      testID={`builder-component-missing-${index}`}
                      className="self-start rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800 dark:bg-red-950/60 dark:text-red-200"
                    >
                      {t("favorites.builder.badges.missing")}
                    </Text>
                  ) : null}
                  {isChanged ? (
                    <Text
                      testID={`builder-component-changed-${index}`}
                      className="self-start rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                    >
                      {t("favorites.builder.badges.changed")}
                    </Text>
                  ) : null}

                  <View className="flex-row items-center gap-2">
                    <TextInput
                      testID={`builder-component-quantity-${index}`}
                      value={component.quantity}
                      onChangeText={(value) =>
                        updateComponent(component.key, { quantity: value })
                      }
                      keyboardType="decimal-pad"
                      className="min-h-10 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                      style={{
                        textAlign: isRTL ? "right" : "left",
                        writingDirection: "ltr",
                      }}
                    />
                    <View className="flex-row overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700">
                      {(["g", "ml"] as const).map((unit) => {
                        const active = component.unit === unit;
                        return (
                          <Pressable
                            key={unit}
                            testID={`builder-component-unit-${index}-${unit}`}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            accessibilityLabel={unit}
                            onPress={() =>
                              updateComponent(component.key, { unit })
                            }
                            className={`px-2.5 py-2 ${
                              active
                                ? "bg-emerald-600"
                                : "bg-white dark:bg-zinc-900"
                            }`}
                          >
                            <Text
                              className={`text-xs font-semibold ${
                                active
                                  ? "text-white"
                                  : "text-zinc-600 dark:text-zinc-300"
                              }`}
                            >
                              {unit}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </View>

        <View
          testID="builder-totals"
          className="gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30"
        >
          <Text className="text-sm font-bold text-emerald-900 dark:text-emerald-100">
            {t("favorites.builder.totals.title")}
          </Text>
          {evaluating && !totals ? (
            <View className="flex-row items-center gap-2">
              <ActivityIndicator color="#059669" />
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("favorites.builder.totals.calculating")}
              </Text>
            </View>
          ) : null}
          {validationErrorKey ? (
            <Text
              testID="builder-validation-error"
              className="text-xs font-semibold text-amber-800 dark:text-amber-200"
            >
              {t(validationErrorKey)}
            </Text>
          ) : null}
          {evaluation?.hasDrift ? (
            <Text
              testID="builder-drift-badge"
              className="self-start rounded-full bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
            >
              {t("favorites.builder.badges.drift")}
            </Text>
          ) : null}
          {evaluation?.hasMissing ? (
            <Text
              testID="builder-missing-badge"
              className="self-start rounded-full bg-red-100 px-2 py-1 text-[11px] font-bold text-red-800 dark:bg-red-950/60 dark:text-red-200"
            >
              {t("favorites.builder.badges.missingSummary")}
            </Text>
          ) : null}
          {totals ? (
            <>
              {renderMacroLine("favorites.builder.totals.total", totals.totals!)}
              {renderMacroLine(
                "favorites.builder.totals.perServing",
                totals.perServing!,
              )}
              {recipeType === "drink" && totals.per100ml ? (
                <>
                  {renderMacroLine(
                    "favorites.builder.totals.per100ml",
                    totals.per100ml,
                  )}
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Text
                      testID="builder-total-volume"
                      className="rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-emerald-900 dark:bg-zinc-900 dark:text-emerald-100"
                    >
                      {t("favorites.builder.totals.totalVolume", {
                        volume: formatValue(totals.totalVolumeMl),
                      })}
                    </Text>
                    <Text
                      testID="builder-serving-volume"
                      className="rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-emerald-900 dark:bg-zinc-900 dark:text-emerald-100"
                    >
                      {t("favorites.builder.totals.perServingVolume", {
                        volume: formatValue(totals.perServingVolumeMl),
                      })}
                    </Text>
                  </View>
                </>
              ) : null}
            </>
          ) : null}
        </View>

        <View className="gap-2 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
          <Text className="text-sm font-bold text-zinc-900 dark:text-white">
            {t("favorites.builder.mealTime.label")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {mealTimeOptions.map((option) => {
              const selected = mealTime === option;
              return (
                <Pressable
                  key={option}
                  testID={`builder-meal-time-${option}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={t(`Meals.${option.toUpperCase()}`)}
                  onPress={() => setMealTime(option)}
                  className={`rounded-full border px-3 py-1.5 ${
                    selected
                      ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/50"
                      : "border-zinc-200 dark:border-zinc-700"
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      selected
                        ? "text-emerald-800 dark:text-emerald-200"
                        : "text-zinc-600 dark:text-zinc-300"
                    }`}
                  >
                    {t(`Meals.${option.toUpperCase()}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View className="flex-row flex-wrap gap-2">
          <Pressable
            testID="builder-save"
            accessibilityRole="button"
            accessibilityLabel={t(
              savedRecipe
                ? "favorites.builder.actions.update"
                : "favorites.builder.actions.save",
            )}
            accessibilityState={{ disabled: busyAny || validationErrorKey !== null }}
            disabled={busyAny || validationErrorKey !== null}
            onPress={() => {
              void handleSave();
            }}
            className={`flex-1 items-center justify-center rounded-xl px-3 py-3 ${
              busyAny || validationErrorKey !== null
                ? "bg-zinc-300 dark:bg-zinc-800"
                : "bg-emerald-600"
            }`}
          >
            <Text className="text-sm font-bold text-white">
              {t(
                savedRecipe
                  ? "favorites.builder.actions.update"
                  : "favorites.builder.actions.save",
              )}
            </Text>
          </Pressable>
          <Pressable
            testID="builder-log-now"
            accessibilityRole="button"
            accessibilityLabel={t("favorites.builder.actions.logNow")}
            accessibilityState={{ disabled: busyAny || validationErrorKey !== null }}
            disabled={busyAny || validationErrorKey !== null}
            onPress={() => {
              void handleLogNow();
            }}
            className={`flex-1 items-center justify-center rounded-xl px-3 py-3 ${
              busyAny || validationErrorKey !== null
                ? "bg-zinc-300 dark:bg-zinc-800"
                : "bg-sky-600"
            }`}
          >
            <Text className="text-sm font-bold text-white">
              {isPending
                ? t("favorites.builder.actions.logging")
                : t("favorites.builder.actions.logNow")}
            </Text>
          </Pressable>
        </View>

        {hasDrift ? (
          <Pressable
            testID="builder-sync"
            accessibilityRole="button"
            accessibilityLabel={t("favorites.builder.actions.sync")}
            disabled={busyAny}
            onPress={() => {
              void handleSync();
            }}
            className="items-center justify-center rounded-xl border border-amber-400 bg-amber-50 px-3 py-3 dark:border-amber-700 dark:bg-amber-950/40"
          >
            <Text className="text-sm font-bold text-amber-900 dark:text-amber-100">
              {t("favorites.builder.actions.sync")}
            </Text>
          </Pressable>
        ) : null}

        {savedRecipe ? (
          <Pressable
            testID="builder-delete"
            accessibilityRole="button"
            accessibilityLabel={t("favorites.builder.actions.delete")}
            disabled={busyAny}
            onPress={handleDelete}
            className="items-center justify-center rounded-xl border border-red-300 px-3 py-3 dark:border-red-900"
          >
            <Text className="text-sm font-bold text-red-700 dark:text-red-300">
              {t("favorites.builder.actions.delete")}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <CatalogPickerModal
        visible={pickerOpen}
        mode={recipeType}
        title={t(
          pickerMode === "swap"
            ? "favorites.builder.components.swapTitle"
            : "favorites.builder.components.addTitle",
        )}
        onSelect={handlePickerSelect}
        onClose={() => {
          setPickerOpen(false);
          setSwapKey(null);
        }}
        testID="builder-catalog-picker"
      />
    </ScreenView>
  );
}
