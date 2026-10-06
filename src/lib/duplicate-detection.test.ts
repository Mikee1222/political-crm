import { describe, expect, it } from "vitest";
import {
  findDuplicatePairs,
  pairScoreAndReasons,
  type ContactForDedup,
} from "@/lib/duplicate-detection";
import { isValidGreekPhoneNational, analyzeGreekPhone } from "@/lib/phone-validation";

function c(
  partial: Partial<ContactForDedup> & Pick<ContactForDedup, "id" | "first_name" | "last_name">,
): ContactForDedup {
  return {
    phone: null,
    area: null,
    municipality: null,
    ...partial,
  };
}

describe("duplicate-detection", () => {
  it("scores exact name + phone as 100", () => {
    const a = c({ id: "1", first_name: "Γιώργος", last_name: "Παπαδόπουλος", phone: "6912345678" });
    const b = c({ id: "2", first_name: "Γιωργος", last_name: "Παπαδοπουλος", phone: "+30 691 234 5678" });
    const { score, reasons } = pairScoreAndReasons(a, b);
    expect(score).toBe(100);
    expect(reasons.length).toBeGreaterThan(0);
  });

  it("finds pairs via last-name bucketing without O(n²) miss", () => {
    const contacts = [
      c({ id: "a", first_name: "Νίκος", last_name: "Κωνσταντίνου", phone: "6911111111" }),
      c({ id: "b", first_name: "Νικος", last_name: "Κωνσταντινου", phone: null }),
      c({ id: "c", first_name: "Μαρία", last_name: "Άλλος", phone: "6922222222" }),
    ];
    const pairs = findDuplicatePairs(contacts, { minScore: 50 });
    expect(pairs.some((p) => p.contactA.id === "a" && p.contactB.id === "b")).toBe(true);
  });

  it("detects shared phone2 as same phone", () => {
    const a = c({ id: "1", first_name: "Α", last_name: "Β", phone: null, phone2: "6933333333" });
    const b = c({ id: "2", first_name: "Γ", last_name: "Δ", phone: "6933333333" });
    const { score, reasons } = pairScoreAndReasons(a, b);
    expect(score).toBeGreaterThanOrEqual(30);
    expect(reasons.some((r) => r.includes("τηλέφωνο"))).toBe(true);
  });
});

describe("phone-validation", () => {
  it("accepts 10-digit numbers starting with 6 or 2", () => {
    expect(isValidGreekPhoneNational("6912345678")).toBe(true);
    expect(isValidGreekPhoneNational("6012345678")).toBe(true);
    expect(isValidGreekPhoneNational("2101234567")).toBe(true);
    expect(isValidGreekPhoneNational("5101234567")).toBe(false);
    expect(analyzeGreekPhone("6912345678").valid).toBe(true);
    expect(analyzeGreekPhone("").problem).toBe("empty");
  });
});
