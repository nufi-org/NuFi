import React from "react";
import { Modal, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";
import {
  CatalogPickerHeader,
  CatalogPickerResults,
} from "./CatalogPickerParts";
import type { CatalogPickerModalProps } from "./types";
import { useCatalogPickerSearch } from "./useCatalogPickerSearch";

export type {
  CatalogPickerFood,
  CatalogPickerModalProps,
} from "./types";

const CatalogPickerModal: React.FC<CatalogPickerModalProps> = ({
  visible,
  mode,
  title,
  onSelect,
  onClose,
  testID = "catalog-picker-modal",
}) => {
  const { t, i18n } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  useModalFocusContainment(visible, `${testID}-sheet`, onClose);
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  const isRTL = i18n.dir(language) === "rtl";
  const { term, setTerm, items, loading, failed } = useCatalogPickerSearch({
    visible,
    mode,
    language,
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType={tokens.reducedMotion ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end bg-black/45">
        <View
          testID={testID}
          className="max-h-[85%] rounded-t-3xl bg-white dark:bg-zinc-950"
          style={{
            direction: tokens.direction,
            padding: tokens.surfaces.modal.padding,
            gap: tokens.surfaces.modal.gap,
          }}
        >
          <CatalogPickerHeader
            title={title}
            term={term}
            isRTL={isRTL}
            closeLabel={t("favorites.picker.close")}
            searchPlaceholder={t("favorites.picker.searchPlaceholder")}
            testID={testID}
            responsiveSize={responsiveSize}
            onChangeTerm={setTerm}
            onClose={onClose}
          />
          <CatalogPickerResults
            items={items}
            loading={loading}
            failed={failed}
            language={language}
            isRTL={isRTL}
            testID={testID}
            responsiveSize={responsiveSize}
            onSelect={onSelect}
          />
        </View>
      </View>
    </Modal>
  );
};

export default CatalogPickerModal;
