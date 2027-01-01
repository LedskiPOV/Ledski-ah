import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";

const bundle = buildSync({
  absWorkingDir: import.meta.dirname, entryPoints: ["profit.ts"],
  bundle: true, platform: "node", format: "cjs", write: false,
});
const mod = { exports: {} };
new Function("module", "exports", bundle.outputFiles[0].text)(mod, mod.exports);
const { afterCut, saleHours, resale } = mod.exports;
const now = Date.parse("2027-01-03T23:25:00Z"); // Mon 00:25 Oslo
const hours = saleHours(now);
const quote = { ask: 9000, qty: 20, sold: 40 };
const sell = { day: 0, hour: 6, price: 10000, weeks: 2, sold: 7, delta: 8, consistent: true };

test("5% is deducted from the entire sale in copper before subtracting cost", () => {
  const [offer] = resale(quote, [sell], hours);
  assert.equal(offer.gain, 500);
  assert.equal(offer.roi, 500 / 90);
  assert.equal(afterCut(10001), 9500);
  assert.equal(afterCut(10000 * 5) - 9000 * 5, 2500);
  for (const ask of [9500, 9499.1, 9600, null, 0, -10, NaN, Infinity])
    assert.deepEqual(resale({ ...quote, ask }, [sell], hours), []);
});

test("only liquid, in-stock items with supported sell windows are ranked", () => {
  for (const q of [undefined, { ...quote, qty: 0 }, { ...quote, sold: null }, { ...quote, sold: 0 }])
    assert.deepEqual(resale(q, [sell], hours), []);
  for (const change of [{ weeks: 1 }, { consistent: false }, { delta: -2 },
    { price: NaN }, { price: Infinity }, { sold: 0 }, { sold: null }])
    assert.deepEqual(resale(quote, [{ ...sell, ...change }], hours), []);
  const ranked = resale(quote, [sell, { ...sell, hour: 1 }, { ...sell, hour: 0, price: 12000 }], hours);
  assert.deepEqual(ranked.map(s => s.slot.hour), [0, 1, 6]);
  assert.equal(ranked[0].at, Date.parse("2027-01-10T23:00Z"));
  assert.ok(ranked.every(s => s.at > now && s.at <= now + 7 * 86400000));
});

test("Oslo sell windows skip the DST gap and do not duplicate the repeated hour", () => {
  const spring = saleHours(Date.parse("2027-03-27T20:00Z"));
  assert.equal(spring.has(146), false);
  assert.equal(spring.get(147), Date.parse("2027-03-28T01:00Z"));
  const autumn = saleHours(Date.parse("2027-10-30T20:00Z"));
  assert.equal(autumn.get(146), Date.parse("2027-10-31T00:00Z"));
});
