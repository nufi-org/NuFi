# تعليمات الوكلاء — NuFi (`AGENTS.md`)

> اقرأ هذا الملف قبل أي قراءة أو تعديل أو أمر. هو المرجع الملزم لسلوك الوكلاء والمطورين في هذا المستودع، وتكمله `.clinerules/01-project-agents.md`.
> ترتيب الأولوية عند التعارض: **طلب المستخدم الصريح في المحادثة > `AGENTS.md` > أقرب `AGENTS.md` داخل مجلد فرعي > بقية الوثائق**.
> لا تفترض ميزة غير موجودة في الشيفرة، ولا تكتب وصفًا يخالفها. التوثيق المرجعي الحالي: [`README.md`](./README.md).

## 1) المشروع باختصار

- **NuFi** تطبيق تغذية شامل **محلي أولًا (Local-First / Offline-First)**، بلا خادم خلفي ولا مزامنة سحابية.
- **التقنيات**: React Native 0.88 + Expo 58 + Expo Router + TypeScript صارم + NativeWind/Tailwind + Zustand + TanStack Query + i18next + Zod.
- **المنصات**: Android وiOS هما الأساس (Mobile-First)، والويب **معاينة مباشرة** تحاكي تجربة الهاتف مع بدائل للميزات غير المتاحة.
- **اللغات**: `ar` و`en` فقط. كل نص ظاهر للمستخدم يمر عبر `i18n`.
- **Node.js** موجود فقط تحت `scripts/` لأدوات التطوير/البناء/التجهيز/الفحص، وليس كخادم للتطبيق.
- **نقاط الشبكة المعروفة فقط**: كتالوج متجر الإضافات وملفاته (`omarpatef2001-pixel.github.io/nufi-addons-store/...`)، ونقطة رفع صورة الطعام الأصلية (`src/constants/Api.ts`). لا تضف اتصالًا خارجيًا آخر دون طلب صريح.

## 2) خريطة سريعة للمشروع

| المسار | المسؤولية |
| --- | --- |
| `src/app/` | مسارات Expo Router: تبويبات `(auth)/(tabs)/(home\|foods\|achievements\|transformation\|profile)` ومسارات جذرية (`addonsStore`, `camera`, `photoUpload`, `customization`, `dataAndLayout`, `favorites`, `customBuilder`, `nutritionLabelLab`...) |
| `src/screens/` | الشاشات ووحداتها المرتبطة |
| `src/components/` | المكونات، ومنها الوحدات المعزولة الموثقة: `AIRecommendation`, `DailyTips`, `FoodListItem`, `Overview`, `VoicePreviewModal`, `shared` (لكل منها README؛ الخمسة الأولى عليها قيود استيراد، و`shared` ضمن نطاق ratchet) |
| `src/utils/` | المنطق الحتمي: البحث/USDA، نظام التغذية، التوصيات، النصائح اليومية، الصوت، معايرة اليد، OCR الملصق، الإضافات، الوصفات، المفضلة، القياس النسبي |
| `src/storage/` | التخزين (`index.ts`/`index.web.ts`) والخزنة المشفرة (`secureUserVault*.ts`) والبوابة `SecureUserVaultGate` |
| `src/query/` | بيانات TanStack Query والخدمات المحلية |
| `src/store/` | مخازن Zustand، ومنها `customizationStore.ts` |
| `src/i18n/` | `index.ts`، `addonTranslations.ts`، وملفات اللغات `locales/en.ts` و`ar.ts` و`locales/dailyTipsCatalog.{en,ar}.ts` |
| `src/assets/data/` | قاعدة USDA المضغوطة محليًا: `usda_search_index.bin` + `usda_chunk_0..13.bin` + `usda_metadata.json` (13,225 عنصرًا وفق البيانات الوصفية) تُفك عبر `fflate` |
| `public/nutrition-ocr/` | أصول Tesseract.js للويب المُجهزة بنفس الأصل |
| `scripts/` | `web-preview.mjs`، `check-architecture-ratchet.mjs`، `check-bundle-smoke.mjs`، `bundle-baseline.json`، `prepare-nutrition-ocr-assets.cjs`، `patch-expo-router.js`، سكربتات USDA والتقييم |
| `docs/` | توثيق مرجعي؛ `docs/PROJECT_SCOPE.md` تصوّري وليس وصفًا حاليًا، و`docs/components/` قديم |

## 3) أوامر التشغيل والتحقق (استخدمها كما هي)

```sh
npm install                                  # يشغّل postinstall: node ./scripts/patch-expo-router.js
npm start                                    # خادم المعاينة على المنفذ 3000؛ يجهّز أصول OCR ويبني dist إن لزم
npm run dev                                  # نفس سكربت المعاينة
npm run web                                  # Expo dev server على المنفذ 8081
npm run build                                # expo export --platform web إلى dist/
npm run android                              # expo run:android
npm run ios                                  # expo run:ios
npm test                                     # Jest (jest-expo)
npm test -- <path/to/test.ts>                # اختبار محدد
npm run lint                                 # ESLint + formatjs/no-literal-string-in-jsx
npx tsc --noEmit                             # فحص الأنواع الصارم
node scripts/check-architecture-ratchet.mjs  # حدود LOC والاستيراد والدورات
node scripts/check-bundle-smoke.mjs          # بعد npm run build
npm run nutrition:ocr:assets [-- --force]    # تجهيز أصول Tesseract في public/nutrition-ocr/
npm run nutrition:ocr:evaluate -- --input <dir> --output <dir>
npm run nutrition:ocr:diff -- <run_a/report.json> <run_b/report.json>
```

**قاعدة التحقق قبل الإنهاء**: شغّل الاختبارات المرتبطة + `npm run lint` + `npx tsc --noEmit` + `node scripts/check-architecture-ratchet.mjs`. عند تغيير مسارات/واجهات/بناء الويب شغّل أيضًا `npm run build` ثم `node scripts/check-bundle-smoke.mjs` وتأكد من عدم كسر أي منصة. لا تعتبر أي أداة تحقق ناجحة إن لم تكن قد نفّذتها فعلًا، واذكر أي أمر لم تستطع تشغيله صراحة.

**بوابة Ratchet**: يجب أن ينجح `check-architecture-ratchet.mjs` دون أي مخالفة حدود LOC أو استيراد أو دورات. أبقِ المكوّنات مفصولة إلى وحدات أصغر عند الاقتراب من الحدود، وانقل المنطق الحتمي القابل للاختبار إلى `src/utils/` واستورد الواجهات العامة فقط.

## 4) قواعد إلزامية (Always)

1. **اقرأ قبل التعديل**: افحص الملفات المعنية، README الخاص بالوحدة إن وجد، ونظام `i18n` والتخزين والتخصيص والنسب قبل كتابة أي كود. التزم بالنطاق المطلوب فقط، ولا تفتح تحقيقًا موسعًا خارج المهمة.
2. **i18n إلزامي بلا استثناء**:
   - كل نص ظاهر للمستخدم (`Text`, `label`, `placeholder`, `accessibilityLabel`, `Alert`, `title`...) عبر `t(...)` أو `translateText(...)`.
   - أضف كل مفتاح جديد ومترجمته في **نفس التعديل** إلى `src/i18n/locales/en.ts` و`src/i18n/locales/ar.ts` معًا، مع تطابق المفاتيح ووسائط `{{...}}` وصيغة الجمع الصحيحة.
   - نصوص النصائح اليومية تُضاف إلى `src/i18n/locales/dailyTipsCatalog.en.ts` و`dailyTipsCatalog.ar.ts`.
   - ترجمات الإضافات تُسجّل ديناميكيًا عبر `src/i18n/addonTranslations.ts` ولا تُكتب نصوصها الحرفية في المكونات.
   - `npm run lint` يفرض `formatjs/no-literal-string-in-jsx` كخطأ.
3. **التوافق الثلاثي Android/iOS/Web**: أي ميزة/مكوّن يجب أن يعمل على المنصتين الأصليتين والويب دون كسر البناء.
   - استخدم امتدادات المنصة (`*.web.tsx`, `*.native.ts`, `*.web.ts`, `*.native.ts`) أو `Platform.OS` عند اختلاف الإمكانات، وتجنّب تشعيب `Platform.OS` داخل منطق حتمي قابل للاختبار.
   - قدّم بديلًا ويب قريبًا من تجربة الهاتف: كاميرا `getUserMedia`، صوت Web Speech + `MediaRecorder`، OCR Tesseract محلي بنفس الأصل، تخزين `localStorage` + IndexedDB للخزنة.
4. **فصل وضع الاستخدام العادي عن وضع التحكم والتخصيص**:
   - **العادي**: العناصر ثابتة ضمن التخطيط المحفوظ، واللمس ينفّذ وظيفة العنصر فقط، ولا سحب/تحريك/تغيير حجم.
   - **التخصيص**: يُفتح فقط عبر `/customization` واختيار الشاشة الذي يوجّه للمسار مع `customize=1`؛ فيه فقط يُسمح بالنقل/الحجم/الترتيب/الاستبدال/الحذف/الإخفاء مع التراجع/الإعادة/الحفظ.
   - اقرأ الموقع والحجم والظهور من مخزن التخصيص (`src/store/customizationStore.ts`) مع افتراضي آمن عند الحذف/الاستبدال، ولا تربط عنصرًا بإحداثيات/شاشة جامدة.
5. **النسب والأبعاد من مصدر واحد**:
   - التخطيط الافتراضي يعتمد نسبًا من أبعاد الشاشة عبر `src/utils/scaling.ts` (`useProportionalScale`, `proportionalScale`, `moderateScale`, `verticalScale`) مع حدود `min/max`.
   - لا تستخدم بكسلات ثابتة جامدة للتخطيط الافتراضي، واحترم وصفات الويدجت (`widgetFactory.ts`) والتسجيل الموحد (`builtInRegistry.ts`/`registryNormalizer.ts`) وقواعد الشبكة في `src/utils/layoutGrid.ts`.
   - أي عنصر قابل للتخصيص يبقى مكوّنًا/وصفًا مستقلًا في السجل مع قيم افتراضية آمنة، دون مراجع مكسورة أو فجوات غير متوقعة.
6. **الاستيراد عبر الواجهات العامة**:
   - لا تستورد داخليات الوحدات الخاضعة لقيود الاستيراد (`AIRecommendation`, `DailyTips`, `FoodListItem`, `Overview`, `VoicePreviewModal`, ووحدات `nutritionSystem` المحمية، و`voiceMealParser`/`loadScaling`) إلا من واجهتها العامة أو المسارات الفرعية المصرح بها فقط: `FoodListItem/macroVisuals` و`VoicePreviewModal/VoiceUndoToast`.
   - احترم `no-restricted-imports` في `eslint.config.mjs` وحدود LOC (الواجهة 250 سطرًا والوحدة 300 سطرًا) في ratchet.
7. **التخزين والإصدارات**:
   - استخدم `Storage`/`STORAGE_KEYS` فقط، ولا تكتب مفاتيح نصية عشوائية. أي مفتاح جديد يُضاف إلى `src/storage/index.ts` و`src/storage/index.web.ts` معًا.
   - لا تتجاوز الخزنة المشفرة (`secureUserVault.ts/.web.ts` + `SecureUserVaultGate`). للبيانات المهيكلة استخدم `src/components/shared/versionedStorage.ts` مع `schemaVersion` وترحيل وحجر عند التلف، ولا تكسر ترحيلات v0→v1/v3 القائمة.
8. **الخصوصية والأمان**:
   - لا تسجّل PII أو نصوصًا صوتية/صورًا/معرّفات جلسة في السجلات أو التيليمتري.
   - تحقق من روابط الإضافات عبر `isSafeExternalUrl`/المخططات، ولا تنفّذ كودًا عشوائيًا من كتالوج بعيد.
   - لا تضف أسرارًا أو مفاتيح أو بيانات وهمية كحل لمشكلة.
9. **الحفاظ على الميزات**: لا تحذف ميزة/شاشة/سلوكًا قائمًا بصمت. إن أثّر تعديلك على سلوك حالي فاذكره بوضوح في التسليم.
10. **التحقق والتوثيق**: اختبر المسار السعيد والحالات الطرفية، وحدّث الاختبارات المرتبطة عند تغيير السلوك/العقود، وحدّث README/READMEs الفرعية إذا تغيّر السلوك الموثق.
11. **ملخص تسليم إلزامي بالعربية** في نهاية كل مهمة وفق القسم 10.

## 5) اسأل أولًا قبل التنفيذ (Ask first)

- تغيير واجهة عامة أو مسار (`src/app`) أو مفاتيح/مخططات تخزين قائمة أو ترحيلات بيانات أو قيم افتراضية لـ feature flags.
- إضافة أي اعتماد جديد، أو أي اتصال شبكي/سحابي/خدمة خارجية/أذونات أصلية جديدة.
- تعديل إعدادات البناء الأصلية (`app.config.ts`, `android/`, `ios/`) أو سير عمل CI (`.github/workflows/`) أو خط أساس الحجم `scripts/bundle-baseline.json` أو قواعد ratchet/ESLint.
- حذف ميزة/شاشة/ملف مستخدم أو إعادة هيكلة واسعة خارج المطلوب.
- أي غموض قد يغيّر بنية التخصيص أو النسب أو وضع التحكم أو سلوك إحدى المنصات: اطرح أسئلة قصيرة ومحددة قبل البدء.

## 6) ممنوعات قاطعة (Never)

- كتابة أي نص ظاهر للمستخدم خارج `i18n`.
- إضافة ميزة تعمل على منصة وتكسر أخرى، أو تعطيل البناء على الويب/الأصل.
- كسر الفصل بين وضع الاستخدام ووضع التخصيص أو تحويل اللمس العادي إلى سحب/تحريك.
- إضافة خادم/مزامنة سحابية/LLM/VLM/تخزين سحابي أو إرسال بيانات المستخدم دون طلب صريح.
- تعطيل الاختبارات/Lint/ratchet/الحواجز، أو تعديل `node_modules`/`dist`/الأصول المولدة يدويًا.
- تشغيل سكربتات أو تفسيرات على ملفات غير موثوقة من خارج المستودع.
- تعديل `rulesets/v1` (القواعد المجمّدة لمختبر بطاقة القيمة الغذائية)؛ أي إصلاح للقواعد عبر إصدار `v2` بعد مراجعة خط الأساس.
- ادعاء وجود ميزة غير موجودة في الشيفرة (مثل التحقق بالبريد، استعادة كلمة المرور، مزامنة سحابية، Apple Health/Google Fit، إنجازات حقيقية، تحويل فعلي في `transformationMethod`، أو `scanFood`).
- إخفاء أثر جانبي أو فشل تحقق أو حذف ميزة في التسليم.

## 7) قواعد الميزات الحساسة

- **بطاقة القيمة الغذائية (OCR)**: المحرك حتمي ومحلي، بلا سحابة/LLM/باركود. لا تؤكد الحقول تلقائيًا. الأصل يدعم اللاتينية فقط (العربية تنسحب صراحة). أبقِ حدود الإدخال (25MiB/48MP/3000px)، استبقاء 7 أيام/50 سجلًا، إزالة EXIF، واختيار الإطار الصريح للتعارضات بالاستبدال الم mutually exclusive دون متوسط. راجع [`src/utils/nutritionLabel/README.md`](./src/utils/nutritionLabel/README.md).
- **قياس اليد**: لا ترفع `autoPromotionBlocked: false` ولا تعدّل ثوابت بوابة الفرجار/البكت لأنها مقررة في [`docs/CALIPER_GATE_PROTOCOL.md`](./docs/CALIPER_GATE_PROTOCOL.md). التراجع الآمن عبر `autoPromotionBlocked`/`caliperGateVerified`. لا تجمع بيانات شخصية.
- **الإضافات**: أي حقل جديد يجب توثيقه/التحقق منه ضمن مخطط `addonSchemaContract`، واقتصر على أنواع التقديم/الإجراءات المدعومة في `addonRuntime.ts`.
- **الوصول المحلي**: أي حالة/مسار/قيمة افتراضية يجب أن تنجح دون إنترنت (عدا تحديث كتالوج الإضافات ورفع الصورة الأصلي).
- **التنقل والتركيز**: عند إضافة معرّفات أقسام `FocusHighlight`/`focusSection` احترم قواعد `src/utils/navigation/focusTarget.ts`.
- **الإعدادات/الميزات**: أي إضافة شبكة أو ميزة تحتاج Gate تستخدم `getFeatureFlag` مع إضافة المفتاح إلى `FeatureFlagName` و`DEFAULT_FLAGS` و`getAllFeatureFlags` في `src/components/shared/featureFlags.ts`، وتوثيق سلوك الإيقاف.

## 8) أنماط تنفيذ مرجعية

**ترجمة + واجهة:**
```tsx
const { t } = useTranslation();
<Button label={t("feature.actions.save")} accessibilityLabel={t("feature.actions.save")} />
```
ثم أضف نفس المفتاح إلى `en.ts` و`ar.ts` في نفس التعديل.

**مقاس متكيف:**
```ts
const { responsiveSize } = useProportionalScale();
const glyph = responsiveSize(120, { min: 96, max: 156 });
```

**ويدجت قابل للتخصيص:** عرّف وصفًا في `widgetFactory.ts` مع `integration.component` فريدًا، ثم أضف حالته في `defaultLayout` والرابط في الشاشة (مثل `HomeWidgetRenderer`)، دون كسر الوضع العادي أو افتراض إحداثيات ثابتة.

**تخزين مُرقّم:**
```ts
const adapter = createVersionedStorageAdapter<State>({
  key: "MY_KEY",
  quarantineKey: "MY_KEY_QUARANTINE",
  schemaVersion: 1,
  migrate: { /* v0 -> v1 */ },
});
```

**منصة خاصة:** أنشئ `foo.ts` و`foo.web.ts` (أو `.native.ts`) بالعقد نفسه، وتجنب فروع `Platform.OS` المتشعبة داخل المنطق الحتمي.

**مكوّن/منطق جديد**: اجعل المكوّنات صغيرة (< حدود ratchet)، وابنِ المنطق الحتمي في `src/utils/` قابلًا للاختبار، وسمِّ الملفات بنفس نمط الجيران، والاستيراد عبر `@/` كما في `tsconfig.json`.

## 9) قائمة التحقق قبل الإنهاء

- [ ] النصوص كلها عبر `i18n`، والمفاتيح مضافة ومتطابقة في `en` و`ar` (+ كتالوجات الإضافات/النصائح إن لزم).
- [ ] لا نصوص حرفية في JSX (`npm run lint` نظيف للملفات المعدلة).
- [ ] `npx tsc --noEmit` بلا أخطاء جديدة.
- [ ] اختبارات الميزة/الوحدات المرتبطة تعمل (`npm test -- ...`).
- [ ] `node scripts/check-architecture-ratchet.mjs` لم يزد المخالفات القائمة (والأفضل إصلاح ما تلمسه).
- [ ] أي تغيير مسارات/بناء: `npm run build` + `node scripts/check-bundle-smoke.mjs`.
- [ ] تم اختبار الويب فعليًا (تشغيل المعاينة وفتح المسار) عند تغيير واجهة/منطق ويب، أو ذكر صراحة ما لم يُختبر.
- [ ] الوضع العادي والتخصيص يعملان معًا دون كسر التخطيط المحفوظ أو الحذف/الاستبدال.
- [ ] لم يُخفَ أي أثر جانبي أو حذف ميزة، ولم تُضف شبكة/اعتمادات دون إذن.
- [ ] تم تحديث README/READMEs الفرعية إذا تغيّر السلوك الموثق.

## 10) ملخص التسليم الإلزامي (بالعربية)

بعد كل مهمة، قدّم ملخصًا موجزًا يتضمن:

1. **ما تم تنفيذه** والملفات التي أُنشئت أو عُدّلت.
2. **مفاتيح الترجمة** المضافة/المعدّلة في `en.ts` و`ar.ts` (أو: «لا توجد مفاتيح جديدة»).
3. **سلوك العناصر** من حيث النسب المتكيفة مع الشاشة، و**وضع الاستخدام العادي** و**وضع التحكم والتخصيص** (نقل/حجم/استبدال/حذف)، وعلى المنصات **Android/iOS/Web**.
4. **أوامر/نتائج التحقق** المنفذة (اختبارات، lint، typecheck، ratchet، bundle/smoke، معاينة ويب) وأي فشل قائم أو غير متعلق.
5. **أي خطوات يدوية مطلوبة** من المستخدم (متغيرات بيئة، حزم، ترحيلات، إعادة بناء development client، أصول OCR).

## 11) Code Health & Quality Gates (CodeScene + SonarQube)

- **CodeScene**:
  - حافظ على **Code Health 10.0** لكل ملف قابل للتقييم، ولا تخفض حدود القواعد أو تستثني ملفات لتجاوز الفشل.
  - بعد أي تغيير في الشيفرة شغّل `code_health_review` على الملفات المعدّلة؛ إذا انخفضت الدرجة فأصلح السبب وأعد الفحص ثم أكّد النتيجة عبر `code_health_score`.
  - قبل الإنهاء شغّل `pre_commit_code_health_safeguard` ولا تُنهِ المهمة إلا عند نجاحه (`quality_gates: passed`)، ويُفضّل تشغيل `analyze_change_set` مقابل الكوميت/الفرع المرجعي قبل الدفع.
  - لا تُدخل ملفات مولدة أو محلية (`coverage/`، `dist/`، `.qoder/settings.local.json`) ضمن التغييرات أو فحص CodeScene.

- **SonarQube**:
  - إعداد التحليل في `sonar-project.properties`، ويشمل المصادر `src/` و`scripts/` والاختبارات `**/*.test.ts` و`**/*.test.tsx` و`**/*.test.js` و`**/*.test.mjs` و`**/*.node-test.ts` و`**/*.nodetest.mjs` و`**/__tests__/**`. لا تستثنِ اختبارات أو ملفات دون توثيق سبب الاستثناء في `sonar-project.properties` والتسليم.
  - قبل الفحص شغّل: `npm run lint` و`npx tsc --noEmit` و`npm test -- --runInBand` و`node scripts/check-architecture-ratchet.mjs`؛ وعند تغيير المسارات أو البناء أضف `npm run build` ثم `node scripts/check-bundle-smoke.mjs`.
  - لتوليد تقرير التغطية: `npx jest --coverage --coverageReporters=lcov --runInBand`، ثم شغّل `sonar-scanner` وفق بيئة SonarQube المحلية المتاحة مع `-Dsonar.javascript.lcov.reportPaths=coverage/lcov.info` و`-Dsonar.host.url`/`-Dsonar.token` من بيئة التشغيل فقط (لا تكتب الرموز أو الأسرار في المستودع).
  - بعد اكتمال مهمة التحليل (`CE` = `SUCCESS`) تحقق عبر واجهة SonarQube من أن Quality Gate للحالة الجديدة `OK` (بما فيها `new_coverage >= 80%` و`new_violations = 0`)، وأن الاستعلام `resolved=false` يعيد **0 bugs / 0 vulnerabilities / 0 code smells / 0 security hotspots**، وأن تقييمات Reliability وSecurity وSqale هي **A**. سجّل أي فشل قائم مسبقًا بوضوح في التسليم ولا تُخفِه.
  - احذف `coverage/` بعد الفحص ولا ترفعه، ولا تُضف `dist/` أو نواتج البناء إلى git.
  - الاستثناءات القائمة الموثقة: اختبارات `*.node-test.ts` قد تتطلب `tsx`/امتدادات استيراد حسب بيئة `node --test`، وبعض اختبارات `scripts/ingest-fndds-foods.nodetest.mjs` لها إخفاقات قائمة على خط الأساس؛ لا تُعتبر هذه الإخفاقات القائمة سببًا لتجاوز فحص Jest أو إخفاء إخفاق جديد.
