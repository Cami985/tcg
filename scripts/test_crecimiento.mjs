// Tests of crecimiento.mjs: node --test scripts/test_crecimiento.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { nivel, toca, minutosDe, tramos } from "./crecimiento.mjs";

test("levels", () => {
  assert.deepEqual([199, 200, 399, 400].map(v => nivel("usuarios", v)), [0, 1, 1, 2]);
  assert.equal(nivel("base", 250 * 1024 ** 2), 1);
  assert.equal(nivel("minutos", 1499), 0);
});
test("each level is sent once, and again in a new month", () => {
  assert.equal(toca(undefined, "siempre", 1), true);
  assert.equal(toca("siempre 1", "siempre", 1), false);
  assert.equal(toca("siempre 1", "siempre", 2), true);
  assert.equal(toca("siempre 2", "siempre", 1), false);
  assert.equal(toca("2026-12 2", "2027-01", 1), true);
});
test("minutes are rounded up per run", () => {
  const r = (path, fin, status = "completed") => ({ path, status, run_started_at: "2026-12-01T00:00:00Z", updated_at: `2026-12-01T00:${fin}Z` });
  assert.equal(minutosDe([r("a.yml", "00:10"), r("a.yml", "05:01"), r("dynamic/x", "09:00"), r("a.yml", "09:00", "in_progress")]), 7);
});
test("the stretches cover the month without overlapping", () => {
  assert.deepEqual(tramos(new Date("2026-12-07T10:00:00Z")), ["2026-12-01..2026-12-05", "2026-12-06..2026-12-10"]);
  assert.equal(tramos(new Date("2027-02-28T10:00:00Z")).at(-1), "2027-02-26..2027-02-28");
  assert.equal(tramos(new Date("2026-12-31T10:00:00Z")).at(-1), "2026-12-31..2026-12-31");
});
