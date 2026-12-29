import { useRef } from "react";
import { useLocalSearchParams, useScrollToTop } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  useFoodsListingState,
  useFoodsScreenCustomization,
} from "./useFoodsScreenParts";

export type { FoodsListRow } from "./foodsScreenLogic";

export const useFoodsScreenState = () => {
  const { t, i18n } = useTranslation();
  const { resultsFromCamera, customize } = useLocalSearchParams<{
    resultsFromCamera?: string;
    customize?: string;
  }>();
  const flashListRef = useRef(null);
  const { layout, handleHideWidget } = useFoodsScreenCustomization(customize);
  const {
    categoryScreenState,
    searchScreenState,
    widgets,
    layoutState,
    listData,
    resultsHeight,
    allCategoriesHidden,
    isCustomizeMode,
  } = useFoodsListingState({
    resultsFromCamera,
    customize,
    language: i18n.language,
    t,
  });

  useScrollToTop(flashListRef);
  const isRTL = i18n.dir() === "rtl";

  return {
    t,
    flashListRef,
    layout,
    widgets,
    ...categoryScreenState,
    isCustomizeMode,
    ...searchScreenState,
    allCategoriesHidden,
    isRTL,
    listData,
    resultsHeight,
    handleContainerLayout: layoutState.handleContainerLayout,
    handleSearchBarLayout: layoutState.handleSearchBarLayout,
    handleHideWidget,
  };
};
