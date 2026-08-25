import type {
  WorkspaceProjectTopologyFlowView,
  WorkspaceProjectTopologyParticipantView,
  WorkspaceProjectTopologyView
} from "../../shared/workspace";

export type ProjectTopologyFilters = {
  query: string;
  publisher: string;
  subscriber: string;
  stage: string;
};

export const ALL_TOPOLOGY_FILTERS = "all";

export function projectTopologyStage(topicPath: string): string {
  const normalized = topicPath.toLocaleLowerCase();
  if (normalized.includes("config") || normalized.includes("scenario")) return "配置/场景";
  if (normalized.includes("command") || normalized.includes("control")) return "指令/控制";
  if (normalized.includes("sensor")) return "传感";
  if (normalized.includes("track")) return "航迹";
  if (normalized.includes("state") || normalized.includes("status")) return "状态";
  if (normalized.includes("event")) return "事件";
  if (normalized.includes("assessment") || normalized.includes("result")) return "评估/结果";
  return "其他";
}

export function topologyFilterOptions(flows: WorkspaceProjectTopologyFlowView[]): {
  publishers: string[];
  subscribers: string[];
  stages: string[];
} {
  return {
    publishers: uniqueSorted(flows.map((flow) => flow.publisherProjectName)),
    subscribers: uniqueSorted(flows.map((flow) => flow.subscriberProjectName)),
    stages: uniqueSorted(flows.map((flow) => projectTopologyStage(flow.topicPath)))
  };
}

export function filterProjectTopology(
  topology: WorkspaceProjectTopologyView,
  filters: ProjectTopologyFilters
): { flows: WorkspaceProjectTopologyFlowView[]; participants: WorkspaceProjectTopologyParticipantView[] } {
  const normalizedQuery = filters.query.trim().toLocaleLowerCase();
  const hasFilter = Boolean(normalizedQuery)
    || filters.publisher !== ALL_TOPOLOGY_FILTERS
    || filters.subscriber !== ALL_TOPOLOGY_FILTERS
    || filters.stage !== ALL_TOPOLOGY_FILTERS;
  const flows = topology.flows.filter((flow) => {
    if (filters.publisher !== ALL_TOPOLOGY_FILTERS && flow.publisherProjectName !== filters.publisher) return false;
    if (filters.subscriber !== ALL_TOPOLOGY_FILTERS && flow.subscriberProjectName !== filters.subscriber) return false;
    if (filters.stage !== ALL_TOPOLOGY_FILTERS && projectTopologyStage(flow.topicPath) !== filters.stage) return false;
    if (!normalizedQuery) return true;
    return [flow.publisherProjectName, flow.subscriberProjectName, flow.contractName, flow.topicPath, flow.transport]
      .some((value) => value.toLocaleLowerCase().includes(normalizedQuery));
  });
  if (!hasFilter) return { flows, participants: topology.participants };
  const visibleProjectNames = new Set(flows.flatMap((flow) => [flow.publisherProjectName, flow.subscriberProjectName]));
  return {
    flows,
    participants: topology.participants.filter((participant) => visibleProjectNames.has(participant.name))
  };
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}
