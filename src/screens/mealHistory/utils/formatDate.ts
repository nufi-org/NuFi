import { format } from "date-fns";
import { getDateLocale } from "@/src/i18n/dateLocale";

const formatDate = ({
  startDate,
  endDate,
  mode,
  languageCode,
}: {
  startDate: Date;
  endDate: Date;
  mode: "daily" | "weekly" | "monthly";
  languageCode: string;
}) => {
  const locale = getDateLocale(languageCode);
  switch (mode) {
    case "daily":
      return format(startDate, "dd MMM yyyy", { locale });
    case "weekly":
      return `${format(startDate, "dd MMM yyyy", { locale })} - ${format(
        endDate,
        "dd MMM yyyy",
        { locale },
      )}`;
    case "monthly":
      return format(startDate, "MMM yyyy", { locale });
  }
};

export default formatDate;
