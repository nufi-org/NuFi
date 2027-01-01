# تفاصيل الأطباق الأربعين المحجوبة بسبب "مصدر ثانٍ" (missing_second_source)

- **تاريخ التوليد:** 2027-01-01
- **المصدر:** `dish-pipeline-data/v28-closeout-ledger.json` (حالة `deferred_blocked` / `blocked_external_evidence` / `blocker_code=missing_second_source`) مع بيانات `review_queue` و`dishes` و`translations` من `dish-pipeline-data/nufi-v2.2.sqlite`.
- **العدد:** 40 طبقًا (كلها `category = standard_dishes` و`decision_type = supply_regional_recipe` و`queue_status = pending`).
- **نوع السجل:** كل الأطباق الأربعين `record_kind = catalog` (سجل كتالوج بلا مكوّنات ولا `trust_tier`) — لم تُرقَّ إلى `full` لأنها لم تُفكَّك بعد.
- **ملاحظة العدّ:** السجل يجمّع سببين في `review_reasons_json` تحت نفس الحاجز `missing_second_source`:
  - `single-source-only`: مصدر عام واحد موثّق فقط («single-source-only») = 27 طبقًا.
  - `missing-second-source`: لا يوجد أي مصدر عام موثّق (أو المصادر الموجودة غير كافية) = 13 طبقًا.
- **مصادر موثّقة فعليًا:** طبقان فقط لديهما `evidence_refs` في السجل (`dish.gulf.machboos` و`dish.ma.couscous`)؛ الـ38 الباقية بلا مراجع في السجل.
- **إعادة المراجعة:** كلها `review_after = 2027-01-31` و`resolved_at = null`.

## ملخص سريع

| # | canonical_key | الاسم (EN) | الاسم (AR) | Region(s) | Family | Variant of | مرجع موثّق في السجل | سبب الحاجز |
|---|---|---|---|---|---|---|---|---|
| 1 | `dish.gulf.machboos` | Machboos | مجبوس | SA, AE, KW, QA, BH, OM | family.kabsa | dish.gulf.kabsa | https://www.unicornsinthekitchen.com/machboos/ | single-source-only |
| 2 | `dish.ma.couscous` | Couscous | كسكس | MA | family.couscous | — | https://www.unicornsinthekitchen.com/how-to-cook-couscous/ | single-source-only |
| 3 | `dish.eg.macaroni-bechamel` | Macaroni Bechamel | مكرونة بشاميل | EG | family.macaroni-bechamel | — | — | missing-second-source |
| 4 | `dish.eg.roz-bel-laban` | Rice Pudding | رز بلبن | EG | family.rice-pudding | — | — | missing-second-source |
| 5 | `dish.eg.umm-ali` | Umm Ali | أم علي | EG | family.umm-ali | — | — | missing-second-source |
| 6 | `dish.eg.warak-enab` | Stuffed Vine Leaves | ورق عنب | EG | family.stuffed-vine-leaves | — | — | missing-second-source |
| 7 | `dish.lev.manakish-zaatar` | Za'atar Manakish | مناقيش زعتر | LB, SY, JO, PS | family.manakish | — | — | missing-second-source |
| 8 | `dish.lev.manakish-cheese` | Cheese Manakish | مناقيش جبنة | LB, SY, JO, PS | family.manakish | dish.levant.manakish-zaatar | — | missing-second-source |
| 9 | `dish.lev.lahm-bi-ajein` | Lahm Bi Ajeen | لحم بعجين | LB, SY, JO, PS | family.lahm-bi-ajein | — | — | missing-second-source |
| 10 | `dish.lev.sfiha` | Sfiha | صفيحة | LB, SY, JO, PS | family.sfiha | — | — | single-source-only |
| 11 | `dish.lev.shawarma` | Shawarma | شاورما | LB, SY, JO, PS | family.shawarma | — | — | missing-second-source |
| 12 | `dish.lev.kofta-kebab` | Kofta Kebab | كفتة كباب | LB, SY, JO, PS | family.kofta | — | — | missing-second-source |
| 13 | `dish.lev.kibbeh` | Kibbeh | كبة | LB, SY, JO, PS | family.kibbeh | — | — | missing-second-source |
| 14 | `dish.lev.mansaf` | Mansaf | منسف | LB, SY, JO, PS | family.mansaf | — | — | single-source-only |
| 15 | `dish.lev.maqluba` | Maqluba | مقلوبة | LB, SY, JO, PS | family.maqluba | — | — | missing-second-source |
| 16 | `dish.lev.fattet-hummus` | Fattet Hummus | فتة حمص | LB, SY, JO, PS | family.fattah | dish.egypt.fattah | — | single-source-only |
| 17 | `dish.lev.knafeh` | Knafeh | كنافة | LB, SY, JO, PS | family.knafeh | — | — | single-source-only |
| 18 | `dish.lev.zaatar` | Za'atar | زعتر | LB, SY, JO, PS | family.zaatar | — | — | single-source-only |
| 19 | `dish.gulf.mandi` | Mandi | مندي | SA, AE, KW, QA, BH, OM | family.mandi | — | — | single-source-only |
| 20 | `dish.gulf.luqaimat` | Luqaimat | لقيمات | SA, AE, KW, QA, BH, OM | family.luqmet-el-qadi | dish.egypt.luqmet-el-qadi | — | single-source-only |
| 21 | `dish.gulf.laban-drink` | Laban Drink | لبن | SA, AE, KW, QA, BH, OM | family.laban-drink | — | — | single-source-only |
| 22 | `dish.gulf.sago` | Sago | ساقو | SA, AE, KW, QA, BH, OM | family.sago | — | — | single-source-only |
| 23 | `dish.iq.kleicha` | Kleicha | كليجة | IQ | family.kleicha | — | — | single-source-only |
| 24 | `dish.ma.zaalouk` | Zaalouk | زعلوك | MA | family.zaalouk | — | — | single-source-only |
| 25 | `dish.ma.chermoula` | Chermoula | شرمولة | MA | family.chermoula | — | — | single-source-only |
| 26 | `dish.ir.chelow-kabab` | Chelow Kabab | چلوکباب | IR | family.chelow-kabab | — | — | single-source-only |
| 27 | `dish.ir.ghormeh-sabzi` | Ghormeh Sabzi | قورمه سبزی | IR | family.ghormeh-sabzi | — | — | single-source-only |
| 28 | `dish.ir.fesenjan` | Fesenjan | فسنجان | IR | family.fesenjan | — | — | single-source-only |
| 29 | `dish.ir.ash-reshteh` | Ash Reshteh | آش رشته | IR | family.ash-reshteh | — | — | single-source-only |
| 30 | `dish.ir.tahdig` | Tahdig | ته دیگ | IR | family.tahdig | — | — | missing-second-source |
| 31 | `dish.ir.zereshk-polo` | Zereshk Polo | زرشک پلو | IR | family.zereshk-polo | — | — | single-source-only |
| 32 | `dish.ir.barbari` | Barbari | بربری | IR | family.barbari | — | — | single-source-only |
| 33 | `dish.ir.kuku-sabzi` | Kuku Sabzi | کوکو سبزی | IR | family.kuku | — | — | single-source-only |
| 34 | `dish.ir.mirza-ghasemi` | Mirza Ghasemi | میرزا قاسمی | IR | family.mirza-ghasemi | — | — | single-source-only |
| 35 | `dish.tr.doner` | Doner | دُنر | TR | family.doner | — | — | single-source-only |
| 36 | `dish.tr.iskender` | Iskender | إسكندر كباب | TR | family.iskender | — | — | single-source-only |
| 37 | `dish.tr.lahmacun-turkish` | Lahmacun | لحماجون | TR | family.lahm-bi-ajein | dish.levant.lahm-bi-ajein | — | single-source-only |
| 38 | `dish.tr.pide` | Pide | بياضة | TR | family.pide | — | — | missing-second-source |
| 39 | `dish.tr.borek` | Borek | بوريك | TR | family.borek | — | — | single-source-only |
| 40 | `dish.tr.turkish-coffee` | Turkish Coffee | قهوة تركية | TR | family.turkish-coffee | — | — | single-source-only |

## توزيع حسب المنطقة

| Region | عدد الأطباق |
|---|---|
| LB | 12 |
| SY | 12 |
| JO | 12 |
| PS | 12 |
| IR | 9 |
| TR | 6 |
| SA | 5 |
| AE | 5 |
| KW | 5 |
| QA | 5 |
| BH | 5 |
| OM | 5 |
| EG | 4 |
| MA | 3 |
| IQ | 1 |

> ملاحظة: العدد أكبر من 40 لأن بعض الأطباق تغطي أكثر من منطقة (مثل أطباق الخليج الستة تغطي SA,AE,KW,QA,BH,OM معًا).

## تفاصيل كل طبق

### 1. Machboos — مجبوس

- **canonical_key:** `dish.gulf.machboos`
- **review_id:** 3 — **dish_id:** 66 — **slug:** `machboos`
- **الاسم الإنجليزي:** Machboos — **الاسم العربي:** مجبوس
- **أسماء بديلة (EN):** Majboos، Machbous
- **أسماء بديلة (AR):** مجبوس كويتي
- **المناطق:** SA, AE, KW, QA, BH, OM
- **العائلة:** `family.kabsa` — **نسخة من:** `dish.gulf.kabsa`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 2
- **مراجع موثّقة في السجل:** `https://www.unicornsinthekitchen.com/machboos/` (sha256: ca5d61d1c686cfeb…)
- **سبب الحجز (blocking_question):** Only one authentic public recipe source verified (https://www.hungrypaprikas.com/chicken-machboos/); provide a second independent authentic source to decompose.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 2. Couscous — كسكس

- **canonical_key:** `dish.ma.couscous`
- **review_id:** 4 — **dish_id:** 105 — **slug:** `couscous`
- **الاسم الإنجليزي:** Couscous — **الاسم العربي:** كسكس
- **أسماء بديلة (EN):** Couscous royal، Seven vegetable couscous
- **أسماء بديلة (AR):** كسكس مغربي
- **المناطق:** MA
- **العائلة:** `family.couscous` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 2
- **مراجع موثّقة في السجل:** `https://www.unicornsinthekitchen.com/how-to-cook-couscous/` (sha256: 3ec35d6b14cde347…)
- **سبب الحجز (blocking_question):** Only tasteofmaroc.com Moroccan couscous verified as authentic primary source; Allrecipes variant excluded as high-variance outlier (vegetarian, no meat). Provide a second authentic Moroccan source or confirm ratios.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 3. Macaroni Bechamel — مكرونة بشاميل

- **canonical_key:** `dish.eg.macaroni-bechamel`
- **review_id:** 11 — **dish_id:** 9 — **slug:** `macaroni-bechamel`
- **الاسم الإنجليزي:** Macaroni Bechamel — **الاسم العربي:** مكرونة بشاميل
- **أسماء بديلة (EN):** Bechamel pasta، Egyptian lasagna
- **أسماء بديلة (AR):** مكرونة بالبشاميل
- **المناطق:** EG
- **العائلة:** `family.macaroni-bechamel` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 4. Rice Pudding — رز بلبن

- **canonical_key:** `dish.eg.roz-bel-laban`
- **review_id:** 19 — **dish_id:** 17 — **slug:** `roz-bel-laban`
- **الاسم الإنجليزي:** Rice Pudding — **الاسم العربي:** رز بلبن
- **أسماء بديلة (EN):** Roz bel laban، Egyptian rice pudding
- **أسماء بديلة (AR):** رز باللبن
- **المناطق:** EG
- **العائلة:** `family.rice-pudding` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** Special category item; no verified public recipe source retrieved in live wave. Provide an authentic source or confirm scope.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 5. Umm Ali — أم علي

- **canonical_key:** `dish.eg.umm-ali`
- **review_id:** 20 — **dish_id:** 18 — **slug:** `umm-ali`
- **الاسم الإنجليزي:** Umm Ali — **الاسم العربي:** أم علي
- **أسماء بديلة (EN):** Om Ali، Umm Ali bread pudding
- **أسماء بديلة (AR):** أم علي بالمكسرات
- **المناطق:** EG
- **العائلة:** `family.umm-ali` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 6. Stuffed Vine Leaves — ورق عنب

- **canonical_key:** `dish.eg.warak-enab`
- **review_id:** 27 — **dish_id:** 25 — **slug:** `warak-enab`
- **الاسم الإنجليزي:** Stuffed Vine Leaves — **الاسم العربي:** ورق عنب
- **أسماء بديلة (EN):** Yalanji، Dolma، Waraq enab
- **أسماء بديلة (AR):** يلانجي، ورق عنب
- **المناطق:** EG
- **العائلة:** `family.stuffed-vine-leaves` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 7. Za'atar Manakish — مناقيش زعتر

- **canonical_key:** `dish.lev.manakish-zaatar`
- **review_id:** 33 — **dish_id:** 34 — **slug:** `manakish-zaatar`
- **الاسم الإنجليزي:** Za'atar Manakish — **الاسم العربي:** مناقيش زعتر
- **أسماء بديلة (EN):** Manousheh، Manaqish، Zaatar flatbread
- **أسماء بديلة (AR):** منقوشة زعتر
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.manakish` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** Special category item; no verified public recipe source retrieved in live wave. Provide an authentic source or confirm scope.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 8. Cheese Manakish — مناقيش جبنة

- **canonical_key:** `dish.lev.manakish-cheese`
- **review_id:** 34 — **dish_id:** 35 — **slug:** `manakish-cheese`
- **الاسم الإنجليزي:** Cheese Manakish — **الاسم العربي:** مناقيش جبنة
- **أسماء بديلة (EN):** Cheese manousheh، Jibneh manakish
- **أسماء بديلة (AR):** منقوشة جبنة
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.manakish` — **نسخة من:** `dish.levant.manakish-zaatar`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 9. Lahm Bi Ajeen — لحم بعجين

- **canonical_key:** `dish.lev.lahm-bi-ajein`
- **review_id:** 35 — **dish_id:** 36 — **slug:** `lahm-bi-ajein`
- **الاسم الإنجليزي:** Lahm Bi Ajeen — **الاسم العربي:** لحم بعجين
- **أسماء بديلة (EN):** Lahm b ajeen، Meat flatbread
- **أسماء بديلة (AR):** لحم بعجين
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.lahm-bi-ajein` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 10. Sfiha — صفيحة

- **canonical_key:** `dish.lev.sfiha`
- **review_id:** 36 — **dish_id:** 37 — **slug:** `sfiha`
- **الاسم الإنجليزي:** Sfiha — **الاسم العربي:** صفيحة
- **أسماء بديلة (EN):** Safiha، Sfeeha
- **أسماء بديلة (AR):** صفيحة بعلبكية
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.sfiha` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 11. Shawarma — شاورما

- **canonical_key:** `dish.lev.shawarma`
- **review_id:** 38 — **dish_id:** 39 — **slug:** `shawarma`
- **الاسم الإنجليزي:** Shawarma — **الاسم العربي:** شاورما
- **أسماء بديلة (EN):** Shawerma، Shwarma
- **أسماء بديلة (AR):** شاورما دجاج، شاورما لحمة
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.shawarma` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 12. Kofta Kebab — كفتة كباب

- **canonical_key:** `dish.lev.kofta-kebab`
- **review_id:** 40 — **dish_id:** 41 — **slug:** `kofta-kebab`
- **الاسم الإنجليزي:** Kofta Kebab — **الاسم العربي:** كفتة كباب
- **أسماء بديلة (EN):** Kafta، Kufta، Kofta
- **أسماء بديلة (AR):** كفتة مشوية
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.kofta` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 13. Kibbeh — كبة

- **canonical_key:** `dish.lev.kibbeh`
- **review_id:** 41 — **dish_id:** 42 — **slug:** `kibbeh`
- **الاسم الإنجليزي:** Kibbeh — **الاسم العربي:** كبة
- **أسماء بديلة (EN):** Kubba، Kibbeh makliyeh، Fried kibbeh
- **أسماء بديلة (AR):** كبة مقلية
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.kibbeh` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 14. Mansaf — منسف

- **canonical_key:** `dish.lev.mansaf`
- **review_id:** 45 — **dish_id:** 46 — **slug:** `mansaf`
- **الاسم الإنجليزي:** Mansaf — **الاسم العربي:** منسف
- **أسماء بديلة (EN):** Mansaf lamb، Jordanian mansaf
- **أسماء بديلة (AR):** منسف أردني
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.mansaf` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 15. Maqluba — مقلوبة

- **canonical_key:** `dish.lev.maqluba`
- **review_id:** 46 — **dish_id:** 47 — **slug:** `maqluba`
- **الاسم الإنجليزي:** Maqluba — **الاسم العربي:** مقلوبة
- **أسماء بديلة (EN):** Maqlooba، Maklouba
- **أسماء بديلة (AR):** مقلوبة
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.maqluba` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 16. Fattet Hummus — فتة حمص

- **canonical_key:** `dish.lev.fattet-hummus`
- **review_id:** 48 — **dish_id:** 49 — **slug:** `fattet-hummus`
- **الاسم الإنجليزي:** Fattet Hummus — **الاسم العربي:** فتة حمص
- **أسماء بديلة (EN):** Fatteh hummus، Chickpea fatteh
- **أسماء بديلة (AR):** فتة حمص
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.fattah` — **نسخة من:** `dish.egypt.fattah`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 17. Knafeh — كنافة

- **canonical_key:** `dish.lev.knafeh`
- **review_id:** 52 — **dish_id:** 53 — **slug:** `knafeh`
- **الاسم الإنجليزي:** Knafeh — **الاسم العربي:** كنافة
- **أسماء بديلة (EN):** Kunafa، Kunafeh، Knafeh naameh
- **أسماء بديلة (AR):** كنافة ناعمة، كنافة
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.knafeh` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 18. Za'atar — زعتر

- **canonical_key:** `dish.lev.zaatar`
- **review_id:** 58 — **dish_id:** 59 — **slug:** `zaatar`
- **الاسم الإنجليزي:** Za'atar — **الاسم العربي:** زعتر
- **أسماء بديلة (EN):** Zaatar spice blend، Za'atar mix
- **أسماء بديلة (AR):** خلطة الزعتر
- **المناطق:** LB, SY, JO, PS
- **العائلة:** `family.zaatar` — **نسخة من:** `—`
- **نوع الطبق:** single — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** Special category item; no verified public recipe source retrieved in live wave. Provide an authentic source or confirm scope.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 19. Mandi — مندي

- **canonical_key:** `dish.gulf.mandi`
- **review_id:** 66 — **dish_id:** 67 — **slug:** `mandi`
- **الاسم الإنجليزي:** Mandi — **الاسم العربي:** مندي
- **أسماء بديلة (EN):** Mandi rice، Lamb mandi
- **أسماء بديلة (AR):** مندي لحم
- **المناطق:** SA, AE, KW, QA, BH, OM
- **العائلة:** `family.mandi` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 20. Luqaimat — لقيمات

- **canonical_key:** `dish.gulf.luqaimat`
- **review_id:** 73 — **dish_id:** 74 — **slug:** `luqaimat`
- **الاسم الإنجليزي:** Luqaimat — **الاسم العربي:** لقيمات
- **أسماء بديلة (EN):** Luqaymat، Lugaimat
- **أسماء بديلة (AR):** لقيمات
- **المناطق:** SA, AE, KW, QA, BH, OM
- **العائلة:** `family.luqmet-el-qadi` — **نسخة من:** `dish.egypt.luqmet-el-qadi`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 21. Laban Drink — لبن

- **canonical_key:** `dish.gulf.laban-drink`
- **review_id:** 80 — **dish_id:** 81 — **slug:** `laban-drink`
- **الاسم الإنجليزي:** Laban Drink — **الاسم العربي:** لبن
- **أسماء بديلة (EN):** Ayran، Laban beverage
- **أسماء بديلة (AR):** لبن رائب
- **المناطق:** SA, AE, KW, QA, BH, OM
- **العائلة:** `family.laban-drink` — **نسخة من:** `—`
- **نوع الطبق:** single — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** Special category item; no verified public recipe source retrieved in live wave. Provide an authentic source or confirm scope.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 22. Sago — ساقو

- **canonical_key:** `dish.gulf.sago`
- **review_id:** 81 — **dish_id:** 82 — **slug:** `sago`
- **الاسم الإنجليزي:** Sago — **الاسم العربي:** ساقو
- **أسماء بديلة (EN):** Sagoo، Sago pudding
- **أسماء بديلة (AR):** ساقو
- **المناطق:** SA, AE, KW, QA, BH, OM
- **العائلة:** `family.sago` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 23. Kleicha — كليجة

- **canonical_key:** `dish.iq.kleicha`
- **review_id:** 101 — **dish_id:** 102 — **slug:** `kleicha`
- **الاسم الإنجليزي:** Kleicha — **الاسم العربي:** كليجة
- **أسماء بديلة (EN):** Kleicheh، Iraqi date cookies
- **أسماء بديلة (AR):** كليجة عراقية
- **المناطق:** IQ
- **العائلة:** `family.kleicha` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 24. Zaalouk — زعلوك

- **canonical_key:** `dish.ma.zaalouk`
- **review_id:** 113 — **dish_id:** 115 — **slug:** `zaalouk`
- **الاسم الإنجليزي:** Zaalouk — **الاسم العربي:** زعلوك
- **أسماء بديلة (EN):** Zalouk، Eggplant zaalouk
- **أسماء بديلة (AR):** زعلوك
- **المناطق:** MA
- **العائلة:** `family.zaalouk` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 25. Chermoula — شرمولة

- **canonical_key:** `dish.ma.chermoula`
- **review_id:** 114 — **dish_id:** 116 — **slug:** `chermoula`
- **الاسم الإنجليزي:** Chermoula — **الاسم العربي:** شرمولة
- **أسماء بديلة (EN):** Charmoula، Moroccan marinade
- **أسماء بديلة (AR):** شرمولة
- **المناطق:** MA
- **العائلة:** `family.chermoula` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 26. Chelow Kabab — چلوکباب

- **canonical_key:** `dish.ir.chelow-kabab`
- **review_id:** 142 — **dish_id:** 144 — **slug:** `chelow-kabab`
- **الاسم الإنجليزي:** Chelow Kabab — **الاسم العربي:** چلوکباب
- **أسماء بديلة (EN):** Chelow kabab، Persian rice and kebab
- **أسماء بديلة (AR):** چلو کباب
- **المناطق:** IR
- **العائلة:** `family.chelow-kabab` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 27. Ghormeh Sabzi — قورمه سبزی

- **canonical_key:** `dish.ir.ghormeh-sabzi`
- **review_id:** 143 — **dish_id:** 145 — **slug:** `ghormeh-sabzi`
- **الاسم الإنجليزي:** Ghormeh Sabzi — **الاسم العربي:** قورمه سبزی
- **أسماء بديلة (EN):** Ghormeh sabzi، Persian herb stew
- **أسماء بديلة (AR):** قورمه سبزی
- **المناطق:** IR
- **العائلة:** `family.ghormeh-sabzi` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 28. Fesenjan — فسنجان

- **canonical_key:** `dish.ir.fesenjan`
- **review_id:** 145 — **dish_id:** 147 — **slug:** `fesenjan`
- **الاسم الإنجليزي:** Fesenjan — **الاسم العربي:** فسنجان
- **أسماء بديلة (EN):** Fesenjoon، Walnut pomegranate stew
- **أسماء بديلة (AR):** فسنجان
- **المناطق:** IR
- **العائلة:** `family.fesenjan` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 29. Ash Reshteh — آش رشته

- **canonical_key:** `dish.ir.ash-reshteh`
- **review_id:** 146 — **dish_id:** 148 — **slug:** `ash-reshteh`
- **الاسم الإنجليزي:** Ash Reshteh — **الاسم العربي:** آش رشته
- **أسماء بديلة (EN):** Ash reshteh، Persian noodle soup
- **أسماء بديلة (AR):** آش رشته
- **المناطق:** IR
- **العائلة:** `family.ash-reshteh` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 30. Tahdig — ته دیگ

- **canonical_key:** `dish.ir.tahdig`
- **review_id:** 147 — **dish_id:** 149 — **slug:** `tahdig`
- **الاسم الإنجليزي:** Tahdig — **الاسم العربي:** ته دیگ
- **أسماء بديلة (EN):** Tahdig، Persian crispy rice
- **أسماء بديلة (AR):** ته دیگ
- **المناطق:** IR
- **العائلة:** `family.tahdig` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 31. Zereshk Polo — زرشک پلو

- **canonical_key:** `dish.ir.zereshk-polo`
- **review_id:** 148 — **dish_id:** 150 — **slug:** `zereshk-polo`
- **الاسم الإنجليزي:** Zereshk Polo — **الاسم العربي:** زرشک پلو
- **أسماء بديلة (EN):** Zereshk polo، Barberry rice
- **أسماء بديلة (AR):** زرشک پلو
- **المناطق:** IR
- **العائلة:** `family.zereshk-polo` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 32. Barbari — بربری

- **canonical_key:** `dish.ir.barbari`
- **review_id:** 152 — **dish_id:** 154 — **slug:** `barbari`
- **الاسم الإنجليزي:** Barbari — **الاسم العربي:** بربری
- **أسماء بديلة (EN):** Barbari bread، Persian flatbread
- **أسماء بديلة (AR):** نان بربری
- **المناطق:** IR
- **العائلة:** `family.barbari` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 33. Kuku Sabzi — کوکو سبزی

- **canonical_key:** `dish.ir.kuku-sabzi`
- **review_id:** 154 — **dish_id:** 156 — **slug:** `kuku-sabzi`
- **الاسم الإنجليزي:** Kuku Sabzi — **الاسم العربي:** کوکو سبزی
- **أسماء بديلة (EN):** Kuku sabzi، Persian herb omelette
- **أسماء بديلة (AR):** کوکو سبزی
- **المناطق:** IR
- **العائلة:** `family.kuku` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 34. Mirza Ghasemi — میرزا قاسمی

- **canonical_key:** `dish.ir.mirza-ghasemi`
- **review_id:** 155 — **dish_id:** 157 — **slug:** `mirza-ghasemi`
- **الاسم الإنجليزي:** Mirza Ghasemi — **الاسم العربي:** میرزا قاسمی
- **أسماء بديلة (EN):** Mirza ghasemi، Persian smoked eggplant
- **أسماء بديلة (AR):** میرزا قاسمی
- **المناطق:** IR
- **العائلة:** `family.mirza-ghasemi` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 35. Doner — دُنر

- **canonical_key:** `dish.tr.doner`
- **review_id:** 156 — **dish_id:** 158 — **slug:** `doner`
- **الاسم الإنجليزي:** Doner — **الاسم العربي:** دُنر
- **أسماء بديلة (EN):** Döner kebab، Doner kebab
- **أسماء بديلة (AR):** دونر كباب
- **المناطق:** TR
- **العائلة:** `family.doner` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 36. Iskender — إسكندر كباب

- **canonical_key:** `dish.tr.iskender`
- **review_id:** 157 — **dish_id:** 159 — **slug:** `iskender`
- **الاسم الإنجليزي:** Iskender — **الاسم العربي:** إسكندر كباب
- **أسماء بديلة (EN):** Iskender kebab، Bursa iskender
- **أسماء بديلة (AR):** اسكندر كباب
- **المناطق:** TR
- **العائلة:** `family.iskender` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 37. Lahmacun — لحماجون

- **canonical_key:** `dish.tr.lahmacun-turkish`
- **review_id:** 158 — **dish_id:** 160 — **slug:** `lahmacun-turkish`
- **الاسم الإنجليزي:** Lahmacun — **الاسم العربي:** لحماجون
- **أسماء بديلة (EN):** Lahmacun، Turkish meat flatbread
- **أسماء بديلة (AR):** لحماجون
- **المناطق:** TR
- **العائلة:** `family.lahm-bi-ajein` — **نسخة من:** `dish.levant.lahm-bi-ajein`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 38. Pide — بياضة

- **canonical_key:** `dish.tr.pide`
- **review_id:** 159 — **dish_id:** 161 — **slug:** `pide`
- **الاسم الإنجليزي:** Pide — **الاسم العربي:** بياضة
- **أسماء بديلة (EN):** Turkish pide، Pide bread
- **أسماء بديلة (AR):** بيضة تركية
- **المناطق:** TR
- **العائلة:** `family.pide` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","missing-second-source"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب رابط وصفة موثوقًا واحدًا على الأقل (المصادر الموجودة حاليًا لم تُثبت) ثم مصدرًا ثانيًا مستقلًا للتفكيك.

### 39. Borek — بوريك

- **canonical_key:** `dish.tr.borek`
- **review_id:** 161 — **dish_id:** 163 — **slug:** `borek`
- **الاسم الإنجليزي:** Borek — **الاسم العربي:** بوريك
- **أسماء بديلة (EN):** Börek، Turkish borek
- **أسماء بديلة (AR):** بوريك تركي
- **المناطق:** TR
- **العائلة:** `family.borek` — **نسخة من:** `—`
- **نوع الطبق:** composite — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** No public recipe source found on www.196flavors.com, www.themediterraneandish.com, tasteofmaroc.com, www.hungrypaprikas.com or fallback; provide authentic recipe URLs.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

### 40. Turkish Coffee — قهوة تركية

- **canonical_key:** `dish.tr.turkish-coffee`
- **review_id:** 163 — **dish_id:** 165 — **slug:** `turkish-coffee`
- **الاسم الإنجليزي:** Turkish Coffee — **الاسم العربي:** قهوة تركية
- **أسماء بديلة (EN):** Turkish coffee، Kahve
- **أسماء بديلة (AR):** قهوة تركية
- **المناطق:** TR
- **العائلة:** `family.turkish-coffee` — **نسخة من:** `—`
- **نوع الطبق:** single — **نوع السجل:** catalog — **trust_tier:** — (غير مفكّك)
- **التصنيف:** standard_dishes — **نوع القرار:** supply_regional_recipe — **حالة الطابور:** pending (deferred_blocked / blocked_external_evidence)
- **أسباب المراجعة:** `["awaiting_user_input","single-source-only"]` — **المحاولات:** 1
- **مراجع موثّقة في السجل:** لا يوجد
- **سبب الحجز (blocking_question):** Special category item; no verified public recipe source retrieved in live wave. Provide an authentic source or confirm scope.
- **review_after:** 2027-01-31 — **resolved_at:** null
- **المطلوب:** يتطلب مصدرًا ثانيًا مستقلًا وموثوقًا (وصفة إقليمية أصيلة) أو تأكيد النسب من المستخدم لتفكيك الطبق.

## كيف تُحلّ هذه الحواجز؟

1. إضافة مصادر وصفات عامة أصيلة مستقلة إلى `dish-pipeline-data/external-ingredient-evidence.json` (أو ملف الأدلة المعتمد في `scripts/dishPipeline/evidence.mjs`) مع `source_id` و`release_date` و`proxy_type` و`cooking_state` عند الحاجة.
2. تشغيل سلسلة السكربتات: `v311Snapshot.mjs` → `v311EvidenceIntake.mjs` → `v25Decompose.mjs` → `v25Trust.mjs` → `v311TransitionMatrix.mjs` → `v261Reconcile.mjs` → `v26Finalize.mjs` → `verifyBundleReverse.mjs`.
3. عند نجاح البوابة تنتقل الحالة من `deferred_blocked` إلى `promoted_full` مع `single_source_verified` أو `dual_source_verified` وفقًا لعدد المصادر.
