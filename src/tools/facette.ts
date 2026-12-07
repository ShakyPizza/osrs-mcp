import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { z } from "zod";

// Facette normally publishes a heartbeat every two seconds.
const maxSnapshotAgeMs = 5_000;
const liveSections = ["vitals", "skills", "inventory", "equipment", "combat"] as const;

export const liveCharacterContextSchema = z.object({
  sections: z.array(z.enum(liveSections)).min(1).max(liveSections.length).optional()
    .describe("Sections to include. Defaults to vitals, skills, inventory, equipment, and combat."),
});

const itemSlot = z.object({
  itemId: z.int().nullable(),
  name: z.string().nullable(),
  quantity: z.int().nullable(),
});
const liveSchemas = {
  vitals: z.object({
    hitpointsCurrent: z.int().nullable(),
    hitpointsBase: z.int().nullable(),
    prayerCurrent: z.int().nullable(),
    prayerBase: z.int().nullable(),
    runEnergyPercent: z.int().nullable(),
    specialAttackPercent: z.int().nullable(),
    weightKg: z.int().nullable(),
  }),
  skills: z.object({
    entries: z.array(z.object({ skill: z.string(), level: z.int(), boostedLevel: z.int(), xp: z.int() })),
  }),
  inventory: z.object({
    slots: z.array(itemSlot.extend({ slot: z.int().min(0).max(27) })).length(28),
    usedSlots: z.int(),
    freeSlots: z.int(),
  }),
  equipment: z.object({
    slots: z.array(itemSlot.extend({ slot: z.enum([
      "head", "cape", "amulet", "weapon", "body", "shield", "legs", "gloves", "boots", "ring", "ammo",
    ]) })).length(11),
  }),
  combat: z.object({
    attackStyle: z.string().nullable(),
    activePrayers: z.array(z.string()),
    target: z.object({
      kind: z.literal("npc"),
      id: z.int(),
      name: z.string().nullable(),
      combatLevel: z.int().nullable(),
      healthRatio: z.int().nullable(),
      healthScale: z.int().nullable(),
      dead: z.boolean(),
    }).nullable(),
  }),
} satisfies Record<typeof liveSections[number], z.ZodType>;

const stateEnvelope = z.object({
  schema: z.literal(5),
  source: z.literal("runelite"),
  emittedAt: z.int().nonnegative(),
  session: z.object({
    pluginActive: z.boolean(),
    loggedIn: z.boolean(),
    gameState: z.string(),
    world: z.int().nullable(),
    characterSessionId: z.uuid().nullable(),
  }),
  groups: z.record(z.string(), z.unknown()),
}).passthrough();

const groupSchema = z.object({
  availability: z.enum(["current", "observed", "unavailable", "not_observed"]),
  observedAt: z.int().nonnegative().nullable(),
});

async function readState() {
  const path = process.env.OSRS_FACETTE_STATE_PATH
    ?? join(homedir(), ".runelite", "plugin-data", "facette-companion", "state-v5.json");
  if (!isAbsolute(path)) throw new Error("Set OSRS_FACETTE_STATE_PATH to an absolute path.");

  let json: string;
  try {
    json = await readFile(path, "utf8");
  } catch {
    throw new Error("Could not read Facette Companion state-v5.json. Enable the plugin or check OSRS_FACETTE_STATE_PATH.");
  }
  try {
    return stateEnvelope.parse(JSON.parse(json));
  } catch {
    throw new Error("Expected a valid Facette Companion schema 5 state export.");
  }
}

export async function handleLiveCharacterContext(args: z.infer<typeof liveCharacterContextSchema>) {
  try {
    const state = await readState();
    const ageMs = Date.now() - state.emittedAt;
    if (ageMs > maxSnapshotAgeMs || ageMs < 0) {
      throw new Error("Facette Companion state timestamp is stale or in the future. Current character state is unavailable.");
    }
    const { session } = state;
    if (!session.pluginActive || !session.loggedIn || session.gameState !== "LOGGED_IN" ||
        session.characterSessionId === null || session.world === null) {
      throw new Error("Facette Companion has no active logged-in character reading.");
    }

    const sections: Record<string, unknown> = {};
    const unavailable: Record<string, string> = {};
    for (const section of new Set(args.sections ?? liveSections)) {
      const group = groupSchema.safeParse(state.groups[section]);
      if (!group.success) {
        unavailable[section] = "invalid_group_metadata";
        continue;
      }
      const { availability, observedAt } = group.data;
      if (availability === "not_observed" || availability === "unavailable") {
        unavailable[section] = availability;
        continue;
      }
      const data = liveSchemas[section].safeParse(state[section]);
      if (!data.success || observedAt === null || observedAt > state.emittedAt) {
        unavailable[section] = "invalid_section";
        continue;
      }
      sections[section] = {
        availability,
        observed_at: new Date(observedAt).toISOString(),
        data: data.data,
      };
    }
    return {
      content: [{ type: "text" as const, text: JSON.stringify({
        source: "runelite_facette_companion",
        snapshot_at: new Date(state.emittedAt).toISOString(),
        snapshot_age_ms: ageMs,
        world: session.world,
        sections,
        unavailable,
      }) }],
    };
  } catch (err) {
    return { isError: true, content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }] };
  }
}
