import type { Datum } from "@/src/query/hooks/useFoodSearch";

export type FoodsListRow =
  | {
      type: "section";
      id: string;
      title: string;
      subtitle: string;
      variant: "contextual" | "history" | "popular" | "catalog";
    }
  | {
      type: "food";
      id: string;
      food: Datum;
      frequency?: number;
    };
