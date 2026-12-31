import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import type { TFunction } from "i18next";
import { Datum } from "@/src/query/hooks/useFoodSearch";
import {
  getPreSearchFoodGroups,
  subscribeFoodLogHistory,
} from "@/src/utils/foodSearchHistory";
import {
  FoodCategoryFilterOption,
  getAvailableFoodCategories,
  getStaticFoodCategories,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import {
  buildPreSearchRows,
  mapDrinkFallbackPicks,
} from "./addMealDraftMachine";
import type { getMealTimeMeta } from "./selectionUtils";
import { subscribeAppResume } from "@/src/utils/performance/resumeGuard";
import { scheduleAfterInteractions } from "@/src/utils/performance/scheduling";

export const useFoodHistoryClock = (isSupplementCategory: boolean) => {
  const [evaluatedNow, setEvaluatedNow] = useState(() => new Date());
  const [historyRevision, setHistoryRevision] = useState(0);
  const bumpHistoryClock = useCallback(() => {
    setEvaluatedNow(new Date());
    setHistoryRevision((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (isSupplementCategory) return;
    const unsubscribeHistory = subscribeFoodLogHistory(bumpHistoryClock);
    const disposeResume = subscribeAppResume(() => {
      setEvaluatedNow((prev) => {
        const next = new Date();
        const sameMinute =
          prev.getFullYear() === next.getFullYear() &&
          prev.getMonth() === next.getMonth() &&
          prev.getDate() === next.getDate() &&
          prev.getHours() === next.getHours() &&
          prev.getMinutes() === next.getMinutes();
        return sameMinute ? prev : next;
      });
    });
    return () => {
      unsubscribeHistory();
      disposeResume();
    };
  }, [bumpHistoryClock, isSupplementCategory]);

  return { evaluatedNow, historyRevision, bumpHistoryClock };
};

const hasSameCategoryFields = (
  category: FoodCategoryFilterOption,
  next: FoodCategoryFilterOption | undefined,
): boolean => {
  if (!next) return false;
  if (category.id !== next.id) return false;
  if (category.en !== next.en) return false;
  if (category.ar !== next.ar) return false;
  if (category.icon !== next.icon) return false;
  return category.count === next.count;
};

const areCategoryOptionsEqual = (
  previous: FoodCategoryFilterOption[],
  loaded: FoodCategoryFilterOption[],
): boolean =>
  previous.length === loaded.length &&
  previous.every((category, index) =>
    hasSameCategoryFields(category, loaded[index]),
  );

const loadFoodCategoriesInto = (params: {
  isActive: () => boolean;
  setCategories: React.Dispatch<
    React.SetStateAction<FoodCategoryFilterOption[]>
  >;
}) => {
  const { isActive, setCategories } = params;
  void getAvailableFoodCategories().then(
    (loaded) => {
      if (!isActive() || loaded.length === 0) return;
      setCategories((previous) =>
        areCategoryOptionsEqual(previous, loaded) ? previous : loaded,
      );
    },
    () => undefined,
  );
};

const scheduleCategoryRefresh = (task: () => void): (() => void) => {
  if (Platform.OS !== "web") {
    task();
    return () => undefined;
  }
  return scheduleAfterInteractions(task, { timeout: 800 });
};

export const useFoodCategories = ({
  isSupplementCategory,
  bumpHistoryClock,
}: {
  isSupplementCategory: boolean;
  bumpHistoryClock: () => void;
}) => {
  const [categories, setCategories] = useState<FoodCategoryFilterOption[]>(() =>
    getStaticFoodCategories(),
  );

  useFocusEffect(
    useCallback(() => {
      if (isSupplementCategory) return;
      let active = true;
      const cancelDeferred = scheduleCategoryRefresh(() => {
        if (!active) return;
        bumpHistoryClock();
        loadFoodCategoriesInto({
          isActive: () => active,
          setCategories,
        });
      });
      return () => {
        active = false;
        cancelDeferred();
      };
    }, [bumpHistoryClock, isSupplementCategory]),
  );

  return categories;
};

export const useDrinkFallbackPicks = ({
  historyRevision,
  isDrinkMode,
  language,
}: {
  historyRevision: number;
  isDrinkMode: boolean;
  language: string;
}) => {
  const [drinkFallbackPicks, setDrinkFallbackPicks] = useState<Datum[]>([]);

  useEffect(() => {
    if (!isDrinkMode) return;
    let active = true;
    void searchAllFoods({
      searchTerm: "",
      categoryId: 14,
      page: 1,
      pageSize: 18,
      language,
    }).then(
      (res) => {
        if (active) {
          setDrinkFallbackPicks(mapDrinkFallbackPicks(res.data, language));
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [isDrinkMode, language]);

  return drinkFallbackPicks;
};

export const usePreSearchRows = ({
  isSupplementCategory,
  isPreSearchMode,
  evaluatedNow,
  historyRevision,
  language,
  excludedCategoryIds,
  mealMeta,
  isDrinkMode,
  drinkFallbackPicks,
  t,
}: {
  isSupplementCategory: boolean;
  isPreSearchMode: boolean;
  evaluatedNow: Date;
  historyRevision: number;
  language: string;
  excludedCategoryIds: number[];
  mealMeta: ReturnType<typeof getMealTimeMeta>;
  isDrinkMode: boolean;
  drinkFallbackPicks: Datum[];
  t: TFunction;
}) => {
  return useMemo(() => {
    if (isSupplementCategory) return [];
    if (!isPreSearchMode) return [];
    void historyRevision;
    const groups = getPreSearchFoodGroups({
      now: evaluatedNow,
      language,
      excludedCategoryIds,
      mealTime: mealMeta.mealTime,
    });
    return buildPreSearchRows({
      groups,
      isDrinkMode,
      drinkFallbackPicks,
      excludedCategoryIds,
      mealMeta,
      t,
    });
  }, [
    drinkFallbackPicks,
    evaluatedNow,
    excludedCategoryIds,
    historyRevision,
    isDrinkMode,
    isPreSearchMode,
    isSupplementCategory,
    language,
    mealMeta,
    t,
  ]);
};
