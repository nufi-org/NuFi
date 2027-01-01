# نتيجة تنفيذ v3.1.1-gap-closure على قاعدة أطباق NuFi

**التاريخ:** 2027-01-01  
**القاعدة:** `dish-pipeline-data/nufi-v2.2.sqlite`  
**النسخة الاحتياطية للتراجع:** `dish-pipeline-data/nufi-v2.2.sqlite.pre-v311.bak`  
**بصمة النسخة الاحتياطية (SHA-256):** `0a990f0e5c334e8a9ae3d6bd7c2cced18b60a70f74b50ffd25d2523a3e0f32a0`  
**ملف البصمة:** `dish-pipeline-data/v311-snapshot.sha256`  
**بصمة ملف الأدلة:** `44b3d7e256ae9b8b3bbfec1f8a6afb747629a37e6bd3211fbcf568df80fbc752`  
**ملف البصمة:** `dish-pipeline-data/v311-evidence-intake.sha256`

---

## 1) إثبات FDC المحلي وبوابة المخطط (`v31-fdc-resolution.json`)

### بوابة Schema & Missing != Zero
- **النتيجة:** PASSED (0 ملاحظات).
- 6 مدخلات منفصلة في `dish-pipeline-data/external-ingredient-evidence.json` مع `release_date = 2027-01-01`.
- لا توجد أصفار غير مبررة في حقول غير مقيسة. الاستثناء الوحيد هو `rose_orange_blossom_water` (water_distillate) للمغذيات الكبرى (0 kcal/protein/fat/carbs)؛ جميع الفيتامينات/المعادن تبقى `NULL`.
- `sumac`: kcal و fat = `NULL`. `pomegranate_molasses`: fiber = `NULL`. `mahlab`: fiber/المعادن = `NULL` مع علم مراجعة عند تجاوز وزن الوصفة 1%.
- `freekeh` يعلن `cooking_state` لكل مكوّن: `dry_grain` لوصفة `dish.lev.freekeh-soup` (1.5 كوب = 240غ).
- تم تسجيل جميع المدخلات الستة في `ingestion_audit` (mode = `evidence_intake`).

### إثبات FDC المحلي
| المدخل | FDC ID | Dataset / الطبقة المعتمدة | موجود محليًا | تطابق الوحدة (لكل 100غ) | Branded | `local_fdc_missing` |
|---|---|---|---|---|---|---|
| freekeh (cooked_grain) | 170287 | SR Legacy [2018-04] | نعم — Bulgur, cooked | نعم (83 kcal) | لا | `false` |
| freekeh (dry_grain) | 170688 | SR Legacy [2018-04] | نعم — Bulgur, dry | نعم (342 kcal في الصف المحلي، وليس 123 kcal المذكورة في النص) | لا | `false` |
| aleppo_pepper | 170932 | SR Legacy [2018-04] | نعم — Spices, pepper, red or cayenne | نعم (318 kcal / 12.01غ بروتين / 17.27غ دهون / 56.63غ كربوهيدرات / 27.2غ ألياف) | لا | `false` |
| sumac | — | External Reference | لا | — | لا | `true` (external_reference) |
| pomegranate_molasses | — | External Reference | لا | — | لا | `true` (external_reference) |
| mahlab | — | External Reference | لا | — | لا | `true` (external_reference) |
| rose_orange_blossom_water | — | External Reference (water_distillate) | لا | — | لا | `true` (water_distillate) |

- **إجمالي FDC المُشار إليها:** 170287، 170688، 170932 — جميعها موجودة، معتمدة (SR Legacy 2018-04)، وتطابق الوحدة، و0 صفوف Branded.
- المدخلات ذات `local_fdc_missing = true` (4 مدخلات خارجية) مفعّل لها منع الترقية التلقائية إلى `dual_source_verified` استنادًا إلى المرجع الخارجي وحده.
- ملاحظة شفافية: الصف المحلي `170688` يعرض `342 kcal/100g`، وليس `123 kcal` الواردة في نص الطلب؛ تم حفظ القيم المحلية الفعلية دون اختلاق. كما أن `170287` يعرض `83 kcal/100g` كما هو.
- **نتيجة `v31-fdc-resolution.json`:** `passed = true`.

---

## 2) مصفوفة الانتقال للأطباق التسعة (`v311-transition-matrix.json`)

جميع الأطباق التسعة انتقلت من `catalog` مع مانع `mapping-gap / missing_ingredient_ref` إلى `full` بمجموع نسب `100.00%` و`trust_tier = single_source_verified` (منع الترقية التلقائية إلى dual بسبب المراجع الخارجية/البروكسي).

| الطبق | before_state | after_state | blocker_transition | max_component_delta_pct | proxy_or_external_flag |
|---|---|---|---|---|---|
| `dish.lev.fattoush` | catalog، 0 مكوّن، pending (`mapping-gap`) | full، 17 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | external_reference (sumac + pomegranate molasses) |
| `dish.lev.muhammara` | catalog، 0 مكوّن، pending (`mapping-gap`) | full، 10 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | mixed (Aleppo pepper close_proxy + pomegranate molasses external) |
| `dish.lev.fatayer` | catalog، 0 مكوّن، pending (`mapping-gap`) | full، 11 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | external_reference (sumac + pomegranate molasses) |
| `dish.lev.maamoul` | catalog، 0 مكوّن، pending (`mapping-gap`) | full، 8 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | external_reference (rose/orange water + mahlab 0.44% < 1%) |
| `dish.lev.baklava` | catalog، 0 مكوّن، pending (`mapping-gap`) | full، 11 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | external_reference (rose/orange water) |
| `dish.lev.freekeh-soup` | catalog، 0 مكوّن، pending (`mapping-gap`) | full، 14 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | local_close_proxy (freekeh dry_grain → FDC 170688) |
| `dish.lev.musakhan` | catalog، 0 مكوّن، pending (`mapping-gap`) | full، 16 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | external_reference (sumac) |
| `dish.lev.sumac` | catalog (single)، 0 مكوّن، pending (`mapping-gap`) | full، 1 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | external_reference (sumac) |
| `dish.lev.atayef` | catalog، 0 مكوّن، pending (`mapping-gap`) | full، 15 مكوّن، sum=100، single_source_verified، resolved | `blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy` | 0.0000 | external_reference (rose/orange water + mahlab 0.06% < 1%) |

- **drift guard:** `max_component_delta_pct = 0.0000` عبر جميع الأطباق، ولا توجد انحرافات في مجموع النسب (`share_pct = 100.0% ± 0.05`).
- **حارس الترقية (v25Trust):** تم رصد 7 أطباق لديها أكثر من مكوّن رئيسي واحد بثقة `close_proxy`؛ لم يُرقَّ أي طبق جديد إلى `dual_source_verified`، وتم الحفاظ على طبقات الأطباق الأساسية السابقة (3 أطباق قديمة بقيت `dual_source_verified` دون تغيير).
- `rf_source = eurofir` منفصل عن `yield_factor` للوصفة، و`liquid_phase_grams = NULL` لجميع الأطباق الجديدة (غير مقيس).

---

## 3) التغطية والشفافية المحدثة

| المؤشر | القيمة |
|---|---|
| `full / active_dishes` | **31 / 166 = 18.67%** |
| `full / standard_dishes` | **31 / 162 = 19.14%** |
| `dual_source_verified_count` | 18 |
| `single_source_verified_count` | 13 |
| `proxy_backed_dishes_count` | **2** (`dish.lev.freekeh-soup`, `dish.lev.muhammara`) |
| `external_reference_dishes_count` | **8** (`atayef`, `baklava`, `fatayer`, `fattoush`, `maamoul`, `muhammara`, `musakhan`, `sumac`) |
| `dataset_gap_count` | **0** (تم حل 5 فجوات سابقة) |
| `blocked_external_evidence_count` | **118** (انخفاض من 127) |
| `special_hold_count` | 4 |
| `merged_aliases_count` | 0 |
| `verified translations` | 2,638 (تم الحفاظ على 2,572+؛ `missing_from_current = 0`) |
| `dish_components` | 333 |
| `components` | 98 |
| `ingestion_audit` | 520 (منها 6 سجلات evidence_intake) |

### توزيع مصفوفة الإغلاق (`v28-closeout-ledger.json`)
- `resolved | promoted_full | none`: **25**
- `deferred_blocked | blocked_external_evidence | no_public_source`: **78**
- `deferred_blocked | blocked_external_evidence | missing_second_source`: **40**
- `deferred_blocked | linked_variant | no_public_source`: **13**
- `deferred_blocked | held_special | none`: **4**

---

## 4) الحزمة والبوابات والتحقق

### بوابة ما قبل الحزمة (`v26-pre-bundle-gate.json`)
- `passed = true`
- `orphan_variant_of = []`، `orphan_parent_dish_id = []`، `broken_dish_components = 0`، `fk_violations = 0`
- `missing_ne_zero_violations = 0`، `branded_usda_rows = 0`
- `structural_balance`: 31 ناجح / 0 مرفوض؛ جميع الأطباق ضمن `100.0% ± 0.05`
- `cmp_frying_unified = true` (FNDDS 2710180، `is_frying_oil_absorbed = true`، بلا `gap_flag`)
- `liquid_phase_non_null_full_dishes = 0`
- `alias_gap = 0`، `dataset_gap = 0`، `evidence_schema_gate.passed = true`

### تطابق `manifest.json` ونتيجة الفحص العكسي
- `dict_id = nufi-v22-zstd-dict`، `dict_version = 1`، `min_reader_dict_version = 1`
- `schema_version = 3.0`، `pipeline_version = v3.1.1-gap-closure`
- `full_dishes_count = 31`، `full_dishes_checksum = fcb5d29e03d2b6342e88e39dcdee78a24d67fae1ae80dee88cb739cb2999158`
- `standard_dishes_count = 162`، `blocked_external_evidence_count = 118`، `proxy_backed_dishes_count = 2`، `external_reference_dishes_count = 8`، `dataset_gap_count = 0`، `special_hold_count = 4`
- `bundle_sha256 = 9487b471ccb6abdd26f7a406ed0554feb421ba490927b37f8eb2354dc1cc1ac8`
- `sqlite_bytes = 21,819,392` / `bundle_bytes = 5,064,268` / `compression_ratio = 0.2321`
- `bundle-reverse-check.json`: **`passed = true`** و **`manifest_check.passed = true`** (جميع الفحوص التسعة عشر ناجحة)
- الحزمة تستبعد `ingestion_audit` و`review_queue` (`excluded_tables_absent = true`).

### أوامر التحقق المنفذة
| الأمر | النتيجة |
|---|---|
| `node scripts/dishPipeline/v311Snapshot.mjs` | PASSED |
| `node scripts/dishPipeline/v311EvidenceIntake.mjs` | PASSED |
| `node scripts/dishPipeline/v25Decompose.mjs` | PASSED (9 ترقيات) |
| `node scripts/dishPipeline/v25Trust.mjs` | PASSED |
| `node scripts/dishPipeline/v311TransitionMatrix.mjs` | PASSED (9/9) |
| `node scripts/dishPipeline/v261Reconcile.mjs` | PASSED |
| `node scripts/dishPipeline/v26Finalize.mjs` | PASSED |
| `node scripts/dishPipeline/verifyBundleReverse.mjs ...` | PASSED |
| `node --test scripts/dishPipeline/__tests__/pipeline.nodetest.mjs` | 7/7 PASS |
| `npx tsc --noEmit` | PASS (0 أخطاء) |
| `npm run lint -- --quiet` | PASS (0 أخطاء) |
| `npm run build` | PASS (تصدير الويب إلى dist) |
| `node scripts/check-bundle-smoke.mjs` | PASSED |
| `node scripts/check-architecture-ratchet.mjs` | PASSED |
| فحص الشاشة الرئيسية على الويب (Chrome headless + CDP) | نجح التحميل: شاشة Onboarding ثم شاشة Home (TDEE/BMR، الماكروز، الماء، التبويبات) دون أخطاء console أو exceptions |

### ملاحظات وحدود
- لم تُنشأ أي روابط أو FDC IDs أو صفوف Branded وهمية؛ القيم الخارجية الأربعة بقيت بلا FDC مع `local_fdc_missing = true`.
- الأطباق التسعة الجديدة مصنفة `single_source_verified` التزامًا بقاعدة منع الترقية التلقائية إلى `dual_source_verified` عند الاعتماد على مرجع خارجي أو بروكسي محلي.
- لم تُخفَ أي آثار جانبية؛ بقية القيود (118 مرجعًا خارجيًا، 4 حالات special hold، 13 linked variant) موثقة كما هي في `v28-closeout-ledger.json`.
