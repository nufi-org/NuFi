# NuFi

تطبيق تغذية شامل مبني بـ **React Native + Expo**، يعمل محليًا بالكامل (Local-First / Offline-First) على **Android** و **iOS**، مع **معاينة ويب (Web Live Preview)** مطابقة قدر الإمكان لتجربة الهاتف. الواجهة تدعم **العربية (RTL)** و**الإنجليزية (LTR)** فقط، وتشمل إدارة الطعام والشراب والوجبات والماء والوزن والتغذية المتقدمة ومعايرة القياس باليد والتوصيات والتنبيهات اليومية والإدخال الصوتي والتعرّف على الصور ومسح بطاقة القيم الغذائية دون اتصال ومتجر إضافات وتخصيص كامل للشاشات.

> **لا يوجد خادم خلفي (Backend) للتطبيق.** جميع بيانات المستخدم والوجبات والماء والتخطيطات تخزّن محليًا على الجهاز/المتصفح. مجلد `scripts/` يحتوي أدوات Node.js للتطوير والبناء والمعايرة الحسابية فقط (خادم المعاينة، بناء قاعدة USDA، تجهيز أصول OCR، التقييم، فحوصات الحكم المعماري).

---

## المنصات

| المنصة | الحالة | ملاحظات مهمة |
| --- | --- | --- |
| **Android / iOS** | تطبيق أساسي (Mobile-First) | تخزين MMKV مع خزنة مشفرة AES-256 ومفتاح في SecureStore، كاميرا VisionCamera، صوت عبر `expo-speech-recognition`، OCR عبر ML Kit (لاتيني فقط). تتطلب الوحدات الأصلية Development Client وليس Expo Go. |
| **Web** | معاينة مباشرة | تخزين `localStorage` + ذاكرة، خزنة مشفرة AES-GCM في IndexedDB، كاميرا `getUserMedia`، صوت عبر Web Speech API مع بديل `MediaRecorder`/`getUserMedia`، OCR عبر Tesseract.js بأصول محلية على نفس الأصل، رفع الصورة يعرض نتيجة محلية تجريبية بدل رفعها للسحابة. |

---

## التشغيل السريع

يتطلب Node.js (المشروع يستخدم Node 22 في سير العمل) وnpm.

```sh
npm install                 # يشغّل postinstall: node ./scripts/patch-expo-router.js
npm start                   # يجهّز أصول OCR ثم يبني dist إن لم يوجد ويخدم المعاينة على http://localhost:3000
npm run dev                 # نفس خادم المعاينة scripts/web-preview.mjs
npm run web                 # Expo dev server على المنفذ 8081
npm run build               # expo export --platform web إلى dist/
npm run android             # expo run:android
npm run ios                 # expo run:ios
```

- `npm start` و`npm run dev` يشغّلان `scripts/web-preview.mjs` (منفذ 3000، استضافة `0.0.0.0`، ضغط gzip لملفات css/html/js/json/mjs، وfallback إلى `dist/index.html`). إذا لم يكن `dist/index.html` موجودًا يبدأ بناء `expo export --platform web` تلقائيًا.
- `prestart` و`predev` و`preweb` و`prebuild` تشغّل `scripts/prepare-nutrition-ocr-assets.cjs` لتجهيز أصول Tesseract المحلية في `public/nutrition-ocr/` (مجلد مستثنى من Git).
- `postinstall` يشغّل `scripts/patch-expo-router.js` (لا توجد حاجة لـ patch-package أو تعديل `node_modules` يدويًا).

### أوامر الاختبار والجودة

```sh
npm test                                  # Jest (jest-expo)
npm test -- src/utils/foodSearchEngine.test.ts
npm run test:node                         # اختبارات Node الخالصة عبر node-test-loader وtransform-types
npm run lint                              # ESLint (يشمل formatjs/no-literal-string-in-jsx)
npx tsc --noEmit                          # فحص أنواع TypeScript الصارم
node scripts/check-architecture-ratchet.mjs
node scripts/check-bundle-smoke.mjs       # بعد npm run build
node scripts/check-bundle-smoke.mjs --update-baseline   # عند تحديث خط الأساس بوعي
node scripts/check-performance-guardrails.mjs   # ميزانيات الأداء: JS/fonts/route splitting بعد البناء (أو --static-only)
```

### أوامر القيم الغذائية (OCR) والتقييم

```sh
npm run nutrition:ocr:assets              # تجهيز أصول Tesseract المحلية (يتخطى الملفات المطابقة)
npm run nutrition:ocr:assets -- --force   # إعادة نسخ كاملة
npm run nutrition:ocr:evaluate -- --input /path/to/photos --output /tmp/label-eval
npm run nutrition:ocr:evaluate -- --provider fixtures --input /path/to/recorded-fixtures --output /tmp/label-eval --batch batch-01 --profile eg_gso
npm run nutrition:ocr:diff -- /tmp/run_a/report.json /tmp/run_b/report.json
```

تفاصيل المحرك والتقييم والخصوصية في [src/utils/nutritionLabel/README.md](./src/utils/nutritionLabel/README.md).

---

## الميزات الفعلية

### 1) الحساب المحلي والإعداد والتخصيص الأولي

- **دخول محلي بالكامل** (`src/screens/login`، `src/query/hooks/useLogin.ts`): يقرأ `LOCAL_USERS`، ينشئ توكن جلسة محليًا، ويحفظ `USER` و`TOKEN`؛ لا يوجد تحقق عبر خادم.
- **تسجيل محلي متعدد الخطوات** (`src/screens/register`، `useRegister.ts`): بيانات الحساب والاسم والبريد وكلمة المرور (8 أحرف على الأقل مع حرف كبير وصغير) والقياسات؛ يتحقق من صحة البريد وعدم التكرار ونطاق الطول (50–300 سم) والوزن (20–500 كجم) ثم يحفظ المستخدم محليًا.
- **نسيان كلمة المرور**: شاشة `forgotPassword` فارغة (غير منفّذة، لا يوجد بريد/استعادة كلمة مرور).
- **Onboarding من 4 شرائح** (`src/screens/onboarding`): ترحيب، تتبع، أهداف، قياسات؛ مع PagerView، اختيارات عجلة للوزن (kg/lb/st) والطول (cm/in/ft) والعمر (سنوات/سنة ميلاد/شهور)، الجنس، شريط مستوى النشاط، الهدف وسرعة الهدف.
- عند الإكتمال ينشئ ملف ضيف/محلي (`IS_GUEST=true`، `ONBOARDING_COMPLETED=true`، `USER`، BMR/TDEE، ملف نظام التغذية) ويحوّل إلى تبويبات التطبيق. التوجيه الجذري في `src/app/index.tsx`.
- **الملف الشخصي** (`src/screens/profile`, `src/app/(auth)/(tabs)/(profile)`):
  - شاشة قابلة للتخصيص بالكامل عبر ويدجتات: `profile_summary.details` (البيانات الشخصية)، `settings.nutrition_system`، `settings.hand_calibration`، `settings.customization`، `settings.modes` (شارة «مخصص» عند وجود تخصيص)، `settings.favorites` (شارة العدد)، `settings.data_layout` (شارة الحالة)، `settings.language`، `settings.dark_mode` (مفتاح تبديل)، `settings.logout`، بالإضافة إلى مواضع إضافات مثبتة.
  - بيانات شخصية تعرض الاسم/البريد/العمر/الجنس/الطول/الوزن وBMI وتصنيفه، مع روابط تحديث الملف وسجل الوزن.
  - تحديث الملف (`src/screens/updateUser`) يحفظ القياسات/البيانات مع تحقق من المسودة، وسجل الوزن (`src/screens/weightHistory`) يعرض مخطط الوزن وسجل التغييرات.
  - تسجيل الخروج يمسح `TOKEN`/`USER`؛ للضيف يمسح أيضًا `IS_GUEST`/`ONBOARDING_COMPLETED` ويعود لـ onboarding، وللحساب المحلي يعود لتسجيل الدخول.
  - لافتة الضيف ولافتة حالة توفر الملف عند التحميل/الخطأ.
- **اللغة والمظهر**: تبديل العربية/الإنجليزية من `src/screens/language` (يحفظ `LANGUAGE_CODE`، يفعّل RTL عبر `I18nManager.forceRTL`)، والوضع الداكن عبر `COLOR_SCHEME` مع مزامنة `dark` على `document.documentElement` في الويب.

### 2) كتالوج الطعام والبحث والتفاصيل

- **قاعدة USDA محلية مضغوطة** في `src/assets/data/` (حجم كلي ≈ 3.4MB):
  - `usda_metadata.json` (≈39KB) يسجّل: `totalFoods: 13225`، `fnddsFoodsCount: 5185`، `foundationFoodsCount: 424`، `srLegacyOnlyCount: 7616`، `totalNutrientsCatalog: 240`، `chunkCount: 14`، إضافة إلى التصنيفات والوحدات وترجمات الوحدات.
  - `usda_search_index.bin` + 14 جزءًا `usda_chunk_0..13.bin` تُفكّ عبر `fflate` في `src/utils/usda/usdaAssetAndChunkLoader.ts` و`src/utils/usdaDatabase.ts` دون تحميل كل الأجزاء.
- **محرك بحث محلي** (`src/utils/foodSearchEngine.ts` + `src/utils/foodSearch/`):
  - تطبيع عربي/إنجليزي: إزالة التشكيل/تطبيع الهمزات، حذف أداة التعريف العربية، طي الحروف المتشابهة، plural الإنجليزي، وتوكنة وإزالة التكرار.
  - مطابقة متسلسلة/تقريبية بـ Damerau-Levenshtein وحدود مسافة حسب طول الاستعلام، مع ترتيب نتائج وأوزان دلالية (تطابق أساسي/بادئة/جزء/كلمة رأس/مرادفات/أسماء محلية).
  - تعزيز النتائج بالمفضلة (`FAVORITE_RELEVANCE_FLOOR` و`FAVORITE_BOOST`) وبالعادات/السجل (`computeHabitBoost`: التكرار، النافذة الزمنية، نفس الوجبة، السياق المطابق) واستدلال النوع food/drink وتصفية التصنيفات وصفحات (`page`/`pageSize`).
  - دمج أطعمة الإضافات المثبتة في فهرس البحث والقوائم والتصنيفات عبر `src/utils/addonManager/foodAddonAdapter.ts`.
  - شاشة الأطعمة (`src/screens/foods`) تعرض بحثًا مع تاريخ بحث، شرائح تصنيفات متعددة الاختيار، قائمة نتائج، وواجهة قابلة للتخصيص.
- **تفاصيل الطعام** (`src/screens/foodDetail`):
  - شارة مصدر (`foundation` / `fndds` / `sr_legacy` / `addon`)، اختيار الحصة/القياس (مع حصة 100غ افتراضية)، عداد كمية بحدود مدعومة (`portionQuantity`)، حساب الماكروز والطاقة بالنسبة للوزن المختار، ومجموعات المغذيات الدقيقة الديناميكية.
  - الانتقال إلى تفاصيل القيم الغذائية (`nutritionDetail`) لعرض حقائق ثابتة + مغذيات ديناميكية مصنفة (فيتامينات/معادن/كربوهيدرات/أحماض دهنية/أحماض أمينية/أخرى).
- **شاشة المغذيات الدقيقة** (`src/screens/micronutrients`): رؤوس وتنبيهات، عوامل المساهمة، اكتمال السجل، ملخص، تفاعلات، أقسام عناصر، وإشعار سريري، مع دعم التركيز (focus).
- **المفضلة** (`src/utils/favorites` + `src/screens/favorites/FavoritesScreen.tsx`):
  - الحد الأقصى 500 عنصر، نوع food/drink، وسوم (سريع/أساسي)، عدّادات استخدام، أقفال تزامن، ربط بوصفة `recipeId`، إضافة من الكتالوج، إزالة مع شريط تراجع/استعادة، تصفية بالوسوم، وبناء وجبة/مشروب مخصص من المفضلة عبر `customBuilder`.
- **الوصفات المخصصة** (`src/utils/customRecipes` + `src/screens/customBuilder/CustomBuilderScreen.tsx`):
  - حد أقصى 250 وصفة، نوع food/drink، مكونات بكميات (g/ml)، عدد حصص، حجم بالسوائل `volumeMl` للمشروبات، تقييم مباشر (`evaluateRecipeLive`) مع لقطات ماكروز (إجمالي/لكل حصة/لكل 100مل) ولقطات مكونات، إنشاء/تحديث/تكرار/حذف/تسجيل فوري كوجبة، استبدال مكوّن، وحفظ كوصفة مفضلة.

### 3) تسجيل الوجبات والتوزيع اليومي والسجل والمخططات

- **إضافة وجبة** (`src/screens/addMeal`, `src/app/(auth)/(tabs)/(home)/addMeal.tsx`):
  - اختيار أطعمة من البحث/المفضلة/الوصفات، آلة حالة مسودة (`addMealDraftMachine.ts`)، تعديل الكمية/الحصة، إزالة/تفريغ، حفظ إلى الوجبة المستهدفة، وإدخال المكمّلات (`SupplementEntrySection`).
  - **توزيع ذكي بين الوجبات** (`mealRoutingStore.ts` + `LiveMealRoutingBar`): تفضيلات متعلّمة لكل عنصر/وجبة، تجاوزات أهداف الوجبات، أقفال وجبات، وضع اليوم الحر (off-day)، منع التجاوز الصارم (strict no-overflow)، هامش مرونة، تنعيم أسبوعي، أقفال أهداف تاريخية، استيعاب الفروق (delta absorption) بين الوجبات غير المقفلة، ملاحظات تنبيه مع إزالة تكرار، وإعادة تعيين التوزيع/التفضيلات المتعلّمة. التخزين `ADD_MEAL_ROUTING_PREFS` بمخطط مُنقّى الإصدار 1.
- **ملخص اليوم** (`daySummary`): أقسام وجبات، تعديل عنصر (كمية، حذف بتأكيد، تغيير الوجبة/الوقت/الوسم/`consumedAt`، استبدال طعام آخر ببحث)، وزر عائم للتوصيات.
- **سجل الوجبات** (`mealHistory`): تنقل بالتواريخ، مخطط يومي (`DailyChart`)، مخطط أسبوعي (`WeeklyChart`)، خريطة حرارية (`Heatmap`)، شرائح متوسط أسبوعي/تجاوز/توازن، شارة الهدف التاريخي، والانتقال لتحرير وجبات اليوم.
- **الوزن**: `weightHistory` + `WeightChart`.
- **القياس** (`src/screens/measurement`): اختيار قياسات/أجزاء ووزن إجمالي وسعرات، دمج `HandPortionWidget` مع إمكانية تطبيق تقدير اليد أو التحويل إلى الجرام، وحفظ كوجبة.
- **الرئيسية** (`src/screens/home`): رأس الصفحة ثم ويدجتات قابلة للتخصيص: `navigation.meal_history`، `addons_store.shortcut`، `daily_targets.summary` (BMR/TDEE/المستوى/الهدف المعدّل يوميًا)، `calendar_selector.slider`، `calories_summary.overview`، `nutrition_insights.card` (تنبيه النقص، مدخل التوصيات، مدخل المغذيات، صف الالتزام/الخطة)، `meals_tracker.list`، `water_tracker.overview`، `weight_tracker.selector`، `daily_tips.cards`، `voice_input.floating_mic`، `recommendation.ai`.
- **الشاشات الأخرى القابلة للتخصيص**: الأطعمة (بحث/نتائج)، التحول (خط زمني + مداخل إضافة طريقة)، الإنجازات (شارات)، الملف الشخصي (صفوف الإعدادات).
- **التبويبات**: الرئيسية، الأطعمة، الإنجازات، التحول، الملف الشخصي (`src/components/BottomBar`).

### 4) تتبع الماء

`src/screens/addWater` (نسخة منفصلة للويب `index.web.tsx`) و`src/utils/services/waterService.ts`:

- **7 أوعية جاهزة**: كوب صغير 125مل، كوب قياسي 250مل، مج 330مل، تُمبلر 480مل، زجاجة رياضية 700مل، زجاجة لتر 1000مل، إبريق 1750مل.
- **استوديو أوعية مخصصة** (`VesselCustomizeStudio.tsx` + `waterVesselCustomization.ts`): أشكال SVG قابلة للتعديل (نسب عرض/ارتفاع، مقبض/غطاء/شفاطة/فتحة سكب)، سعة 50–2500مل، اسم مخصص، حفظ/تعديل/حذف، وتجاوزات شكل/سعة.
- **الملء بالسحب** (`computeDragVolumeMl`) على الواجهة الأصلية والويب مع مزامنة، **تبديل تلقائي للأوعية** بحدود تباطؤ (hysteresis 6%/10% وحد أدنى 15مل) لمنع الاهتزاز، وإرجاع/تراجع.
- **أولوية اختيار الوعاء الرئيسي**: مثبّت (pinned) ← الأكثر استخدامًا (frequent) ← آخر وعاء في الجلسة ← الافتراضي القياسي.
- **إدخال يدوي** بوحدات ml/oz مع تحويل دقيق (`1 fl oz = 29.5735295625 ml`) وتحقق من المدخلات.
- **تنبيه التجاوز الشديد** عند تجاوز 2500مل في إدخال واحد مع مؤقت تبريد 4.5 ثانية وطبقة مرئية خاصة.
- حدود الخدمة: إدخال واحد أقصى 5000مل، ومجموع يومي أقصى 12000مل، مع منع التكرار حسب المعرّف أو الوقت+الكمية، ودعم `consumedAt` والمنطقة الزمنية.

### 5) نظام التغذية (اليد/الجهاز)

`src/screens/nutritionSystem` و`src/utils/nutritionSystem/` و`src/store/nutritionSystemStore.ts`:

- **ثلاثة مستويات**: `standard` (قياسي)، `recommended` (موصى به)، `advanced` (متقدم) مع أهداف يومية نشطة لكل مستوى/تاريخ.
- **المكونات**:
  - الخصائص الفسيولوجية وتكوين الجسم وطرق تقدير الدهون (مباشر/محيطات) مع إشعارات استشارة طبية.
  - جدول أسبوعي من 7 أيام: مستوى الجهد، حركة العمل، الخطوات، المشي، التدريب/الرياضة/العضلات/الجهد/المجموعات/المدة/التوقيت، وسجلات التنفيذ (النوم، الطاقة، الأعراض، مرحلة الحيض)؛ الافتراضي: تدريب معتدل السبت/الاثنين/الأربعاء/الخميس والباقي راحة.
  - الطاقة والماكروز، الألياف، سقف الدهون المشبعة، المغذيات الدقيقة ومراجع DRIs.
  - تفضيلات الوجبات، المعايرة والمراجعات الدورية (check-ins)، تقييم القدرات وفتح قدرات مثل `precision_macros_and_fiber`، المكمّلات، الإشعارات الطبية (قصور/مكمّلات/حالات طبية) وحدود الأمان.
  - توزيع سعرات الوجبة 30/40/30 وهدف الترطيب اليومي، ومزامنة إشارات الاستخدام مع التوصيات.
- شاشات الأقسام: `StandardTierSection`، `RecommendedTierSection`، `PhysiologySection`، `ScheduleSection`، `EnergyMacrosSection`، `CalibrationSection`، `CapabilitiesInsightsCard`، وبطاقات فرعية للدهون/المغذيات/التفضيلات/النوم.

### 6) معايرة الحصص باليد

`src/screens/handCalibration` و`src/utils/handCalibration` و`src/components/HandPortionWidget`:

- **معايرة الشاشة ببطاقة ISO/IEC 7810 ID-1** (`85.6 × 53.98 mm`) بطريقتي القالب (template) واللمس (touch)، أو تقدير الجهاز، أو بطاقة غير قياسية، أو يدوي؛ درجات الثقة: device 0.55، non-standard 0.68، template/touch/manual 0.9.
- **المسار الموجّه**: `screen → hand → palm → fist → thumb → review` (مع خطوات قياس palm/fist/thumb وحقول cupped hand).
- **القياسات والحدود**: drift thresholds 0.03 للتحذير و0.08 للقفل، bias bounds ±20%، نطاقات تشريحية للأبعاد، فحوص اتساق بين اليدين والنسب، تسوس الثقة/العمر، وحلقات سجل تدقيق/أخطاء/تراجع محدودة (5/8/10).
- **معايرة الانحياز بالوزن الحساس** (Shadow Mode): حد أدنى 3 عينات، EMA α=0.25، خطوة قصوى 0.06، ورفض القيم الشاذة بأكواد رقمية غير شخصية.
- **بوابات الأمان**: Bucket Shift Gate ≤10% بمقارنة S/M/L/XL، وبوابة الفرجار ±1.0 مم على 3 أجهزة موثّقة في [docs/CALIPER_GATE_PROTOCOL.md](./docs/CALIPER_GATE_PROTOCOL.md) بتاريخ `2026-12-22`؛ الحالة الحالية: `caliperGateVerified: true` و`autoPromotionBlocked: false`، مع إمكانية التراجع الفوري بضبط أي منهما.
- **التصدير/الاستيراد** منزوع المعلومات الشخصية مع checksums وأكواد تدقيق رقمية، و`HandPortionWidget` مدمج في شاشة القياس/إضافة الوجبة.

### 7) التوصيات الذكية

`src/utils/aiRecommendations/` + `src/screens/aiRecommendation` + `src/components/AIRecommendation`:

- **محرك استشاري حتمي يعمل محليًا بمراحل** (Meal Analysis → Clinical/Life Stage → Sport/Quality → Timing/Non-Meal → Hydration/Recovery → Insights/Summary) مع بديل حتمي (`deterministicAdvisorFallback`) عند غياب/نقص البيانات — **بدون LLM أو خدمة سحابية**.
- **7 حالات تدهور**: `loading`، `ready`، `partial`، `empty`، `timeout`، `network-error`، `disabled`.
- حماية الطلبات `RequestLifecycleGuard` (رمز جيل + `AbortController` + `correlationId`)، ذاكرة تخزين مؤقتة TTL، وبناء سياق من الوجبات والماء والمغذيات الدقيقة والسجل والإشارات، بتوقيت/منطقة زمنية.
- تحليل جودة الطعام (طبقات NOVA)، حالات سياقية (كافيين متأخر، صيام رمضان، عمل ليلي، ارتجاع/قولون عصبي، نوم سيء)، قيود/تحذيرات، تعريب/توطين المخرجات، وحالات تأريض/بحث مرجعي، وتسجيل تيليمتري منقّى.
- مفتاح إيقاف `aiRecommendationsEnabled`.

### 8) التنبيهات والنصائح اليومية

`src/utils/dailyTips/` + `src/components/DailyTips` + `src/utils/dailyTips/catalogRules/`:

- خط أنابيب بذور/سياق/قواعد كتالوج/تعارضات وأهداف/دوران/عمل (`tipsPipeline`, `dailyTipsEngine`).
- كتالوج قواعد مصنّف (أطعمة وتوافر حيوي، تعافٍ وتحضير، توقيت وسلوك، سياقات تكيفية) مع نصائح تُنجز مرة واحدة (`ONE_TIME_DAILY_TIP_IDS`) ومواصفات إجراء (action specs) وربط تنقّل.
- **تخزين مُرقّم** بمفاتيح `DAILY_TIPS_DONE` و`DAILY_TIPS_ROTATION` (schemaVersion 1) ومفاتيح حجر (`*_QUARANTINE`) ومفاتيح `DAILY_TIPS_RETIRED`، هجرة v0→v1، حماية حصة التخزين، مزامنة بين تبويبات المتصفح (أحداث storage)، كاش منع التكرار داخل الجلسة، وسجل idempotency للإجراءات.
- تقدم عند العودة للمقدمة (`AppState`/`visibilitychange`) وتراجع عن إنجاز مع لقطة، واختبارات ضغط وأعطال.
- مفتاح `dailyTipsMigrationsEnabled`.

### 9) الإدخال الصوتي للوجبات

`src/hooks/useVoiceFoodInput.ts` + `src/hooks/voiceFoodInput/` + `src/utils/voiceMealParser.ts` + `src/components/VoicePreviewModal` + `VoiceMicButton`:

- **التقاط الصوت**: أصلي عبر `expo-speech-recognition`؛ ويب عبر Web Speech API مع بديل `MediaRecorder`/`getUserMedia`، مع كشف أخطاء الأذونات/الأجهزة وحالات الاستماع.
- **محلل لغوي حتمي**: حزم en/ar، مراحل normalize/segment → quantity/unit → match/score → meal slot/time → build item → smart context/follow-ups، جداول أجزاء الطعام وlexicons وقواعد تطبيع وأرقام كميات (مع اختبارات fuzz/golden).
- **المراجعة والتحكم**: تحرير النص وإعادة التحليل، بطاقات عناصر ببدائل ومرافقين ومتابعات، تبديل الحصة/الكمية/الوجبة، تراجع/إعادة للصياغة، حماية من تجاهل تغييرات غير محفوظة، مفتاح `Escape` على الويب، وحفظ مع ledger idempotency، ثم إمكانية التراجع عن الوجبة المحفوظة عبر toast.
- بحث المطابقة يستخدم الكتالوج وUSDA وهوية/قواعد الإضافات (حد أقصى 500 طعام إضافة في المطابقة الصوتية).
- مفتاح `voicePreviewAdvancedEnabled` يتحكم في تراجع/إعادة المسودة ومطالبة تجاهل التغييرات.

### 10) الكاميرا والصور وبطاقة القيم الغذائية دون اتصال

- **الكاميرا**:
  - أصلي (`src/screens/camera/index.tsx`): VisionCamera بالكاميرا الخلفية، `takePhoto`/photo output، أذونات، ومعاينة بثلاثة إعدادات ROI (full/label/tight) عند تفعيل مختبر الملصق.
  - ويب (`index.web.tsx`): `getUserMedia` إلى فيديو ثم التقاط blob، مع أذونات/أخطاء وROI.
  - شاشة `scanFood` الحالية هيكلية: مكوّن `FoodDetector` معلّق/غير مفعّل.
- **رفع الصور** (`src/screens/photoUpload`):
  - أصلي: يرفع الصورة إلى نقطة خارجية واحدة `POST https://api.nuttrackerapi.com/api/v1/food/searchFoodFromPhoto` عبر `usePhotoSearch` ثم يعرض النتائج في الأطعمة.
  - ويب: لا يرفع الصورة؛ يعيد أول عنصر من كتالوج تجريبي محلي (`src/utils/services/photoSearch.web.ts`) لعرض المعاينة، مع مدخل مختبر بطاقة القيم الغذائية.
- **مختبر بطاقة القيم الغذائية دون اتصال** (`src/utils/nutritionLabel/` + `src/screens/nutritionLabelLab`):
  - محرك حتمي بقواعد مجمّدة `NUTRITION_RULESET_V1` إصدار `1.0.0` (عميق التجميد)، لا سحابة/LLM/VLM/باركود.
  - OCR ويب عبر Tesseract.js بأصول worker/core/models محلية على نفس الأصل في `public/nutrition-ocr/` (يتحقق منها ويخزنها في Cache Storage قبل الإعلان عن اللغة)، ومعالجة صور في Web Worker (حد دخل 25MiB و48MP وتصغير إلى 3000px، أخطاء `worker_oom`/`ocr_unavailable` صريحة، تنظيف كائنات/عاملات بعد كل تشغيل).
  - أصلي عبر ML Kit لاتيني (`supportsArabic: false`)؛ العربية تنسحب صراحة ولا تستخدم OCR اللاتيني. معالجة البكسل أصلية عبر React Native Skia وعلى الويب عبر Canvas.
  - تتبع المصدر/الثقة، عدم تأكيد الحقول تلقائيًا، تعارضات الجلسة تعرض اختيار إطار صريح لكل حقل دون حساب متوسط، تصدير حزمة إعادة تشغيل ZIP (إزالة EXIF/نصوص PNG وملف `ground_truth.json` فارغ)، تقرير تشخيصي وتوقيتات وglare mask، استبقاء 7 أيام وبحد أقصى 50 سجلًا.
  - لقطة ثابتة يدوية مع قراءتين متطابقتين (حتى 3 محاولات) للتحقق من الاستقرار، دون ادعاء أخذ عينات فيديو.
  - المفتاح `nutritionLabelLabEnabled` افتراضيًا `true`، ويقبل `EXPO_PUBLIC_NUTRITION_LABEL_LAB_ENABLED`.

### 11) متجر الإضافات

`src/utils/addonManager.ts` + `src/utils/addonManager/` + `src/utils/addonRuntime.ts` + `src/screens/addons`:

- كتالوج بعيد على `https://omarpatef2001-pixel.github.io/nufi-addons-store/catalog.json` مع كتالوج احتياطي مدمج وذاكرة كتالوج/تعريفات (مهلة 10 ثوانٍ، تحقق من روابط/id، نمط ملف `addons/*.json`).
- تحقق من المخطط (`addonSchemaContract`/`addonSchemaRunner`/`addonManager.validation`)، تنزيل/تثبيت/تحديث/إزالة، حالات (`not_installed`/`installed`/`update_available`) وتقدم تنزيل، تصنيفات المتجر وحالات العناصر وبياناته الوصفية.
- **ويدجتات مستقلة** تظهر ضمن السجل الموحد للتخصيص مع مواضع لكل شاشة (وأرشيف مواضع بحد أقصى 50)، و**حزم بيانات/أطعمة مدمجة** تُدمج عبر `foodAddonAdapter` في البحث والتفاصيل والوجبات والصوت والوصفات والتصنيفات والوحدات والمرادفات.
- ترجمات الإضافات تُزامن ديناميكيًا داخل i18n (عبر `src/i18n/addonTranslations.ts`).
- مفاتيح التخزين الديناميكية: `@installed_addons`، `@installed_standalone_widgets`، `@installed_embedded_data`، `@addon_placement_archive`، `@addon_catalog_cache`، `@addon_definition_cache:*`؛ على الويب بادئة `@web_addon_data:` ومجلد `web-addons/`، وعلى الأصل `documentDirectory/addons/`.
- تنفيذ آمن لعناصر الكتالوج عبر `DynamicAddonRenderer`/`addonRuntime` مع تحقق من الروابط الخارجية وقوائم المصادر.

### 12) التخصيص والتخطيط المتكيف

- **5 شاشات قابلة للتخصيص**: `home`، `foods`، `transformation`، `achievements`، `profile`.
- **سجل موحد للويدجتات** (`src/screens/customization/`):
  - `widgetFactory.ts` يعرّف المصنع و42 ويدجت مدمجًا (إلى جانب 5 شاشات قابلة للتخصيص)، منها ويدجتات الصفحة الرئيسية، ومنتقي الطعام، ومواضع الإضافات، وربط مكونات التكامل مثل `profile.personalDetails` و`settings.*` (ومنها `settings.modes`) و`nutrition.add_meal` و`health.measurement`.
  - `builtInRegistry.ts`/`registryNormalizer.ts` يدمجان الويدجتات المدمجة مع ويدجتات الإضافات المثبتة (ويحوّل ويدجت الإضافة عبر `addonWidgetMapper.ts`)، مع تطبيع أسماء الشاشات.
  - `layoutDefaults.ts` يبني التخطيط الافتراضي وأحجام الويدجتات (`compact`/`half`/`full`) وأعمدة الشبكة (`GRID_COLUMNS` في `src/utils/layoutGrid.ts`).
- **وضعان منفصلان تمامًا**:
  - **الاستخدام العادي**: العناصر ثابتة ضمن التخطيط المحفوظ؛ اللمس ينفّذ وظيفة العنصر فقط ولا يسحب/يحرّك.
  - **التحكم والتخصيص**: الدخول من قسم التخصيص (`/customization`) واختيار الشاشة يفتح المسار نفسه بمعامل `customize=1` عبر `src/app/customization/editor.tsx` و`screenRoutes.ts`؛ في هذا الوضع فقط يُسمح بالنقل/تغيير الحجم/الترتيب/الاستبدال/الحذف/الإخفاء، مع شريط أدوات وتراجع/إعادة لمسودة التغييرات، ثم حفظ.
- **مصدر واحد للتخطيط**: `src/store/customizationStore.ts` (مع وحدات `gridDraftActions`/`itemLifecycleActions`/`layoutNormalization`/`layoutPersistenceLock`/`storeActions`/`widgetCapabilities`). التنسيق `CUSTOMIZATION_LAYOUTS` إصدار 3 يخزّن `layouts` و`gridResolution` (`standard`/`highPrecision`) مع ترحيل v0→v3، وقفل حفظ أثناء التعديل، وحذف آمن للعناصر دون مراجع مكسورة.
- **بوابة كتابة صريحة وتخطيط محفوظ ثابت**:
  - كل كتابة إلى `CUSTOMIZATION_LAYOUTS` تمر عبر بوابة `withLayoutWriteGate(reason)` بنوع `LayoutWriteReason`: `"CUSTOMIZE_SAVE" | "CLEAR_LOGS" | "RESET_SCREEN" | "FACTORY_RESET"` في `src/store/customization/layoutPersistenceLock.ts`، ويرفض محوّل Zustand persist أي `setItem`/`removeItem` خارج بوابة نشطة أو أثناء قفل الاستمرارية.
  - لا توجد كتابة تلقائية عند إعادة التحميل أو تركيب الشاشة أو تبديل اللغة/الاتجاه أو تغيير أبعاد العرض أو تغيّر البيانات أو ترحيل إصدار لتخطيط محفوظ صالح؛ الحفظ والمسودة (`beginEditing` وما يتبعها من إضافة/نقل/تراجع/إلغاء) لا تكتب التخزين إلا عبر `saveEditing`.
  - في بيئة التطوير/الاختبار يُجمّد (`deepFreeze`) التخطيط المحمّل بعد التطبيع داخل الذاكرة لكشف أي تحوير عرضي.
- **حارس التداخل للقراءة فقط في الوضع العادي**:
  - `src/utils/layoutGrid/normalModeRenderLayout.ts` (المُعاد تصديره عبر `src/utils/layoutGrid.ts`) يستدعي محرك منع التداخل الموجود `sanitizeLayout` كخط أنابيب نقي بلا تحوير للتخطيط المحفوظ، يطبّع القيم الشاذة (NaN/سالب/أحجام خارج الحدود)، ثم `resolveNormalRenderTops` يحل أي تصادم بكسل ناتج عن نمو المحتوى أو تكبير الخط أو تغيّر العرض أو اتجاه RTL/LTR بترتيب حتمي (صف ثم عمود ثم ترتيب ثم `instanceId`) في الذاكرة فقط.
  - عند اضطرار الحارس لتعديل عنصر أثناء العرض يُصدر تحذيرًا للمطور فقط (`__DEV__`) عبر `useNormalModeGuardWarning` بصيغة `[layout-guard] screen=<id> normalized-geometry=... resolved-overlap=...` دون كتابة تخزين أو قلب حالة المسودة/التغييرات غير المحفوظة.
  - `GridLayout` مذكّر (`useMemo`) بمفتاح مدخلات ثابتة (مرجع التخطيط المحفوظ، أبعاد الحاوية، الاتجاه، والشبكة) كي لا يُعاد الحساب عند تحديثات حالة غير ذات صلة.
  - احتواء الحدود: جذر الشبكة وعناصر الوضع العادي تستخدم `overflow: hidden` و`minWidth: 0` و`maxWidth: "100%"` مع عرض محسوب من الشبكة وفجوة أفقية 8 عند التعدد، وموضع RTL معكوس من الحافة اليمنى؛ لا سحب/تحجيم في الوضع العادي ولا تغيير في النسب الافتراضية.
- **النسب المتكيفة** (`src/utils/scaling.ts`): مرجع 375×812، حسابات `scale`/`verticalScale`/`moderateScale`/`proportionalScale`/`useProportionalScale` مع حدود min/max، وحجم شبكة حسب الدقة؛ المقاسات الافتراضية نسبية للشاشة ولا تعتمد بكسل ثابتًا جامدًا.
- **التكامل مع الشاشات**: `CustomizableScreenLayout` + `CustomizableGridItem` + `CustomizationToolbarHost` + `InstalledAddonPlacements`؛ شاشة الرئيسية تربط الويدجتات عبر `HomeWidgetRenderer` بأسماء مكوّنات صريحة.

### 12.1) الأوضاع القابلة للتخصيص (Modes)

`src/modes/` + `src/screens/modes/` + مسار `/modes`:

- **خمسة أوضاع قابلة للتخصيص**: `fast` (سريع)، `balanced` (متوازن، الافتراضي)، `precision` (دقيق)، `medical` (طبي وإتاحة — غير تشخيصي)، و`custom` (مخصص بالكامل). الأوضاع الأربعة الأولى تُبنى من إعدادات preset، و`custom` يبدأ من أي preset عبر `overrides.customBase` ويضيف `overrides.customProfile` وتجاوزات لكل وضع.
- **مخطط إصدار واحد**: الحقول العليا المحفوظة في `MODES_STATE` هي بالضبط `schemaVersion` و`modeId` و`basePreset` و`overrides` و`updatedAt`، مع ترحيل من الصيغ القديمة (بدون `schemaVersion`) وحجر (`MODES_STATE_QUARANTINE`) وإرجاع آمن إلى `balanced` عند التلف.
- **خط أنابيب واحد للرموز**: `preset -> تجاوزات الوضع/المخصص -> رموز RTL والسمة -> حدود السلامة الطبية`؛ تبقى المسافات والهوامش منطقية (`start/end`) في الاتجاهين ولا تُقلب إلا الأيقونات الاتجاهية.
- **حدود طبية/إتاحة مقفلة**: في وضع `medical` تُفرض أدنى مساحة لمس 44×44، وارتفاع سطر ≥1.5، وتقليل الحركة، وبديل غير سحب/ضغط مطوّل، وتركيز ظاهر، وعدم تكرار الإدخال، وإخلاء مسؤولية غير تشخيصي («ليس جهازًا طبيًا ولا يشخّص أو يعالج أو يشفى أو يمنع أي حالة طبية»)، ولا تؤكَّد الحقول الغذائية تلقائيًا.
- **تطبيق شامل**: تُقرأ الرموز في التنقل السفلي، شريط البحث وفلتر التصنيفات، قوائم الطعام وبطاقات العناصر، الرئيسية والويدجتات، `Overview`، ملخصات وإضافة/تعديل الوجبات، ونوافذ التخصيص؛ وتوفر `useModalFocusContainment` احتواء التركيز والهروب واستعادته.
- **اختبارات**: `src/modes/__tests__/modesCore.test.ts`، `ModeProvider.test.tsx`، `src/screens/modes/__tests__/ModeScreen.test.tsx`، و`src/screens/foods/__tests__/foodsModeSwitch.test.tsx` (ثبات البحث/الترقيم أثناء تبديل الوضع وسباق الاستئناف).
- التفاصيل في [src/modes/README.md](./src/modes/README.md).

### 13) إدارة البيانات والتخطيطات

`src/screens/dataManagement` + `src/app/dataAndLayout.tsx`:

- **خزنة استعادة** (`DATA_LAYOUT_VAULT`): نسخ احتياطي محلي بحد أقصى 24 دفعة، 5000 عنصر/دفعة، 1MB مضغوط، صلاحية 7 أيام، وتشمل الحمولة الوجبات والماء وسجل الطعام وسجل الأوزان والمفضلة والوصفات المخصصة؛ استعادة دفعة/الكل أو إفراغ.
- **التخطيطات**: إعادة تعيين شاشة واحدة للافتراضي، إعادة تعيين الكل مع تراجع محدود النطاق، وحفظ/استعادة لقطات تخطيط شخصية (`PERSONAL_LAYOUT_SNAPSHOTS`).
- **التفضيلات**: إعادة تعيين/تراجع لـ `COLOR_SCHEME`، `ENTRY_TIME_FORMAT`، `WATER_VESSEL_PREFERENCES`، `ADD_MEAL_ROUTING_PREFS`.
- **تنظيف السجلات** مع معاينة ونطاقات تاريخ: سجل الطعام (يوم/آخر 7/آخر 30/مخصص/الكل)، سجل الوجبات بتاريخ قطع مع إبقاء اليوم، سجل الوزن، وبيانات المختبر والمعايرة.
- **حذف كل الإدخالات مع إبقاء الحساب** (خيارات إضافية: إعادة التخطيطات/التفضيلات، تبديل الخزنة، تأكيد من خطوتين).
- **إعادة ضبط المصنع** بتأكيد كتابي (`RESET`/`حذف`): تمسح جميع مفاتيح التخزين ومفاتيح الإضافات والمختبر غير المتزامنة وتعيد تعيين المخازن والذاكرات المؤقتة.
- **حذف الحساب** غير متاح (لا توجد سحابة/تدفق حذف حساب).

### 14) التدويل والوضع الداكن والطوابع الزمنية

- **اللغتان المعتمدتان**: `ar` و`en` فقط في `src/i18n/locales/en.ts` و`ar.ts`، مع كتالوجات نصائح يومية منفصلة (`dailyTipsCatalog.en.ts`/`.ar.ts`) ومزامنة إضافات.
- منع النصوص الحرفية في JSX عبر قاعدة ESLint `formatjs/no-literal-string-in-jsx: error`، وتنسيق التواريخ حسب اللغة (`dateLocale.ts`)، وتحويل الأرقام والوحدات/النسب عبر `src/components/shared/formatters.ts`.
- اختبارات ترجمة: `src/i18n/addonTranslations.test.ts`، `src/i18n/customizationTranslations.test.ts`، `src/i18n/locales/__tests__/dataLayoutCopy.test.ts`، واختبار تطابق مفاتيح `en`/`ar` في `scripts/aiRecommendations.node-test.ts`.
- **الوضع الداكن** (`COLOR_SCHEME`, NativeWind `darkMode: "class"`، `DarkModeToggle`)، و**تنسيق وقت الإدخال** (`ENTRY_TIME_FORMAT` عبر `ConsumedAtChip` و`EntryTimestampProvider`).

---

## التخزين والأمان والخصوصية

- **محلي أولًا**: لا مزامنة سحابية ولا حسابات على خادم. المفاتيح المعتمدة في `src/storage/index.ts` و`index.web.ts` تشمل: `USER`, `TOKEN`, `REMEMBER_ME`, `ONBOARDING_COMPLETED`, `LANGUAGE_CODE`, `IS_GUEST`, قياسات وملف المستخدم (`USER_WEIGHT/HEIGHT/AGE/GENDER`, `LOCAL_BMR`, `LOCAL_TDEE`, `USER_BODY_TYPE/TARGET_GOAL/BODY_FAT/FIXED_ACTIVITY/SPORTS_HABIT`), `LOCAL_USERS`, `MEALS`, `FOOD_LOG_HISTORY`, `WATER_INTAKES`, `CUSTOMIZATION_LAYOUTS`, `COLOR_SCHEME`, `NUTRITION_SYSTEM_STATE`, مفاتيح النصائح اليومية، `ENTRY_TIME_FORMAT`, `HAND_CALIBRATION_STATE`, `WATER_VESSEL_PREFERENCES`, `ADD_MEAL_ROUTING_PREFS`, `DATA_LAYOUT_VAULT`, `PERSONAL_LAYOUT_SNAPSHOTS`, `FAVORITES`, `CUSTOM_RECIPES`, `MODES_STATE`, `MODES_STATE_QUARANTINE`.
- **الويب**: `localStorage` مع ذاكرة كبديل للمفاتيح العادية.
- **الخزنة المشفرة**:
  - الأصل: MMKV بمعرّف `nufi.secure-user-vault.v1` وتشفير AES-256، المفتاح 32 بايت في `expo-secure-store` (alias `nufi.secure-user-vault.key.v1` مع `WHEN_UNLOCKED_THIS_DEVICE_ONLY`)، فحص سلامة ومفتاح عدم تطابق، وترحيل تلقائي من مفاتيح MMKV القديمة ثم حذفها.
  - الويب: مفتاح AES-GCM 256 غير قابل للاستخراج في IndexedDB (`nufi-secure-vault`/`keys`/`vault-key-v1`)، وتشفير كل حقل ببادئة `@nufi-secure-vault:v1:` مع IV عشوائي 12 بايت وbase64.
  - الحقول المحمية: `TOKEN`, `USER`, `LOCAL_USERS`, قياسات/ملف المستخدم، `MEALS`, `WATER_INTAKES`, `NUTRITION_SYSTEM_STATE`.
  - `SecureUserVaultGate` يمنع عرض التطبيق حتى تجهيز الخزنة، ويعرض رسالة/إعادة محاولة عند الفشل.
- **التخزين المُرقّم**: `src/components/shared/versionedStorage.ts` يوفّر مغلفات `schemaVersion`، ترحيل v0→v1، حجر (`quarantine`) للبيانات التالفة، كتابة آمنة للحصة، ومقارنة إصدارات متعددة التبويبات، ويستخدمه `DailyTips` (`tipsStorage.ts`). أما تخطيطات التخصيص فتستخدم `zustand/persist` بالإصدار 3 مع `migratePersistedCustomizationState` وتطبيع آمن، ولكل من تفضيلات إدارة البيانات وماء الوعاء وتوجيه الوجبات تحقق/استعادة خاصة بها.
- **التيليمتري**: `src/components/shared/telemetry.ts` يفرض قائمة مفاتيح مسموحة لكل عدّاد ويحجب مفاتيح/قيم حساسة (بريد/هاتف/توكن/جلسة/نص خام)، ويعيد القيم الحساسة `[redacted]`؛ لا يوجد ناقل تحليلات خارجي موصول في التطبيق.
- **البيانات الحساسة**: صور بطاقات القيم الغذائية وملفات التقييم لا تُرفع إلى أي مكان؛ سجلات المختبر تبقى محليًا 7 أيام/50 سجلًا وتُنظّف ملفاتها المؤقتة وEXIF في التصدير.

### نقاط الاتصال الخارجية الفعلية

1. كتالوج متجر الإضافات وملفات تعريف الإضافات/صورها عند التثبيت/التحديث (شبكة اختيارية).
2. `POST https://api.nuttrackerapi.com/api/v1/food/searchFoodFromPhoto` في رفع صور الطعام **على المنصات الأصلية فقط**.
3. لا توجد اتصالات أخرى بالخادم للتوصيات أو التنبيهات أو OCR الملصق أو الحسابات.

---

## إعدادات الميزات (Feature Flags)

في `src/components/shared/featureFlags.ts` مع دالة `getFeatureFlag` و`setFeatureFlagOverrides` و`resetFeatureFlagOverrides`:

| المفتاح | الافتراضي | التحكم |
| --- | --- | --- |
| `aiRecommendationsEnabled` | `true` | إيقاف يعرض حالة `disabled` |
| `voicePreviewAdvancedEnabled` | `true` | تراجع/إعادة المسودة ومطالبة تجاهل |
| `dailyTipsMigrationsEnabled` | `true` | ترحيل v0→v1 عند القراءة |
| `nutritionLabelLabEnabled` | `true` | يتحكم بالتقاط المختبر والمعالجة/OCR/المراجعة/التصدير؛ يقبل أيضًا `EXPO_PUBLIC_NUTRITION_LABEL_LAB_ENABLED` |

يمكن تجاوزها في وقت التشغيل عبر `globalThis.__NUFI_FEATURE_FLAGS__ = { key: false }` أو `setFeatureFlagOverrides`.

---

## بنية المشروع

```text
src/
  app/                 # مسارات Expo Router (الجذر، تبويبات (auth)/(tabs)/...، customization، dataAndLayout، favorites، customBuilder، ...)
  screens/             # شاشات الميزات (home, addMeal, addWater, foods, foodDetail, nutritionSystem, handCalibration, nutritionLabelLab, dataManagement, ...)
  components/          # مكوّنات واجهة + وحدات معزولة موثقة (AIRecommendation, DailyTips, FoodListItem, Overview, VoicePreviewModal, shared)
  hooks/               # useVoiceFoodInput وvoiceFoodInput/* وغيرها
  modes/               # نظام الأوضاع: المخطط، الإعدادات، الترحيل/التخزين، السياق، المزود، الرموز المحسوبة
  utils/               # المنطق الحتمي: aiRecommendations, dailyTips, foodSearch, usda, nutritionSystem, handCalibration, nutritionLabel, addonManager, customRecipes, favorites, scaling, ...
  store/               # Zustand: customizationStore, nutritionSystemStore, authStore, foodDetectSession
  storage/             # MMKV/localStorage + secureUserVault (native/web)
  query/               # TanStack Query hooks وخدمات البيانات المحلية
  i18n/                # i18next، اللغتان، مزود اللغة، ترجمات الإضافات
  assets/data/         # قاعدة USDA الثنائية المضغوطة
  constants/, context/, types/, mocks/
scripts/               # أدوات Node: web-preview, prepare-nutrition-ocr-assets, build/ingest USDA, nutrition-label-evaluate/diff, check-architecture-ratchet, check-bundle-smoke, patch-expo-router
docs/                  # وثائق النطاق والتخزين وبوابة الفرجار ووثائق مكونات قديمة
```

- **بنية قابلة للاستبدال**: كل شاشة/ويدجت لها وصف (descriptor) أو مكوّن مستقل قابل للاستبدال/الحذف من السجل مع قيم افتراضية آمنة.
- **الوحدات المعزولة الموثقة**: [AIRecommendation](./src/components/AIRecommendation/README.md)، [DailyTips](./src/components/DailyTips/README.md)، [FoodListItem](./src/components/FoodListItem/README.md)، [Overview](./src/components/Overview/README.md)، [VoicePreviewModal](./src/components/VoicePreviewModal/README.md)، [shared](./src/components/shared/README.md)، [nutritionLabel](./src/utils/nutritionLabel/README.md).

---

## الاختبارات والحكم المعماري و CI

- **Jest 30 + jest-expo**: يلتقط 278 ملف اختبار (274 تحت `src/` + 4 تحت `scripts/`)، وهناك 12 ملفًا إضافيًا لاختبارات Node الخالصة (`*.node-test.ts` و`*.nodetest.mjs`: 7 تحت `src/` و5 تحت `scripts/`) مستثناة من Jest وتعمل عبر `npm run test:node`. إعداد Jest في `jest.config.js` (map لـ `@/` وmock لـ `react-native-mmkv`).
- **ESLint مسطح** (`eslint.config.mjs`): قواعد صارمة لمنع النصوص الحرفية في JSX، ومنع استيراد الداخليات للمكونات المعاد تنظيمها (`DailyTips`, `Overview`, `AIRecommendation`, `FoodListItem`, `VoicePreviewModal`)، ومحلل `voiceMealParser`، و`nutritionSystem`، و`loadScaling`.
- **TypeScript صارم** (`strict: true`) وفحص `npx tsc --noEmit`.
- **Check Architecture Ratchet** (`scripts/check-architecture-ratchet.mjs`):
  - حد LOC: 250 للواجهة/الشاشة الرئيسة و300 للوحدة، منع الاستيرادات الداخلية، منع الدورات، وحدود مخططة لأربعة ملفات في `nutritionSystem` (تذاكر `NS-RATCHET-01..04`، نقطة تفتيش `2027-02-15` وانتهاء `2027-03-31`).
  - **الحالة الحالية (2026-12-29)**: ينجح السكربت عبر 115 ملفًا (72 مكوّنًا/`shared` + 43 `nutritionSystem`) مع 0 دورات و0 مخالفات حدود أو استيراد؛ فُصلت وحدات `VoicePreviewModal` إلى ملفات أصغر ونُقل منطق تبديل المرشح والثقة الحتمي إلى `src/utils/voiceCandidateSwap.ts` و`src/utils/voiceTriageConfidence.ts`.
- **Bundle Smoke** (`scripts/check-bundle-smoke.mjs`): بعد البناء يتحقق من المسارات الحرجة (`/`, `/addMeal`, `/aiRecommendation`, `/nutritionSystem`, `/customization`, `/language`) ووجود علامات الترجمة `en`/`ar` والنصوص العربية، ويحد نمو الحجم إلى ≤10% مقابل `scripts/bundle-baseline.json` (مسجل `2026-12-24`: عرض 27M، 178 مسارًا، `distBytes: 28,269,122`، `jsBytes: 9,059,743`).
- **Performance Guardrails** (`scripts/check-performance-guardrails.mjs` + `scripts/performance-budgets.json`): يفرض حدودًا منفصلة للويب والأصلي: حجم JS الابتدائي (خام وgzip)، عدد وسوم السكربت والخطوط المسبقة التحميل، ملف خط واحد فقط ضمن القائمة المسموحة، منع استيراد حزمة أيقونات كاملة أو مسارات ثقيلة من الجذر، وتأكيد بقاء `nutritionLabelLab` و`dataAndLayout` في حِزم منفصلة.
- **GitHub Actions**:
  - `.github/workflows/main.yml`: بناء APK أندرويد تصحيح يدوي (`workflow_dispatch`) بـ Node 22 وJava 17 وAndroid SDK 34 وNDK 27.1.12297006.
  - `.github/workflows/nutrition-label-gates.yml`: بوابات محرك/عامل/CLI/Lint/Typecheck لبطاقة القيم الغذائية لمسارات محددة.
- **اختبارات التخطيط/الكتابة الصريحة**: `src/utils/layoutGrid/__tests__/normalModeRenderLayout.test.ts` (تطبيع نقي بلا تحوير + حتمية الدفع للحوادث وحماية NaN/LTR/RTL)، `src/store/customization/__tests__/layoutWriteGate.test.ts` (بوابة الأسباب المكتوبة + صفر كتابات أثناء التحميل/الترحيل/المسودة + تجميد التطوير)، `src/components/GridLayout/__tests__/GridLayout.normalGuard.test.tsx` (حارس التداخل في العرض، تحذير المطور، تذكير الحساب، صفر كتابة تخزين)، `src/store/customization/__tests__/layoutWriteArchitecture.test.ts` (فحص معماري ثابت لنقاء `normalModeRenderLayout` وعدم وجود كتابة مباشرة للمفتاح). واختبار متصفح Playwright عبر `node scripts/layoutNormalMode.browser.mjs` (خادم المعاينة يعمل على `LAYOUT_BROWSER_BASE_URL` الافتراضي `http://127.0.0.1:3000`؛ يتطلب `playwright-core` ومسار Chromium عبر `PLAYWRIGHT_CORE_PATH`/`PLAYWRIGHT_CHROMIUM_EXECUTABLE` أو تثبيتهما في بيئة التشغيل، وليسا اعتمادًا في المشروع) يتحقق من عدم تداخل DOM وعدم تجاوز العرض على الشاشات الخمس بلغتي EN/AR، وثبات بايتات المخزن عبر إعادة التحميل والتركيب وتغيير العرض/الاتجاه والمسودة، وعمل الحفظ الصريح وإعادة تعيين الشاشة وحذف السجلات وإعادة ضبط المصنع.
- **أوامر يدوية موثقة**: `node scripts/ingest-fndds-foods.mjs`، `ingest-foundation-foods.mjs`، `build-usda-database.mjs`، `usda-arabic-lexicon.mjs`، `prune-pork-foods.mjs`، `remove-alcohol-foods.mjs` لبناء/تنظيف قاعدة USDA.

---

## القيود والواجهات غير المكتملة (بصراحة)

هذه أجزاء موجودة كهياكل/عروض تجريبية وليست ميزات كاملة، ويجب عدم وصفها كمنفّذة:

- **نسيان كلمة المرور**: `src/screens/forgotPassword/index.tsx` فارغ؛ لا تحقق بريد ولا استعادة كلمة مرور ولا بريد فعلي.
- **الإنجازات**: `src/screens/achievements` يستخدم بيانات ثابتة `DUMMY_BADGES` مع حالات مكتسبة تجريبية، وشاشة التفاصيل `achievementDetail` تعرض نص/صورة ثابتة.
- **التحول (Transformation)**: الخط الزمني يعتمد بيانات تجريبية `dummy_data.ts`، وأزرار `transformationMethod` (التقاط/رفع/إغلاق) بلا معالجات فعلية.
- **scanFood / FoodDetector**: المكون معلّق ولا يوجد لاكتشاف طعام فعلي.
- **رفع الصور على الويب**: يعيد نتيجة محلية تجريبية ولا يرفع الصورة (الرفع الفعلي عبر API خارجي على الأصل فقط).
- **OCR أصلي**: ML Kit لاتيني فقط؛ العربية غير مدعومة أصلًا وتنسحب صراحة.
- **السحابة والمزامنة**: غير موجودة (لا مزامنة، لا حساب سحابي، لا حذف حساب).
- **الساعة/الصحة**: لا تكامل Apple Watch أو Apple Health أو Google Fit (ما ورد في `docs/PROJECT_SCOPE.md` وثيقة نطاق/رؤية مستقبلية وليس كلها منفذًا).
- **عناصر `TODO`**: ملف `TODO` في الجذر يحتوي 16 بندًا رؤيويًا، بعضها منفّذ جزئيًا/فعليًا (مثل البحث، التقديرات، القياس باليد، اللغات) وبعضها لم يكتمل.
- **`docs/components/*.md`**: وثائق قديمة لبعض المكونات (مثل استيراد `@components/Button`) ولم تُحدّث؛ تعتمد الشيفرة الفعلية في `src/components/` كمرجع.

---

## التوثيق المرتبط

- [AGENTS.md](./AGENTS.md) — تعليمات العمل الملزمة للوكلاء والمطورين (i18n، التخصيص، المنصات، التحقق، ملخص التسليم).
- [src/utils/nutritionLabel/README.md](./src/utils/nutritionLabel/README.md) — تفاصيل محرك OCR وحدوده وتقييمه.
- [docs/CALIPER_GATE_PROTOCOL.md](./docs/CALIPER_GATE_PROTOCOL.md) — بروتوكول بوابة الفرجار ±1.0مم.
- [docs/STORAGE_DECISION_BATCH4.md](./docs/STORAGE_DECISION_BATCH4.md) — قرار التخزين والعزل المعماري.
- [docs/PROJECT_SCOPE.md](./docs/PROJECT_SCOPE.md) — وثيقة النطاق/الرؤية (ليست وصفًا كاملًا للحالة المنفذة).
