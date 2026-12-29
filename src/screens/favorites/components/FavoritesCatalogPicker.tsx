import { useTranslation } from "react-i18next";
import CatalogPickerModal, {
  type CatalogPickerFood,
} from "@/src/components/CatalogPickerModal";
import type { TabKey } from "../favoritesHelpers";

export function FavoritesCatalogPicker({
  visible,
  tab,
  onSelect,
  onClose,
}: {
  visible: boolean;
  tab: TabKey;
  onSelect: (food: CatalogPickerFood) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <CatalogPickerModal
      visible={visible}
      mode={tab}
      title={t(
        tab === "drink"
          ? "favorites.picker.titleDrink"
          : "favorites.picker.titleFood",
      )}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}
