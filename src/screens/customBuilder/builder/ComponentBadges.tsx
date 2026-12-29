import { useTranslation } from "react-i18next";
import { Text } from "react-native";

export function ComponentBadges({
  index,
  isMissing,
  isChanged,
}: {
  index: number;
  isMissing: boolean;
  isChanged: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {isMissing ? (
        <Text
          testID={`builder-component-missing-${index}`}
          className="self-start rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800 dark:bg-red-950/60 dark:text-red-200"
        >
          {t("favorites.builder.badges.missing")}
        </Text>
      ) : null}
      {isChanged ? (
        <Text
          testID={`builder-component-changed-${index}`}
          className="self-start rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
        >
          {t("favorites.builder.badges.changed")}
        </Text>
      ) : null}
    </>
  );
}
