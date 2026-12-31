import type { Datum } from "@/src/query/hooks/useFoodSearch";
import type { FavoriteItemType } from "@/src/utils/favorites";
import type Ionicons from "@expo/vector-icons/Ionicons";

export interface FoodListItemSecondaryAction {
  testID: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
}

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
  secondaryAction?: FoodListItemSecondaryAction;
}
