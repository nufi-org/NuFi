import { ar, de, enUS, es, fr, it, tr, zhCN } from "date-fns/locale";

export const getDateLocale = (languageCode: string) => {
  switch (languageCode.split("-")[0]) {
    case "ar":
      return ar;
    case "tr":
      return tr;
    case "it":
      return it;
    case "zh":
      return zhCN;
    case "fr":
      return fr;
    case "es":
      return es;
    case "de":
      return de;
    default:
      return enUS;
  }
};
