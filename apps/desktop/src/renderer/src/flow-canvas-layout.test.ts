import { describe, expect, it } from "vitest";
import { deriveFlowCanvasLayout } from "./flow-canvas-layout";

describe("deriveFlowCanvasLayout", () => {
  it("merges one producer and fans its links out to distinct consumers", () => {
    const layout = deriveFlowCanvasLayout([
      { id: "link:a", fromNodeId: "node:source", toNodeId: "node:first" },
      { id: "link:b", fromNodeId: "node:source", toNodeId: "node:second" },
      { id: "link:c", fromNodeId: "node:source", toNodeId: "node:third" }
    ]);

    expect(layout.sources).toEqual([
      expect.objectContaining({ id: "node:source", linkIds: ["link:a", "link:b", "link:c"], y: 244 })
    ]);
    expect(layout.targets.map((node) => node.id)).toEqual(["node:first", "node:second", "node:third"]);
    expect(layout.links.map((link) => link.sourceY)).toEqual([244, 244, 244]);
    expect(new Set(layout.links.map((link) => link.targetY)).size).toBe(3);
  });

  it("merges multiple incoming links at one consumer", () => {
    const layout = deriveFlowCanvasLayout([
      { id: "link:a", fromNodeId: "node:first", toNodeId: "node:sink" },
      { id: "link:b", fromNodeId: "node:second", toNodeId: "node:sink" }
    ]);

    expect(layout.sources).toHaveLength(2);
    expect(layout.targets).toEqual([
      expect.objectContaining({ id: "node:sink", linkIds: ["link:a", "link:b"], y: 178 })
    ]);
    expect(layout.links.map((link) => link.targetY)).toEqual([178, 178]);
  });

  it("keeps unrelated grouped nodes far enough apart to avoid card overlap", () => {
    const layout = deriveFlowCanvasLayout([
      { id: "link:a", fromNodeId: "node:one", toNodeId: "node:sink-a" },
      { id: "link:b", fromNodeId: "node:two", toNodeId: "node:sink-b" }
    ], { rowHeight: 40, nodeGap: 102 });

    expect(layout.sources[1].y - layout.sources[0].y).toBeGreaterThanOrEqual(102);
    expect(layout.targets[1].y - layout.targets[0].y).toBeGreaterThanOrEqual(102);
  });
});
