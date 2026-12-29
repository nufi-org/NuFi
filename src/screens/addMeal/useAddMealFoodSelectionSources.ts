import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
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
    const appStateSubscription = AppState.addEventListener("change", (next) => {
      if (next === "active") setEvaluatedNow(new Date());
    });
    return () => {
      unsubscribeHistory();
      appStateSubscription.remove();
    };
  }, [bumpHistoryClock, isSupplementCategory]);

  return { evaluatedNow, historyRevision, bumpHistoryClock };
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

  const syncCategories = useCallback(
    (loaded: FoodCategoryFilterOption[], active: boolean) => {
      if (!active) return;
      if (loaded.length > 0) setCategories(loaded);
      bumpHistoryClock();
    },
    [bumpHistoryClock],
  );

  useEffect(() => {
    if (isSupplementCategory) return;
    let active = true;
    void getAvailableFoodCategories().then(
      (loaded) => syncCategories(loaded, active),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [isSupplementCategory, syncCategories]);

  useFocusEffect(
    useCallback(() => {
      if (isSupplementCategory) return;
      bumpHistoryClock();
      let active = true;
      void getAvailableFoodCategories().then(
        (loaded) => syncCategories(loaded, active),
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, [bumpHistoryClock, isSupplementCategory, syncCategories]),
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
  }, [historyRevision, isDrinkMode, language]);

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
