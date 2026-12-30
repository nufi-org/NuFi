import React, { useCallback, useState, useSyncExternalStore } from "react";
import { Alert, Pressable } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  addFavorite,
  getFavorite,
  getFavoritesRevision,
  inferFoodItemType,
  removeFavorite,
  subscribeFavorites,
  type FavoriteFoodInput,
  type FavoriteItemType,
  type FavoriteTag,
} from "@/src/utils/favorites";

function toggleFavorite(
  target: boolean,
  params: {
    resolvedType: FavoriteItemType;
    food: FavoriteFoodInput & { categoryId?: number; itemType?: FavoriteItemType };
    source?: "catalog" | "custom";
    tags?: FavoriteTag[];
    recipeId?: string;
  },
) {
  const { resolvedType, food, source, tags, recipeId } = params;
  if (target) return addFavorite(resolvedType, food, { source, tags, recipeId });
  return removeFavorite(resolvedType, food.id);
}

function handleToggleOutcome(
  outcome: ReturnType<typeof addFavorite>,
  target: boolean,
  params: {
    onError?: (error?: string) => void;
    onChange?: (active: boolean) => void;
    t: (key: string) => string;
  },
): void {
  const { onError, onChange, t } = params;
  if (!outcome.ok) {
    onError?.(outcome.error);
    Alert.alert(t("favorites.toggle.errorTitle"), t("favorites.toggle.errorMessage"));
    return;
  }
  if (!outcome.skipped) onChange?.(target);
}

function resolveFavoriteVisual(
  active: boolean,
  compact: boolean,
  pending: boolean,
  responsiveSize: (size: number, limits: { min: number; max: number }) => number,
) {
  const buttonSize = responsiveSize(compact ? 32 : 36, { min: 30, max: 42 });
  return {
    hitSlop: responsiveSize(9, { min: 8, max: 12 }),
    iconSize: responsiveSize(compact ? 19 : 22, { min: 18, max: 26 }),
    containerClass: active
      ? "bg-rose-50 dark:bg-rose-950/50"
      : "bg-slate-100/80 dark:bg-zinc-800",
    containerStyle: {
      width: buttonSize,
      height: buttonSize,
      opacity: pending ? 0.65 : 1,
    },
  };
}

export interface FavoriteToggleProps {
  food: FavoriteFoodInput & { categoryId?: number; itemType?: FavoriteItemType };
  itemType?: FavoriteItemType;
  source?: "catalog" | "custom";
  tags?: FavoriteTag[];
  recipeId?: string;
  compact?: boolean;
  testID?: string;
  onError?: (error?: string) => void;
  onChange?: (active: boolean) => void;
}

const FavoriteToggle: React.FC<FavoriteToggleProps> = ({
  food,
  itemType,
  source,
  tags,
  recipeId,
  compact = false,
  testID,
  onError,
  onChange,
}) => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const revision = useSyncExternalStore(
    subscribeFavorites,
    getFavoritesRevision,
    getFavoritesRevision,
  );
  const resolvedType = itemType ?? inferFoodItemType(food);
  const storedActive = Boolean(
    revision >= 0 ? getFavorite(resolvedType, food.id) : undefined,
  );
  const [optimisticActive, setOptimisticActive] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const active = optimisticActive ?? storedActive;

  const handlePress = useCallback(
    (event?: { stopPropagation?: () => void }) => {
      event?.stopPropagation?.();
      if (pending) return;
      const target = !storedActive;
      setPending(true);
      setOptimisticActive(target);
      const outcome = toggleFavorite(target, {
        resolvedType,
        food,
        source,
        tags,
        recipeId,
      });
      setPending(false);
      setOptimisticActive(null);
      handleToggleOutcome(outcome, target, { onError, onChange, t });
    },
    [food, onChange, onError, pending, recipeId, resolvedType, source, storedActive, t, tags],
  );

  const visual = resolveFavoriteVisual(active, compact, pending, responsiveSize);
  return (
    <Pressable
      testID={testID ?? `favorite-toggle-${resolvedType}-${food.id}`}
      accessibilityRole="button"
      accessibilityLabel={t(active ? "favorites.toggle.remove" : "favorites.toggle.add", {
        name: food.name,
      })}
      accessibilityHint={t("favorites.toggle.hint")}
      accessibilityState={{ selected: active, disabled: pending }}
      hitSlop={visual.hitSlop}
      disabled={pending}
      onPress={handlePress}
      className={`items-center justify-center rounded-full ${visual.containerClass}`}
      style={visual.containerStyle}
    >
      <Ionicons
        name={active ? "heart" : "heart-outline"}
        size={visual.iconSize}
        color={active ? "#E11D48" : "#64748B"}
      />
    </Pressable>
  );
};

export default React.memo(FavoriteToggle);
