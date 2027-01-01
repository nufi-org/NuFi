# نتيجة تنفيذ v3.2-quick-wins-closeout

- **تاريخ التنفيذ:** 2027-01-01
- **القاعدة:** `dish-pipeline-data/nufi-v2.2.sqlite`
- **عدد الأطباق المستهدفة:** 8 أطباق (المجموعة 1: 2، المجموعة 2: 4، المجموعة 3: 2)
- **القاعدة المتبعة:** لا أسئلة تأكيد بين المراحل؛ لا اختلاق لروابط أو FDC IDs أو قيم ماكرو أو صفوف Branded؛ الحفاظ على كل ترجمات `verified`؛ `Missing != Zero`؛ توحيد `cmp.frying` على FNDDS `2710180` مع `is_frying_oil_absorbed = true`.

## المرحلة 0: اللقطة والحمولة المرجعية

- ملف النسخة الاحتياطية: `dish-pipeline-data/nufi-v2.2.sqlite.pre-v32.bak`
- SHA-256: `1266ed39f7ef053aedfb53935e6e69596c850f040c8428c5e70c73fcd6134f29`
- ملف البصمة: `1266ed39f7ef053aedfb53935e6e69596c850f040c8428c5e70c73fcd6134f29  dish-pipeline-data/nufi-v2.2.sqlite.pre-v32.bak`
- الحالة قبل التنفيذ: full=31، dual=18، single=13، ترجمات verified=2638، صفوف pending=135.
- صفوف pending بسبب missing-second-source=13، وبسبب single-source-only=27.
- orphan_variant_of قبل التنفيذ: []، صفوف USDA Branded: 0.
- أمر التراجع: `cp dish-pipeline-data/nufi-v2.2.sqlite.pre-v32.bak dish-pipeline-data/nufi-v2.2.sqlite`
- بوابة الإيقاف: يُلغى نشر الحزمة عند فشل أي بوابة Schema أو FDC أو Drift أو Referential.

## جدول الانتقال للأطباق الثمانية

| الطبق | before_state | after_state | trust_tier | blocker_transition | ref / parent / fdc_id |
|---|---|---|---|---|---|
| `dish.gulf.machboos` | catalog / — / pending | full / dual_source_verified / 14 مكوّنًا / sum=100 | dual_source_verified | blocked:missing_second_source -> resolved:dual_source_consensus | المصدران: https://www.unicornsinthekitchen.com/machboos/ + https://www.hungrypaprikas.com/chicken-machboos/؛ parent=dish.gulf.kabsa (full) |
| `dish.ma.couscous` | catalog / — / pending | full / single_source_verified / 22 مكوّنًا / sum=100 | single_source_verified | blocked:missing_second_source -> resolved:single_source_verified_composition_gate | https://tasteofmaroc.com/moroccan-couscous-with-seven-vegetables/؛ مرفوض: https://www.unicornsinthekitchen.com/how-to-cook-couscous/, https://tasteofmaroc.com/how-to-steam-couscous/؛ السبب: plain steamed couscous side / no extracted quantities; Allrecipes vegetarian outlier excluded |
| `dish.lev.manakish-cheese` | catalog / — / pending | catalog / — / 0 مكوّنًا / sum=0 | — | blocked:missing_second_source -> linked_variant:parent_not_full_yet | requested=dish.levant.manakish-zaatar → canonical=dish.lev.manakish-zaatar (catalog) |
| `dish.lev.fattet-hummus` | catalog / — / pending | catalog / — / 0 مكوّنًا / sum=0 | — | blocked:missing_second_source -> linked_variant:parent_not_full_yet | requested=dish.egypt.fattah → canonical=dish.eg.fattah (catalog) |
| `dish.gulf.luqaimat` | catalog / — / pending | catalog / — / 0 مكوّنًا / sum=0 | — | blocked:missing_second_source -> linked_variant:parent_not_full_yet | requested=dish.egypt.luqmet-el-qadi → canonical=dish.eg.luqmet-el-qadi (catalog) |
| `dish.tr.lahmacun-turkish` | catalog / — / pending | catalog / — / 0 مكوّنًا / sum=0 | — | blocked:missing_second_source -> linked_variant:parent_not_full_yet | requested=dish.levant.lahm-bi-ajein → canonical=dish.lev.lahm-bi-ajein (catalog) |
| `dish.lev.zaatar` | catalog / — / pending | catalog / — / 0 مكوّنًا / sum=0 | — | blocked:missing_second_source -> blocked:no_local_zaatar_fdc_no_evidence | fdc_id=null؛ zaatar spice blend and sumac absent from local usda_foods; no local FDC fabricated |
| `dish.gulf.laban-drink` | catalog / — / pending | full / single_source_verified / 1 مكوّنًا / sum=100 | single_source_verified | blocked:missing_second_source -> resolved:local_close_proxy_fdc_172225_single_source_verified | fdc_id=172225 (SR Legacy، branded=false) |

- **أقصى تغيّر في نسب المكوّنات (`max_component_delta_pct`):** 0% (كل الأطباق المرقّاة جديدة من catalog بلا نسب سابقة).
- **ملخص الانتقالات:**
  - `blocked:missing_second_source -> resolved:dual_source_consensus`: 1
  - `blocked:missing_second_source -> resolved:single_source_verified_composition_gate`: 1
  - `blocked:missing_second_source -> linked_variant:parent_not_full_yet`: 4
  - `blocked:missing_second_source -> blocked:no_local_zaatar_fdc_no_evidence`: 1
  - `blocked:missing_second_source -> resolved:local_close_proxy_fdc_172225_single_source_verified`: 1

## المرحلة 1: التحقق من مصادر المجموعة 1

### `dish.gulf.machboos`

- **القرار:** `dual_source_verified` — **trust_tier:** `dual_source_verified` — **blocker:** لا يوجد
- **المصدر A:** https://www.unicornsinthekitchen.com/machboos/
  - الملف: `v25/pages/machboos-www-unicornsinthekitchen-com-machboos-.html`
  - SHA-256: `ca5d61d1c686cfeb266c3a07de0401229c6feee66fef0b580b3b3458860aa778` (مطابق للمتوقع: true)
  - العنوان: Machboos (Kabsa Chicken and Rice) • Unicorns in the Kitchen — عدد المكوّنات: 20 — كميات قابلة للتحليل: true
- **المصدر B:** https://www.hungrypaprikas.com/chicken-machboos/
  - الملف: `v241/pages/machboos-www-hungrypaprikas-com-chicken-machboos-.html`
  - SHA-256: `7993254a4a8e4128e45c33a4893bbff1762b918ddb86a6bfb19c668c718ba540`
  - العنوان: Chicken Machboos (Rice & Chicken Kabsa) - Hungry Paprikas — عدد المكوّنات: 19 — كميات قابلة للتحليل: true
- **لقطة غير مستخدمة:** `fetched/machboos-www-hungrypaprikas-com-machboos-.html` (https://www.hungrypaprikas.com/machboos/) — صفحة 404.
- **الفحوص:** `{"source_a_snapshot_and_sha_match":true,"source_b_snapshot_present":true,"domain_independence":true,"domains":["unicornsinthekitchen.com","hungrypaprikas.com"],"semantic_title_gate":true,"quantities_parseable_both":true}`
- **ملاحظة الإجماع:** Both saved pages are chicken-and-rice machboos/kabsa recipes with numeric ingredient lists; consensus ratios averaged across both sources in v25Decompose; single-source additions and unquantified cooking water/dried limes omitted.

### `dish.ma.couscous`

- **القرار:** `single_source_verified` — **trust_tier:** `single_source_verified` — **blocker:** لا يوجد
- **المصدر A:** https://www.unicornsinthekitchen.com/how-to-cook-couscous/
  - الملف: `v25/pages/couscous-www-unicornsinthekitchen-com-how-to-cook-couscous-.html`
  - SHA-256: `3ec35d6b14cde347d187df105c653b0bd1fc3c9512974430f4a434769f3586ae` (مطابق للمتوقع: true)
  - العنوان: How To Cook Couscous • Unicorns in the Kitchen — عدد المكوّنات: 4 — كميات قابلة للتحليل: true
- **المصدر B:** https://tasteofmaroc.com/moroccan-couscous-with-seven-vegetables/
  - الملف: `fetched/couscous-www-tasteofmaroc-com-moroccan-couscous-.html`
  - SHA-256: `fc67ea17f9ec5c2332f6b57d50badfe1a2421ccae6ee3d30120152ec6c43fbea`
  - العنوان: Moroccan Couscous with Seven Vegetables - Couscous Bidaoui - Taste of Maroc — عدد المكوّنات: 39 — كميات قابلة للتحليل: true
- **الفحوص:** `{"source_a_snapshot_and_sha_match":true,"source_b_snapshot_present":true,"domain_independence":true,"semantic_title_gate":true,"composition_compatibility":false,"quantities_parseable_primary":true}`
- **ملاحظة التدقيق:** unicornsinthekitchen.com/how-to-cook-couscous (existing sha 3ec35d6b...) verified and snapshot-matched, but rejected as a consensus partner because it is a plain steamed-couscous side with no meat/vegetables; tasteofmaroc.com Moroccan Couscous with Seven Vegetables (39 parsed ingredients) is the single authoritative primary source. Dual promotion is not claimed; explicit single_source_verified audit note recorded.
- **المرشحون المرفوضون:**
  - https://www.unicornsinthekitchen.com/how-to-cook-couscous/ — composition mismatch: plain steamed couscous (4 ingredients: couscous, water, olive oil, salt) without meat or vegetables; cannot form consensus ratios for the seven-vegetable/royal aliases
  - https://tasteofmaroc.com/how-to-steam-couscous/ — tasteofmaroc how-to-steam-couscous page has 0 extracted recipe quantities (no JSON-LD recipeIngredient)
  - allrecipes.com vegetarian couscous variant — excluded as high-variance vegetarian outlier per review_queue.blocking_question

## المرحلة 2: فحص سلالة `variant_of`

- **الملف:** `dish-pipeline-data/v32-variant-resolution.json`
- **ملخص القرارات:** {"linked_full_parent":1,"parent_not_full_yet":4}
- **orphan_variant_of قبل:** 0 — **بعد:** 0

| الطبق | requested_parent_ref | المفتاح المخزَّن | parent record_kind | family متوافق | core مشترك | القرار |
|---|---|---|---|---|---|---|
| `dish.gulf.machboos` | — | `dish.gulf.kabsa` | full | true | true | linked_full_parent |
| `dish.lev.manakish-cheese` | dish.levant.manakish-zaatar | `dish.lev.manakish-zaatar` | catalog | true | — | parent_not_full_yet |
| `dish.lev.fattet-hummus` | dish.egypt.fattah | `dish.eg.fattah` | catalog | true | — | parent_not_full_yet |
| `dish.gulf.luqaimat` | dish.egypt.luqmet-el-qadi | `dish.eg.luqmet-el-qadi` | catalog | true | — | parent_not_full_yet |
| `dish.tr.lahmacun-turkish` | dish.levant.lahm-bi-ajein | `dish.lev.lahm-bi-ajein` | catalog | true | — | parent_not_full_yet |

**فروق البادئات المسجّلة حرفيًا:**
- `dish.lev.manakish-cheese`: requested `dish.levant.manakish-zaatar` ليس مفتاحًا في جدول `dishes`؛ القاعدة `dish.levant.* -> dish.lev.* ; dish.egypt.* -> dish.eg.*`؛ الناتج المطبع `dish.lev.manakish-zaatar` (موجود: true)؛ استُخدم المفتاح المخزَّن `dish.lev.manakish-zaatar` دون إنشاء رابط يتيم.
- `dish.lev.fattet-hummus`: requested `dish.egypt.fattah` ليس مفتاحًا في جدول `dishes`؛ القاعدة `dish.levant.* -> dish.lev.* ; dish.egypt.* -> dish.eg.*`؛ الناتج المطبع `dish.eg.fattah` (موجود: true)؛ استُخدم المفتاح المخزَّن `dish.eg.fattah` دون إنشاء رابط يتيم.
- `dish.gulf.luqaimat`: requested `dish.egypt.luqmet-el-qadi` ليس مفتاحًا في جدول `dishes`؛ القاعدة `dish.levant.* -> dish.lev.* ; dish.egypt.* -> dish.eg.*`؛ الناتج المطبع `dish.eg.luqmet-el-qadi` (موجود: true)؛ استُخدم المفتاح المخزَّن `dish.eg.luqmet-el-qadi` دون إنشاء رابط يتيم.
- `dish.tr.lahmacun-turkish`: requested `dish.levant.lahm-bi-ajein` ليس مفتاحًا في جدول `dishes`؛ القاعدة `dish.levant.* -> dish.lev.* ; dish.egypt.* -> dish.eg.*`؛ الناتج المطبع `dish.lev.lahm-bi-ajein` (موجود: true)؛ استُخدم المفتاح المخزَّن `dish.lev.lahm-bi-ajein` دون إنشاء رابط يتيم.

- `dish.gulf.machboos`: parent `dish.gulf.kabsa` بحالة `full` و`dual_source_verified` ونفس العائلة `family.kabsa` مع مكوّنات أساسية مشتركة → `linked_full_parent`.
- الأربعة الباقون: الآباء `catalog` → `parent_not_full_yet`، وأُبقوا pending في `review_queue` بـ `decision_type=confirm_variant_parent` وأسباب `variant_link_needs_regional_ratio_check`، وظهرت في السجل كـ `linked_variant`.

## المرحلة 3: قرارات USDA المحلية للأطباق الفردية

### `dish.lev.zaatar` (single)

- **القرار:** `blocked_external_evidence`
- **FDC ID:** null (لم يُختلق أي FDC).
- **البحث المحلي فقط:** {"za'atar":0,"zaatar":0,"zatar":0,"spice blend":0,"sumac":0,"thyme":2,"sesame seed":9}
- **الحاجز:** local_usda_dataset_gap: no local za'atar spice-blend row and no local sumac row; a single local FDC cannot represent the multi-ingredient blend without fabricating a mapping
- **المطلوب:** external ingredient evidence for the za'atar blend (thyme + sumac + sesame + salt) or a mapped recipe decomposition; do not invent an FDC ID
- **المرشحون المرفوضون:** FDC 170938 (dried thyme only: misses sumac and sesame; za'atar is a multi-ingredient blend, not pure thyme)؛ FDC 170150 (sesame seeds only: misses thyme and sumac)
- **حالة الطبق الحالية:** record_kind=catalog، trust_tier=—، review_status=pending، components=0

### `dish.gulf.laban-drink` (single)

- **القرار:** `promoted_full_single_source_verified`
- **FDC ID:** `172225` — **Dataset:** SR Legacy (2018-04) — **per 100g:** kcal=62، protein=3.21، fat=3.31، carbs=4.88 — **Branded:** false — **unit match:** true
- **البحث المحلي فقط:** {"buttermilk":10,"yogurt drink":0,"laban":0,"ayran":0,"kefir":3,"cultured":6}
- **التفكيك:** المكوّن `cmp.buttermilk` بنسبة 100% ودوره main وmapping=close_proxy وcandidate_fdc_ids=[172225].
- **حالة الطبق الحالية:** record_kind=full، trust_tier=single_source_verified، review_status=resolved، components=1

## المرحلة 4: تسوية السجل والبوابات والحزمة

### السجل (`v28-closeout-ledger.json`)
- queue_status: {"resolved":28,"deferred_blocked":132}
- closeout_disposition: {"promoted_full":28,"blocked_external_evidence":111,"linked_variant":17,"held_special":4}
- blocker_code: {"none":32,"no_public_source":95,"missing_second_source":33}
- matrix: {"resolved|promoted_full|none":28,"deferred_blocked|blocked_external_evidence|no_public_source":78,"deferred_blocked|linked_variant|no_public_source":17,"deferred_blocked|blocked_external_evidence|missing_second_source":33,"deferred_blocked|held_special|none":4}

### `unmapped_components.json`
- gap_components=0، alias_gap=0، dataset_gap=0، proxy_backed_dishes_count=2، external_reference_dishes_count=8
- cmp_frying_status: verified

### بوابة `v26-pre-bundle-gate.json`
- passed=true
- orphan_variant_of=[]
- fk_violations=0، missing_ne_zero_violations=0، branded_usda_rows=0، cmp_frying_unified=true
- dataset_gap=0، alias_gap=0، evidence_schema_gate.passed=true
- structural_balance: passed=34 / rejected=0 / rejected_items=[]
- verified_translations_preserved: baseline=2572 → current=2664 (missing=0)
- full_trust_tier_stability: stable=true، tier_mismatches=[]
- blocked_external_evidence_count=111

### التغطية المحدثة
- full / active_dishes: 34 / 166 = 20.48%
- full / standard_dishes: 34 / 162 = 20.99%
- dual_source_verified=19، single_source_verified=15
- blocked_external_evidence_count=111
- proxy_backed_dishes_count=2، external_reference_dishes_count=8، dataset_gap_count=0
- merged_aliases_count=0، special_hold_count=4

### الحزمة و`manifest.json`
- `pipeline_version`: v3.2-quick-wins-closeout
- `dict_id`: nufi-v22-zstd-dict — `dict_version`: 1 — `min_reader_dict_version`: 1
- `bundle_sha256`: `0a1f07e88d8005625ee357ebd01fe0610b5e10c7992f41e33ed1f582a01462c9`
- `bundle_bytes`: 5066981 — `sqlite_bytes`: 21905408 — `compression_ratio`: 0.2313
- `full_dishes_count`: 34 — `full_dishes_checksum`: `90d24b6b7e859b4812f9918bd107b1cb05aa4de99d24b81429c7b579068160c2`
- `standard_dishes_count`: 162 — `dual_source_verified_count`: 19 — `single_source_verified_count`: 15
- `blocked_external_evidence_count`: 111 — `proxy_backed_dishes_count`: 2 — `external_reference_dishes_count`: 8 — `dataset_gap_count`: 0

### `bundle-reverse-check.json`
- `passed`: true — `manifest_check.passed`: true
- `checksum_ok`: true — `dict_meta_ok`: true — `tables_readable`: true — `excluded_tables_absent`: true
- فحوص الجداول: locales=2، usda_foods=13225، components=109، dishes=166، dish_components=370، translations=2664 (كلها match=true).

## أوامر التحقق ونتائجها

| الأمر | النتيجة |
|---|---|
| `node scripts/dishPipeline/v32Snapshot.mjs` | PASSED |
| `node scripts/dishPipeline/v32Group1SourceVerification.mjs` | PASSED |
| `node scripts/dishPipeline/v25Decompose.mjs` | ترقية 3 أطباق: machboos (dual)، couscous (single)، laban-drink (single) |
| `node scripts/dishPipeline/v25Trust.mjs` | structural_balance 34/0، promotion_guard blocked=8 downgraded=0 |
| `node scripts/dishPipeline/v32VariantResolution.mjs` | 5 أطباق: linked_full_parent=1، parent_not_full_yet=4، orphan_variant_of=0 |
| `node scripts/dishPipeline/v32SingleFdcResolution.mjs` | PASSED |
| `node scripts/dishPipeline/v261Reconcile.mjs` | PASSED (resolved 28، blocked 111، linked 17، held 4) |
| `node scripts/dishPipeline/v26Finalize.mjs` | PASSED (gate passed=true) |
| `node scripts/dishPipeline/v32TransitionMatrix.mjs` | PASSED (8/8، max delta=0) |
| `node scripts/dishPipeline/verifyBundleReverse.mjs ...` | PASSED (manifest_check passed=true) |
| `node --test scripts/dishPipeline/__tests__/pipeline.nodetest.mjs` | 7/7 نجاح |
| `npx tsc --noEmit` | 0 أخطاء |
| `npm run lint -- --quiet` | 0 أخطاء |
| `node scripts/check-architecture-ratchet.mjs` | PASSED |

## الملفات المنشأة والمعدلة

**جديدة:**
- `scripts/dishPipeline/v32Snapshot.mjs`
- `scripts/dishPipeline/v32Group1SourceVerification.mjs`
- `scripts/dishPipeline/v32VariantResolution.mjs`
- `scripts/dishPipeline/v32SingleFdcResolution.mjs`
- `scripts/dishPipeline/v32TransitionMatrix.mjs`
- `dish-pipeline-data/v32-snapshot.json`
- `dish-pipeline-data/v32-snapshot.sha256`
- `dish-pipeline-data/nufi-v2.2.sqlite.pre-v32.bak`
- `dish-pipeline-data/v32-group1-source-verification.json`
- `dish-pipeline-data/v32-variant-resolution.json`
- `dish-pipeline-data/v32-single-fdc-resolution.json`
- `dish-pipeline-data/v32-transition-matrix.json`

**معدلة:**
- `scripts/dishPipeline/v25Decompose.mjs`
- `scripts/dishPipeline/v25Trust.mjs`
- `scripts/dishPipeline/v261Reconcile.mjs`
- `scripts/dishPipeline/v26Finalize.mjs`
- `dish-pipeline-data/nufi-v2.2.sqlite`
- `dish-pipeline-data/nufi-v2.2-bundle.zst`
- `dish-pipeline-data/nufi-v2.2-bundle.manifest.json`
- `dish-pipeline-data/bundle-reverse-check.json`
- `dish-pipeline-data/v28-closeout-ledger.json`
- `dish-pipeline-data/unmapped_components.json`
- `dish-pipeline-data/v25-semantic-gate.json`
- `dish-pipeline-data/v25-single-source-trust.json`
- `dish-pipeline-data/v26-finalize-summary.json`
- `dish-pipeline-data/v26-pre-bundle-gate.json`

## ملاحظات مهمة

- **couscous** رُقّي إلى `single_source_verified` لا `dual_source_verified`: صفحة unicorns هي وصفة couscous مسلوق بسيط (4 مكوّنات) ولا يمكن دمج نسبها مع طبق الكسكس بالخضار السبع؛ صفحة Taste of Maroc هي المصدر المعتمد (39 مكوّنًا).
- **zaatar** بقي `blocked_external_evidence` لأن local `usda_foods` لا يحتوي صف زعتر/سماق؛ لم يُختلق أي FDC.
- **laban-drink** استخدم `172225` (SR Legacy) كـ close_proxy، و`cmp.buttermilk` بنسبة 100% مع `proxy_or_external` مسجل في مصفوفة الانتقال.
- **لا تغييرات** في `distribution` أو ترجمات `verified` (2664 ≥ 2572) أو `Missing != Zero` أو `cmp.frying`؛ `branded_usda_rows=0`.
- لم يُنفّذ commit أو push في هذه المهمة.
