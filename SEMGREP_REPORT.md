# تقرير إعداد ومسح Semgrep — NuFi

تاريخ التشغيل: 2026-01-01

## أ) حالة الملفات والإعدادات

| الملف | الحالة | التفاصيل |
| --- | --- | --- |
| `.semgrep/rules/javascript.yml` | محدّث ومُتحقق منه | 3 قواعد عامة لـ JS/TS: `insecure-http-request`، `untrusted-dynamic-code` (taint)، `sensitive-plaintext-storage`. أُضيفت `pattern-propagators` لقاعدة `untrusted-dynamic-code` (`trim()`، `toString()`، `String()`، `JSON.parse()`). |
| `.semgrep/rules/react-native-expo.yml` | محدّث ومُتحقق منه | 3 قواعد خاصة بـ React Native/Expo: `untrusted-external-url` (taint + `pattern-not-inside`)، `untrusted-navigation-target` (taint + `pattern-sanitizers` + `metavariable-regex`)، `untrusted-request-destination` (taint). أُضيفت `pattern-propagators` للقواعد الثلاث. |
| `.semgrep/tests/javascript.js` | محدّث | اختبارات موجبة وسالبة لكل قاعدة، مع حالة انتشار taint عبر `trim()` لقاعدة `untrusted-dynamic-code`. |
| `.semgrep/tests/react-native-expo.tsx` | محدّث | اختبارات موجبة وسالبة لكل قاعدة، مع حالات propagator للقواعد الثلاث وحالات sanitizer/guard. |
| `.semgrep/README.md` | موجود | يوثّق التثبيت والتشغيل والنطاق والسلوك. |
| `.semgrep/requirements.txt` | موجود | يثبّت إصدار Semgrep المستخدم في CI. |
| `.semgrepignore` | موجود | يستثني فقط `node_modules/`، `.git/`، `.expo/`، `dist/`، `web-build/`، `coverage/`، `public/nutrition-ocr/` (أصول وملفات خارجية/مولدة). |
| `scripts/semgrep/run.mjs` | محدّث | إصلاح تنسيق رسالة خطأ المسح عندما يكون `error.type` مصفوفة (كان يطبع `[object Object]`). لا تغيير في منطق التصفية أو عرض النتائج. |
| `package.json` | محدّث سابقًا | أوامر: `semgrep`، `semgrep:files`، `semgrep:ci`، `semgrep:test`. |
| `.github/workflows/semgrep.yml` | موجود | CI يشغّل تثبيت Semgrep، ثم `npm run semgrep:test`، ثم `npm run semgrep:ci`. |
| ملفات تطبيق `src/` | غير معدّلة | لم يُعدّل أي كود تطبيق. |

النطاق الكامل للمسح: `src/`، `scripts/`، `dish-pipeline-data/`، `__mocks__/`، وملفات JS/TS في جذر المشروع، بامتدادات `.ts`، `.tsx`، `.js`، `.jsx`، `.mjs`، `.cjs`. لا يتم فحص `.semgrep/tests` كملفات إنتاج لأنه غير مشمول في أهداف المسح.

## ب) الأوامر المنفذة والنتائج

نسخة Semgrep: `1.190.0`.

1. **التحقق من صحة الإعدادات**
   ```sh
   semgrep scan --validate --config .semgrep/rules
   ```
   النتيجة: `Configuration is valid - found 0 configuration error(s), and 6 rule(s).` — نجح (exit 0).

2. **اختبارات القواعد**
   ```sh
   npm run semgrep:test
   ```
   النتيجة: `6/6: ✓ All tests passed` و`No tests for fixes found.` (لا توجد قواعد بـ `fix:` فلا تلزم ملفات `.fixed`). نجح (exit 0).

3. **المسح الكامل للمستودع**
   ```sh
   npm run semgrep
   ```
   النتيجة: `Semgrep findings: 1 (ERROR 1, WARNING 0, INFO 0)` مع خطأ مسح جزئي واحد. خرج الأمر بـ exit 1 لأن السكربت يفشل عند وجود أخطاء مسح أو نتائج `ERROR`.

4. **مسح موجه للملف ذي النتيجة**
   ```sh
   npm run semgrep:files -- src/utils/nutritionLabel/labSessionStore.native.ts
   ```
   النتيجة: نفس نتيجة `ERROR` الواحدة. خرج بـ exit 0 لأن وضع `--files` غير وضع CI.

5. **وضع CI**
   ```sh
   npm run semgrep:ci
   ```
   النتيجة: نفس النتيجة الواحدة ونفس خطأ التحليل الجزئي، exit 1 (متوقع بسبب وجود `ERROR` وخطأ مسح).

6. **مسح JSON صارم للتحقق التفصيلي**
   ```sh
   semgrep scan --config .semgrep/rules --strict --no-git-ignore --metrics=off \
     --include '*.ts' --include '*.tsx' --include '*.js' --include '*.jsx' \
     --include '*.mjs' --include '*.cjs' --json --quiet \
     src scripts dish-pipeline-data __mocks__ > /tmp/semgrep-full.json
   ```
   النتيجة: `results 1`, `errors 1`, exit 3.

### الأعطال التي واجهت التشغيل وحلّها

- **خطأ تنسيق في `scripts/semgrep/run.mjs`:** أول تشغيل طبع خطأ التحليل الجزئي بصيغة `[object Object]` لأن حقل `type` في JSON من Semgrep 1.190.0 جاء على شكل `["PartialParsing", [spans...]]`. تم إصلاح دالة تنسيق الخطأ في السكربت لتقرأ النوع والمسار بشكل صحيح، ثم أُعيد تشغيل المسح والتحقق.
- **خطأ تحليل جزئي غير محلول (جزئيًا):** Semgrep فشل في تحليل الأسطر 76–82 من `src/utils/voiceMealParser/locales/registry.ts` بسبب صيغة TypeScript `import("./types").MealTimePhraseRule` (رسالة: `` `import("./types").MealTimePhraseRule` was unexpected ``). هذا قيد في محلل TypeScript داخل Semgrep، وليس خطأ بناء في المشروع (`npx tsc --noEmit` يمر). لم يُستثنَ الملف ولم تُعطَّل القاعدة، احترامًا لقاعدة عدم إخفاء أي نتيجة أو إشارة. الحل الجذري يتطلب تغيير استيراد النوع في كود التطبيق، وهو خارج نطاق المهمة الحالية.

## ج) النتائج الفعلية من المسح الكامل

لم تظهر أي نتائج `WARNING`. النتيجة الحقيقية الوحيدة:

### ERROR (1)

| الحقل | القيمة |
| --- | --- |
| Rule ID | `nufi.javascript.sensitive-plaintext-storage` (المعرف الكامل في Semgrep: `semgrep.rules.nufi.javascript.sensitive-plaintext-storage`) |
| المسار | `src/utils/nutritionLabel/labSessionStore.native.ts` |
| السطر | 166 |
| الخطورة | `ERROR` |
| التصنيف | `security` |
| CWE | `CWE-312: Cleartext Storage of Sensitive Information` |
| الرسالة | `A sensitive value is written to unencrypted browser or React Native storage.` |
| الكود | `await AsyncStorage.setItem(RECORDS_KEY, JSON.stringify(records));` |
| Trace | لا يوجد trace لأنه ليس قاعدة taint؛ القاعدة نمطية على `AsyncStorage.setItem` مع مفتاح يطابق نمط بيانات حساسة (`records`). |

ملاحظة: القاعدة تطابق اسم المتغير `RECORDS_KEY` لأنه يحتوي `records`. القيمة المكتوبة هي سجلات جلسات مختبر بطاقة القيم الغذائية. يلزم مراجعة الفريق ما إذا كانت هذه السجلات تحتاج تخزينًا مشفرًا وفق سياسة الخصوصية، أو توثيق قبول المخاطرة. لم يُعدّل كود التطبيق لأن المهمة تقيّد التعديلات بإعدادات Semgrep فقط.

### WARNING (0)

لا توجد نتائج.

### نتائج قواعد taint (Trace)

شُغّلت قواعد taint الأربع:
- `nufi.javascript.untrusted-dynamic-code`
- `nufi.react-native.untrusted-external-url`
- `nufi.expo.untrusted-navigation-target`
- `nufi.expo.untrusted-request-destination`

لم تُنتج أي نتائج على الكود الحقيقي؛ لذلك لا توجد مسارات taint (`source -> flow -> sink`) لعرضها. لا توجد نتائج مخفية أو مستثناة.

### أخطاء المسح (1)

- `PartialParsing` في `src/utils/voiceMealParser/locales/registry.ts`، الأسطر 76–82، والسبب صيغة `import(...).Type` في TypeScript كما هو موضح أعلاه. باقي الملفات فُحصت بنجاح.

## الخلاصة

- 6 قواعد صالحة، واختبارات 6/6 ناجحة.
- المسح الكامل نُفّذ فعليًا وشمل كود التطبيق دون استثناءات مخفية.
- نتيجة حقيقية واحدة `ERROR` تحتاج مراجعة فريق الأمان/الخصوصية.
- خطأ محلل Semgrep الجزئي في `registry.ts` موثق وغير مخفي، وهو قيد أداة لا خطأ تطبيق.
