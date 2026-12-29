import { generateStructuredAIRecommendation } from "@/src/utils/aiRecommendations/recommendationEngine";
import { extractComparableProjection } from "./recommendationEngine.characterization.fixtures.node-test";
import { buildScenarios } from "./recommendationEngine.characterization.scenarios.node-test";

describe("recommendationEngine characterization (100% parity lock)", () => {
  for (const [name, factory, lang = "en"] of buildScenarios()) {
    it(`preserves exact output for scenario: ${name}`, () => {
      const rec = generateStructuredAIRecommendation(factory(), lang);
      expect(extractComparableProjection(rec)).toMatchSnapshot();
    });
  }
});
