import type { TFunction } from "i18next";
import {
  removeFavorite,
  restoreFavorite,
  setFavoriteTags,
  type FavoriteRecord,
  type FavoriteTag,
} from "@/src/utils/favorites";

export function useFavoriteRecordActions({
  undoRecord,
  setUndoRecord,
  setNotice,
  setErrorMessage,
  t,
}: {
  undoRecord: FavoriteRecord | null;
  setUndoRecord: (value: FavoriteRecord | null) => void;
  setNotice: (value: string | null) => void;
  setErrorMessage: (value: string | null) => void;
  t: TFunction;
}) {
  const handleRemove = (record: FavoriteRecord) => {
    const outcome = removeFavorite(record.type, record.itemId);
    if (!outcome.ok) {
      if (!outcome.locked) {
        setErrorMessage(outcome.error ?? "favorites_write_failed");
      }
      return;
    }
    setErrorMessage(null);
    if (outcome.removed) {
      setUndoRecord(outcome.removed);
      setNotice(null);
    }
  };
  const handleUndo = () => {
    if (!undoRecord) return;
    const outcome = restoreFavorite(undoRecord);
    if (!outcome.ok) {
      if (!outcome.locked) {
        setErrorMessage(outcome.error ?? "favorites_write_failed");
      }
      return;
    }
    setUndoRecord(null);
    setErrorMessage(null);
    setNotice(t("favorites.messages.undoSuccess"));
  };
  const handleToggleTag = (record: FavoriteRecord, tag: FavoriteTag) => {
    const nextTags = record.tags.includes(tag)
      ? record.tags.filter((item) => item !== tag)
      : [...record.tags, tag];
    const outcome = setFavoriteTags(record.type, record.itemId, nextTags);
    if (!outcome.ok && !outcome.locked) {
      setErrorMessage(outcome.error ?? "favorites_write_failed");
    }
  };
  return { handleRemove, handleUndo, handleToggleTag };
}
