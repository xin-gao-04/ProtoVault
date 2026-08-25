export interface ProtocolGraphMotionPolicy {
  continuousProjection: boolean;
  maxSimulationFrames: number;
  stableFrameTarget: number;
  settleVelocity: number;
}

export const CONTINUOUS_GRAPH_NODE_LIMIT = 80;

export function protocolGraphMotionPolicy(nodeCount: number): ProtocolGraphMotionPolicy {
  if (nodeCount <= CONTINUOUS_GRAPH_NODE_LIMIT) {
    return { continuousProjection: true, maxSimulationFrames: 420, stableFrameTarget: 24, settleVelocity: 0.035 };
  }
  if (nodeCount <= 240) {
    return { continuousProjection: false, maxSimulationFrames: 180, stableFrameTarget: 18, settleVelocity: 0.055 };
  }
  return { continuousProjection: false, maxSimulationFrames: 90, stableFrameTarget: 12, settleVelocity: 0.08 };
}

export function shouldSettleProtocolGraph(
  policy: ProtocolGraphMotionPolicy,
  simulationFrames: number,
  stableFrames: number
): boolean {
  return simulationFrames >= policy.maxSimulationFrames || stableFrames >= policy.stableFrameTarget;
}
