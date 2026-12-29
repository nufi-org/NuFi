import type { Datum } from "@/src/query/hooks/useFoodSearch";
import type { FavoriteItemType } from "@/src/utils/favorites";

export interface FoodListItemProps {
  food: Datum;
  frequency?: number;
  onPress?: (food: Datum) => void;
  onLongPress?: (food: Datum) => void;
  selectedQuantity?: number;
  onIncrementQuantity?: (food: Datum) => void;
  onDecrementQuantity?: (food: Datum) => void;
  quantityDisplay?: string;
  favoriteType?: FavoriteItemType;
}
