# تعليمات الوكلاء — NuFi (`AGENTS.md`)

> اقرأ هذا الملف قبل أي قراءة أو تعديل أو أمر. هو المرجع الملزم لسلوك الوكلاء والمطورين في هذا المستودع، وتكمله `.clinerules/01-project-agents.md`.
> ترتيب الأولوية عند التعارض: **طلب المستخدم الصريح في المحادثة > `AGENTS.md` > أقرب `AGENTS.md` داخل مجلد فرعي > بقية الوثائق**.
> لا تفترض ميزة غير موجودة في الشيفرة، ولا تكتب وصفًا يخالفها. التوثيق المرجعي الحالي: [`README.md`](./README.md).

## 1) المشروع باختصار

- **NuFi** تطبيق تغذية شامل **محلي أولًا (Local-First / Offline-First)**، بلا خادم خلفي ولا مزامنة سحابية.
- **التقنيات الأساسية**: React Native 0.88.2 + Expo 58.1.5 + Expo Router 58.1.0 + React 19.3.0 + TypeScript ~6.0.3 صارم + NativeWind 4.2.7 / Tailwind 3.4.17 + Zustand 5.1.0 + TanStack Query 5.109.0 + i18next 27.2.17 + Zod 4.6.7.
- **المنصات**: Android وiOS هما الأساس (Mobile-First)، والويب **معاينة مباشرة** تحاكي تجربة الهاتف مع بدائل للميزات غير المتاحة محليًا على المتصفح.
- **اللغات**: `ar` و`en` فقط. كل نص ظاهر للمستخدم يمر عبر `i18n`.
- **بيئة Node.js**: Node 24/22 موجودة فقط تحت `scripts/` لأدوات التطوير/البناء/التجهيز/الفحص وسير العمل، وليس كخادم للتطبيق.
- **نقاط الشبكة المعروفة والمسموحة فقط**:
  1. كتالوج متجر الإضافات وملفاته وصوره (`omarpatef2001-pixel.github.io/nufi-addons-store/...`).
  2. نقطة رفع صورة الطعام الأصلية (`src/constants/Api.ts`: `https://api.nuttrackerapi.com/api/v1/food/searchFoodFromPhoto`) — وتعمل على المنصات الأصلية فقط؛ الويب يعيد نتيجة محلية تجريبية دون رفع.
  3. لا تضف أي اتصال خارجي أو خادم سحابي آخر دون طلب صريح من المستخدم.

## 2) خريطة سريعة للمشروع

| المسار | المسؤولية والوصف |
| --- | --- |
| `src/app/` | مسارات Expo Router: الجذر `index`, `login`, `register`, `onboarding`, `camera`, `photoUpload`, `components`, `addonsStore`, `customization/index`, `customization/editor`, `dataAndLayout`, `favorites`, `customBuilder`, `modes`. والتبويبات `(auth)/(tabs)/(home\|foods\|achievements\|transformation\|profile)`. |
| `src/screens/` | الشاشات ووحداتها المرتبطة (شاشات الميزات: `home`, `foods`, `foodDetail`, `nutritionDetail`, `addMeal`, `addWater`, `nutritionSystem`, `handCalibration`, `nutritionLabelLab`, `modes`, `customization`, `dataManagement`, `favorites`, `customBuilder`, `aiRecommendation`, `mealHistory`, إلخ). |
| `src/components/` | المكونات، ومنها الوحدات المعزولة الموثقة: `AIRecommendation`, `DailyTips`, `FoodListItem`, `Overview`, `VoicePreviewModal`, `shared` (لكل منها README؛ الخمسة الأولى عليها قيود استيراد معمارية، و`shared` ضمن نطاق ratchet)، بالإضافة إلى `GridLayout`, `CustomizableScreenLayout`, `CustomizationToolbarHost`, `ModeQuickAddButton`, `InstalledAddonPlacements`, `SecureUserVaultGate`, `RouteOriginTracker`. |
| `src/modes/` | نظام الأوضاع الشامل (`fast`, `balanced`, `precision`, `medical`, `custom`): المخطط (`MODES_STATE` v1)، الإعدادات presets، الترحيل والحجر، مزود السياق `ModesProvider`، وحساب الرموز `useModeTokens`، وحارس احتواء التركيز `useModalFocusContainment`. (موثق في `src/modes/README.md`). |
| `src/utils/` | المنطق الحتمي: محرك البحث `foodSearch`، وقاعدة `usda` مع بناء الفهرس خارج الخيط الرئيسي على الويب `buildSearchIndexOffThread.web.ts`، والأصول المرئية `foodVisuals`، وهندسة وتخطيط الشبكة النقي `layoutGrid`، وتتبع الأصل ونوايا القفز أحادية الاستخدام `navigation/jumpIntent.ts`، وحراس الأداء والاستئناف `performance`، وأنظمة `nutritionSystem`, `handCalibration`, `nutritionLabel`, `aiRecommendations`, `dailyTips`, `voiceMealParser`, `addonManager`, `customRecipes`, `favorites`, `scaling`, وخط أنابيب الأطباق `dishPipeline`. |
| `src/storage/` | التخزين (`index.ts`/`index.web.ts`/`storageShared.ts`) والخزنة المشفرة AES-256 / AES-GCM (`secureUserVault*.ts`) والبوابة `SecureUserVaultGate`. |
| `src/query/` | بيانات TanStack Query والخدمات المحلية. |
| `src/store/` | مخازن Zustand: `customizationStore.ts` (مع بوابة الكتابة `layoutPersistenceLock.ts`)، `nutritionSystemStore.ts`، `authStore.ts`، `foodDetectSession.ts`. |
| `src/i18n/` | `index.ts`، `LanguageProvider.tsx`، `addonTranslations.ts`، وملفات اللغات `locales/en.ts` و`ar.ts` و`locales/dailyTipsCatalog.{en,ar}.ts`. |
| `src/assets/data/` | قاعدة USDA المضغوطة محليًا: `usda_search_index.bin` + 14 جزءًا `usda_chunk_0..13.bin` + `usda_metadata.json` (13,225 طعامًا: 424 أساسية، 5,185 FNDDS، 7,616 SR Legacy فقط، 240 مغذيًا) تُفك عبر `fflate`. |
| `public/nutrition-ocr/` | أصول Tesseract.js للويب المُجهزة بنفس الأصل (worker/core/traineddata) عبر `prepare-nutrition-ocr-assets.cjs`. |
| `scripts/` | أدوات التطوير والفحص: `web-preview.mjs`، `check-architecture-ratchet.mjs`، `check-mode-token-hygiene.mjs`، `check-performance-guardrails.mjs`، `performance-budgets.json`، `check-bundle-smoke.mjs`، `bundle-baseline.json`، `prepare-nutrition-ocr-assets.cjs`، `patch-expo-router.js`، `layoutNormalMode.browser.mjs`، `e2e/backIntentFlows.e2e.mjs`، `generate-food-visual-assets.mjs`، وسكربتات تقييم بطاقة القيم الغذائية وقاعدة USDA والأطباق. |
| `docs/` | توثيق مرجعي: `docs/CALIPER_GATE_PROTOCOL.md` (بروتوكول بوابة الفرجار المعتمد)، `docs/STORAGE_DECISION_BATCH4.md`، `docs/dish-pipeline-v2.2.md`، `docs/ASSET_MANIFEST.md`، و`docs/PROJECT_SCOPE.md` (تصوري). |

## 3) أوامر التشغيل والتحقق (استخدمها كما هي)

```sh
npm install                                             # يشغّل postinstall: node ./scripts/patch-expo-router.js
npm start                                               # خادم المعاينة على المنفذ 3000؛ يجهّز أصول OCR ويبني dist إن لزم
npm run dev                                             # نفس سكربت المعاينة scripts/web-preview.mjs
npm run web                                             # Expo dev server على المنفذ 8081
npm run build                                           # NODE_OPTIONS=--max-old-space-size=4096 npx expo export --platform web
npm run android                                         # expo run:android
npm run ios                                             # expo run:ios
npm test                                                # Jest (jest-expo) — يلتقط 284 ملف اختبار (280 تحت src و4 تحت scripts)
npm test -- <path/to/test.ts>                           # تشغيل اختبار محدد
npm run test:node                                       # اختبارات Node الخالصة (13 ملفًا *.node-test.ts و*.nodetest.mjs)
npm run test:e2e:backIntent                             # اختبار E2E لنوايا الرجوع Jump Intent
npm run lint                                            # ESLint (يفرض formatjs/no-literal-string-in-jsx وقيود الاستيراد)
npx tsc --noEmit                                        # فحص الأنواع الصارم TypeScript
node scripts/check-architecture-ratchet.mjs             # فحص حدود LOC والاستيراد والدورات (198 ملفًا حاليًا)
node scripts/check-mode-token-hygiene.mjs               # فحص نظافة وتوصيل رموز نظام الأوضاع (Modes) عبر الأسطح
node scripts/check-performance-guardrails.mjs --static-only # ميزانيات الأداء وعزل المسارات الثقيلة (أو بدون --static-only بعد البناء)
npm run perf:guardrails                                 # نفس سكربت check-performance-guardrails.mjs
node scripts/check-bundle-smoke.mjs                     # بعد npm run build: مقارنة الحجم والمسارات والترجمة بخط الأساس
npm run nutrition:ocr:assets [-- --force]               # تجهيز أصول Tesseract في public/nutrition-ocr/
npm run nutrition:ocr:evaluate -- --input <dir> --output <dir> # تقييم محرك OCR للبطاقة الغذائية
npm run nutrition:ocr:diff -- <run_a/report.json> <run_b/report.json> # مقارنة تقريري تقييم OCR
```

**قاعدة التحقق الإلزامية قبل إنهاء أي مهمة**:
1. شغل الاختبارات المرتبطة بالميزة/الملفات المعدّلة (`npm test -- <path>` أو `npm test`).
2. شغّل `npm run lint`.
3. شغّل `npx tsc --noEmit`.
4. شغّل `node scripts/check-architecture-ratchet.mjs`.
5. عند تعديل أي مكوّن واجهة أو سطح لمس أو بطاقة أو نظام الأوضاع: شغّل `node scripts/check-mode-token-hygiene.mjs`.
6. شغّل `node scripts/check-performance-guardrails.mjs --static-only`.
7. عند تعديل مسارات (`src/app/`)، أو واجهات ويب، أو تكوين البناء: شغّل `npm run build` ثم `node scripts/check-bundle-smoke.mjs` و`node scripts/check-performance-guardrails.mjs`.
8. لا تدّعِ نجاح أي فحص دون تنفيذه فعليًا في الطرفية، واذكر أي أمر تعذّر تشغيله بوضوح في ملخص التسليم.

**بوابة Ratchet المعمارية**:
يجب أن ينجح `check-architecture-ratchet.mjs` بصفر مخالفات حدود LOC (حد الواجهة 250 سطرًا، وحد الوحدة 300 سطرًا)، وصفر استيرادات داخلية مقيدة، وصفر تبعيات دائرية. الملفات الأربعة ذات الاستثناء المؤقت التنازلي في `nutritionSystem` (`NS-RATCHET-01..04`) لا يُسمح لها بالزيادة إطلاقًا. انقل المنطق الحتمي إلى `src/utils/` واستورد عبر الواجهات العامة فقط.

## 4) قواعد إلزامية (Always)

1. **اقرأ قبل التعديل**: افحص الملفات المعنية، README الخاص بالوحدة، نظام `i18n`، التخزين، التخصيص، نظام الأوضاع، والنسب قبل كتابة أي كود. التزم بالنطاق المطلوب فقط، ولا تفتح تغييرات جانبية خارج المهمة.
2. **i18n إلزامي بلا استثناء**:
   - كل نص ظاهر للمستخدم (`Text`, `label`, `placeholder`, `accessibilityLabel`, `Alert`, `title`, أزرار، رسائل خطأ...) يجب أن يمر عبر `t(...)` أو `translateText(...)`.
   - أضف كل مفتاح جديد ومترجمته في **نفس التعديل** إلى `src/i18n/locales/en.ts` و`src/i18n/locales/ar.ts` معًا، مع تطابق المفاتيح ووسائط `{{...}}` وصيغة الجمع.
   - نصوص النصائح اليومية تُضاف إلى `src/i18n/locales/dailyTipsCatalog.en.ts` و`dailyTipsCatalog.ar.ts`.
   - نصوص الإضافات تُسجّل ديناميكيًا عبر `src/i18n/addonTranslations.ts` ولا تُكتب نصوصها الحرفية في المكونات.
   - قاعدة ESLint `formatjs/no-literal-string-in-jsx` مفعلة كخطأ حاسم (`error`).
3. **التوافق الثلاثي الكامل Android / iOS / Web**:
   - أي ميزة أو مكوّن يجب أن يعمل على Android وiOS والويب دون كسر البناء على أي منصة.
   - استخدم امتدادات المنصة (`*.web.tsx`, `*.native.ts`, إلخ) أو `Platform.OS` عند اختلاف الإمكانات، وتجنّب تشعيب `Platform.OS` داخل المنطق الحتمي القابل للاختبار.
   - قدّم بدائل ويب مكافئة لتجربة الهاتف: كاميرا `getUserMedia`، صوت Web Speech API مع بديل `MediaRecorder`، OCR محلي عبر Tesseract.js بأصول من نفس الأصل، وتخزين `localStorage` مع IndexedDB للخزنة المشفرة.
4. **فصل وضع الاستخدام العادي عن وضع التحكم والتخصيص وبوابة الكتابة الصريحة**:
   - **الوضع العادي**: العناصر ثابتة ضمن التخطيط المحفوظ؛ اللمس ينفّذ وظيفة العنصر فقط؛ يُمنع السحب أو التحريك أو إعادة التحجيم تمامًا.
   - **حارس التداخل للقراءة فقط**: حل التداخلات في الوضع العادي (`deriveNormalModeLayout` / `resolveNormalRenderTops`) يتم كخط أنابيب نقي في الذاكرة دون كتابة تخزين ودون تحوير للتخطيط المحفوظ.
   - **وضع التحكم والتخصيص**: يُفتح فقط عبر `/customization` واختيار الشاشة، أو عبر الرابط بمعامل `customize=1`. فيه فقط يُسمح بالنقل وإعادة الحجم والترتيب والاستبدال والحذف والإخفاء، مع شريط أدوات وتراجع/إعادة وحفظ.
   - **بوابة الكتابة الصريحة**: كل كتابة إلى التخزين `CUSTOMIZATION_LAYOUTS` محصورة عبر بوابة `withLayoutWriteGate(reason)` للأسباب المعتمدة فقط (`"CUSTOMIZE_SAVE" | "CLEAR_LOGS" | "RESET_SCREEN" | "FACTORY_RESET"`). يُمنع منعًا باتًا أي حفظ تلقائي أثناء التحميل أو تركيب الشاشة أو تبديل اللغة أو تدوير الشاشة أو ترحيل البيانات.
5. **نظام الأوضاع الموحد (Modes System)**:
   - احترم نظام الأوضاع الخمسة (`fast`, `balanced`, `precision`, `medical`, `custom`).
   - استهلك الرموز عبر `useModeTokens` للألوان والمسافات والترتيب واللمس؛ لا تضع قيم بكسل جامدة للهوامش أو التباعد تكسر تباين الأوضاع.
   - في وضع `medical` (طبي وإتاحة): مساحة لمس دنيا 44×44، ارتفاع سطر ≥ 1.5، تقليل حركة، بدائل غير سحب، تركيز مرئي، منع الإدخال المكرر، عدم تأكيد الحقول الغذائية تلقائيًا، وعرض إخلاء المسؤولية الطبي غير التشخيصي.
   - تأكد دائمًا من نجاح فحص `node scripts/check-mode-token-hygiene.mjs`.
6. **النسب والأبعاد من مصدر واحد**:
   - التخطيط الافتراضي يعتمد نسب الشاشة المرجعية عبر `src/utils/scaling.ts` (`useProportionalScale`, `proportionalScale`, `moderateScale`, `verticalScale`) مع حدود min/max.
   - لا تستخدم بكسلات ثابتة جامدة للمقاسات العامة، واحترم مواصفات الويدجت في `widgetFactory.ts` وقواعد الشبكة في `src/utils/layoutGrid.ts`.
   - أي عنصر قابل للتخصيص يجب أن يبقى مكوّنًا/وصفًا مستقلًا في السجل مع قيم افتراضية آمنة تحول دون وجود مراجع مكسورة أو فجوات.
7. **نظام التنقل ونوايا القفز (Jump Intents)**:
   - عند الانتقال بين الشاشات مع توقع العودة (مثل الانتقال من بطاقة/نصيحة إلى شاشة إعدادات أو نظام التغذية): استخدم نوايا القفز أحادية الاستخدام `registerJumpIntent` أو `registerJumpIntentFromTarget` في `src/utils/navigation/jumpIntent.ts` لمنع الوقوع في فخ الرجوع للشاشة الرئيسية، وتأكيد العودة للشاشة الطبيعية للأب.
8. **الاستيراد عبر الواجهات العامة**:
   - لا تستورد داخليات الوحدات الخاضعة لقيود الاستيراد (`AIRecommendation`, `DailyTips`, `FoodListItem`, `Overview`, `VoicePreviewModal`, ووحدات `nutritionSystem` المحمية، و`voiceMealParser`، و`loadScaling`) إلا من واجهتها العامة أو المسارات الفرعية المصرح بها فقط: `FoodListItem/macroVisuals` و`VoicePreviewModal/VoiceUndoToast`.
   - التزم بقواعد `no-restricted-imports` في `eslint.config.mjs` وبوابات ratchet.
9. **التخزين والإصدارات والخزنة المشفرة**:
   - استخدم `Storage` ومفاتيح `STORAGE_KEYS` المعتمدة حصريًا؛ لا تنشئ مفاتيح عشوائية. أي مفتاح جديد يجب إضافته إلى `src/storage/storageShared.ts`، ويُتاح تلقائيًا للأصل والويب.
   - لا تتجاوز الخزنة المشفرة (`secureUserVault.ts` على الأصل و`secureUserVault.web.ts` على الويب) والبوابة `SecureUserVaultGate`.
   - للبيانات المهيكلة، استخدم محوّل التخزين المُرقّم `createVersionedStorageAdapter` مع `schemaVersion` وترحيل وحجر عند التلف.
10. **الخصوصية والأمان**:
    - لا تسجّل مطلقًا معلومات تعريف شخصية (PII) أو نصوصًا صوتية أو صورًا أو معرّفات جلسة أو مفاتيح سرية في السجلات أو التيليمتري.
    - تحقق دائمًا من الروابط الخارجية للإضافات عبر `isSafeExternalUrl` ومخططات الأمان.
11. **الحفاظ على الميزات**: لا تحذف ميزة أو شاشة أو سلوكًا قائمًا بصمت. إذا تطلّب التعديل تغيير سلوك معتمد، فاذكره صراحة في ملخص التسليم.
12. **ملخص تسليم إلزامي بالعربية** في نهاية كل مهمة وفق القسم 10.

## 5) اسأل أولًا قبل التنفيذ (Ask first)

- تغيير أي واجهة عامة أو مسار رئيسي (`src/app/`) أو مفاتيح/مخططات تخزين قائمة أو ترحيلات بيانات.
- إضافة أي حزمة أو اعتماد جديد (`package.json`)، أو أي اتصال شبكي/سحابي/خدمة خارجية جديدة.
- تعديل إعدادات البناء الأصلية (`app.config.ts`, `android/`, `ios/`)، أو سير عمل CI (`.github/workflows/`)، أو خط أساس الحجم `scripts/bundle-baseline.json`، أو ميزانيات الأداء `scripts/performance-budgets.json`، أو قواعد ratchet وESLint.
- حذف ميزة أو شاشة أو ملف مستخدم أو إجراء إعادة هيكلة واسعة تتجاوز حدود الطلب.
- أي غموض في متطلبات التخصيص أو النسب أو سلوك إحدى المنصات: اطرح سؤالاً موجزاً ومحدداً أولاً.

## 6) ممنوعات قاطعة (Never)

- كتابة أي نص ظاهر للمستخدم خارج `i18n`.
- إضافة ميزة تعمل على منصة وتكسر منصة أخرى، أو تعطيل بناء الويب أو الأصل.
- كسر الفصل الصارم بين وضع الاستخدام العادي ووضع التخصيص، أو السماح بالسحب/التحريك في الوضع العادي.
- إجراء أي كتابة على `CUSTOMIZATION_LAYOUTS` خارج بوابة `withLayoutWriteGate(reason)`.
- إضافة خادم خلفي، مزامنة سحابية، استدعاء LLM/VLM خارجي، أو إرسال بيانات المستخدم لأي جهة.
- تعطيل الاختبارات، أو تجاوز Lint، أو تعطيل بوابات Ratchet، أو تعديل `node_modules`/`dist` يدويًا.
- تعديل القواعد المجمّدة لبطاقة القيم الغذائية `NUTRITION_RULESET_V1` في `rulesets/v1.ts`؛ أي إصلاح مستقبلي يكون عبر إصدار جديد `v2` بعد مراجعة خط الأساس.
- التلاعب ببوابات قياس اليد أو رفع الحظر دون اختبار فرجار رقمي موثّق وفق بروتوكول `CALIPER_GATE_PROTOCOL.md`.
- ادعاء وجود ميزة وهمية غير موجودة في الكود (مثل استعادة كلمة المرور عبر البريد، المزامنة السحابية، ربط Apple Health/Google Fit، أو إنجازات حقيقية على خادم).
- إخفاء أثر جانبي أو فشل فحص تحققي في ملخص التسليم.

## 7) قواعد الميزات الحساسة

- **بطاقة القيم الغذائية (Offline Nutrition Label OCR)**:
  - المحرك حتمي ومحلي بالكامل، بلا سحابة أو LLM أو باركود.
  - لا تؤكد الحقول الغذائية تلقائيًا؛ التأكيد يتطلب مراجعة المستخدم.
  - الأصل يدعم اللاتينية فقط عبر ML Kit (العربية تنسحب صراحة لتفادي أخطاء القراءة).
  - حدود الإدخال الصارمة: حد الملف 25MiB، دقة عظمى 48MP، وتصغير إلى 3000px على الحافة الطويلة. استبقاء الجلسات 7 أيام وبحد أقصى 50 سجلًا مع تجريد EXIF عند التصدير.
  - في حال التعارض بين إطارات المسح، يُعرض اختيار صريح متبادل لكل حقل دون حساب متوسط حسابي. (راجع `src/utils/nutritionLabel/README.md`).
- **قياس الحصص باليد (Hand Calibration)**:
  - بروتوكول الفرجار المعتمد: `docs/CALIPER_GATE_PROTOCOL.md`.
  - الحالة الحالية في `src/utils/handCalibration/constants.ts`: معتمدة ومفتوحة بعد اختبار المستخدم للأجهزة الثلاثة بتاريخ `2026-12-22` (`caliperGateVerified: true`, `autoPromotionBlocked: false`).
  - التراجع الآمن الفوري (Rollback): يتم بضبط `autoPromotionBlocked: true` أو `caliperGateVerified: false` فور رصد انحراف (`driftRatio >= 0.08`) أو تزايد أخطاء `errorRing`.
  - يُمنع جمع أي بيانات شخصية أو صور يد.
- **نظام الأوضاع (Modes)**:
  - يُدار عبر `src/modes/` بمخطط تخزين موحد `MODES_STATE` (schemaVersion 1) ومفتاح حجر `MODES_STATE_QUARANTINE`.
  - الأوضاع الخمسة: `fast` (سريع)، `balanced` (متوازن، الافتراضي)، `precision` (دقيق)، `medical` (طبي وإتاحة)، و`custom` (مخصص).
  - وضع `medical` يقفل الحد الأدنى لمساحة اللمس عند 44×44، وارتفاع السطر ≥ 1.5، ويمنع الحركة، ويمنع التأكيد التلقائي، ويلزم بعرض إخلاء المسؤولية الطبي غير التشخيصي.
- **البحث المحلي وقاعدة USDA**:
  - قاعدة USDA مفكوكة محليًا عبر `fflate` من 14 جزءًا مضغوطًا.
  - فهرس البحث على الويب يُبنى خارج الخيط الرئيسي عبر Web Worker (`buildSearchIndexOffThread.web.ts` و`searchIndexWorkerRuntime.ts`) لضمان سلاسة الواجهة.
  - الأصول المرئية للأطعمة تُدار عبر `src/utils/foodVisuals/` مع تتبع الطلب بمفتاح `FOOD_VISUAL_DEMAND`.
- **متجر الإضافات (Addons Store)**:
  - أي حقل إضافة يخضع لمخطط `addonSchemaContract` في `addonManager/`، والتنفيذ الآمن يقتصر على أنواع العرض والإجراءات المدعومة في `addonRuntime.ts`.
  - يُمنع تنفيذ نصوص برمجية تعسفية أو تنزيل أكواد تنفيذية من خارج النطاق المصرح به.
- **التنقل وحفظ السياق**:
  - احترام قواعد معرّفات الأقسام والتركيز `focusTarget.ts`، واستخدام `jumpIntent.ts` للقفزات المؤقتة أحادية الاستخدام لتفادي مصائد أزرار الرجوع.
- **بوابات الأداء وحزم المسارات**:
  - التزام بحدود `scripts/performance-budgets.json`: خطوط Ionicons فقط هي المسموح بها في التحميل المبدئي، وعزل المسارات الثقيلة (`nutritionLabelLab` و`dataAndLayout`) في chunks منفصلة دون استيراد مبكر في التخطيط الجذري.
- **أعلام الميزات (Feature Flags)**:
  - تدار في `src/components/shared/featureFlags.ts` وتشمل: `aiRecommendationsEnabled`, `voicePreviewAdvancedEnabled`, `dailyTipsMigrationsEnabled`, `nutritionLabelLabEnabled`.

## 8) أنماط تنفيذ مرجعية

**1. ترجمة + واجهة:**
```tsx
const { t } = useTranslation();
<Button label={t("feature.actions.save")} accessibilityLabel={t("feature.actions.save")} />
```
*(مع إضافة نفس المفتاح إلى `src/i18n/locales/en.ts` و`ar.ts` في نفس التعديل).*

**2. مقاس متكيف مع الشاشة:**
```ts
const { responsiveSize } = useProportionalScale();
const glyph = responsiveSize(120, { min: 96, max: 156 });
```

**3. استهلاك رموز الأوضاع (Modes Tokens):**
```tsx
const { tokens } = useModeTokens();
<View style={{ padding: tokens.spacing.cardPadding, minHeight: tokens.touchTarget.minHeight }}>
  <Text style={{ fontSize: tokens.typography.bodySize, lineHeight: tokens.typography.bodyLineHeight }}>
    {t("myFeature.text")}
  </Text>
</View>
```

**4. بوابة كتابة التخطيط الصريحة:**
```ts
withLayoutWriteGate("CUSTOMIZE_SAVE", () => {
  saveEditing();
});
```

**5. تسجيل نية قفز للتنقل (Jump Intent):**
```ts
registerJumpIntent("/(auth)/(tabs)/(home)", "/nutritionSystem");
router.push("/nutritionSystem");
```

**6. تخزين مرقم ومحمي:**
```ts
const adapter = createVersionedStorageAdapter<MyState>({
  key: STORAGE_KEYS.MY_FEATURE_KEY,
  quarantineKey: STORAGE_KEYS.MY_FEATURE_QUARANTINE,
  schemaVersion: 1,
  migrate: {
    0: (raw) => migrateLegacyState(raw),
  },
});
```

## 9) قائمة التحقق قبل الإنهاء

- [ ] النصوص كلها عبر `i18n`، والمفاتيح متطابقة في `en.ts` و`ar.ts` (وكتالوجات الإضافات/النصائح إن لزم).
- [ ] لا نصوص حرفية في JSX (`npm run lint` يمر بنجاح تام).
- [ ] فحص الأنواع يمر بلا أخطاء (`npx tsc --noEmit`).
- [ ] اختبارات الميزة والوحدات المرتبطة تعمل بنجاح (`npm test -- ...`).
- [ ] بوابة المعمارية تعمل بصفر أخطاء (`node scripts/check-architecture-ratchet.mjs`).
- [ ] فحص رموز الأوضاع يمر بنجاح (`node scripts/check-mode-token-hygiene.mjs`).
- [ ] فحص ميزانيات الأداء الثابتة يمر بنجاح (`node scripts/check-performance-guardrails.mjs --static-only`).
- [ ] عند تعديل المسارات أو بناء الويب: `npm run build` + `node scripts/check-bundle-smoke.mjs` + `node scripts/check-performance-guardrails.mjs`.
- [ ] الوضع العادي والتخصيص يعملان معًا؛ التداخلات تحل نقيًا في الذاكرة دون كتابة تخزين؛ والكتابة محصورة ببوابة `withLayoutWriteGate`.
- [ ] لم يُخفَ أي أثر جانبي أو يُلغَ اختبار أو ميزة، ولم تُضف أي اعتمادات أو اتصالات شبكة غير مصرح بها.

## 10) ملخص التسليم الإلزامي (بالعربية)

بعد كل مهمة، قدّم ملخصًا دقيقًا وموجزًا يتضمن البنود التالية:

1. **ما تم تنفيذه**: قائمة الملفات التي أُنشئت أو عُدّلت والغرض من كل تعديل.
2. **مفاتيح الترجمة**: المفاتيح المضافة أو المعدّلة في `en.ts` و`ar.ts` (أو النص الصريح: «لا توجد مفاتيح ترجمة جديدة»).
3. **سلوك العناصر**: النسب المتكيفة مع الشاشة، سلوك **الوضع العادي** و**وضع التخصيص**، توافق **نظام الأوضاع (Modes)**، والعمل على المنصات الثلاث **Android / iOS / Web**.
4. **أوامر ونتائج التحقق المنفذة**: تفاصيل تشغيل أوامر الفحص (اختبارات Jest/Node، lint، typecheck، ratchet، mode hygiene، performance guardrails، bundle smoke) وأي إخفاقات قائمة مسبقًا إن وجدت.
5. **أي خطوات يدوية مطلوبة**: إن وجدت (مثل متغيرات بيئة، مسح كاش، أو أصول OCR) أو النص الصريح: «لا توجد خطوات يدوية مطلوبة».

## 11) Code Health & Quality Gates (CodeScene + SonarQube)

- **CodeScene**:
  - حافظ على **Code Health 10.0** لكل ملف قابل للتقييم، ولا تخفض حدود القواعد لتجاوز الفحص.
  - بعد تعديل أي ملف كود، شغّل `code_health_review`؛ إذا انخفضت الدرجة فأصلح السبب فورًا وأعد الفحص عبر `code_health_score`.
  - قبل الإنهاء شغّل `pre_commit_code_health_safeguard` ولا تُنهِ المهمة إلا عند نجاحه (`quality_gates: passed`).
  - تجنّب إدخال أي ملفات مولدة أو محلية (`coverage/`, `dist/`, `.qoder/settings.local.json`) ضمن فحص CodeScene.

- **SonarQube / SonarCloud**:
  - إعداد التحليل في `sonar-project.properties` (مشروع `nufi-org_NuFi` لمنظمة `nufi-org`).
  - المصادر المشمولة: `src` و`scripts`.
  - الاختبارات المشمولة: `**/*.test.ts`, `**/*.test.tsx`, `**/*.test.js`, `**/*.test.mjs`, `**/*.node-test.ts`, `**/*.nodetest.mjs`, `**/__tests__/**`.
  - استثناءات التكرار (CPD Exclusions): مستثناة فقط لمجلدات التوطين والترجمة والمعاجم (`src/i18n/locales/**`, `src/utils/voiceMealParser/locales/**`, `scripts/lexiconData/**`, `scripts/usda-arabic-lexicon.mjs`).
  - سير عمل SonarCloud CI في `.github/workflows/sonarcloud.yml` يستخدم Node 24 ويولّد تقرير تغطية Jest عبر `npx jest --coverage --coverageReporters=lcov --runInBand`.
  - اشتراطات Quality Gate: الحالة الجديدة `OK`، مع **0 bugs / 0 vulnerabilities / 0 code smells / 0 security hotspots**، وتقييمات A لـ Reliability وSecurity وMaintainability، وتغطية للكود الجديد `new_coverage >= 80%`.
  - احذف مجلد `coverage/` بعد الفحص ولا ترفعه إلى git إطلاقًا.
