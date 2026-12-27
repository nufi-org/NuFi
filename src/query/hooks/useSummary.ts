import { fetchSummary } from "@/src/utils/services";
import { useQuery } from "@tanstack/react-query";

interface DataEntry {
  date: string;
  fat: number;
  protein: number;
  carbohydrate: number;
}

interface MacroData {
  fat: number;
  protein: number;
  carbohydrate: number;
  percentageFat: number;
  percentageProtein: number;
  percentageCarbohydrate: number;
}

function convertData(dataArray: DataEntry[]): { [date: string]: MacroData } {
  const result: { [date: string]: MacroData } = {};

  if (!dataArray) {
    return result;
  }

  dataArray.forEach((entry) => {
    const totalMacros = entry.fat + entry.protein + entry.carbohydrate;

    const percentageFat = totalMacros ? (entry.fat / totalMacros) * 100 : 0;
    const percentageProtein = totalMacros
      ? (entry.protein / totalMacros) * 100
      : 0;
    const percentageCarbohydrate = totalMacros
      ? (entry.carbohydrate / totalMacros) * 100
      : 0;

    result[entry.date] = {
      fat: entry.fat,
      protein: entry.protein,
      carbohydrate: entry.carbohydrate,
      percentageFat: Number.parseFloat(percentageFat.toFixed(2)),
      percentageProtein: Number.parseFloat(percentageProtein.toFixed(2)),
      percentageCarbohydrate: Number.parseFloat(percentageCarbohydrate.toFixed(2)),
    };
  });

  return result;
}

const useSummary = ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) => {
  const { data, error, isLoading } = useQuery({
    queryKey: ["summary", startDate, endDate],
    queryFn: () => fetchSummary(startDate, endDate),
    //never cache the summary
    staleTime: 0,
  });

  const summaryObject = convertData(data ?? []);

  return {
    summary: summaryObject,
    error,
    isLoading,
  };
};

export default useSummary;
