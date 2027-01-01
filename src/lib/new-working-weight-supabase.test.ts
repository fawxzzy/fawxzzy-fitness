// The Supabase-backed part of New working weight that is not the Manual Promote repository it wraps: the event read that
// stops a double apply. A tiny recording query-builder stands in for PostgREST.
import assert from "node:assert/strict";
import test from "node:test";

import { createNewWorkingWeightRepository } from "@/lib/new-working-weight-supabase";

type Filter = { method: string; column: string; value: unknown };

function fakeSupabase(rowsByTable: Record<string, unknown[]>, failTable?: string) {
  const calls: Array<{ table: string; filters: Filter[] }> = [];
  const client = {
    from(table: string) {
      const call = { table, filters: [] as Filter[] };
      calls.push(call);
      const builder: Record<string, unknown> = {};
      const chain = (method: string) => (column: string, value: unknown) => {
        call.filters.push({ method, column, value });
        return builder;
      };
      builder.select = () => builder;
      builder.eq = chain("eq");
      builder.in = chain("in");
      builder.limit = () => builder;
      builder.then = (resolve: (value: unknown) => unknown) =>
        resolve(table === failTable
          ? { data: null, error: { message: "boom" } }
          : { data: rowsByTable[table] ?? [], error: null });
      return builder;
    },
  };
  return { client: client as never, calls };
}

test("readChangeEvents reads this user's manual target changes for this workout and maps the new weight", async () => {
  const { client, calls } = fakeSupabase({
    progression_events: [
      { routine_day_exercise_id: "d1", created_at: "2027-01-01T10:00:00Z", to_target: { weightMin: 165, weightMax: 165 } },
      { routine_day_exercise_id: "d2", created_at: "2027-01-01T10:00:01Z", to_target: null },
    ],
  });
  const repo = createNewWorkingWeightRepository({ supabase: client, userId: "u1", routineId: "r1" });

  const events = await repo.readChangeEvents(["d1", "d2"], "s1");

  assert.deepEqual(events.map((event) => [event.routine_day_exercise_id, event.to_weight]), [["d1", 165], ["d2", null]]);
  const filters = calls[0]?.filters ?? [];
  assert.ok(filters.some((f) => f.column === "user_id" && f.value === "u1"));
  assert.ok(filters.some((f) => f.column === "event_type" && f.value === "manual_target_change"));
  assert.ok(filters.some((f) => f.column === "source_session_id" && f.value === "s1"));
});

test("readChangeEvents with no days reads nothing, and a failed read throws instead of guessing 'not applied'", async () => {
  const none = fakeSupabase({});
  const repo = createNewWorkingWeightRepository({ supabase: none.client, userId: "u1", routineId: "r1" });
  assert.deepEqual(await repo.readChangeEvents([], "s1"), []);
  assert.equal(none.calls.length, 0);

  const failing = fakeSupabase({}, "progression_events");
  const failingRepo = createNewWorkingWeightRepository({ supabase: failing.client, userId: "u1", routineId: "r1" });
  await assert.rejects(() => failingRepo.readChangeEvents(["d1"], "s1"), /already saved/);
});
