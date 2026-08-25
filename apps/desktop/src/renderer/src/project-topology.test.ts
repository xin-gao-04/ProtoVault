import { describe, expect, it } from "vitest";
import type { WorkspaceProjectTopologyView } from "../../shared/workspace";
import { ALL_TOPOLOGY_FILTERS, filterProjectTopology, projectTopologyStage, topologyFilterOptions } from "./project-topology";

const topology: WorkspaceProjectTopologyView = {
  participants: [
    { id: "project:a", profileId: "a", kind: "c-client", name: "Publisher", projectName: "publisher", transport: "zmq", publishTopicIds: ["state"], subscribeTopicIds: [] },
    { id: "project:b", profileId: "b", kind: "c-client", name: "Subscriber", projectName: "subscriber", transport: "zmq", publishTopicIds: [], subscribeTopicIds: ["state"] },
    { id: "project:c", profileId: "c", kind: "josim-gateway", name: "Observer", projectName: "observer", transport: "zmq", publishTopicIds: [], subscribeTopicIds: ["event"] }
  ],
  flows: [
    { id: "state-flow", contractId: "state", contractName: "AirVehicleState", topicPath: "air/state", typeId: "AirVehicleState", publisherProjectId: "project:a", publisherProjectName: "Publisher", subscriberProjectId: "project:b", subscriberProjectName: "Subscriber", transport: "zmq", publicationPeriodMs: 50, payloadSize: 64, estimatedBandwidthBps: 1280, requiresBridge: false },
    { id: "event-flow", contractId: "event", contractName: "DamageEvent", topicPath: "effects/event", typeId: "DamageEvent", publisherProjectId: "project:b", publisherProjectName: "Subscriber", subscriberProjectId: "project:c", subscriberProjectName: "Observer", transport: "zmq", publicationPeriodMs: 100, payloadSize: 32, estimatedBandwidthBps: 320, requiresBridge: false }
  ],
  issues: []
};

const noFilters = { query: "", publisher: ALL_TOPOLOGY_FILTERS, subscriber: ALL_TOPOLOGY_FILTERS, stage: ALL_TOPOLOGY_FILTERS };

describe("project topology filtering", () => {
  it("classifies common simulation topic stages", () => {
    expect(projectTopologyStage("air/state")).toBe("状态");
    expect(projectTopologyStage("mission/scenario/config")).toBe("配置/场景");
    expect(projectTopologyStage("effects/event")).toBe("事件");
    expect(projectTopologyStage("custom/payload")).toBe("其他");
  });

  it("returns all flows and participants when no filter is active", () => {
    expect(filterProjectTopology(topology, noFilters)).toEqual({ flows: topology.flows, participants: topology.participants });
  });

  it("filters flows and keeps only participating projects", () => {
    const result = filterProjectTopology(topology, { ...noFilters, query: "damage" });
    expect(result.flows.map((flow) => flow.id)).toEqual(["event-flow"]);
    expect(result.participants.map((participant) => participant.name)).toEqual(["Subscriber", "Observer"]);
  });

  it("builds stable filter options", () => {
    expect(topologyFilterOptions(topology.flows)).toEqual({
      publishers: ["Publisher", "Subscriber"],
      subscribers: ["Observer", "Subscriber"],
      stages: ["事件", "状态"]
    });
  });
});
