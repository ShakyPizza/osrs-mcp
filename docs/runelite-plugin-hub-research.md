# RuneLite Plugin Hub state-export research

Verified **2026-12-07 (UTC)** against the [official Hub listing](https://runelite.net/plugin-hub/) and [Hub repository snapshot `75623ef85e87915b740671214626f2a89e300f49`](https://github.com/runelite/plugin-hub/tree/75623ef85e87915b740671214626f2a89e300f49/plugins) (commit dated 2026-12-07). Source inspection uses the exact commits named by that snapshot, not repository default branches. No plugin was installed or exercised against a live game; source compatibility is not an end-to-end test. This note covers available exports, contracts, RuneLite API alternatives, and Hub integration constraints.

## Practical recommendation

- **Existing three reads:** HTTP API is genuinely listed and registers exactly `/stats`, `/inv`, `/equip`, but **all three local TypeScript response types are wrong**. Its old source also binds beyond loopback. Correcting the contract would be necessary before relying on it.
- **Live screenshot replacement:** evaluate **Facette Companion** first. It exports documented local JSON with vitals, skills, inventory/equipment slots, active prayers and the current NPC target, plus explicit freshness/session handling. It has no HTTP endpoint and needs a file reader.
- **Broader account planning:** **Character Snapshot** exports location, progression and many storage categories, but its 30-second minimum save interval makes it unsuitable for responsive combat/inventory observation.
- **Local socket integration:** **Bank Bridge** provides a documented WebSocket request/reply protocol, bank and progression data. Its item lists lose slot positions and its levels omit XP/boosts, limiting replacement of the current tools.

## Registered entries and reviewed revisions

These four appear in the official aggregate listing without an incompatibility notice, and their markers contain no `disabled` field. “Listed” means third-party Hub distribution, not RuneLite authorship or endorsement. Dates below are the pinned source commit dates, **not a claim that the whole repository was last maintained then**.

| Official listing / marker | Pinned source | Commit date / observation |
| --- | --- | --- |
| **HTTP API**, Adam; ID `http-server`; [marker](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/http-server) | [`Adam-/runelite-plugins@c435ceffff60edf38d6f94281c97de35ab2d53ae`](https://github.com/Adam-/runelite-plugins/tree/c435ceffff60edf38d6f94281c97de35ab2d53ae) | 2020-12-04; old reviewed implementation remains listed. |
| **Bank Bridge**, Shalysa; ID `bank-bridge`; [marker](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/bank-bridge) | [`theshane0314/bank-bridge-plugin@c5392d7805483a91cccc8e15ae06478cbd4af06b`](https://github.com/theshane0314/bank-bridge-plugin/tree/c5392d7805483a91cccc8e15ae06478cbd4af06b) | 2026-08-27; schema 2. |
| **Character Snapshot**, Oveduumnakal; ID `character-snapshot`; [marker](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/character-snapshot) | [`runelite-character-snapshot@281408466e33c67e0e41520538814434e6d6f3b0`](https://github.com/Oveduumnakal/runelite-character-snapshot/tree/281408466e33c67e0e41520538814434e6d6f3b0) | 2026-11-10; commit bumps plugin version to 1.5; export schema 2. |
| **Facette Companion**, Ethan Monlux; ID `facette-companion`; [marker](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/facette-companion) | [`facette-osrs@46abe372502e43662da6f1585fbbae3798c58e2e`](https://github.com/ethanmonlux/facette-osrs/tree/46abe372502e43662da6f1585fbbae3798c58e2e) | 2026-11-22; managed file API migration; schemas 3, 4 and 5. |

Availability caveat: the official aggregate page returned HTTP 200 and contains `/plugin-hub/show/http-server`, `/show/bank-bridge`, `/show/character-snapshot` and `/show/facette-companion` links. Direct fetches of those individual routes returned 404 in this research environment. The aggregate listing plus pinned markers establish registration; client-side installation was not tested. The listing also has **Character Export** (DZWNK), a different entry from Character Snapshot; its schema was not investigated in this bounded shortlist. [Official listing](https://runelite.net/plugin-hub/)

## HTTP API: exact contract and current repository mismatch

The entire implementation is [the pinned `HttpServerPlugin.java`](https://github.com/Adam-/runelite-plugins/blob/c435ceffff60edf38d6f94281c97de35ab2d53ae/src/main/java/info/sigterm/plugins/httpserver/HttpServerPlugin.java). The [plugin metadata](https://github.com/Adam-/runelite-plugins/blob/c435ceffff60edf38d6f94281c97de35ab2d53ae/runelite-plugin.properties) says **HTTP API**, while the Java plugin descriptor says **HTTP Server**. There is no configurable port in this revision.

| Request | Actual successful JSON | Current `src/types/runelite.ts` assumes |
| --- | --- | --- |
| `http://localhost:8080/stats` | `[{"stat":"Attack","level":70,"boostedLevel":74,"xp":737627}, ...]`; all `Skill.values()` except `OVERALL` | `{attack: {base, boosted, xp}, ...}` |
| `http://localhost:8080/inv` | `[{"id":1755,"quantity":1}, ...]`; raw inventory container order | `{items: [{id, quantity, slot: number}]}` |
| `http://localhost:8080/equip` | `[{"id":...,"quantity":...}, ...]`; raw equipment container order | `{items: [{id, quantity, slot: string}]}` |

The plugin serializes RuneLite `Item[]` directly. [`Item`](https://github.com/runelite/runelite/blob/master/runelite-api/src/main/java/net/runelite/api/Item.java) has only `id` and `quantity`: there is **no wrapper and no slot field**. Preserve raw array indices before filtering empty entries; do not assume the inventory array always has 28 populated records. Equipment index mapping is **0 head, 1 cape, 2 amulet, 3 weapon, 4 body, 5 shield, 7 legs, 9 gloves, 10 boots, 12 ring, 13 ammo**; indices 6/8/11 are arms/hair/jaw entries in the enum, not the eleven normal wearable slots. [RuneLite equipment enum](https://github.com/runelite/runelite/blob/master/runelite-api/src/main/java/net/runelite/api/EquipmentInventorySlot.java)

If a container is unavailable, `/inv` or `/equip` returns **204 with no JSON body**. The local client treats that as successful and then calls `res.json()`, so it will fail parsing. `/stats` has no logged-in guard or timestamp. It must not be treated as evidence of an active session simply because a response parses. [Pinned handler source](https://github.com/Adam-/runelite-plugins/blob/c435ceffff60edf38d6f94281c97de35ab2d53ae/src/main/java/info/sigterm/plugins/httpserver/HttpServerPlugin.java)

**Access and threading:** `new InetSocketAddress(8080)` is a wildcard bind, despite metadata describing localhost. No authentication, origin filtering, CORS response headers, or method restriction is implemented. Handlers use one HTTP executor thread. Inventory/equipment access is marshalled through `ClientThread.invokeLater` and a semaphore; the HTTP thread can wait indefinitely. `/stats` reads skill values directly on the HTTP worker rather than through that helper. These are source observations, not a new claim of Hub policy compliance. [Pinned source](https://github.com/Adam-/runelite-plugins/blob/c435ceffff60edf38d6f94281c97de35ab2d53ae/src/main/java/info/sigterm/plugins/httpserver/HttpServerPlugin.java)

### README contradictions to correct later

- Installation should identify the Hub display name **HTTP API** and internal ID `http-server`; the enabled descriptor can still appear as HTTP Server.
- README promises inventory slot numbers and equipment slot names, but neither is sent. The declared stats map also does not match the wire format. `src/lib/runelite-client.ts` only casts JSON to a generic type; it does not normalize or validate it. `src/tools/runelite.ts` currently forwards the raw JSON, so calls can return useful arrays even while violating declared types. Existing client tests mock the invented wrapper/map shapes, not this plugin's real contract.
- “The MCP connects on startup” is unsupported by this client: fetches happen when the three getter functions are invoked.
- The Related link to [Running-the-Runelite-HTTP-API-Service](https://github.com/runelite/runelite/wiki/Running-the-Runelite-HTTP-API-Service) redirected to the wiki home during verification; it is not endpoint documentation. Link the actual Hub entry/marker and pinned handler instead.

## Facette Companion: strongest live local-file candidate

Read `~/.runelite/plugin-data/facette-companion/state-v5.json`; sibling `account-v5.json` carries observed account data. Compatibility `state-v3.json` and `state-v4.json` are also written. There is **no HTTP or WebSocket service**, and the separate Facette app is optional. [Pinned README](https://github.com/ethanmonlux/facette-osrs/blob/46abe372502e43662da6f1585fbbae3798c58e2e/README.md)

Concrete schema-5 fields:

- `schema:5`, `instanceId`, `seq`, `emittedAt`; `session.{pluginActive,loggedIn,gameState,world,characterSessionId}`.
- `skills.entries[] = {skill,level,boostedLevel,xp}` with lower-case skill identifiers.
- `inventory.{usedSlots,freeSlots,slots[]}`; 28 `{slot:number,itemId,quantity,name}` records. Empty item fields are `null`.
- `equipment.slots[]` has eleven records with lower-case named `slot` and the same item fields.
- `vitals.{hitpointsCurrent,hitpointsBase,prayerCurrent,prayerBase,runEnergyPercent,specialAttackPercent,weightKg}`; `combat.{attackStyle,activePrayers,target}`. The target is the current interacting NPC, including ID/name and health ratio/scale, **not all nearby NPCs or exact HP**.
- Per-group `availability` and `observedAt`, `readiness`, and `accountData` reference. The separate account document includes bank, Seed Vault, quest states, diary and combat-achievement tiers.

[Exact schema](https://github.com/ethanmonlux/facette-osrs/blob/46abe372502e43662da6f1585fbbae3798c58e2e/SCHEMA.md), [committed populated schema-5 JSON](https://github.com/ethanmonlux/facette-osrs/blob/46abe372502e43662da6f1585fbbae3798c58e2e/src/test/resources/facette-osrs-state-v5.json)

Reads occur on the client thread, normally each game tick; publishing is on a separate daemon thread, capped at four publications/second with a two-second heartbeat. A heartbeat is not a new observation. Reject stale exports when `emittedAt` stops advancing appreciably beyond two seconds. `observed` means retained data, not a fresh reading. Join `account-v5.json` only on an exact `instanceId`, non-null `characterSessionId` and revision match. Bank/Seed Vault are unknown until opened this session. No location, chat, other players, all-nearby-entity feed or UI coordinates are exported. File replacement uses a temporary file; atomic move has a fallback, so readers should tolerate transient absence. [Schema/freshness](https://github.com/ethanmonlux/facette-osrs/blob/46abe372502e43662da6f1585fbbae3798c58e2e/SCHEMA.md), [threading implementation](https://github.com/ethanmonlux/facette-osrs/blob/46abe372502e43662da6f1585fbbae3798c58e2e/src/main/java/com/facette/telemetry/FacetteTelemetryPlugin.java)

## Character Snapshot: broad account data, slower publication

Writes `.runelite/osrs-companion/<sanitized-username>.json` by default, with configurable directory. Schema **2** includes `lastUpdated` (ISO instant), `player`, upper-case keyed `skills.{ATTACK,...} = {level,xp,boostedLevel}`, `vitals`, `inventory[] = {slot,itemId,name,quantity}`, and `equipment.{HEAD,WEAPON,...} = {itemId,name,quantity}`. Empty inventory slots have `itemId:-1`; empty equipment slots are omitted. Location, bank, quests, diaries, GE offers and many storage categories extend coverage beyond HTTP API. Sections can be disabled, so missing does not mean empty. [Pinned schema](https://github.com/Oveduumnakal/runelite-character-snapshot/blob/281408466e33c67e0e41520538814434e6d6f3b0/SCHEMA.md)

Save interval defaults to **60 seconds**, configurable **30–3600 seconds**; initial capture saves separately. Collection occurs in client event/tick handlers; `doSave()` builds the snapshot then submits the write to an executor. Previously saved bank/storage and even inventory/equipment can be restored until recaptured. Check `sectionUpdated` independently of `lastUpdated`; an up-to-date file may contain an old bank. A retained file is not proof the character remains logged in, and dirty-only saves are not a fixed heartbeat. This is a planning source rather than a live combat feed. [Config](https://github.com/Oveduumnakal/runelite-character-snapshot/blob/281408466e33c67e0e41520538814434e6d6f3b0/src/main/java/com/oveduumnakal/charactersnapshot/CharacterSnapshotConfig.java), [plugin collection/save code](https://github.com/Oveduumnakal/runelite-character-snapshot/blob/281408466e33c67e0e41520538814434e6d6f3b0/src/main/java/com/oveduumnakal/charactersnapshot/CharacterSnapshotPlugin.java)

## Bank Bridge: local WebSocket, reduced item detail

Connect to **`ws://127.0.0.1:<port>/`**, first free port **37767–37776**. Server sends `{"_wsType":"Hello","pluginVersion":...,"schemaVersion":2,...}`. Send `{"_wsType":"GetBank","sequenceId":42}`; reply is `{"_wsType":"GetBank","sequenceId":42,"payload":{...}}`. `BankUpdated` is a notification to fetch again, not a pushed full snapshot. [Pinned protocol/source](https://github.com/theshane0314/bank-bridge-plugin/blob/c5392d7805483a91cccc8e15ae06478cbd4af06b/src/main/java/com/plaincandle/bankbridge/WebSocketManager.java)

Payload: `{version:2,capturedAt,username,bankAvailable,bankSource,bank,inventory,equipment,levels,unlocks}`. All three item lists use **`{id,qty}`**, omit empty entries, and retain **no slot identifiers**. `levels` maps lower-case skills to real levels only, with no XP or boosted values. `capturedAt` dates the **bank half**, not every field; `bankSource` distinguishes `live` from disk `cache`. Unlocks cover quests, quest points, diary tiers and raw combat-achievement tier values. [Payload class](https://github.com/theshane0314/bank-bridge-plugin/blob/c5392d7805483a91cccc8e15ae06478cbd4af06b/src/main/java/com/plaincandle/bankbridge/PlayerData.java), [container filtering](https://github.com/theshane0314/bank-bridge-plugin/blob/c5392d7805483a91cccc8e15ae06478cbd4af06b/src/main/java/com/plaincandle/bankbridge/BankBridgePlugin.java), [protocol README](https://github.com/theshane0314/bank-bridge-plugin/blob/c5392d7805483a91cccc8e15ae06478cbd4af06b/README.md)

Only path `/` is accepted. Handshakes require an `Origin` whose hostname is `osrs.plaincandle.dev`, `localhost`, `127.0.0.1`, or configured extras; **a default native WebSocket client omitting Origin is rejected**. Native clients can supply it, so this is website access control rather than local-process authentication. Game events build cached immutable data; socket code has no `Client` reference and answers from that cache. Sends use a dedicated executor. [WebSocket manager](https://github.com/theshane0314/bank-bridge-plugin/blob/c5392d7805483a91cccc8e15ae06478cbd4af06b/src/main/java/com/plaincandle/bankbridge/WebSocketManager.java)

## Narrow alternatives and unavailable bridges

**Expose Bank State** is listed and enabled in its [marker](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/expose-bank-state). It supplies only **`GET http://127.0.0.1:8337/state` → `{"bankOpen":true}`** (port configurable); this is useful for bank visibility, not bank contents. [Pinned README](https://github.com/thealiamalia/nyami-bank-state/blob/a28d79d5476ec33df4b3a156e498f156386cde95/README.md)

Do not infer availability merely because a marker file still exists:

| Historical bridge | Exact current marker status |
| --- | --- |
| [EventsAPI](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/eventsapi) | `disabled=abuse` |
| [HTTP Event Server](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/httpeventserver) | `disabled=rejected feature` |
| [Morg HTTP Client](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/morghttpclient) | `disabled=true` |
| [StatusSocket](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/statussocket) | `disabled=true` |
| [Local Data Exporter](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/local-data-exporter) | `disabled=unmaintained` |
| [Position Exporter](https://github.com/runelite/plugin-hub/blob/75623ef85e87915b740671214626f2a89e300f49/plugins/position-exporter) | `disabled=unmaintained` |

Projects such as [runbunbun/runelite-dev-mcp](https://github.com/runbunbun/runelite-dev-mcp) advertise richer MCP/state APIs, but this Hub snapshot contains no matching entry for that repository. They must be evaluated as separate development projects, not presented as installable official-Hub replacements. No active generic MCP entry was established by this research. The shortlist above does not provide a universal feed for screenshots' chat/dialogue/nearby-world/UI content.

## What should replace screenshots

Technical capability and Hub acceptability are different. RuneLite's Java API exposes `getRealSkillLevel`, `getBoostedSkillLevel`, `getSkillExperience`, item containers, run energy, camera information and widgets. [Client API source](https://github.com/runelite/runelite/blob/master/runelite-api/src/main/java/net/runelite/api/Client.java). Widgets expose text, item IDs, quantities and canvas bounds, which could replace OCR and fixed pixel formulas for game interfaces. RuneLite overlays generally are not game widgets. [Widget source](https://github.com/runelite/runelite/blob/master/runelite-api/src/main/java/net/runelite/api/widgets/Widget.java). ChatMessage events provide message fields and timestamps, but explicitly exclude NPC dialogue. [ChatMessage source](https://github.com/runelite/runelite/blob/master/runelite-api/src/main/java/net/runelite/api/events/ChatMessage.java).

Use direct data for account planning, inventory, gear, skill/quest progression, bank snapshots and GE records when an approved exporter provides them. Keep screenshots for visual explanations, rendering/overlay problems and unsupported interfaces. API capability does not mean every datum is sent to the client: enemy HP is normally a health-bar ratio/scale, not exact server HP. [Actor source](https://github.com/runelite/runelite/blob/master/runelite-api/src/main/java/net/runelite/api/Actor.java). Bank exports are observed/cached data, not an always-current remote bank query; include per-section capture times and distinguish absent, stale and empty data.

## Can this project go in the Plugin Hub?

**The current TypeScript/Node server cannot be submitted as-is.** Hub plugins must be Java and cannot execute external programs. Broad/frequent exports are restricted; network IO is sensitive; existing plugins may be grandfathered. Significant functionality gated behind paid external services is also restricted. These make a broad real-time automation bridge an unsuitable assumption for a new submission. A narrow read-only companion requires review; read-only alone does not guarantee acceptance. [RuneLite restrictions](https://github.com/runelite/wiki/blob/master/Rejected-or-Rolled-Back-Features.md).

Use a small Java plugin or an existing exporter while keeping Node/MCP, Wiki, prices and vision outside RuneLite. Do not launch Node, Swift or shell commands from the Hub plugin. A local JSON export is a practical first integration; an HTTP/WebSocket bridge needs its own scoped transport/security review. Prefer extending an existing fitting plugin over duplicating one. For a new plugin, follow the Java 11 template, publish its source/metadata, and submit a pinned repository+commit manifest to the Hub. [Official template](https://github.com/runelite/plugin-hub-tooling/blob/master/templateplugin/build.gradle), [submission instructions](https://github.com/runelite/plugin-hub/blob/master/README.md).

An input-control variant is not a realistic Hub target: normal server-action menu calls are not accepted, and programmatic chat input is explicitly rejected. Combat guidance also has feature-specific prohibitions. [RuneLite restrictions](https://github.com/runelite/wiki/blob/master/Rejected-or-Rolled-Back-Features.md), [Jagex client guidelines](https://secure.runescape.com/m=news/third-party-client-guidelines?oldschool=1). This is an integration eligibility finding, not a claim that every external AI reader or every snapshot format is forbidden.

For a new reviewed companion, propose opt-in own-account fields, a documented versioned schema, bounded update frequency, atomic writes, per-field timestamps, and explicit cache status. Capture game-owned state on the client thread; perform serialization/disk/network work off that thread using immutable snapshots. RuneLite provides `ClientThread.invoke`/`invokeLater` for scheduling client-thread work. [ClientThread source](https://github.com/runelite/runelite/blob/master/runelite-client/src/main/java/net/runelite/client/callback/ClientThread.java). These are design recommendations, not guarantees of Hub approval. Review covers security and rule compliance and does not certify correctness or runtime performance. [Review process](https://github.com/runelite/runelite/wiki/Plugin-Hub-Review).
