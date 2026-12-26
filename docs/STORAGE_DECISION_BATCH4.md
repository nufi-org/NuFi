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

لم يتم تعديل `src/components/ConsumedAtChip/index.tsx` تنفيذًا لحدود النطاق. أخطاء `tsc --noEmit` الـ 6 القائمة مسبقًا:

1. السطر `308`: `Property 'scrollToEnd' does not exist on type ...`
2. السطر `310`: `Property 'focus' does not exist on type 'TextInputType'`
3. السطر `312`: `Property 'focus' does not exist on type 'TextInputType'`
4. السطر `693`: `RefObject<...>` غير قابل للإسناد إلى `Ref<ScrollViewInstance>`
5. السطر `910`: `RefObject<TextInputType | null>` غير قابل للإسناد إلى `Ref<_TextInputInstance>`
6. السطر `1045`: `RefObject<TextInputType | null>` غير قابل للإسناد إلى `Ref<_TextInputInstance>`

## 4. بوابة الخروج من Shadow Mode (Caliper Gate)

تبقى المرحلة 4 (Batch 4) في **Shadow Mode فقط** مع حظر الترقية التلقائية (`autoPromotionBlocked: true`) إلى حين:
1. تنفيذ `docs/CALIPER_GATE_PROTOCOL.md` على **3 أجهزة مختلفة** باستخدام **فرجار رقمي** ضمن تسامح **`±1.0 mm`**.
2. بقاء نتيجة **Bucket Shift Gate** عند **`≤ 10%`**.
