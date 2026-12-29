import React from "react";
import { FoodListItemCard } from "./FoodListItemViews";
import type { FoodListItemProps } from "./types";
import { useFoodListItem } from "./useFoodListItem";

export type { FoodListItemProps } from "./types";

const FoodListItem = React.memo((props: FoodListItemProps) => {
  const view = useFoodListItem(props);
  return <FoodListItemCard view={view} />;
});

FoodListItem.displayName = "FoodListItem";

export default FoodListItem;
