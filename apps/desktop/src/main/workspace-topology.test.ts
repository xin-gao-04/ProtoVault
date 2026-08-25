import { describe, expect, it } from "vitest";
import type { WorkspaceNetworkMapView, WorkspaceTopicView, WorkspaceTypeView } from "../shared/workspace";
import { buildProjectTopology, buildProtocolOntology } from "./workspace";

const contract: WorkspaceTopicView = {
  id: "contract:state",
  name: "Platform State",
  semanticName: "Platform State",
  contractVersion: "1.0.0",
  status: "approved",
  compatibility: "exact",
  publicationPeriodMs: 20,
  cacheTtlMs: 100,
  topicPath: "afsim.platform.state",
  typeId: "type:platform-state",
  matchMode: "exact",
  wireFormat: "protovault-framed-v1",
  queueDepth: 8,
  overflowPolicy: "latest",
  eligible: true,
  diagnostics: []
};

const type: WorkspaceTypeView = {
  id: "type:platform-state",
  kind: "struct",
  name: "PlatformState",
  qualifiedName: "afsim::PlatformState",
  file: "headers/platform_state.hpp",
  fields: [],
  values: [],
  layout: {
    size: 80,
    alignment: 8,
    dataSize: 80,
    paddingBytes: 0,
    partial: false,
    source: "estimated",
    fields: []
  }
};

function fixtureNetwork(): WorkspaceNetworkMapView {
  return {
    schemaVersion: 2,
    nodes: [],
    links: [],
    bindings: [],
    topics: [contract],
    gatewayProfiles: [],
    clientLibraryProfiles: [
      {
        id: "client:publisher",
        name: "Aircraft Model",
        projectName: "aircraft_model",
        libraryName: "aircraft_topics",
        apiPrefix: "aircraft",
        outputDirectory: "generated/aircraft",
        transport: "zmq",
        publishEndpoint: "tcp://*:5555",
        publishMode: "bind",
        subscribeEndpoint: "tcp://localhost:5556",
        subscribeMode: "connect",
        ioThreads: 1,
        topicSelections: [
          { topicId: contract.id, direction: "publish" },
          { topicId: contract.id, direction: "publish" }
        ]
      },
      {
        id: "client:subscriber",
        name: "Track Processor",
        projectName: "track_processor",
        libraryName: "track_topics",
        apiPrefix: "track",
        outputDirectory: "generated/track",
        transport: "zmq",
        publishEndpoint: "tcp://*:5556",
        publishMode: "bind",
        subscribeEndpoint: "tcp://localhost:5555",
        subscribeMode: "connect",
        ioThreads: 1,
        topicSelections: [
          { topicId: contract.id, direction: "receive" },
          { topicId: contract.id, direction: "receive" }
        ]
      }
    ],
    views: [],
    projectTopology: { participants: [], flows: [], issues: [] }
  };
}

describe("project topology and protocol ontology", () => {
  it("indexes each project-topic membership once even for legacy duplicate selections", () => {
    const topology = buildProjectTopology(fixtureNetwork(), [type]);

    expect(topology.flows).toHaveLength(1);
    expect(topology.flows[0]).toMatchObject({
      contractId: contract.id,
      publisherProjectName: "Aircraft Model",
      subscriberProjectName: "Track Processor",
      payloadSize: 80,
      estimatedBandwidthBps: 4_000,
      requiresBridge: false
    });
    expect(topology.issues).toEqual([]);
  });

  it("emits stable unique ontology objects and relations", () => {
    const ontology = buildProtocolOntology(fixtureNetwork(), [type]);
    const objectIds = ontology.objects.map((object) => object.id);
    const relationIds = ontology.relations.map((relation) => relation.id);

    expect(new Set(objectIds).size).toBe(objectIds.length);
    expect(new Set(relationIds).size).toBe(relationIds.length);
    expect(relationIds.filter((id) => id === `publishes:client:publisher:${contract.id}`)).toHaveLength(1);
    expect(relationIds.filter((id) => id === `subscribes:client:subscriber:${contract.id}`)).toHaveLength(1);
  });
});
