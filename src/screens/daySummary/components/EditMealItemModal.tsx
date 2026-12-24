import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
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

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1 items-center justify-center bg-black/55 px-4 py-6"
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

          {draft.errorMessage ? (
            <View className="mx-4 mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 dark:border-red-900/60 dark:bg-red-950/40">
              <Text className="text-xs font-medium text-red-700 dark:text-red-300">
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
