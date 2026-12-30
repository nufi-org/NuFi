import { ar } from "date-fns/locale/ar";
import { enUS } from "date-fns/locale/en-US";

export const getDateLocale = (languageCode: string) => {
  switch (languageCode.split("-")[0]) {
    case "ar":
      return ar;
    default:
      return enUS;
  }
};
