import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { timing } from "./timing.ts";

const { outputFiles } = buildSync({
  absWorkingDir: import.meta.dirname,
  entryPoints: ["session-plan.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  write: false,
});
const mod = { exports: {} };
new Function("module", "exports", outputFiles[0].text)(mod, mod.exports);
const { planSessions, osloDeadline } = mod.exports;
const H = 3600000;
const monday = Date.parse("2027-01-03T23:00Z"); // Midnight Oslo, 4 January
const now = monday + 9.25 * H;
const config = {
  windows: [{ days: [0, 1, 2, 3, 4, 5, 6], from: 9, to: 12 }],
  visits: 3,
  minSaving: 0,
  deadline: "2027-01-10T15:00",
};
const slot = (day, price, hour = 10) => ({
  day,
  hour,
  price,
  delta: -12,
  consistent: true,
  weeks: 2,
  samples: 6,
  sold: null,
});
const item = (id, slots = [], n = 1, ask = 50000) => ({ id, slots, n, ask });

test("one visit, weak prices at ask, overlapping windows and partial hours", () => {
  const result = planSessions(
    {
      ...config,
      windows: [...config.windows, config.windows[0]],
      deadline: "2027-01-04T09:45",
    },
    now,
    [
      item(1, [slot(0, 1, 9)]), // live ask wins over a historical low
      item(2, [slot(0, 1, 10)], 2),
    ],
  );
  assert.equal(result.sessions.length, 1);
  const [v] = result.sessions;
  assert.equal(v.at, now);
  assert.equal(v.until, monday + 9.75 * H);
  assert.ok(v.lines.every((l) => !l.pattern && l.price === 50000));
  assert.equal(v.total, 150000);
  assert.equal(result.total, result.single);
  assert.equal(result.savings, 0);
});

test("unavailable, expired and invalid plans are empty", () => {
  for (const patch of [
    { windows: [] },
    { deadline: "2027-01-04T09:15" },
    { deadline: "2027-01-03T09:30" },
    { deadline: "2027-02-31T05:00" },
    { deadline: "broken" },
    { windows: [{ days: [0], from: 8, to: 9 }] },
  ]) {
    const result = planSessions({ ...config, ...patch }, now, [item(1)]);
    assert.deepEqual(result.sessions, []);
    assert.equal(result.total, null);
  }
  assert.deepEqual(planSessions(config, now, [item(1, [], 0)]).sessions, []);
});

test("exact optimum drops the best single visit, weak rows stay on the first date", () => {
  const rows = [
    item(1, [slot(0, 20000), slot(1, 10000)], 2),
    item(2, [slot(0, 20000), slot(2, 10000)], 2),
    item(3, [
      { ...slot(3, 1), weeks: 1 },
      { ...slot(4, 1), consistent: false },
      { ...slot(5, 1), delta: 1 },
      slot(6, 90000),
      slot(2, 1, 12),
    ]),
  ];
  const before = structuredClone(rows);
  const result = planSessions(config, now, rows);
  assert.deepEqual(rows, before);
  assert.equal(result.single, 130000);
  assert.equal(result.total, 90000);
  assert.equal(result.savings, 40000);
  assert.deepEqual(
    result.sessions.map((s) => s.at),
    [monday + 34 * H, monday + 58 * H],
  );
  assert.deepEqual(
    result.sessions.map((s) => s.total),
    [70000, 20000],
  );
  assert.deepEqual(result.sessions[0].lines, [
    { id: 1, n: 2, price: 10000, pattern: true },
    { id: 3, n: 1, price: 50000, pattern: false },
  ]);
  const single = planSessions({ ...config, visits: 1 }, now, rows);
  assert.equal(single.total, result.single);
  assert.equal(single.sessions[0].at, monday + 10 * H);
});

test("one visit per Oslo date, separate dates next week if deadline allows", () => {
  const rows = [item(1, [slot(0, 20000)]), item(2, [slot(0, 21000, 11)])];
  const one = planSessions(config, now, rows);
  assert.equal(one.sessions.length, 1);
  assert.equal(one.total, 70000);
  const two = planSessions(
    { ...config, deadline: "2027-01-12T01:00" },
    now,
    rows,
  );
  assert.equal(two.total, 41000);
  assert.deepEqual(
    two.sessions.map((s) => s.at),
    [monday + 10 * H, monday + 179 * H],
  );
});

test("a third visit must meet the extra gold threshold and the visit cap", () => {
  const rows = [
    item(1, [slot(0, 10000)]),
    item(2, [slot(1, 20000)]),
    item(3, [slot(2, 40000)]),
  ];
  for (const [minSaving, visits, expected] of [
    [0, 1, 1],
    [0, 2, 2],
    [0, 5, 3],
    [1, 3, 3],
    [1.01, 3, 2],
    [3, 3, 2],
    [3.01, 3, 1],
  ]) {
    const p = planSessions({ ...config, minSaving, visits }, now, rows);
    assert.equal(p.sessions.length, expected);
    assert.equal(p.single, 110000);
    assert.equal(p.total, [0, 110000, 80000, 70000][expected]);
    assert.equal(p.single - p.total, p.savings);
  }
});

test("missing quotes never generate zero-price purchases or fake savings", () => {
  const p = planSessions(config, now, [
    item(1, [slot(0, 10000)]),
    item(2, [slot(1, 20000)]),
    item(3, [slot(2, 1)], 1, null),
  ]);
  assert.equal(p.missing, 1);
  assert.equal(p.total, null);
  assert.equal(p.single, null);
  assert.equal(p.savings, 0);
  assert.equal(p.sessions.length, 1);
  assert.equal(p.sessions[0].total, null);
  assert.equal(p.sessions[0].lines[2].price, null);
});

test("real timing data needs two confirmed weeks", () => {
  const start = monday - 14 * 24 * H;
  const points = Array.from({ length: 336 }, (_, i) => [
    start + i * H,
    i % 168 >= 33 && i % 168 <= 35 ? 30000 : 50000,
    0,
  ]);
  const p = planSessions(config, now, [
    item(1, timing(points)),
    item(2, timing(points.slice(168))),
  ]);
  assert.equal(p.total, 80000);
  assert.deepEqual(
    p.sessions[0].lines.map((l) => l.pattern),
    [true, false],
  );
});

test("Oslo DST gap, repeated hour and local midnight respect real times", () => {
  assert.ok(Number.isNaN(osloDeadline("2027-03-28T02:30")));
  assert.equal(
    osloDeadline("2027-10-31T02:30"),
    Date.parse("2027-10-31T00:30Z"),
  );
  const sunday = { ...config, windows: [{ days: [6], from: 2, to: 3 }] };
  const spring = planSessions(
    { ...sunday, deadline: "2027-03-28T04:00" },
    Date.parse("2027-03-27T12:00Z"),
    [item(1)],
  );
  assert.equal(spring.sessions.length, 0);
  const autumn = planSessions(
    { ...sunday, deadline: "2027-10-31T04:00" },
    Date.parse("2027-10-30T12:00Z"),
    [item(1)],
  );
  assert.equal(autumn.sessions[0].at, Date.parse("2027-10-31T00:00Z"));
  const midnight = planSessions(
    { ...config, windows: [{ days: [0], from: 23, to: 24 }] },
    now,
    [item(1)],
  );
  assert.equal(midnight.sessions[0].until, monday + 24 * H);
});
