import type { FavoriteItemType } from "@/src/utils/favorites";

export interface CatalogPickerFood {
  id: string;
  name_en: string;
  name_ar: string;
  aliases: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  categoryId: number;
  image?: string;
}

export interface CatalogPickerModalProps {
  visible: boolean;
  mode?: FavoriteItemType;
  title: string;
  onSelect: (food: CatalogPickerFood) => void;
  onClose: () => void;
  testID?: string;
}
