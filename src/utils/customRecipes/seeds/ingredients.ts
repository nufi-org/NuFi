export interface SeedIngredientReference {
  fdc: number;
  nameEn: string;
  nameAr: string;
}

/**
 * Verified local USDA snapshot references for built-in recipe seeds.
 * Every fdc id below was resolved against the bundled offline index
 * (sr_legacy_2018_04 + foundation_2025 + fndds_2023); no web lookups.
 */
export const SEED_INGREDIENTS = {
  riceWhiteCooked: { fdc: 168932, nameEn: "Rice, white, short-grain, cooked", nameAr: "أرز أبيض مطبوخ" },
  riceBrownCooked: { fdc: 169704, nameEn: "Rice, brown, cooked", nameAr: "أرز بني مطبوخ" },
  vermicelliCooked: { fdc: 2708352, nameEn: "Noodles, cooked", nameAr: "شعيرية مطبوخة" },
  pastaCooked: { fdc: 169737, nameEn: "Pasta, cooked", nameAr: "مكرونة مطبوخة" },
  couscousCooked: { fdc: 169700, nameEn: "Couscous, cooked", nameAr: "كسكس مطبوخ" },
  bulgurCooked: { fdc: 170287, nameEn: "Bulgur, cooked", nameAr: "برغل مطبوخ" },
  semolinaDry: { fdc: 169715, nameEn: "Semolina, enriched", nameAr: "سميد" },
  wheatFlour: { fdc: 168894, nameEn: "Wheat flour, all-purpose", nameAr: "دقيق قمح" },
  cornstarch: { fdc: 169698, nameEn: "Cornstarch", nameAr: "نشا الذرة" },
  chickpeaFlour: { fdc: 174288, nameEn: "Chickpea flour (besan)", nameAr: "دقيق حمص" },
  pitaWhite: { fdc: 174915, nameEn: "Bread, pita, white", nameAr: "خبز بيتا أبيض" },
  hummusCommercial: { fdc: 174289, nameEn: "Hummus, commercial", nameAr: "حمص مهروس" },
  tahini: { fdc: 168604, nameEn: "Tahini (sesame butter)", nameAr: "طحينة" },
  lentilsCooked: { fdc: 172421, nameEn: "Lentils, cooked", nameAr: "عدس مطبوخ" },
  chickpeasCooked: { fdc: 173757, nameEn: "Chickpeas, cooked", nameAr: "حمص مطبوخ" },
  favaCooked: { fdc: 173753, nameEn: "Fava beans, cooked", nameAr: "فول مدمس" },
  navyBeansCooked: { fdc: 173746, nameEn: "Navy beans, cooked", nameAr: "فاصوليا بيضاء مطبوخة" },
  kidneyBeansCooked: { fdc: 173740, nameEn: "Kidney beans, cooked", nameAr: "فاصوليا حمراء مطبوخة" },
  cowpeasCooked: { fdc: 168402, nameEn: "Cowpeas (blackeyes), cooked", nameAr: "لوبيا عين سوداء مطبوخة" },
  greenPeasCooked: { fdc: 170420, nameEn: "Green peas, cooked", nameAr: "بازلاء مطبوخة" },
  greenBeansCooked: { fdc: 169141, nameEn: "Green beans, cooked", nameAr: "فاصوليا خضراء مطبوخة" },
  potatoBoiled: { fdc: 170438, nameEn: "Potatoes, boiled", nameAr: "بطاطس مسلوقة" },
  sweetPotatoBaked: { fdc: 168483, nameEn: "Sweet potato, baked", nameAr: "بطاطا حلوة مشوية" },
  eggplantCooked: { fdc: 169229, nameEn: "Eggplant, cooked", nameAr: "باذنجان مطبوخ" },
  zucchiniCooked: { fdc: 169292, nameEn: "Zucchini, cooked", nameAr: "كوسا مطبوخة" },
  okraCooked: { fdc: 169261, nameEn: "Okra, cooked", nameAr: "بامية مطبوخة" },
  cauliflowerCooked: { fdc: 170397, nameEn: "Cauliflower, cooked", nameAr: "قرنبيط مطبوخ" },
  greensCookedProxy: { fdc: 168463, nameEn: "Spinach, cooked (cooked-greens proxy)", nameAr: "خضروات ورقية مطبوخة (بديل سبانخ)" },
  tomatoRaw: { fdc: 170457, nameEn: "Tomatoes, raw", nameAr: "طماطم نيئة" },
  tomatoSauce: { fdc: 170054, nameEn: "Tomato sauce, canned", nameAr: "صلصة طماطم" },
  tomatoPaste: { fdc: 2685580, nameEn: "Tomato paste", nameAr: "معجون طماطم" },
  onionRaw: { fdc: 170000, nameEn: "Onions, raw", nameAr: "بصل نيء" },
  garlicRaw: { fdc: 169230, nameEn: "Garlic, raw", nameAr: "ثوم نيء" },
  cucumberRaw: { fdc: 168409, nameEn: "Cucumber, raw", nameAr: "خيار نيء" },
  parsleyRaw: { fdc: 2709796, nameEn: "Parsley, raw", nameAr: "بقدونس نيء" },
  spearmintFresh: { fdc: 173475, nameEn: "Spearmint, fresh", nameAr: "نعنع طازج" },
  lemonJuice: { fdc: 167747, nameEn: "Lemon juice", nameAr: "عصير ليمون" },
  pomegranateJuice: { fdc: 167787, nameEn: "Pomegranate juice", nameAr: "عصير رمان" },
  datesDeglet: { fdc: 171726, nameEn: "Dates, deglet noor", nameAr: "تمر دقلة نور" },
  raisinsDark: { fdc: 168165, nameEn: "Raisins, dark", nameAr: "زبيب داكن" },
  almonds: { fdc: 170567, nameEn: "Almonds", nameAr: "لوز" },
  walnutsEnglish: { fdc: 170187, nameEn: "Walnuts, english", nameAr: "جوز" },
  pistachiosRaw: { fdc: 170184, nameEn: "Pistachios, raw", nameAr: "فستق" },
  olivesGreen: { fdc: 169096, nameEn: "Olives, green pickled", nameAr: "زيتون أخضر" },
  olivesBlack: { fdc: 169094, nameEn: "Olives, ripe", nameAr: "زيتون أسود" },
  oliveOil: { fdc: 171413, nameEn: "Olive oil", nameAr: "زيت زيتون" },
  sunflowerOil: { fdc: 1750349, nameEn: "Sunflower oil", nameAr: "زيت دوار الشمس" },
  ghee: { fdc: 171314, nameEn: "Clarified butter (ghee)", nameAr: "سمن بلدي" },
  butterSalted: { fdc: 173410, nameEn: "Butter, salted", nameAr: "زبدة مملحة" },
  yogurtWhole: { fdc: 171284, nameEn: "Yogurt, plain, whole milk", nameAr: "زبادي كامل الدسم" },
  milkWhole: { fdc: 171265, nameEn: "Milk, whole", nameAr: "حليب كامل الدسم" },
  eggBoiled: { fdc: 173424, nameEn: "Egg, hard-boiled", nameAr: "بيض مسلوق" },
  eggOmelet: { fdc: 172185, nameEn: "Egg, omelet", nameAr: "بيض أومليت" },
  chickenBreastRoasted: { fdc: 171477, nameEn: "Chicken breast, roasted", nameAr: "صدر دجاج مشوي" },
  chickenDarkRoasted: { fdc: 171065, nameEn: "Chicken dark meat, roasted", nameAr: "دجاج داكن مشوي" },
  chickenStewed: { fdc: 171051, nameEn: "Chicken, stewed", nameAr: "دجاج مطهو" },
  beefGroundCooked: { fdc: 171798, nameEn: "Beef, ground, cooked", nameAr: "لحم بقري مفروم مطبوخ" },
  lambCompositeCooked: { fdc: 172480, nameEn: "Lamb, composite cuts, cooked", nameAr: "لحم ضأن مطبوخ" },
  lambGroundCooked: { fdc: 172544, nameEn: "Lamb, ground, cooked", nameAr: "لحم ضأن مفروم مطبوخ" },
  tilapiaCooked: { fdc: 175177, nameEn: "Fish, tilapia, cooked", nameAr: "بلطي مطبوخ" },
  honey: { fdc: 169640, nameEn: "Honey", nameAr: "عسل" },
  sugarGranulated: { fdc: 169655, nameEn: "Sugar, granulated", nameAr: "سكر" },
  cuminSeed: { fdc: 170923, nameEn: "Cumin seed", nameAr: "كمون" },
  corianderSeed: { fdc: 170922, nameEn: "Coriander seed", nameAr: "كزبرة" },
  paprika: { fdc: 171329, nameEn: "Paprika", nameAr: "بابريكا" },
  cayenne: { fdc: 170932, nameEn: "Red pepper, cayenne", nameAr: "فلفل أحمر حار" },
  blackPepper: { fdc: 170931, nameEn: "Black pepper", nameAr: "فلفل أسود" },
  cinnamonGround: { fdc: 171320, nameEn: "Cinnamon, ground", nameAr: "قرفة مطحونة" },
  cardamom: { fdc: 170919, nameEn: "Cardamom", nameAr: "هيل" },
  turmeric: { fdc: 172231, nameEn: "Turmeric, ground", nameAr: "كركم" },
  saltTable: { fdc: 173468, nameEn: "Salt, table", nameAr: "ملح" },
  vinegarDistilled: { fdc: 172237, nameEn: "Vinegar, distilled", nameAr: "خل أبيض" },
  coffeeBrewed: { fdc: 2710375, nameEn: "Coffee, brewed", nameAr: "قهوة مُحضّرة" },
  teaBlackHot: { fdc: 2710488, nameEn: "Tea, black, hot", nameAr: "شاي أسود ساخن" },
} as const satisfies Record<string, SeedIngredientReference>;

export type SeedIngredientId = keyof typeof SEED_INGREDIENTS;

export const getSeedIngredientFoodId = (key: SeedIngredientId): string =>
  `usda-${SEED_INGREDIENTS[key].fdc}`;
