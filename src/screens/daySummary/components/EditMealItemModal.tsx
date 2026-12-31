import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { useModalFocusContainment } from "@/src/modes/useModalFocusContainment";
import {
  EditMealEditorPanel,
  EditMealModalHeader,
  EditMealReplacePanel,
} from "./EditMealItemSections";
import {
  useEditMealItemDraft,
  type EditableMealItem,
  type EditMealItemModalProps,
} from "./useEditMealItemDraft";

export type { EditableMealItem, EditMealItemModalProps };

export const EditMealItemModal = (props: EditMealItemModalProps) => {
  if (!props.visible || !props.item) {
    return null;
  }
  const contentKey = `${props.item.storedMealId ?? props.item.id}-${props.item.storedFoodIndex ?? 0}-${props.initialConfirmDelete ? "del" : "edit"}`;
  return <EditMealItemModalContent key={contentKey} {...props} item={props.item} />;
};

const EditMealItemModalContent = (
  props: Omit<EditMealItemModalProps, "item"> & { item: EditableMealItem },
) => {
  const { visible, dateLabel, isPending, onClose } = props;
  const draft = useEditMealItemDraft(props);
  const tokens = draft.modeTokens;
  useModalFocusContainment(visible, "edit-meal-item-modal", () => {
    if (!isPending) onClose();
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1 items-center justify-center bg-black/55"
        style={{
          paddingHorizontal: tokens.spacing.lg,
          paddingVertical: tokens.spacing.xl,
          direction: draft.isRTL ? "rtl" : "ltr",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={draft.t("General.CANCEL")}
          onPress={() => {
            if (!isPending) onClose();
          }}
          className="absolute inset-0"
        />

        <View
          testID="edit-meal-item-modal"
          style={{
            width: "100%",
            maxWidth: draft.cardWidth,
            maxHeight: "88%",
          }}
          className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
        >
          <EditMealModalHeader
            draft={draft}
            isPending={isPending}
            onClose={onClose}
          />

          {tokens.showMedicalDisclaimer ? (
            <Text
              testID="edit-meal-medical-disclaimer"
              className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              style={{
                paddingHorizontal: tokens.spacing.lg,
                paddingVertical: tokens.spacing.sm,
                textAlign: draft.isRTL ? "right" : "left",
              }}
            >
              {draft.t("modes.disclaimerShort")}
            </Text>
          ) : null}

          {draft.errorMessage ? (
            <View
              className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40"
              style={{
                marginHorizontal: tokens.spacing.lg,
                marginTop: tokens.spacing.md,
                paddingHorizontal: tokens.spacing.md,
                paddingVertical: tokens.spacing.sm,
              }}
            >
              <Text
                className="font-medium text-red-700 dark:text-red-300"
                style={{ fontSize: Math.max(11, Math.round(12 * tokens.fontScale)) }}
              >
                {draft.errorMessage}
              </Text>
            </View>
          ) : null}

          {draft.mode === "replace" ? (
            <EditMealReplacePanel draft={draft} isPending={isPending} />
          ) : (
            <EditMealEditorPanel
              draft={draft}
              dateLabel={dateLabel}
              isPending={isPending}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default EditMealItemModal;
