import { describe, expect, it } from "vitest";
import { responsiveLayoutProfile } from "./responsive-layout";

describe("responsive workbench layout", () => {
  it.each([
    [1920, "wide", false, false, 560, 460],
    [1800, "wide", false, false, 560, 460],
    [1366, "standard", false, false, 420, 340],
    [1240, "standard", false, false, 420, 340],
    [1024, "compact", false, true, 340, 260],
    [820, "compact", false, true, 340, 260],
    [780, "narrow", true, true, 300, 260]
  ] as const)("maps %ipx to the %s tier", (width, tier, collapseNavigator, collapseInspector, navigatorMaxWidth, inspectorMaxWidth) => {
    expect(responsiveLayoutProfile(width, 768)).toMatchObject({
      tier,
      autoCollapseNavigator: collapseNavigator,
      autoCollapseInspector: collapseInspector,
      navigatorMaxWidth,
      inspectorMaxWidth
    });
  });

  it("uses a separate height policy for short windows", () => {
    expect(responsiveLayoutProfile(1366, 759).short).toBe(true);
    expect(responsiveLayoutProfile(1366, 760).short).toBe(false);
  });
});
