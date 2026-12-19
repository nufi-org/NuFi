import { Platform } from "react-native";
import Storage from "@/src/storage";
import {
  fetchMeals,
  fetchSearchFoodByImage,
  insertMeal,
  readLocalUsers,
  saveLocalUser,
  fetchSummary,
  fetchWater,
  type FoodToInsert,
} from "@/src/utils/services";
import type { User } from "@/src/query/hooks/useMe";

type MockFileConstructor = {
  (uri: string): { uri: string };
  prototype: {
    upload: (
      _url: string,
      options?: {
        onProgress?: (e: { bytesSent: number; totalBytes: number }) => void;
      },
    ) => Promise<{ status: number; body: string }>;
  };
  responses: Map<string, { status: number; body: string }>;
};

const mockStorageStore = new Map<string, string>();
const mockFileResponses = new Map<string, { status: number; body: string }>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((key: string) => mockStorageStore.get(key)),
    setItem: jest.fn((key: string, value: string) => {
      mockStorageStore.set(key, value);
    }),
    removeItem: jest.fn((key: string) => {
      mockStorageStore.delete(key);
    }),
  },
}));

jest.mock("expo-file-system", () => {
  const File = jest.fn(function File(this: { uri: string }, uri: string) {
    this.uri = uri;
  }) as unknown as MockFileConstructor;
  File.prototype.upload = async function (
    this: { uri: string },
    _url: string,
    options?: {
      onProgress?: (e: { bytesSent: number; totalBytes: number }) => void;
    },
  ) {
    const response = mockFileResponses.get(this.uri);
    if (!response) {
      throw new Error(`No mocked upload response for ${this.uri}`);
    }
    if (options?.onProgress) {
      options.onProgress({ bytesSent: 50, totalBytes: 100 });
    }
    return response;
  };
  File.responses = mockFileResponses;
  return {
    File,
    UploadType: { MULTIPART: "multipart" },
  };
});

const userProfile: User = {
  email: "alice@example.com",
  height: 170,
  weight: 70,
  gender: "female",
  age: 30,
  firstName: "Alice",
  lastName: "Example",
  nutritionalNeed: { calories: 2000, carbs: 250, protein: 90, fat: 65 },
  weightHistory: [],
};

const clearStorage = () => {
  mockStorageStore.clear();
  mockFileResponses.clear();
  jest.clearAllMocks();
};

describe("التخزين المحلي للمستخدمين والوجبات والمياه", () => {
  beforeEach(clearStorage);

  it("readLocalUsers يعيد قائمة فارغة عندما لا توجد بيانات مخزنة", () => {
    expect(readLocalUsers()).toEqual([]);
  });

  it("readLocalUsers يحلل البيانات الصالحة ويحذف التالف منها", () => {
    mockStorageStore.set("LOCAL_USERS", "{not-valid-json");
    expect(readLocalUsers()).toEqual([]);
    expect(Storage.removeItem).toHaveBeenCalledWith("LOCAL_USERS");

    mockStorageStore.set("LOCAL_USERS", JSON.stringify([userProfile]));
    expect(readLocalUsers()).toEqual([userProfile]);
  });

  it("saveLocalUser يضيف مستخدمًا جديدًا ويحدث القائم بالتجاهل لحالة الأحرف", () => {
    saveLocalUser(userProfile);
    expect(Storage.setItem).toHaveBeenCalledWith(
      "LOCAL_USERS",
      JSON.stringify([userProfile]),
    );

    const updated = { ...userProfile, email: "ALICE@EXAMPLE.COM", weight: 75 };
    saveLocalUser(updated);
    const stored = JSON.parse(
      Storage.getItem("LOCAL_USERS") as string,
    ) as User[];
    expect(stored).toHaveLength(1);
    expect(stored[0].email).toBe("ALICE@EXAMPLE.COM");
    expect(stored[0].weight).toBe(75);
  });

  it("fetchWater يقرأ استهلاك المياه ويحسب المجمل اليومي", () => {
    mockStorageStore.set(
      "WATER_INTAKES",
      JSON.stringify([
        { createdAt: "2026-01-05T08:00:00Z", day: "2026-01-05", ml: 300 },
        { createdAt: "2026-01-05T12:00:00Z", day: "2026-01-05", ml: 200 },
      ]),
    );

    return expect(fetchWater("2026-01-05")).resolves.toMatchObject({
      date: "2026-01-05",
      daily_total: 500,
      daily_intakes: [{ ml: 300 }, { ml: 200 }],
    });
  });
});

describe("fetchSearchFoodByImage", () => {
  const imageUri = "file:///photo.jpg";
  const progressMock = jest.fn((progress: number) => progress);

  const validItem = {
    id: "f1",
    name: "Apple",
    carbohydrate: 13.8,
    protein: 0.3,
    fat: 0.2,
    energy: 52,
    image: "apple.png",
  };

  beforeEach(clearStorage);

  it("تطبيق وتحميل العناصر بنجاح مع إبلاغ التقدم", async () => {
    mockFileResponses.set(imageUri, {
      status: 200,
      body: JSON.stringify({ data: [validItem] }),
    });

    const result = await fetchSearchFoodByImage(imageUri, progressMock);

    expect(result).toEqual({ data: [validItem] });
    expect(progressMock).toHaveBeenCalledWith(0.5);
    expect(progressMock).toHaveBeenLastCalledWith(1);
  });

  it("يستخدم الحقل القديم carbonhydrate عند غياب carbohydrate", async () => {
    const legacyItem: Record<string, unknown> = {
      ...validItem,
      carbonhydrate: 9.9,
    };
    delete legacyItem.carbohydrate;
    mockFileResponses.set(imageUri, {
      status: 200,
      body: JSON.stringify({ data: [legacyItem] }),
    });

    const result = await fetchSearchFoodByImage(imageUri, progressMock);
    expect(result).toEqual({ data: [{ ...validItem, carbohydrate: 9.9 }] });
  });

  it("يقاوم قائمة عناصر فارغة ويعيد مصفوفة فارغة", async () => {
    mockFileResponses.set(imageUri, {
      status: 200,
      body: JSON.stringify({ data: [] }),
    });

    const result = await fetchSearchFoodByImage(imageUri, progressMock);
    expect(result).toEqual({ data: [] });
    expect(progressMock).toHaveBeenLastCalledWith(1);
  });

  it("يرفض الاستجابة غير الصالحة من السيرفر", async () => {
    mockFileResponses.set(imageUri, { status: 200, body: "{not-json" });

    await expect(
      fetchSearchFoodByImage(imageUri, progressMock),
    ).rejects.toThrow("Food analysis returned an invalid response.");
  });

  it("يرفض هيكل التحميل غير الصالح", async () => {
    mockFileResponses.set(imageUri, { status: 200, body: JSON.stringify({}) });

    await expect(
      fetchSearchFoodByImage(imageUri, progressMock),
    ).rejects.toThrow("Food analysis returned no valid food results.");

    mockFileResponses.set(imageUri, {
      status: 200,
      body: JSON.stringify({ data: "not-an-array" }),
    });

    await expect(
      fetchSearchFoodByImage(imageUri, progressMock),
    ).rejects.toThrow("Food analysis returned no valid food results.");
  });

  it("يرفض العنصر الناقص المعرّف أو الاسم", async () => {
    mockFileResponses.set(imageUri, {
      status: 200,
      body: JSON.stringify({ data: [{ name: "No id" }] }),
    });

    await expect(
      fetchSearchFoodByImage(imageUri, progressMock),
    ).rejects.toThrow("Food analysis returned an invalid food item.");
  });

  it("يرفض العنصر غير المكتمل من حيث الأنواع", async () => {
    const badItem = { ...validItem, energy: "large" as unknown as number };
    mockFileResponses.set(imageUri, {
      status: 200,
      body: JSON.stringify({ data: [badItem] }),
    });

    await expect(
      fetchSearchFoodByImage(imageUri, progressMock),
    ).rejects.toThrow("Food analysis returned an incomplete food item.");
  });

  it("يرفض رمز حالة HTTP خارج نطاق 2xx", async () => {
    mockFileResponses.set(imageUri, { status: 500, body: "{}" });

    await expect(
      fetchSearchFoodByImage(imageUri, progressMock),
    ).rejects.toThrow("Food analysis failed (HTTP 500).");
  });

  it.each(["", "local-camera-preview"])(
    "يرفض الصور غير الحقيقية: %s",
    async (image) => {
      await expect(fetchSearchFoodByImage(image, progressMock)).rejects.toThrow(
        "A real photo is required for food analysis.",
      );
    },
  );

  it("يرفض التحليل على الويب", async () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, "OS", {
      value: "web",
      configurable: true,
    });
    try {
      await expect(
        fetchSearchFoodByImage(imageUri, progressMock),
      ).rejects.toThrow(
        "Food photo analysis is available in the mobile app only.",
      );
    } finally {
      Object.defineProperty(Platform, "OS", {
        value: originalOS,
        configurable: true,
      });
    }
  });
});

describe("insertMeal", () => {
  const date = new Date("2026-01-05T08:30:00.000Z");

  beforeEach(clearStorage);

  it("يحفظ الوجبة من كتالوج الأطعمة المحلية ويعيد معرفها", async () => {
    const result = await insertMeal({
      mealTime: "breakfast",
      foods: [{ id: "local-apple", multiplier: 2 }],
      date,
    });

    expect(result).toEqual({
      status: true,
      payload: { id: expect.stringMatching(/^meal-\d+-[a-z0-9]+$/) },
    });

    const stored = JSON.parse(Storage.getItem("MEALS") as string);
    expect(stored).toHaveLength(1);
    expect(stored[0].mealTime).toBe("breakfast");
    expect(stored[0].day).toBe("2026-01-05");
    expect(stored[0].createdAt).toBe("2026-01-05T08:30:00.000Z");
    expect(stored[0].food).toHaveLength(1);
    expect(stored[0].food[0].id).toBe("local-apple");
    expect(stored[0].food[0].name).toBe("Apple");
    expect(stored[0].food[0].multiplier).toBe(2);
    expect(stored[0].food[0].energy).toBe(52);
    expect(stored[0].food[0].potassium).toBeGreaterThan(0);
    expect(Array.isArray(stored[0].food[0].additionalNutrients)).toBe(true);
    expect(stored[0].food[0].additionalNutrients.length).toBeGreaterThan(20);
    expect(Storage.setItem).toHaveBeenCalledWith(
      "MEALS",
      JSON.stringify(stored),
    );
  });

  it("يطبق المضاعف الافتراضي 1 عندما لا يتم تمريره", async () => {
    await insertMeal({
      mealTime: "lunch",
      foods: [{ id: "local-banana" }],
      date,
    });
    const stored = JSON.parse(Storage.getItem("MEALS") as string);
    expect(stored[0].food[0].multiplier).toBe(1);
    expect(stored[0].food[0].energy).toBe(89);
  });

  it("يستخدم الطعام المخصص من قائمة الوجبة عندما لا يكون في الكتالوج", async () => {
    const customFood: FoodToInsert = {
      id: "custom-1",
      name: "Custom Meal",
      protein: 10,
      carbohydrate: 20,
      fat: 5,
      energy: 150,
    };
    await insertMeal({
      mealTime: "dinner",
      foods: [customFood],
      date,
    });
    const stored = JSON.parse(Storage.getItem("MEALS") as string);
    expect(stored[0].food[0].id).toBe("custom-1");
    expect(stored[0].food[0].name).toBe("Custom Meal");
    expect(stored[0].food[0].protein).toBe(10);
    expect(stored[0].food[0].carbohydrate).toBe(20);
    expect(stored[0].food[0].fat).toBe(5);
    expect(stored[0].food[0].energy).toBe(150);
    expect(stored[0].food[0].image).toBe("");
  });

  it("يرفض معرف طعام غير موجود", async () => {
    await expect(
      insertMeal({
        mealTime: "breakfast",
        foods: [{ id: "unknown-food" }],
        date,
      }),
    ).rejects.toThrow(
      'Food "unknown-food" is not available in the local catalog.',
    );
  });

  it("يقبل وجبات الخفيفة والتمرين والمشروبات ويرفع خطأ عند وقت وجبة غير صالح", async () => {
    await expect(
      insertMeal({ mealTime: "snack", foods: [{ id: "local-apple" }], date }),
    ).resolves.toMatchObject({ status: true });
    await expect(
      insertMeal({ mealTime: "pre_workout", foods: [{ id: "local-banana" }], date }),
    ).resolves.toMatchObject({ status: true });
    await expect(
      insertMeal({ mealTime: "post_workout", foods: [{ id: "local-oats" }], date }),
    ).resolves.toMatchObject({ status: true });
    await expect(
      insertMeal({ mealTime: "drink", foods: [{ id: "local-apple" }], date }),
    ).resolves.toMatchObject({ status: true });
    await expect(
      insertMeal({ mealTime: "invalid_slot", foods: [{ id: "local-apple" }], date }),
    ).rejects.toThrow("Invalid meal time: invalid_slot");
  });

  it("يرفض قائمة أطعمة فارغة", async () => {
    await expect(
      insertMeal({ mealTime: "breakfast", foods: [], date }),
    ).rejects.toThrow("Select at least one food before saving a meal.");
  });
});

describe("fetchSummary", () => {
  beforeEach(clearStorage);

  it("يعيد قائمة فارغة عندما لا توجد وجبات", async () => {
    expect(await fetchSummary("2026-01-01", "2026-01-07")).toEqual([]);
  });

  it("يجمع قيم الماكرو لكل يوم مع تطبيق المضاعفات", async () => {
    await insertMeal({
      mealTime: "breakfast",
      foods: [
        { id: "local-apple", multiplier: 2 },
        { id: "local-banana", multiplier: 1 },
      ],
      date: new Date("2026-01-05T08:00:00Z"),
    });

    const summaries = await fetchSummary("2026-01-05", "2026-01-05");
    expect(summaries).toHaveLength(1);
    expect(summaries[0].date).toBe("2026-01-05");
    expect(summaries[0].carbohydrate).toBe(13.8 * 2 + 22.8);
    expect(summaries[0].protein).toBe(0.3 * 2 + 1.1);
  });

  it("يدعم تصنيف المكملات، يحفظ الصيغ والتحويلات بدقة، ويعزلها عن ملخصات الماكرو ويعامل الوجبات القديمة بدون source كأطعمة", async () => {
    const targetDate = new Date("2026-01-06T09:00:00.000Z");

    await insertMeal({
      mealTime: "supplements",
      date: targetDate,
      foods: [
        {
          id: "supp-d3-1",
          source: "supplement",
          supplementInput: {
            id: "supp-d3-1",
            catalogId: "supp-vitamin-d",
            name: "Vitamin D",
            nutrientId: "vitamin_d",
            amount: 2000,
            unit: "IU",
            formId: "cholecalciferol_d3",
            formLabel: "Vitamin D3 (Cholecalciferol)",
          },
        },
        {
          id: "supp-custom-fe",
          source: "supplement",
          supplementInput: {
            id: "supp-custom-fe",
            name: "Custom Iron Bisglycinate",
            nutrientId: "iron",
            amount: 25,
            unit: "mg",
            formLabel: "Ferrous Bisglycinate",
          },
        },
      ],
    });

    // Inject a legacy meal missing `source` property directly into storage
    const stored = JSON.parse(Storage.getItem("MEALS") as string);
    stored.push({
      id: "legacy-meal-1",
      mealTime: "breakfast",
      createdAt: "2026-01-06T07:30:00.000Z",
      day: "2026-01-06",
      food: [
        {
          id: "legacy-apple",
          name: "Legacy Apple",
          multiplier: 1,
          energy: 95,
          protein: 0.5,
          carbohydrate: 25,
          total_fat: 0.3,
        },
      ],
    });
    mockStorageStore.set("MEALS", JSON.stringify(stored));

    const meals = await fetchMeals({
      startDate: "2026-01-06",
      endDate: "2026-01-06",
    });
    expect(meals.supplements).toHaveLength(2);
    expect(meals.supplements[0].source).toBe("supplement");
    expect(meals.supplements[0].vitamin_d).toBe(50); // 2000 IU -> 50 mcg
    expect(meals.supplements[1].iron).toBe(25);
    expect(meals.breakfast[0].source).toBe("food");

    const summaries = await fetchSummary("2026-01-06", "2026-01-06");
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toEqual({
      date: "2026-01-06",
      carbohydrate: 25,
      protein: 0.5,
      fat: 0.3,
    });
  });

  it("يدعم تعبئة الحقول الثنائية للوجبات القديمة من USDA ويفصل الأطعمة المخصصة عن تصنيف التفاح", async () => {
    await insertMeal({
      mealTime: "dinner",
      date: new Date("2026-01-07T19:00:00.000Z"),
      foods: [
        {
          id: "custom-bowl",
          name: "Custom Bowl",
          protein: 20,
          carbohydrate: 40,
          fat: 10,
          energy: 330,
        },
      ],
    });

    const stored = JSON.parse(Storage.getItem("MEALS") as string);
    stored.push({
      id: "legacy-usda-meal",
      mealTime: "lunch",
      createdAt: "2026-01-07T13:00:00.000Z",
      day: "2026-01-07",
      food: [
        {
          id: "usda-171477",
          name: "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
          foodName:
            "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
          multiplier: 1,
          energy: 165,
          protein: 31,
          carbohydrate: 0,
          total_fat: 3.6,
          category_id: 5,
          category_description: "Poultry Products",
          main_food_description: "Nutrition values per 100 g (USDA #05062).",
        },
      ],
    });
    mockStorageStore.set("MEALS", JSON.stringify(stored));

    const meals = await fetchMeals({
      startDate: "2026-01-07",
      endDate: "2026-01-07",
    });

    expect(meals.dinner[0].category_description).toBe("Custom food");
    expect(meals.dinner[0].category_ar).toBe("طعام مخصص");
    expect(meals.lunch[0].name_ar).toBeTruthy();
    expect(meals.lunch[0].category_ar).toBe("منتجات الدواجن");
  });
});

