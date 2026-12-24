import type { MicronutrientTarget } from "@/src/types/nutritionSystem";
import {
  buildTargetShiftReasonWithContext,
  type TargetShiftReasonFlags,
} from "../../shiftReason";
import {
  PRIMARY_TARGET_DESCRIPTORS,
  SECONDARY_REFERENCE_DESCRIPTORS,
  STABLE_NOTICE,
  type BaseTargetSpec,
} from "../data/targetDescriptors";
import type {
  BComplexComputation,
  ElectrolytesComputation,
  IronAndZincComputation,
  ResolvedLoadContext,
} from "../schemas/contracts";

export const buildTarget = (
  spec: BaseTargetSpec,
  reasonCtx: TargetShiftReasonFlags,
): MicronutrientTarget => ({
  ...spec,
  ...buildTargetShiftReasonWithContext({
    ...reasonCtx,
    nutrientId: spec.id,
    baseDri: spec.baseDri,
    adjustedTarget: spec.adjustedTarget,
    unit: spec.unit,
  }),
});

export const buildPrimaryTargets = (
  ctx: ResolvedLoadContext,
  electrolytes: ElectrolytesComputation,
  trace: IronAndZincComputation,
  bComplex: BComplexComputation,
): MicronutrientTarget[] => {
  const nonExertionalCtx: TargetShiftReasonFlags = {
    ...ctx.reasonCtx,
    isNonExertional: true,
  };
  const bundle = { ctx, electrolytes, trace, bComplex };

  return PRIMARY_TARGET_DESCRIPTORS.map((descriptor) =>
    buildTarget(
      descriptor.build(bundle),
      descriptor.nonExertional ? nonExertionalCtx : ctx.reasonCtx,
    ),
  );
};

export const buildSecondaryTargets = (
  ctx: ResolvedLoadContext,
): MicronutrientTarget[] => {
  const reasonCtx: TargetShiftReasonFlags = {
    ...ctx.reasonCtx,
    isNonExertional: true,
  };

  return SECONDARY_REFERENCE_DESCRIPTORS.map((desc) => {
    const resolved = desc.resolve(ctx);
    return buildTarget(
      {
        id: desc.id,
        kind: desc.kind,
        category: "secondary_reference",
        nameKey: desc.nameKey,
        unit: desc.unit,
        driType: desc.driType,
        baseDri: resolved.baseDri,
        adjustedTarget: resolved.baseDri,
        ul: resolved.ul,
        ear: resolved.ear,
        ulScope: desc.ulScope,
        cadence: desc.cadence,
        nonExertionalNoticeKey: resolved.nonExertionalNoticeKey ?? STABLE_NOTICE,
        ...(desc.bioavailabilityNoteKey
          ? { bioavailabilityNoteKey: desc.bioavailabilityNoteKey }
          : {}),
      },
      reasonCtx,
    );
  });
};
