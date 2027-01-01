import test from "node:test";
import assert from "node:assert/strict";
import { timing } from "./timing.ts";

const H = 3600000;
const start = Date.parse("2026-12-13T23:00:00Z"); // Monday midnight in Oslo
const series = (price = () => 10000, sold = () => 2, count = 336) =>
  Array.from({ length: count }, (_, i) => [start + i * H, price(i), sold(i)]);
const byTime = (slots, d, h) => slots.find((s) => s.day === d && s.hour === h);
const approximately = (actual, expected, error = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < error, actual + " vs " + expected);

test("empty input and invalid samples produce no synthetic slots", () => {
  assert.deepEqual(timing([]), []);
  assert.deepEqual(
    timing([
      [NaN, 1, 1],
      [Infinity, 20, 0],
      [start, 0, 0],
      [start, NaN, 3],
      [start, -5, null],
    ]),
    [],
  );
});

test("calendar order, cold start, no mutation and no fictitious zero sales", () => {
  const points = [
    [start + 167 * H, 770, null],
    [start + 4 * H, 1000, null],
    [start, 1000, null],
  ];
  const initial = structuredClone(points);
  const slots = timing(points);
  assert.deepEqual(
    slots.map((s) => [s.day, s.hour]),
    [
      [0, 0],
      [0, 4],
      [6, 23],
    ],
  );
  assert.ok(
    slots.every((s) => s.weeks === 1 && !s.consistent && s.sold === null),
  );
  assert.deepEqual(points, initial);
});

test("weekend high and Monday low confirmed, null sales omitted, zero preserved", () => {
  const pts = series(
    (i) => {
      const n = i % 168;
      return n >= 8 && n <= 10 ? 8000 : n >= 157 && n <= 159 ? 11200 : 10000;
    },
    (i) => (i === 8 ? null : i === 9 ? 5 : 0),
  );
  const out = timing(pts.reverse());
  assert.equal(out.length, 168);
  assert.ok(
    out.every(
      (s, i) => s.day * 24 + s.hour === i && s.samples <= 6 && s.weeks === 2,
    ),
  );
  const buy = out[9],
    sell = byTime(out, 6, 14);
  assert.equal(buy.price, 8000);
  assert.equal(buy.samples, 6);
  assert.equal(buy.sold, 5);
  assert.ok(buy.consistent);
  approximately(buy.delta, -20);
  assert.ok(sell.consistent);
  assert.equal(sell.price, 11200);
  assert.equal(sell.sold, 0);
  approximately(sell.delta, 12);
  assert.equal(out[120].consistent, false);
});

test("both observations require adjacent confirmation, including midnight", () => {
  const hrs = new Set([23, 24, 191, 192]);
  const rows = series((i) => (hrs.has(i) ? 9000 : 10000));
  assert.ok(timing(rows)[24].consistent);
  rows[191][1] = 10000;
  assert.equal(timing(rows)[24].consistent, false);
  rows[191][1] = 9000;
  rows[192][1] = 11300;
  assert.equal(timing(rows)[24].consistent, false);
  rows[192][1] = 0;
  const missing = timing(rows)[24];
  assert.equal(missing.weeks, 1);
  assert.equal(missing.samples, 3);
  assert.equal(missing.consistent, false);
});

test("isolated extreme listings cannot set the window price or flag", () => {
  const out = timing(
    series((i) => (i % 168 === 12 ? 1 : i % 168 === 63 ? 100000000 : 10000)),
  );
  assert.ok(out.every((s) => !s.consistent && s.price === 10000));
});

test("thin baseline cannot confirm a pattern even across dates", () => {
  const out = timing(
    series((i) => ([5, 6, 7].includes(i % 168) ? 2100 : 2400)).filter(
      (p, i) => i % 168 < 24,
    ),
  );
  assert.ok(out.every((s) => !s.consistent));
  assert.equal(out[6].weeks, 2);
  assert.equal(out[6].samples, 6);
});

test("matched hours remove a compound trend while preserving recurring discounts", () => {
  const out = timing(
    series(
      (i) =>
        100000 *
        Math.pow(1.3, (i - 335) / 168) *
        ([35, 36, 37].includes(i % 168) ? 0.85 : 1),
    ),
  );
  assert.equal(out[36].price, 85000);
  approximately(out[36].delta, -15);
  assert.ok(out[36].consistent);
  assert.equal(out[50].price, 100000);
  assert.ok(
    out
      .filter((s) => s.consistent)
      .every((s) => [35, 36, 37].includes(s.hour + 24 * s.day)),
  );
});

test("clips to 14 days and keeps the newest quote within the hour", () => {
  const pts = series(
    (i) => (i < 168 ? 2100 : 10000),
    () => 1,
    504,
  );
  for (const i of [175, 343]) pts.push([start + i * H + 1000, 9000, 3]);
  const out = timing(pts.reverse());
  assert.equal(out.length, 168);
  assert.ok(out.every((s) => s.price === 10000 && !s.consistent));
  assert.equal(out[7].sold, 10);
  assert.equal(out[7].samples, 6);
});

test("spring DST skips hour 2, autumn DST does not double-count it", () => {
  const hours = (date) =>
    timing([0, 1, 2].map((i) => [Date.parse(date) + H * i, 1000 + i, i]));
  const spring = hours("2026-03-29T00:00:00Z");
  assert.deepEqual(
    spring.map((s) => [s.day, s.hour, s.samples]),
    [
      [6, 1, 1],
      [6, 3, 2],
      [6, 4, 2],
    ],
  );
  const autumn = hours("2026-10-25T00:00:00Z");
  assert.deepEqual(
    autumn.map((s) => [s.day, s.hour, s.samples, s.sold]),
    [
      [6, 2, 2, 3],
      [6, 3, 2, 3],
    ],
  );
});
