import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import type {
  GenericSupplementCatalogItem,
  SupplementUnit,
} from "@/src/data/genericSupplements";
import type {
  SupplementCatalogSelection,
  SupplementDoseState,
} from "./supplementEntryModel";
import {
  resolveSupplementUnitOptions,
  useSupplementEntryHandlers,
} from "./useSupplementEntryHandlers";

const createSelection = () => {
  const setSelectedNutrientId = jest.fn();
  const setSelectedFormId = jest.fn();
  return {
    selection: {
      setSelectedNutrientId,
      setSelectedFormId,
    } as unknown as SupplementCatalogSelection,
    setSelectedNutrientId,
    setSelectedFormId,
  };
};

const createDose = () => {
  const setDoseText = jest.fn();
  const setSelectedUnit = jest.fn();
  const setIsCompoundWeight = jest.fn();
  const setExplicitElementalText = jest.fn();
  const setFolateTakenWithFood = jest.fn();
  const setVitaminEVariant = jest.fn();
  const setVitaminAVariant = jest.fn();
  return {
    dose: {
      setDoseText,
      setSelectedUnit,
      setIsCompoundWeight,
      setExplicitElementalText,
      setFolateTakenWithFood,
      setVitaminEVariant,
      setVitaminAVariant,
    } as unknown as SupplementDoseState,
    setDoseText,
    setSelectedUnit,
    setIsCompoundWeight,
    setExplicitElementalText,
    setFolateTakenWithFood,
    setVitaminEVariant,
    setVitaminAVariant,
  };
};

const makeCatalogItem = (
  dosePresets: GenericSupplementCatalogItem["dosePresets"],
): GenericSupplementCatalogItem =>
  ({
    nutrientId: "vitamin_d",
    defaultFormId: "cholecalciferol_d3",
    defaultUnit: "IU",
    dosePresets,
  }) as unknown as GenericSupplementCatalogItem;

const renderHandlers = (
  selection: SupplementCatalogSelection,
  dose: SupplementDoseState,
  setValidationError: jest.Mock,
) => {
  let handlers!: ReturnType<typeof useSupplementEntryHandlers>;
  const Harness = () => {
    handlers = useSupplementEntryHandlers({ selection, dose, setValidationError });
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(Harness));
  });
  return {
    get current() {
      return handlers;
    },
    unmount: () => act(() => renderer.unmount()),
  };
};

describe("useSupplementEntryHandlers", () => {
  it("applies catalog defaults using the preferred dose preset", () => {
    const selection = createSelection();
    const dose = createDose();
    const setValidationError = jest.fn();
    const harness = renderHandlers(
      selection.selection,
      dose.dose,
      setValidationError,
    );
    try {
      harness.current.handleSelectCatalogItem(
        makeCatalogItem([
          { amount: 400, unit: "IU" },
          { amount: 800, unit: "mcg" },
          { amount: 1000, unit: "IU" },
        ]),
      );

      expect(selection.setSelectedNutrientId).toHaveBeenCalledWith("vitamin_d");
      expect(selection.setSelectedFormId).toHaveBeenCalledWith(
        "cholecalciferol_d3",
      );
      expect(dose.setSelectedUnit).toHaveBeenNthCalledWith(1, "IU");
      expect(dose.setSelectedUnit).toHaveBeenNthCalledWith(2, "mcg");
      expect(dose.setDoseText).toHaveBeenCalledWith("800");
      expect(dose.setIsCompoundWeight).toHaveBeenCalledWith(false);
      expect(dose.setExplicitElementalText).toHaveBeenCalledWith("");
      expect(dose.setVitaminAVariant).toHaveBeenCalledWith("retinol");
      expect(dose.setVitaminEVariant).toHaveBeenCalledWith("natural");
      expect(dose.setFolateTakenWithFood).toHaveBeenCalledWith(true);
      expect(setValidationError).toHaveBeenCalledWith(null);
    } finally {
      harness.unmount();
    }
  });

  it("falls back to the first preset and then to the default dose text", () => {
    const selection = createSelection();
    const dose = createDose();
    const setValidationError = jest.fn();
    const harness = renderHandlers(
      selection.selection,
      dose.dose,
      setValidationError,
    );
    try {
      harness.current.handleSelectCatalogItem(
        makeCatalogItem([{ amount: 250, unit: "mg" }]),
      );
      expect(dose.setSelectedUnit).toHaveBeenLastCalledWith("mg");
      expect(dose.setDoseText).toHaveBeenLastCalledWith("250");

      harness.current.handleSelectCatalogItem(makeCatalogItem([]));
      expect(dose.setSelectedUnit).toHaveBeenLastCalledWith("IU");
      expect(dose.setDoseText).toHaveBeenLastCalledWith("100");
    } finally {
      harness.unmount();
    }
  });

  it("maps selected forms to vitamin variants and clears validation", () => {
    const selection = createSelection();
    const dose = createDose();
    const setValidationError = jest.fn();
    const harness = renderHandlers(
      selection.selection,
      dose.dose,
      setValidationError,
    );
    try {
      harness.current.handleSelectForm("beta_carotene");
      expect(selection.setSelectedFormId).toHaveBeenLastCalledWith(
        "beta_carotene",
      );
      expect(dose.setVitaminAVariant).toHaveBeenLastCalledWith("beta_carotene");
      expect(dose.setVitaminEVariant).not.toHaveBeenCalled();

      dose.setVitaminAVariant.mockClear();
      harness.current.handleSelectForm("preformed_retinol");
      expect(dose.setVitaminAVariant).toHaveBeenLastCalledWith("retinol");

      dose.setVitaminAVariant.mockClear();
      dose.setVitaminEVariant.mockClear();
      harness.current.handleSelectForm("dl_alpha_tocopherol_synthetic");
      expect(dose.setVitaminEVariant).toHaveBeenLastCalledWith("synthetic");
      expect(dose.setVitaminAVariant).not.toHaveBeenCalled();

      dose.setVitaminEVariant.mockClear();
      harness.current.handleSelectForm("d_alpha_tocopherol_natural");
      expect(dose.setVitaminEVariant).toHaveBeenLastCalledWith("natural");

      dose.setVitaminEVariant.mockClear();
      dose.setVitaminAVariant.mockClear();
      harness.current.handleSelectForm("custom_form");
      expect(selection.setSelectedFormId).toHaveBeenLastCalledWith("custom_form");
      expect(dose.setVitaminEVariant).not.toHaveBeenCalled();
      expect(dose.setVitaminAVariant).not.toHaveBeenCalled();
      expect(setValidationError).toHaveBeenCalledTimes(5);
      expect(setValidationError).toHaveBeenLastCalledWith(null);
    } finally {
      harness.unmount();
    }
  });

  it("resolves custom unit options by appending missing mg and mcg", () => {
    const supported: SupplementUnit[] = ["IU", "mcg"];
    expect(
      resolveSupplementUnitOptions({
        entryMode: "catalog",
        supportedUnits: supported,
      }),
    ).toBe(supported);
    expect(
      resolveSupplementUnitOptions({
        entryMode: "custom",
        supportedUnits: supported,
      }),
    ).toEqual(["IU", "mcg", "mg"]);
    expect(
      resolveSupplementUnitOptions({
        entryMode: "custom",
        supportedUnits: ["mg", "IU", "mcg"],
      }),
    ).toEqual(["mg", "IU", "mcg"]);
  });
});
