import { describe, expect, it } from "vitest";
import { metaOwner } from "./members.js";

describe("metaOwner", () => {
  it("accepts only a player's own meta documents", () => {
    expect(metaOwner("users/a/meta/profile")).toBe("a");
    // Players may write anywhere under their own document, and collectionGroup finds these too.
    for (const path of ["users/a/x/victim/meta/profile", "users/a/users/victim/meta/scoreboard", "other/a/meta/profile"]) {
      expect(metaOwner(path), path).toBeUndefined();
    }
  });
});
