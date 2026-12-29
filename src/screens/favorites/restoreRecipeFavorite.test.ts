import type { CustomRecipe } from "@/src/utils/customRecipes";
import { restoreRecipeFavorite } from "./restoreRecipeFavorite";

const mockAddFavorite = jest.fn();
const mockFavoriteInputFromFood = jest.fn();

jest.mock("@/src/utils/favorites", () => ({
  addFavorite: (...args: unknown[]) => mockAddFavorite(...args),
  favoriteInputFromFood: (...args: unknown[]) =>
    mockFavoriteInputFromFood(...args),
}));

const recipe = {
  id: "recipe-1",
  name: "Oats Bowl",
  type: "meal",
  macroSnapshot: {
    perServing: {
      energy: 350,
      protein: 12,
      carbohydrate: 60,
      fat: 8,
    },
  },
} as unknown as CustomRecipe;

describe("restoreRecipeFavorite", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFavoriteInputFromFood.mockImplementation((input) => input);
    mockAddFavorite.mockReturnValue({ ok: true });
  });

  it("restores a recipe favorite with mapped food input", () => {
    const setError = jest.fn();
    restoreRecipeFavorite(recipe, setError);
    expect(mockFavoriteInputFromFood).toHaveBeenCalledWith({
      id: "recipe-1",
      name: "Oats Bowl",
      name_en: "Oats Bowl",
      name_ar: "Oats Bowl",
      energy: 350,
      protein: 12,
      carbohydrate: 60,
      fat: 8,
      categoryId: 0,
      category: "Custom",
    });
    expect(mockAddFavorite).toHaveBeenCalledWith(
      "meal",
      expect.objectContaining({ id: "recipe-1" }),
      { source: "custom", recipeId: "recipe-1" },
    );
    expect(setError).not.toHaveBeenCalled();
  });

  it("reports unlocked failures and ignores locked outcomes", () => {
    const setError = jest.fn();
    mockAddFavorite.mockReturnValueOnce({
      ok: false,
      locked: false,
      error: "limit reached",
    });
    restoreRecipeFavorite(recipe, setError);
    expect(setError).toHaveBeenCalledWith("limit reached");

    mockAddFavorite.mockReturnValueOnce({ ok: false, locked: true });
    restoreRecipeFavorite(recipe, setError);
    expect(setError).toHaveBeenCalledTimes(1);

    mockAddFavorite.mockReturnValueOnce({ ok: false, locked: false });
    restoreRecipeFavorite(recipe, setError);
    expect(setError).toHaveBeenLastCalledWith("favorites_write_failed");
  });
});
