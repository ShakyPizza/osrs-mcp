import { afterEach, describe, expect, it, vi } from "vitest";
import { wikiItemInfo, wikiSearch } from "../lib/wiki-client.js";

afterEach(() => vi.unstubAllGlobals());

function mockItem(wikitext: string) {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ["Test", ["Test item"], [], []] })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ query: { pages: [
      { revisions: [{ slots: { main: { content: wikitext } } }] },
    ] } }) });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("wiki item parsing", () => {
  it("reads boolean values instead of matching field names", async () => {
    const fetchMock = mockItem("{{Infobox Item\n|tradeable = no\n|stackable = no\n|members = yes\n|weight = 1.25\n|buy limit = 10,000\n}}");
    expect(await wikiItemInfo("Test")).toMatchObject({ tradeable: false, stackable: false, members: true, weight: 1.25, buy_limit: 10_000 });
    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.searchParams.get("redirects")).toBe("1");
    expect(fetchMock.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("keeps missing or complex values unknown instead of inventing data", async () => {
    mockItem("{{Infobox Item\n|tradeable = restricted\n|members = varies\n|high alch = N/A\n|weight = {{Some template}}\n|exchange = yes\n}}");
    const result = await wikiItemInfo("Test");
    expect(result.tradeable).toBeUndefined();
    expect(result.members).toBeUndefined();
    expect(result.stackable).toBeUndefined();
    expect(result.high_alch).toBeUndefined();
    expect(result.weight).toBeUndefined();
    expect(result.buy_limit).toBeUndefined();
  });

  it("supports true flags and comma-separated numbers", async () => {
    mockItem("{{Infobox Item\n|tradeable = Yes\n|stackable = yes\n|high alch = 1,200\n|low alch = 800\n}}");
    expect(await wikiItemInfo("Test")).toMatchObject({ tradeable: true, stackable: true, high_alch: 1200, low_alch: 800 });
  });

  it("reports missing revision content as an error", async () => {
    mockItem("");
    await expect(wikiItemInfo("Test")).rejects.toThrow("Page content unavailable");
  });

  it("surfaces MediaWiki errors even with HTTP 200", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ error: { code: "maxlag", info: "Server busy" } }) }));
    await expect(wikiSearch("Test")).rejects.toThrow("Wiki API error: Server busy");
  });
});
