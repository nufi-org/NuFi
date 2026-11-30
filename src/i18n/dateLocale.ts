import { ar, enUS } from "date-fns/locale";

export const getDateLocale = (languageCode: string) => {
  switch (languageCode.split("-")[0]) {
    case "ar":
      return ar;
    default:
      return enUS;
  }
};
