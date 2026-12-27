import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, anonClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

describe.skipIf(!hasTestCredentials())("Curriculum transition is SQL-maintenance-only", () => {
  const admin = adminClient();
  let learner;
  beforeAll(async () => { learner = await createSignedInUser(admin); });
  afterAll(async () => { if (learner) await deleteUser(admin, learner.userId); });

  it("denies anonymous, learner and service-role API invocation", async () => {
    for (const client of [anonClient(), learner.client, admin]) {
      for (const name of ["apply_curriculum_transition", "add_foundations_unit0", "reconcile_a1_curriculum", "apply_a1_pedagogy_updates", "apply_a1_quality_corrections", "apply_a1_wording_corrections"]) {
        const { error } = await client.rpc(name);
        expect(error?.code).toBe("42501");
      }
    }
  });
});
