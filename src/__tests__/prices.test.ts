import { describe, it, expect } from "vitest";
import { calculateProfitSchema, handleCalculateProfit } from "../tools/prices.js";

describe("calculate_profit", () => {
  it("computes tax, profit, and ROI correctly", async () => {
    // buy 100, sell 110: tax = floor(110 / 50) = 2, profit = 8
    const res = await handleCalculateProfit({
      item_name: "Test item",
      buy_price: 100,
      sell_price: 110,
      quantity: 1,
    });
    const data = JSON.parse(res.content[0].text);
    expect(data.ge_tax_per_item).toBe(2);
    expect(data.profit_per_item).toBe(8);
    expect(data.total_profit).toBe(8);
    expect(data.roi_percent).toBe("8.00%");
  });

  it("scales correctly with quantity", async () => {
    const res = await handleCalculateProfit({
      item_name: "Nature rune",
      buy_price: 200,
      sell_price: 250,
      quantity: 1000,
    });
    const data = JSON.parse(res.content[0].text);
    // tax = 5, profit per item = 45
    expect(data.ge_tax_per_item).toBe(5);
    expect(data.profit_per_item).toBe(45);
    expect(data.total_profit).toBe(45_000);
  });

  it("handles a loss (negative profit)", async () => {
    const res = await handleCalculateProfit({
      item_name: "Bad flip",
      buy_price: 1000,
      sell_price: 900,
      quantity: 1,
    });
    const data = JSON.parse(res.content[0].text);
    // tax = 18, profit = -118
    expect(data.profit_per_item).toBe(-118);
    expect(data.total_profit).toBe(-118);
  });

  it("GE tax is floored (not rounded)", async () => {
    // sell_price = 199: tax = floor(199 / 50) = 3
    const res = await handleCalculateProfit({
      item_name: "Floor tax check",
      buy_price: 100,
      sell_price: 199,
      quantity: 1,
    });
    const data = JSON.parse(res.content[0].text);
    expect(data.ge_tax_per_item).toBe(3);
  });

  it("includes item name in result", async () => {
    const res = await handleCalculateProfit({
      item_name: "Dragon bones",
      buy_price: 2000,
      sell_price: 2500,
      quantity: 10,
    });
    const data = JSON.parse(res.content[0].text);
    expect(data.item).toBe("Dragon bones");
  });
});


describe("GE tax boundaries", () => {
  it.each([[49, 0], [50, 1], [99, 1], [100, 2], [250_000_000, 5_000_000], [1_000_000_000, 5_000_000]])(
    "taxes a sale of %i at %i per item", async (sell_price, tax) => {
      const res = await handleCalculateProfit({ item_name: "Test", buy_price: 0, sell_price, quantity: 2 });
      const data = JSON.parse(res.content[0].text);
      expect(data.ge_tax_per_item).toBe(tax);
      expect(data.total_profit).toBe((sell_price - tax) * 2);
    }
  );

  it("supports explicitly exempt items", async () => {
    const res = await handleCalculateProfit({ item_name: "Old school bond", buy_price: 10_000_000, sell_price: 11_000_000, quantity: 2, tax_exempt: true });
    const data = JSON.parse(res.content[0].text);
    expect(data.ge_tax_per_item).toBe(0);
    expect(data.total_profit).toBe(2_000_000);
  });

  it("rejects negative prices", () => {
    const input = { item_name: "Test", buy_price: 10, sell_price: 20, quantity: 1 };
    expect(calculateProfitSchema.safeParse({ ...input, buy_price: -1 }).success).toBe(false);
    expect(calculateProfitSchema.safeParse({ ...input, sell_price: -1 }).success).toBe(false);
  });
});
