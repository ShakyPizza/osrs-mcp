import { describe, it, expect } from "vitest";
import { handleSkillXpInfo } from "../tools/utils.js";
import { handleCalcItemsToLevel } from "../tools/utils.js";

// Independent OSRS XP thresholds: https://oldschool.runescape.wiki/w/Experience#Level_table
const KNOWN_XP: Record<number, number> = {
  1:  0,
  2:  83,
  10: 1_154,
  50: 101_333,
  70: 737_627,
  99: 13_034_431,
};

describe("skill_xp_info", () => {
  it("returns level and xp_to_next for a given current_xp", async () => {
    const res = await handleSkillXpInfo({ current_xp: 737_627 });
    const data = JSON.parse(res.content[0].text);
    expect(data.current_level).toBe(70);
    expect(data.next_level).toBe(71);
    expect(data.xp_to_next_level).toBeGreaterThan(0);
  });

  it("returns total xp required for a given level", async () => {
    for (const [level, xp] of Object.entries(KNOWN_XP)) {
      const res = await handleSkillXpInfo({ level: Number(level) });
      const data = JSON.parse(res.content[0].text);
      expect(data.xp_required).toBe(xp);
    }
  });

  it("returns 0 xp_to_next_level at max XP", async () => {
    const res = await handleSkillXpInfo({ current_xp: 13_034_431 });
    const data = JSON.parse(res.content[0].text);
    expect(data.current_level).toBe(99);
    expect(data.next_level).toBeNull();
    expect(data.next_level_xp_required).toBeNull();
    expect(data.xp_to_next_level).toBe(0);
  });

  it("errors when neither level nor current_xp provided", async () => {
    const res = await handleSkillXpInfo({});
    expect(res.isError).toBe(true);
  });
});

describe("calc_items_to_level", () => {
  it("calculates magic logs to 99 FM from level 70", async () => {
    // 70→99 woodcutting at 87.5 XP/log
    const res = await handleCalcItemsToLevel({
      skill: "Firemaking",
      current_level: 70,
      target_level: 99,
      xp_per_item: 87.5,
    });
    const data = JSON.parse(res.content[0].text);
    expect(data.skill).toBe("Firemaking");
    expect(data.current_level).toBe(70);
    expect(data.current_xp).toBe(KNOWN_XP[70]);
    expect(data.target_xp).toBe(KNOWN_XP[99]);
    expect(data.xp_needed).toBe(KNOWN_XP[99]! - KNOWN_XP[70]!);
    expect(data.items_needed).toBe(Math.ceil((KNOWN_XP[99]! - KNOWN_XP[70]!) / 87.5));
  });

  it("accepts current_xp instead of current_level", async () => {
    const res = await handleCalcItemsToLevel({
      skill: "Woodcutting",
      current_xp: 0,
      target_level: 2,
      xp_per_item: 25,
    });
    const data = JSON.parse(res.content[0].text);
    // Level 2 requires 83 XP, starting from 0 → ceil(83/25) = 4 items
    expect(data.items_needed).toBe(4);
  });

  it("errors when target_level is not higher than current", async () => {
    const res = await handleCalcItemsToLevel({
      skill: "Mining",
      current_level: 70,
      target_level: 70,
      xp_per_item: 50,
    });
    expect(res.isError).toBe(true);
  });

  it("errors when neither current_level nor current_xp provided", async () => {
    const res = await handleCalcItemsToLevel({
      skill: "Mining",
      target_level: 99,
      xp_per_item: 50,
    });
    expect(res.isError).toBe(true);
  });
});


describe("XP threshold boundaries", () => {
  it.each([[1153, 9], [1154, 10], [737626, 69], [737627, 70], [13034430, 98], [13034431, 99], [200000000, 99]])(
    "%i XP is level %i", async (current_xp, level) => {
      const res = await handleSkillXpInfo({ current_xp });
      const data = JSON.parse(res.content[0].text);
      expect(data.current_level).toBe(level);
      expect(data.xp_to_next_level).toBeGreaterThanOrEqual(0);
    }
  );

  it("rejects planning to 99 when it is already reached", async () => {
    const res = await handleCalcItemsToLevel({ skill: "Mining", current_xp: 200_000_000, target_level: 99, xp_per_item: 50 });
    expect(res.isError).toBe(true);
  });
});
