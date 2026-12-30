import { describe, expect, it } from "vitest";
import {
  automatedOutreachBlockReason,
  isEligibleForAutomatedOutreach,
  isEligibleForCallList,
  isNoAutoContactFlag,
} from "./contact-outreach-eligibility";

describe("contact outreach eligibility", () => {
  it("excludes deceased from call lists", () => {
    expect(isEligibleForCallList({ is_dead: true })).toBe(false);
    expect(isEligibleForCallList({ is_dead: false })).toBe(true);
    expect(isEligibleForCallList({ is_dead: null })).toBe(true);
  });

  it("excludes no-auto-contact from automated outreach", () => {
    expect(isNoAutoContactFlag({ no_auto_contact: true })).toBe(true);
    expect(isEligibleForAutomatedOutreach({ no_auto_contact: true })).toBe(false);
    expect(isEligibleForAutomatedOutreach({ is_dead: true })).toBe(false);
    expect(isEligibleForAutomatedOutreach({ is_dead: false, no_auto_contact: false })).toBe(true);
  });

  it("returns a skip reason for blocked automated outreach", () => {
    expect(automatedOutreachBlockReason({ is_dead: true })).toMatch(/απεβιώσασα/);
    expect(automatedOutreachBlockReason({ no_auto_contact: true })).toMatch(/αυτόματη/);
    expect(automatedOutreachBlockReason({ is_dead: false, no_auto_contact: false })).toBeNull();
  });
});
