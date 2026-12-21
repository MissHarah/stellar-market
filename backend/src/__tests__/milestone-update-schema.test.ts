import { updateMilestoneSchema } from "../schemas/milestone";

describe("updateMilestoneSchema", () => {
  it("strips status so PUT /milestones/:id cannot bypass transition rules", () => {
    const parsed = updateMilestoneSchema.parse({
      title: "Updated title",
      status: "APPROVED",
    });
    expect(parsed).toEqual({ title: "Updated title" });
    expect("status" in parsed).toBe(false);
  });

  it("intentionally excludes status from its shape, not just incidentally", () => {
    // This asserts that status is *by design* absent from the schema definition,
    // so a future contributor who adds a status field here gets an explicit
    // signal that transition-bypass protection may be affected.
    expect(updateMilestoneSchema.shape).not.toHaveProperty("status");
  });
});
