import {
  parseScheduleFromText,
  scrubUnresolvedPlaceholders,
} from "../index";

describe("AI recommendation input hardening", () => {
  it("scrubs unresolved placeholders and punctuation spacing", () => {
    expect(scrubUnresolvedPlaceholders("Hello {{name}} , world", "en")).toBe(
      "Hello, world",
    );
    expect(scrubUnresolvedPlaceholders("{{missing}}", "en")).toBe("Pending review");
    expect(scrubUnresolvedPlaceholders("{{missing}}", "ar")).toBe("قيد المراجعة");

    const malformed = `{{${"x".repeat(20000)}`;
    expect(scrubUnresolvedPlaceholders(malformed, "en")).toHaveLength(malformed.length);
  });

  it("parses normal schedules and survives adversarial long input", () => {
    const schedule = parseScheduleFromText(
      "I sleep at 11:30 pm and wake up at 7 am",
    );
    expect(schedule.bedHour).toBe(23.5);
    expect(schedule.wakeHour).toBe(7);

    const adversarial = parseScheduleFromText(`wake up ${"9".repeat(20000)}`);
    expect(adversarial.wakeHour).toBeNull();
    expect(adversarial.bedHour).toBeNull();
  });
});
