export type ResponsiveLayoutTier = "wide" | "standard" | "compact" | "narrow";

export type ResponsiveLayoutProfile = {
  tier: ResponsiveLayoutTier;
  width: number;
  height: number;
  navigatorMaxWidth: number;
  inspectorMaxWidth: number;
  autoCollapseNavigator: boolean;
  autoCollapseInspector: boolean;
  short: boolean;
};

export function responsiveLayoutProfile(width: number, height: number): ResponsiveLayoutProfile {
  const tier: ResponsiveLayoutTier = width >= 1800 ? "wide" : width >= 1240 ? "standard" : width >= 820 ? "compact" : "narrow";
  return {
    tier,
    width,
    height,
    navigatorMaxWidth: tier === "wide" ? 560 : tier === "standard" ? 420 : tier === "compact" ? 340 : 300,
    inspectorMaxWidth: tier === "wide" ? 460 : tier === "standard" ? 340 : 260,
    autoCollapseNavigator: tier === "narrow",
    autoCollapseInspector: tier === "compact" || tier === "narrow",
    short: height < 760
  };
}
