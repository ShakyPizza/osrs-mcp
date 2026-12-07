import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { z } from "zod";

const sectionNames = ["location", "vitals", "skills", "inventory", "equipment", "quests", "slayer", "bank"] as const;
const defaultSections = sectionNames.filter(section => section !== "bank");

export const characterContextSchema = z.object({
  sections: z.array(z.enum(sectionNames)).min(1).max(sectionNames.length).optional()
    .describe("Sections to include. Defaults to all except bank. Use [\"location\"] for just the last recorded position."),
});

const item = z.object({
  itemId: z.int(),
  name: z.string().nullable(),
  quantity: z.int(),
});
const timestamp = z.iso.datetime({ offset: true });
const snapshotSchema = z.object({
  schemaVersion: z.literal(2),
  lastUpdated: timestamp,
  sectionUpdated: z.record(z.string(), timestamp).optional(),
  player: z.object({
    username: z.string(),
    world: z.int(),
    combatLevel: z.int(),
    accountType: z.string().nullish(),
    members: z.boolean().nullish(),
  }),
});

const sectionSchemas = {
  location: z.object({
    x: z.int().nonnegative(),
    y: z.int().nonnegative(),
    plane: z.int().min(0).max(3),
    regionId: z.int().nonnegative(),
    instanced: z.boolean().optional(),
  }),
  vitals: z.object({
    currentHitpoints: z.int(),
    maxHitpoints: z.int(),
    currentPrayer: z.int(),
    maxPrayer: z.int(),
    runEnergyPercent: z.int(),
  }),
  skills: z.record(z.string(), z.object({ level: z.int(), boostedLevel: z.int(), xp: z.int() })),
  inventory: z.array(item.extend({ slot: z.int().min(0).max(27) })).max(28),
  equipment: z.record(z.string(), item),
  quests: z.array(z.object({
    name: z.string(),
    displayName: z.string(),
    state: z.enum(["NOT_STARTED", "IN_PROGRESS", "FINISHED"]),
  })),
  slayer: z.object({
    creatureName: z.string().nullish(),
    bossName: z.string().nullish(),
    masterName: z.string().nullish(),
    amount: z.int(),
    points: z.int(),
    streak: z.int(),
  }),
  bank: z.object({ totalItems: z.int(), items: z.array(item) }),
} satisfies Record<typeof sectionNames[number], z.ZodType>;

async function readSnapshot() {
  const path = process.env.OSRS_CHARACTER_SNAPSHOT_PATH;
  if (!path || !isAbsolute(path)) {
    throw new Error("Set OSRS_CHARACTER_SNAPSHOT_PATH to the absolute path of your RuneLite Character Snapshot JSON file.");
  }

  let json: string;
  try {
    json = await readFile(path, "utf8");
  } catch {
    throw new Error("Could not read the configured Character Snapshot file. Check the path and confirm the plugin has exported your character.");
  }
  try {
    return z.record(z.string(), z.unknown()).parse(JSON.parse(json));
  } catch {
    throw new Error("The configured Character Snapshot file is not a valid JSON object.");
  }
}

export async function handleCharacterContext(args: z.infer<typeof characterContextSchema>) {
  try {
    const raw = await readSnapshot();
    const snapshot = snapshotSchema.safeParse(raw);
    if (!snapshot.success) {
      throw new Error("Expected a Character Snapshot schema version 2 file with valid player and timestamp fields.");
    }

    const { player, lastUpdated, sectionUpdated } = snapshot.data;
    const sections = {};
    const unavailable: Record<string, string> = {};
    for (const section of new Set(args.sections ?? defaultSections)) {
      if (raw[section] === undefined) {
        unavailable[section] = "Section was not exported.";
        continue;
      }
      const parsed = sectionSchemas[section].safeParse(raw[section]);
      if (!parsed.success) {
        unavailable[section] = "Section does not match the expected schema.";
        continue;
      }
      // These containers can be carried over from another session. A new file
      // timestamp cannot establish when the plugin actually saw their contents.
      const capturedAt = ["bank", "inventory", "equipment"].includes(section)
        ? sectionUpdated?.[section] ?? null
        : lastUpdated;
      Object.assign(sections, { [section]: { captured_at: capturedAt, data: parsed.data } });
    }
    return {
      content: [{ type: "text" as const, text: JSON.stringify({
        source: "runelite_character_snapshot",
        snapshot_at: lastUpdated,
        snapshot_age_seconds: Math.floor((Date.now() - Date.parse(lastUpdated)) / 1000),
        login_status: "unknown",
        player,
        sections,
        unavailable,
      }) }],
    };
  } catch (err) {
    return { isError: true, content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }] };
  }
}
