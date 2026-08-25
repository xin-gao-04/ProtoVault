export interface FlowCanvasLayoutLinkInput {
  id: string;
  fromNodeId: string;
  toNodeId: string;
}

export interface FlowCanvasLayoutLink {
  id: string;
  y: number;
  sourceY: number;
  targetY: number;
}

export interface FlowCanvasLayoutNode {
  id: string;
  y: number;
  linkIds: string[];
}

export interface FlowCanvasLayout {
  links: FlowCanvasLayoutLink[];
  sources: FlowCanvasLayoutNode[];
  targets: FlowCanvasLayoutNode[];
  height: number;
}

function resolveNodePositions(
  links: FlowCanvasLayoutLinkInput[],
  linkYById: Map<string, number>,
  nodeId: (link: FlowCanvasLayoutLinkInput) => string,
  topOffset: number,
  minimumGap: number
): FlowCanvasLayoutNode[] {
  const groups = new Map<string, { linkIds: string[]; desiredY: number[] }>();
  for (const link of links) {
    const id = nodeId(link);
    const group = groups.get(id) ?? { linkIds: [], desiredY: [] };
    group.linkIds.push(link.id);
    group.desiredY.push(linkYById.get(link.id) ?? topOffset);
    groups.set(id, group);
  }

  const nodes = [...groups.entries()]
    .map(([id, group]) => ({
      id,
      linkIds: group.linkIds,
      desiredY: group.desiredY.reduce((sum, value) => sum + value, 0) / group.desiredY.length
    }))
    .sort((left, right) => left.desiredY - right.desiredY);

  let previousY = topOffset - minimumGap;
  return nodes.map(({ id, linkIds, desiredY }) => {
    const y = Math.max(desiredY, previousY + minimumGap);
    previousY = y;
    return { id, linkIds, y };
  });
}

/**
 * Produces a Sankey-like three-column layout. Links keep their own payload row,
 * while entity nodes are grouped by ID and placed at the barycenter of all
 * connected rows. This makes one-to-many and many-to-one flow direction visible
 * without duplicating the same entity card for every link.
 */
export function deriveFlowCanvasLayout(
  links: FlowCanvasLayoutLinkInput[],
  options: { topOffset?: number; rowHeight?: number; nodeGap?: number; minimumHeight?: number } = {}
): FlowCanvasLayout {
  const topOffset = options.topOffset ?? 112;
  const rowHeight = options.rowHeight ?? 132;
  const nodeGap = options.nodeGap ?? 102;
  const minimumHeight = options.minimumHeight ?? 420;
  const linkYById = new Map(links.map((link, index) => [link.id, topOffset + index * rowHeight]));
  const sources = resolveNodePositions(links, linkYById, (link) => link.fromNodeId, topOffset, nodeGap);
  const targets = resolveNodePositions(links, linkYById, (link) => link.toNodeId, topOffset, nodeGap);
  const sourceYById = new Map(sources.map((node) => [node.id, node.y]));
  const targetYById = new Map(targets.map((node) => [node.id, node.y]));
  const laidOutLinks = links.map((link) => ({
    id: link.id,
    y: linkYById.get(link.id) ?? topOffset,
    sourceY: sourceYById.get(link.fromNodeId) ?? topOffset,
    targetY: targetYById.get(link.toNodeId) ?? topOffset
  }));
  const maximumY = Math.max(
    topOffset,
    ...laidOutLinks.map((link) => link.y),
    ...sources.map((node) => node.y),
    ...targets.map((node) => node.y)
  );

  return {
    links: laidOutLinks,
    sources,
    targets,
    height: Math.max(minimumHeight, maximumY + rowHeight)
  };
}
