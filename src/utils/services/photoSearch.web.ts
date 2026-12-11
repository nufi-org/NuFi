import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";

export const fetchSearchFoodByImage = async (
  image: string,
  onProgress: (progress: number) => void,
) => {
  if (!image) {
    throw new Error("Choose an image before starting the web preview.");
  }

  onProgress(0.25);
  await new Promise((resolve) => setTimeout(resolve, 400));
  const [sampleFood] = FOOD_CATALOG;
  const sample = {
    id: sampleFood.id,
    name: sampleFood.name,
    carbohydrate: sampleFood.carbohydrate,
    protein: sampleFood.protein,
    fat: sampleFood.fat,
    energy: sampleFood.energy,
    image: sampleFood.image,
  };
  onProgress(1);

  return { data: [sample] };
};
