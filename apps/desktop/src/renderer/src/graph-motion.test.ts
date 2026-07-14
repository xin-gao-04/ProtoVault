import { describe, expect, it } from "vitest";
import {
  CONTINUOUS_GRAPH_NODE_LIMIT,
  protocolGraphMotionPolicy,
  shouldSettleProtocolGraph
} from "./graph-motion";

describe("protocol graph motion policy", () => {
  it("keeps 3D projection for readable graphs and disables perpetual motion for large graphs", () => {
    expect(protocolGraphMotionPolicy(CONTINUOUS_GRAPH_NODE_LIMIT).continuousProjection).toBe(true);
    expect(protocolGraphMotionPolicy(CONTINUOUS_GRAPH_NODE_LIMIT + 1).continuousProjection).toBe(false);
    expect(protocolGraphMotionPolicy(500)).toMatchObject({ continuousProjection: false, maxSimulationFrames: 90 });
  });

  it("settles by stable velocity frames or by a hard frame budget", () => {
    const policy = protocolGraphMotionPolicy(200);
    expect(shouldSettleProtocolGraph(policy, 20, policy.stableFrameTarget)).toBe(true);
    expect(shouldSettleProtocolGraph(policy, policy.maxSimulationFrames, 0)).toBe(true);
    expect(shouldSettleProtocolGraph(policy, 20, 2)).toBe(false);
  });
});
