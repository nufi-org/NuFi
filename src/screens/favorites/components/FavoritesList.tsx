import { View } from "react-native";
import type { FavoriteRecord, FavoriteTag } from "@/src/utils/favorites";
import type { CustomRecipe } from "@/src/utils/customRecipes";
import { resolveDisplayName } from "../favoritesHelpers";
import { FavoriteRow } from "./FavoriteRow";

export function FavoritesList({
  visibleFavorites,
  recipes,
  isAr,
  isRTL,
  onRemove,
  onToggleTag,
  onOpen,
  onEdit,
  onDuplicate,
}: {
  visibleFavorites: FavoriteRecord[];
  recipes: CustomRecipe[];
  isAr: boolean;
  isRTL: boolean;
  onRemove: (record: FavoriteRecord) => void;
  onToggleTag: (record: FavoriteRecord, tag: FavoriteTag) => void;
  onOpen: (record: FavoriteRecord, recipe?: CustomRecipe) => void;
  onEdit: (record: FavoriteRecord, recipe: CustomRecipe) => void;
  onDuplicate: (recipe: CustomRecipe) => void;
}) {
  return (
    <View className="gap-2">
      {visibleFavorites.map((record) => {
        const recipe = record.recipeId
          ? recipes.find((item) => item.id === record.recipeId)
          : undefined;
        return (
          <FavoriteRow
            key={record.key}
            record={record}
            title={resolveDisplayName(record, isAr)}
            recipe={recipe}
            isRTL={isRTL}
            onRemove={() => onRemove(record)}
            onToggleTag={(tag) => onToggleTag(record, tag)}
            onEdit={recipe ? () => onEdit(record, recipe) : undefined}
            onDuplicate={recipe ? () => onDuplicate(recipe) : undefined}
            onOpen={() => onOpen(record, recipe)}
          />
        );
      })}
    </View>
  );
}
