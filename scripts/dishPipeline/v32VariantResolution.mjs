// v3.2 Phase 2: variant_of parent lineage check and clean linked_variant resolution.
import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "./db.mjs";

const OUT = path.resolve("dish-pipeline-data");
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));

const TARGETS = [
  { dish: "dish.gulf.machboos", requested_parent_ref: "dish.gulf.kabsa" },
  { dish: "dish.lev.manakish-cheese", requested_parent_ref: "dish.levant.manakish-zaatar" },
  { dish: "dish.lev.fattet-hummus", requested_parent_ref: "dish.egypt.fattah" },
  { dish: "dish.gulf.luqaimat", requested_parent_ref: "dish.egypt.luqmet-el-qadi" },
  { dish: "dish.tr.lahmacun-turkish", requested_parent_ref: "dish.levant.lahm-bi-ajein" },
];

const PREFIX_ALIASES = { levant: "lev", egypt: "eg" };
function normalizeRef(ref) {
  const m = /^(dish)\.([a-z]+)\.(.+)$/.exec(ref ?? "");
  if (!m) return ref;
  const mapped = PREFIX_ALIASES[m[2]] ?? m[2];
  return `dish.${mapped}.${m[3]}`;
}

const getDish = (key) =>
  db
    .prepare("SELECT dish_id, canonical_key, slug, dish_family_key, variant_of, dish_type, record_kind, trust_tier FROM dishes WHERE canonical_key=?")
    .get(key);
const mainComponents = (dishId) =>
  db
    .prepare("SELECT canonical_key FROM dish_components WHERE dish_id=? AND role='main' ORDER BY share_pct DESC")
    .all(dishId)
    .map((r) => r.canonical_key);

const allKeys = new Set(db.prepare("SELECT canonical_key FROM dishes").all().map((r) => r.canonical_key));
const orphanBefore = db
  .prepare("SELECT canonical_key, variant_of FROM dishes WHERE variant_of IS NOT NULL")
  .all()
  .filter((r) => !allKeys.has(r.variant_of));

const rows = [];
const updateReview = db.prepare(
  `UPDATE review_queue
      SET decision_type='confirm_variant_parent',
          review_reasons_json=?,
          question=?,
          updated_at=datetime('now')
    WHERE canonical_key=? AND status='pending'`,
);
db.exec("BEGIN");
try {
  for (const target of TARGETS) {
    const dish = getDish(target.dish);
    if (!dish) throw new Error(`missing dish ${target.dish}`);
    const storedParentKey = dish.variant_of ?? null;
    const parent = storedParentKey ? getDish(storedParentKey) : null;
    const requestedExists = allKeys.has(target.requested_parent_ref);
    const normalizedRequested = normalizeRef(target.requested_parent_ref);
    const normalizedExists = allKeys.has(normalizedRequested);
    const aliasMismatch =
      target.requested_parent_ref !== storedParentKey
        ? {
            requested_parent_ref: target.requested_parent_ref,
            stored_canonical_key: storedParentKey,
            requested_ref_exists_in_dishes: requestedExists,
            normalized_alias_candidate: normalizedRequested,
            normalized_exists_in_dishes: normalizedExists,
            prefix_alias_rule: "dish.levant.* -> dish.lev.* ; dish.egypt.* -> dish.eg.*",
            resolved_to_canonical: normalizedExists ? normalizedRequested : storedParentKey,
            note: requestedExists ? "requested ref exists" : "requested prefix alias is not a dishes.canonical_key; stored canonical key is used",
          }
        : null;

    const familyCompatible = Boolean(parent && dish.dish_family_key === parent.dish_family_key);
    const parentIsFull = parent?.record_kind === "full";
    const childMain = mainComponents(dish.dish_id);
    const parentMain = parentIsFull ? mainComponents(parent.dish_id) : [];
    const sharedCore = childMain.filter((k) => parentMain.includes(k));
    const coreCompatible = parentIsFull ? sharedCore.length > 0 : null;

    let resolution;
    if (!parent) resolution = "parent_missing";
    else if (!parentIsFull) resolution = "parent_not_full_yet";
    else if (familyCompatible && coreCompatible) resolution = "linked_full_parent";
    else resolution = "parent_full_incompatible";

    if (resolution === "parent_not_full_yet") {
      const question = `Variant parent ${parent.canonical_key} exists in dishes but is still ${parent.record_kind} (not decomposed/full); lineage kept without orphan link. Revisit variant link and regional ratios when the parent is promoted to full.`;
      updateReview.run(
        JSON.stringify(["awaiting_user_input", "variant_link_needs_regional_ratio_check"]),
        question,
        target.dish,
      );
    }

    rows.push({
      canonical_key: target.dish,
      stored_variant_of: storedParentKey,
      requested_parent_ref: target.requested_parent_ref,
      alias_mismatch: aliasMismatch,
      parent: parent
        ? {
            canonical_key: parent.canonical_key,
            exists: true,
            dish_family_key: parent.dish_family_key,
            dish_type: parent.dish_type,
            record_kind: parent.record_kind,
            trust_tier: parent.trust_tier ?? null,
          }
        : { canonical_key: storedParentKey, exists: false },
      checks: {
        parent_exists: Boolean(parent),
        parent_is_full: parentIsFull,
        family_compatible: familyCompatible,
        core_ingredients_compatible: coreCompatible,
        child_main_components: childMain,
        parent_main_components: parentMain,
        shared_core_components: sharedCore,
      },
      resolution,
      queue_action:
        resolution === "parent_not_full_yet"
          ? {
              action: "kept_pending_linked_variant",
              decision_type: "confirm_variant_parent",
              review_reasons: ["awaiting_user_input", "variant_link_needs_regional_ratio_check"],
              orphan_link_created: false,
            }
          : resolution === "linked_full_parent"
            ? { action: "linked_parent_full", decision_type: null, orphan_link_created: false }
            : { action: "no_change", decision_type: null, orphan_link_created: false },
    });
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}

const orphanAfter = db
  .prepare("SELECT canonical_key, variant_of FROM dishes WHERE variant_of IS NOT NULL")
  .all()
  .filter((r) => !allKeys.has(r.variant_of));
db.close();

const report = {
  generated_at: new Date().toISOString(),
  pipeline_version: "v3.2-quick-wins-closeout",
  rule: "Link or promote only when the parent canonical_key exists, is full, same dish_family_key, and shares core main ingredients; never create orphan variant_of links.",
  target_count: TARGETS.length,
  orphan_variant_of_before: orphanBefore,
  orphan_variant_of_after: orphanAfter,
  orphan_variant_of_count: orphanAfter.length,
  summary: rows.reduce((acc, r) => {
    acc[r.resolution] = (acc[r.resolution] ?? 0) + 1;
    return acc;
  }, {}),
  alias_mismatches: rows.filter((r) => r.alias_mismatch).map((r) => ({ canonical_key: r.canonical_key, ...r.alias_mismatch })),
  rows,
};
fs.writeFileSync(path.join(OUT, "v32-variant-resolution.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      target_count: report.target_count,
      summary: report.summary,
      orphan_variant_of_count: report.orphan_variant_of_count,
      alias_mismatches: report.alias_mismatches,
      rows: rows.map((r) => ({
        key: r.canonical_key,
        parent: r.parent.canonical_key,
        parent_kind: r.parent.record_kind,
        resolution: r.resolution,
        mismatch: Boolean(r.alias_mismatch),
      })),
    },
    null,
    2,
  ),
);
if (report.orphan_variant_of_count !== 0) process.exit(1);
