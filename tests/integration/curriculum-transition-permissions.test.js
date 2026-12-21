import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, anonClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";

describe.skipIf(!hasTestCredentials())("Curriculum transition is SQL-maintenance-only", () => {
  const admin = adminClient();
  let learner;
  beforeAll(async () => { learner = await createSignedInUser(admin); });
  afterAll(async () => { if (learner) await deleteUser(admin, learner.userId); });

  it("denies anonymous, learner and service-role API invocation", async () => {
    for (const client of [anonClient(), learner.client, admin]) {
      const { error } = await client.rpc("apply_curriculum_transition");
      expect(error?.code).toBe("42501");
    }
  });
});
