# قرار التخزين والعزل المعماري — ما بعد Batch 3 وبداية Batch 4

## 1. قرار أولوية التخزين (`react-native-mmkv` أولًا بدل `expo-sqlite`)

- **الحالة الفعلية للمشروع:**
  - حزمة `react-native-mmkv` (`^4.3.2`) مثبّتة ومستخدمة فعليًا في `src/storage/index.ts` و`src/storage/secureUserVault.ts` ومغطاة باختبارات `src/storage/secureUserVault.test.ts`.
  - حزمة `expo-sqlite` غير مثبّتة في `package.json` وغير مضافة إلى إضافات `app.config.ts`.
  - ملف `src/storage/index.web.ts` يوفّر طبقة متزامنة `window.localStorage` مع بديل `memoryStore` لمعاينة الويب المباشرة (`Web Live Preview`).
  - كتالوج الأطعمة والمشروبات (+13,225 صنف USDA) محفوظ بالفعل كحزم ثنائية مضغوطة للقراءة فقط (`usda_search_index.bin` و`usda_chunk_0..13.bin`) تُحمَّل عبر `fflate` في `src/utils/usdaDatabase.ts` بشكل معزول تمامًا عن حالة معايرة اليد.
- **القرار المعتمد:**
  - **أندرويد وآيفون:** `react-native-mmkv` ← `localStorage` ← `memory`.
  - **معاينة الويب المباشرة:** `localStorage` ← `memory` (تم إصلاح `src/screens/handCalibration/index.tsx` عبر `buildPlatformStorageCandidates` كي لا يبلّغ الويب كذبًا عن طبقة `mmkv`).
  - الحفاظ على `blockChecksums` و`errorRing` و`partial_recovery` وعزل كتالوج الأطعمة عن قراءة المعايرة السريعة.
  - لا حاجة لإضافة `expo-sqlite` في هذا النطاق.

## 2. ترقية `zod`

- تمت ترقية `zod@4.6.7` إلى اعتماد مباشر في `package.json` عبر `bun add zod@^4.6.7` وتحديث `bun.lock`.

## 3. تذكرة معزولة — أخطاء TypeScript القديمة في `src/components/ConsumedAtChip/index.tsx`

لم يتم تعديل `src/components/ConsumedAtChip/index.tsx` تنفيذًا لحدود النطاق. الأخطاء الـ 6 التي كانت مسجّلة تاريخيًا (وعند آخر تشغيل `npx tsc --noEmit` لم تعد تظهر أي أخطاء في الملف):

1. السطر `308`: `Property 'scrollToEnd' does not exist on type ...`
2. السطر `310`: `Property 'focus' does not exist on type 'TextInputType'`
3. السطر `312`: `Property 'focus' does not exist on type 'TextInputType'`
4. السطر `693`: `RefObject<...>` غير قابل للإسناد إلى `Ref<ScrollViewInstance>`
5. السطر `910`: `RefObject<TextInputType | null>` غير قابل للإسناد إلى `Ref<_TextInputInstance>`
6. السطر `1045`: `RefObject<TextInputType | null>` غير قابل للإسناد إلى `Ref<_TextInputInstance>`

## 4. حالة التفعيل وبوابة الخروج (Caliper Gate)

تم فكّ حظر الترقية التلقائية في الكود بناءً على التحقق اليدوي الموثّق بتاريخ `2026-12-22` في `docs/CALIPER_GATE_PROTOCOL.md`:
- `SHADOW_MODE_PROMOTION_CONFIG.caliperGateVerified = true`
- `SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked = false`
- يقوم `HandPortionWidget` بتمرير `explicitlyPromoted = true` تلقائيًا ما دامت البوابة مفعّلة وغير محظورة، مع بقاء آليات التراجع الآمن (`drift >= 0.08` أو `errorRing` غير فارغ أو `Bucket Shift Gate > 10%`).
- بقي الثابت `CATALOG_HAND_MAPPING_VERSION = "4.0.0-shadow"` للحفاظ على توافق المخططات والاختبارات القائمة.
- للتراجع الفوري في أي وقت: اضبط `SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked = true` أو `caliperGateVerified = false`.
