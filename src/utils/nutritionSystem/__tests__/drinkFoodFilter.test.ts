import { isFoodAllowedForDrinkSearch, isCategoryRelevantForDrink } from "../drinkFoodFilter";

describe("drinkFoodFilter", () => {
  it("keeps beverage and smoothie-friendly categories and excludes savory/solid categories", () => {
    expect(isCategoryRelevantForDrink(14)).toBe(true); // Beverages
    expect(isCategoryRelevantForDrink(9)).toBe(true);  // Fruits and Fruit Juices
    expect(isCategoryRelevantForDrink(1)).toBe(true);  // Dairy (milk/yogurt)
    expect(isCategoryRelevantForDrink(5)).toBe(false); // Poultry
    expect(isCategoryRelevantForDrink(13)).toBe(false); // Beef
    expect(isCategoryRelevantForDrink(15)).toBe(false); // Finfish and Shellfish
    expect(isCategoryRelevantForDrink(18)).toBe(false); // Baked Products
  });

  it("allows beverages, milks, yogurts, fruits, oats, honey, spices, and espresso/smoothie drinks", () => {
    const allowed = [
      { categoryId: 14, name_en: "Water, tap, drinking", name_ar: "ماء شرب" },
      { categoryId: 14, name_en: "Coffee, brewed, espresso, restaurant-prepared", name_ar: "قهوة إسبريسو" },
      { categoryId: 14, name_en: "Tea, green, brewed", name_ar: "شاي أخضر" },
      { categoryId: 9, name_en: "Orange juice, raw", name_ar: "عصير برتقال طازج" },
      { categoryId: 9, name_en: "Bananas, raw", name_ar: "موز طازج" },
      { categoryId: 1, name_en: "Milk, reduced fat, fluid, 2% milkfat", name_ar: "حليب قليل الدسم" },
      { categoryId: 1, name_en: "Yogurt, Greek, plain, nonfat", name_ar: "زبادي يوناني" },
      { categoryId: 16, name_en: "Soymilk, original and vanilla", name_ar: "حليب الصويا" },
      { categoryId: 8, name_en: "Cereals, oats, regular and quick", name_ar: "شوفان" },
      { categoryId: 12, name_en: "Seeds, chia seeds, dried", name_ar: "بذور الشيا" },
      { categoryId: 12, name_en: "Nuts, almonds, almond butter", name_ar: "زبدة اللوز" },
      { categoryId: 19, name_en: "Honey", name_ar: "عسل طبيعي" },
      { categoryId: 2, name_en: "Spices, cinnamon, ground", name_ar: "قرفة مطحونة" },
      { categoryId: 11, name_en: "Spinach, raw", name_ar: "سبانخ طازجة" },
      { categoryId: 25, name_en: "Restaurant, iced latte", name_ar: "لاتيه مثلج" },
    ];

    for (const item of allowed) {
      expect(isFoodAllowedForDrinkSearch(item)).toBe(true);
    }
  });

  it("rejects meats, fish, cheeses, eggs, fried dishes, burgers, baked goods, and savory foods", () => {
    const rejected = [
      { categoryId: 5, name_en: "Chicken, broilers or fryers, breast, meat only, roasted", name_ar: "صدر دجاج مشوي" },
      { categoryId: 13, name_en: "Beef, ground, 85% lean meat, cooked", name_ar: "لحم بقري مفروم" },
      { categoryId: 15, name_en: "Fish, salmon, Atlantic, farmed, cooked", name_ar: "سمك سلمون" },
      { categoryId: 1, name_en: "Cheese, cheddar", name_ar: "جبن شيدر" },
      { categoryId: 1, name_en: "Egg, whole, cooked, scrambled", name_ar: "بيض مخفوق" },
      { categoryId: 20, name_en: "Rice, white, long-grain, cooked", name_ar: "أرز أبيض مطبوخ" },
      { categoryId: 18, name_en: "Bread, whole-wheat", name_ar: "خبز قمح كامل" },
      { categoryId: 4, name_en: "Oil, olive, salad or cooking", name_ar: "زيت زيتون" },
      { categoryId: 11, name_en: "Potatoes, french fried", name_ar: "بطاطس مقلية" },
      { categoryId: 21, name_en: "Fast foods, cheeseburger", name_ar: "تشيز برجر" },
      { categoryId: 16, name_en: "Chicken, meatless, breaded, fried", name_ar: "بديل دجاج مقلي" },
      { categoryId: 19, name_en: "Candies, chocolate cake frosting", name_ar: "تغليفة كيك" },
    ];

    for (const item of rejected) {
      expect(isFoodAllowedForDrinkSearch(item)).toBe(false);
    }
  });
});
