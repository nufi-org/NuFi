export interface NutrientDetailItem {
  name: string;
  name_ar: string;
  description: string;
  description_ar: string;
  benefits: string;
  benefits_ar: string;
  consumption: string;
  consumption_ar: string;
}

const nutritionInfo: Record<string, NutrientDetailItem> = {
  calories: {
    name: "Calories",
    name_ar: "السعرات الحرارية",
    description:
      "Calories are a measure of energy that foods provide to the body. They are essential for sustaining life and supporting bodily functions.",
    description_ar:
      "السعرات الحرارية هي مقياس للطاقة التي يمد بها الطعام الجسم، وهي ضرورية للحفاظ على الحياة ودعم الوظائف الحيوية والنشاط اليومي.",
    benefits:
      "Calories provide the energy required for everyday tasks, metabolism, growth, physical activity, and brain function.",
    benefits_ar:
      "توفر الطاقة الأساسية لجميع وظائف الأعضاء، وعمليات الأيض، والنشاط البدني والذهني اليومي.",
    consumption:
      "The average adult requires about 2,000 to 2,500 calories per day to maintain their weight, depending on age, sex, and activity level.",
    consumption_ar:
      "يحتاج البالغ في المتوسط من 2000 إلى 2500 سعرة يومياً للحفاظ على وزنه، وتختلف بحسب العمر والوزن والنشاط.",
  },
  protein: {
    name: "Protein",
    name_ar: "البروتين",
    description:
      "Protein is a vital macronutrient made of amino acids, essential for building and repairing muscle, bone, skin, and blood.",
    description_ar:
      "البروتين عنصر غذائي أساسي مكوّن من أحماض أمينية، ضروري لبناء وترميم العضلات والأنسجة والعظام والجلد وإنتاج الإنزيمات.",
    benefits:
      "Promotes muscle repair and synthesis, enhances satiety for weight management, and supports a resilient immune system.",
    benefits_ar:
      "يساعد في بناء العضلات واستشفائها، ويعزز الشبع للتحكم بالوزن، ويدعم جهاز المناعة وتجدد الخلايا.",
    consumption:
      "The recommended allowance is roughly 0.8 to 1.6 grams per kilogram of body weight, distributed across daily meals.",
    consumption_ar:
      "يوصى بتناول 0.8 إلى 1.6 غرام لكل كيلوغرام من وزن الجسم يومياً بحسب مستوى النشاط الرياضي.",
  },
  carbs: {
    name: "Carbohydrates",
    name_ar: "الكربوهيدرات",
    description:
      "Carbohydrates are the primary fuel source for the brain and muscles, broken down into glucose for immediate and stored energy.",
    description_ar:
      "الكربوهيدرات هي المصدر الرئيسي المفضل لطاقة الدماغ والعضلات، وتتحلل إلى جلوكوز لتغذية الخلايا والتمارين.",
    benefits:
      "Supplies steady cellular energy, optimizes athletic endurance, fuels cognitive focus, and supports digestive gut flora.",
    benefits_ar:
      "تزود الجسم بالطاقة المستدامة، وتعزز الأداء الرياضي والتركيز الذهني وتدعم صحة الجهاز الهضمي.",
    consumption:
      "Generally recommended to make up 45% to 65% of daily calories, prioritizing whole grains, legumes, and fruits.",
    consumption_ar:
      "يُنصح بأن تشكل 45% إلى 65% من إجمالي السعرات اليومية، مع تفضيل الحبوب الكاملة والبقوليات والفواكه.",
  },
  fat: {
    name: "Fats",
    name_ar: "الدهون الصحية",
    description:
      "Fats are essential for hormone synthesis, cell membrane integrity, organ insulation, and the absorption of fat-soluble vitamins.",
    description_ar:
      "الدهون مغذيات حيوية لبناء أغشية الخلايا وإنتاج الهرمونات وامتصاص الفيتامينات الذائبة في الدهون وحماية الأعضاء.",
    benefits:
      "Supports cardiovascular wellness, brain health, cellular structure, sustained satiety, and hormonal balance.",
    benefits_ar:
      "تدعم صحة القلب والشرايين، ووظائف المخ والجهاز العصبي، وتمنح شبعاً طويلاً وتنظم الهرمونات.",
    consumption:
      "Recommended to provide 20% to 35% of daily calories, focusing on monounsaturated and polyunsaturated oils and nuts.",
    consumption_ar:
      "تشكل عادة 20% إلى 35% من السعرات اليومية، مع التركيز على زيت الزيتون والمكسرات والأسماك الدهنية.",
  },
  sugars: {
    name: "Sugars",
    name_ar: "السكريات",
    description:
      "Sugars are simple carbohydrates providing rapid cellular fuel, found naturally in fruits and dairy or added to foods.",
    description_ar:
      "السكريات كربوهيدرات بسيطة تمد الجسم بطاقة سريعة، وتوجد طبيعياً في الفواكه والحليب أو مضافة للأطعمة.",
    benefits:
      "Offers quick energy replenishment during intense exertion; natural fruit sugars come paired with fiber and micronutrients.",
    benefits_ar:
      "تمد الجسم بطاقة فورية عند المجهود البدني؛ والسكريات الطبيعية في الفواكه تصاحبها ألياف وفيتامينات مفيدة.",
    consumption:
      "Keep added sugars below 25-36 grams per day while enjoying natural whole-food sources in moderation.",
    consumption_ar:
      "يُفضل الحد من السكر المضاف لأقل من 25 إلى 36 غراماً يومياً والاعتماد على الفواكه الكاملة.",
  },
  calcium: {
    name: "Calcium",
    name_ar: "الكالسيوم",
    description:
      "Calcium is the most abundant mineral in the body, essential for robust bone structure, teeth, and muscle contraction.",
    description_ar:
      "الكالسيوم أكثر المعادن وفرة في الجسم، وهو الركيزة الأساسية لكثافة العظام والأسنان وانقباض العضلات وإشارات الأعصاب.",
    benefits:
      "Prevents bone density loss, supports cardiovascular muscle pacing, enables blood clotting, and regulates nerve impulses.",
    benefits_ar:
      "يحمي من هشاشة العظام، ويدعم انتظام نبضات القلب وتجلط الدم الطبيعي وانقباض العضلات السليم.",
    consumption:
      "Adults require approximately 1,000 to 1,200 mg daily from dairy, fortified plant milks, sesame, or leafy greens.",
    consumption_ar:
      "يحتاج البالغ حوالي 1000 إلى 1200 ملغ يومياً من الألبان والسمسم والخضروات الورقية والأغذية المدعمة.",
  },
  sodium: {
    name: "Sodium",
    name_ar: "الصوديوم",
    description:
      "Sodium is a key electrolyte regulating extracellular fluid volume, cellular hydration, and neuromuscular transmission.",
    description_ar:
      "الصوديوم كهرل رئيسي مسؤول عن توازن السوائل في الجسم، وترطيب الخلايا ونقل الإشارات العصبية.",
    benefits:
      "Maintains blood pressure homeostasis, prevents cellular dehydration during workouts, and supports nerve conduction.",
    benefits_ar:
      "يحافظ على توازن ضغط الدم وحجم السوائل، ويقي من الجفاف أثناء التعرق ويدعم عمل الأعصاب.",
    consumption:
      "Keep daily sodium intake below 2,300 mg (about 1 teaspoon of table salt) for optimal cardiovascular and kidney health.",
    consumption_ar:
      "يوصى بألا يتجاوز 2300 ملغ يومياً (حوالي ملعقة صغيرة ملح) للحفاظ على صحة القلب والكلى وضغط الدم.",
  },
  cholesterol: {
    name: "Cholesterol",
    name_ar: "الكوليسترول",
    description:
      "Cholesterol is a lipid molecule integral to cellular membranes and precursor to steroid hormones, bile, and vitamin D.",
    description_ar:
      "الكوليسترول جزيء دهني يدخل في تركيب أغشية الخلايا وإنتاج فيتامين د والأحماض الصفراوية للهضم وهرمونات الجسم.",
    benefits:
      "Essential for brain tissue development, vitamin D synthesis, cell wall flexibility, and digestive bile production.",
    benefits_ar:
      "ضروري لبناء الهرمونات وغشاء الخلايا وإنتاج العصارة الصفراوية لهضم الدهون وحماية الخلايا العصبية.",
    consumption:
      "Focus on balanced whole foods and keep trans fats low to maintain optimal HDL and LDL blood lipid ratios.",
    consumption_ar:
      "يُفضل الحفاظ على نظام غذائي متوازن قليل الدهون المتحولة للحفاظ على مستويات كوليسترول صحية بالدم.",
  },
  fiber: {
    name: "Dietary Fiber",
    name_ar: "الألياف الغذائية",
    description:
      "Dietary fiber comprises non-digestible plant carbohydrates that promote gut motility, microbiome diversity, and glycemic stability.",
    description_ar:
      "الألياف كربوهيدرات نباتية غير قابلة للهضم تدعم حركة الأمعاء وتغذي بكتيريا الجهاز الهضمي النافعة.",
    benefits:
      "Smooths blood glucose spikes, lowers LDL cholesterol, prevents constipation, and sustains lasting fullness.",
    benefits_ar:
      "تنظم مستويات السكر بالدم، وتخفض الكوليسترول الضار، وتدعم صحة القولون وتزيد الإحساس بالشبع.",
    consumption:
      "Aim for 25 to 38 grams per day from vegetables, legumes, whole grains, seeds, and fruits.",
    consumption_ar:
      "يُنصح بتناول 25 إلى 38 غراماً يومياً من الخضار والبقوليات والحبوب الكاملة والمكسرات والفواكه.",
  },
  iron: {
    name: "Iron",
    name_ar: "الحديد",
    description:
      "Iron is a vital trace mineral constituting the core of hemoglobin and myoglobin, transporting oxygen from lungs to muscles.",
    description_ar:
      "الحديد معدن أساسي يدخل في تكوين الهيموغلوبين لنقل الأكسجين في الدم إلى العضلات وجميع أنسجة الجسم.",
    benefits:
      "Wards off fatigue and anemia, boosts physical stamina, aids energy metabolism, and supports mental acuity.",
    benefits_ar:
      "يقي من فقر الدم والإرهاق، ويعزز طاقة الجسم والتركيز الذهني والمناعة والأداء البدني.",
    consumption:
      "Daily requirement is 8 mg for men and 18 mg for premenopausal women, best paired with vitamin C for enhanced absorption.",
    consumption_ar:
      "يحتاج الرجال 8 ملغ والنساء 18 ملغ يومياً، ويفضل تناوله مع فيتامين سي لزيادة الامتصاص.",
  },
  magnesium: {
    name: "Magnesium",
    name_ar: "المغنيسيوم",
    description:
      "Magnesium is a mineral cofactor for more than 300 enzymatic reactions, including energy production and DNA synthesis.",
    description_ar:
      "المغنيسيوم معدن حيوي يدخل في أكثر من 300 تفاعل إنزيمي في الجسم لإنتاج الطاقة وتخليق البروتين.",
    benefits:
      "Relaxes muscles, supports restful sleep, regulates blood sugar, normalizes blood pressure, and calms nerve signaling.",
    benefits_ar:
      "يساعد على استرخاء العضلات، وتحسين جودة النوم، وتنظيم ضغط الدم وسكر الدم وتهدئة الأعصاب.",
    consumption:
      "Adults need 310 to 420 mg per day from leafy greens, nuts, seeds, dark chocolate, and whole grains.",
    consumption_ar:
      "يحتاج البالغ من 310 إلى 420 ملغ يومياً من الخضروات الورقية والمكسرات والبذور والشوكولاتة الداكنة.",
  },
  caffeine: {
    name: "Caffeine",
    name_ar: "الكافيين",
    description:
      "Caffeine is a natural central nervous system stimulant found in coffee, tea, cacao, and yerba mate.",
    description_ar:
      "الكافيين منبه طبيعي للجهاز العصبي المركزي يتواجد في القهوة والشاي والكاكاو ويعزز اليقظة والانتباه.",
    benefits:
      "Improves alertness, reduces perceived physical exertion during workouts, and sharpens cognitive reaction time.",
    benefits_ar:
      "يعزز اليقظة والتركيز الذهني، ويقلل الشعور بالإجهاد أثناء التمرين ويحسن سرعة رد الفعل.",
    consumption:
      "Up to 400 mg per day (about 3-4 cups of brewed coffee) is considered safe for most healthy adults.",
    consumption_ar:
      "تصل الكمية الآمنة لمعظم البالغين إلى 400 ملغ يومياً (حوالي 3 إلى 4 أكواب قهوة).",
  },
  potassium: {
    name: "Potassium",
    name_ar: "البوتاسيوم",
    description:
      "Potassium is an essential intracellular electrolyte that balances sodium to govern osmotic pressure and heart rhythm.",
    description_ar:
      "البوتاسيوم كهرل أساسي داخل الخلايا يوازن الصوديوم وينظم الضغط الإسموزي وإيقاع ضربات القلب.",
    benefits:
      "Helps lower blood pressure, prevents muscle cramps, offsets excess sodium, and supports renal health.",
    benefits_ar:
      "يساعد في خفض ضغط الدم، ويمنع الشد العضلي، ويوازن الصوديوم الزائد ويدعم وظائف الكلى والقلب.",
    consumption:
      "Adults should aim for 2,600 to 3,400 mg daily from bananas, potatoes, spinach, legumes, and avocados.",
    consumption_ar:
      "يوصى بـ 2600 إلى 3400 ملغ يومياً من الموز والبطاطس والسبانخ والأفوكادو والبقوليات.",
  },
  selenium: {
    name: "Selenium",
    name_ar: "السيلينيوم",
    description:
      "Selenium is an essential trace mineral forming selenoproteins that protect against cellular oxidation and aid thyroid enzymes.",
    description_ar:
      "السيلينيوم عنصر نادر أساسي يدخل في مضادات الأكسدة وتصنيع هرمونات الغدة الدرقية وحماية الحمض النووي.",
    benefits:
      "Powerful antioxidant shield, supports thyroid metabolism, strengthens immunity, and preserves cell longevity.",
    benefits_ar:
      "مضاد أكسدة قوي يحمي الخلايا، ويدعم نشاط الغدة الدرقية وصحة الجهاز المناعي والخصوبة.",
    consumption:
      "Recommended allowance is 55 µg daily, easily supplied by seafood, poultry, eggs, and Brazil nuts.",
    consumption_ar:
      "تبلغ الحصة اليومية الموصى بها 55 مكغ، وتتوفر في الأسماك والبيض والدواجن والجوز البرازيلي.",
  },
  vitamin_c: {
    name: "Vitamin C",
    name_ar: "فيتامين سي",
    description:
      "Vitamin C (ascorbic acid) is a water-soluble antioxidant required for collagen biosynthesis and immune defenses.",
    description_ar:
      "فيتامين سي مضاد أكسدة مائي أساسي لتخليق الكولاجين، وترميم الأنسجة، وامتصاص الحديد وتقوية المناعة.",
    benefits:
      "Accelerates skin healing, boosts white blood cell resilience, protects against free radical damage, and optimizes iron uptake.",
    benefits_ar:
      "يعزز نضارة البشرة والتئام الجروح، ويقوي المناعة ضد العدوى، ويضاعف امتصاص الحديد النباتي.",
    consumption:
      "Adults require 75 to 90 mg daily, plentiful in citrus, bell peppers, kiwi, broccoli, and berries.",
    consumption_ar:
      "يحتاج البالغ من 75 إلى 90 ملغ يومياً، ويتوفر بكثرة في الحمضيات والفلفل الرومي والكيوي والفراولة.",
  },
  vitamin_d: {
    name: "Vitamin D",
    name_ar: "فيتامين د",
    description:
      "Vitamin D is a secosteroid hormone synthesized in skin under sunlight, governing calcium absorption and immune balance.",
    description_ar:
      "فيتامين د هرمون دهني ينتجه الجلد عند التعرض لأشعة الشمس، وهو المنظم الأول لامتصاص الكالسيوم والفوسفور.",
    benefits:
      "Builds and maintains bone density, strengthens innate immune response, elevates mood, and supports muscular strength.",
    benefits_ar:
      "يقوي العظام والأسنان، ويدعم كفاءة جهاز المناعة، ويحسن الحالة المزاجية وقوة العضلات.",
    consumption:
      "Recommended allowance is 600 to 800 IU (15-20 µg) per day from sunlight, fatty fish, eggs, and fortified milk.",
    consumption_ar:
      "الحصة الموصى بها 600 إلى 800 وحدة دولية (15-20 مكغ) يومياً من الشمس والأسماك الدهنية والبيض والمدعمات.",
  },
  vitamin_k: {
    name: "Vitamin K",
    name_ar: "فيتامين ك",
    description:
      "Vitamin K acts as an essential cofactor for blood clotting cascades and osteocalcin carboxylation for bone mineralization.",
    description_ar:
      "فيتامين ك عنصر جوهري لتجلط الدم الطبيعي، وتثبيت الكالسيوم داخل العظام ومنع ترسبه في الشرايين.",
    benefits:
      "Regulates physiological blood clotting, preserves skeletal architecture, and protects arterial elasticity.",
    benefits_ar:
      "يمنع النزيف ويسرع التئام الجروح، ويقوي العظام ويحمي صحة الأوعية الدموية والقلب.",
    consumption:
      "Adults require 90 to 120 µg per day from green leafy vegetables like kale, spinach, parsley, and broccoli.",
    consumption_ar:
      "يحتاج البالغ من 90 إلى 120 مكغ يومياً من الخضار الورقية كالسبانخ والملفوف والبقدونس والبروكلي.",
  },
  vitamin_a: {
    name: "Vitamin A",
    name_ar: "فيتامين أ",
    description:
      "Vitamin A encompasses retinoids and provitamin carotenoids crucial for vision, immune competence, and cellular differentiation.",
    description_ar:
      "فيتامين أ يشمل الريتينول والكاروتينات الضرورية لصحة البصر، ونضارة البشرة، وتمايز الخلايا ومناعة الجسم.",
    benefits:
      "Maintains low-light vision, supports mucous membrane barriers, protects epithelial tissues, and aids healthy reproduction.",
    benefits_ar:
      "يحافظ على الرؤية الليلية وصحة القرنية، ويجدد خلايا الجلد والأغشية المخاطية ويدعم المناعة.",
    consumption:
      "Adults need 700 to 900 µg RAE daily from carrots, sweet potatoes, liver, eggs, and dark green vegetables.",
    consumption_ar:
      "يحتاج البالغ من 700 إلى 900 مكغ يومياً من الجزر والبطاطا الحلوة والبيض والورقيات الداكنة.",
  },
  vitamin_e: {
    name: "Vitamin E",
    name_ar: "فيتامين هـ",
    description:
      "Vitamin E (alpha-tocopherol) is a primary lipid-soluble antioxidant safeguarding cell membranes from lipid peroxidation.",
    description_ar:
      "فيتامين هـ مضاد أكسدة دهني رئيسي يحمي أغشية الخلايا من التلف التأكسدي ويدعم صحة الشرايين والبشرة.",
    benefits:
      "Neutralizes cellular oxidative stress, supports healthy skin and capillary vessels, and enhances immune defense.",
    benefits_ar:
      "يحمي الخلايا من الشيخوخة والتلف، ويعزز صحة الأوعية الدموية ومرونة الجلد والمناعة.",
    consumption:
      "Adults require 15 mg per day, abundant in sunflower seeds, almonds, vegetable oils, and leafy greens.",
    consumption_ar:
      "يحتاج البالغ حوالي 15 ملغ يومياً، ويتوفر بكثرة في بذور دوار الشمس واللوز والزيوت النباتية.",
  },
};

export default nutritionInfo;
