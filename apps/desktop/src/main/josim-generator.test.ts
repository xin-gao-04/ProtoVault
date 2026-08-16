import { afterEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  createGatewayProfile,
  createTopic,
  generateJosimGatewayProject,
  previewJosimGatewayProject,
  previewClientLibraryProject,
  scanWorkspace,
  updateTopic
} from "./workspace";

const roots: string[] = [];
const execFileAsync = promisify(execFile);
const realJosimRoot = process.env.PROTOVAULT_REAL_JOSIM_ROOT?.trim();
const realCmakeGenerator = process.env.PROTOVAULT_CMAKE_GENERATOR?.trim() || "Visual Studio 17 2022";

async function fixture(): Promise<{ root: string; josimRoot: string }> {
  const root = await fs.mkdtemp(join(tmpdir(), "protovault-josim-codegen-"));
  roots.push(root);
  await fs.mkdir(join(root, "headers", "josim"), { recursive: true });
  await fs.writeFile(join(root, "headers", "josim", "realtime_control.hpp"), `#pragma once
#include <cstdint>
namespace josim {
#pragma pack(push, 1)
struct MQMSG_RealTimeRun {
  std::uint32_t seqn;
  double current_time;
};
struct UnsafeMessage {
  const char* text;
};
#pragma pack(pop)
}
`, "utf8");
  const josimRoot = join(root, "fake-josim");
  await fs.mkdir(join(josimRoot, "include", "josim"), { recursive: true });
  await fs.mkdir(join(josimRoot, "cmake"), { recursive: true });
  await fs.writeFile(join(josimRoot, "include", "josim", "JOSimGateway.h"), "#pragma once\n", "utf8");
  await fs.writeFile(join(josimRoot, "cmake", "FindJOSim.cmake"), "# test fixture\n", "utf8");
  return { root, josimRoot };
}

async function checkedInExampleFixture(): Promise<string> {
  const root = await fs.mkdtemp(join(tmpdir(), "protovault-josim-example-"));
  roots.push(root);
  const source = resolve(import.meta.dirname, "../../../../examples/josim-gateway-workspace");
  await fs.cp(join(source, "headers"), join(root, "headers"), { recursive: true });
  await fs.cp(join(source, ".protocol", "network"), join(root, ".protocol", "network"), { recursive: true });
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe("JOSim Gateway project generator", () => {
  it("loads the checked-in real JOSim network, Topic and Gateway scenario", async () => {
    const root = await checkedInExampleFixture();
    const workspace = await scanWorkspace(root);
    expect(workspace.types.map((type) => type.qualifiedName)).toEqual(expect.arrayContaining([
      "josim::MQMSG_HeartbeatPing",
      "josim::MQMSG_RealTimeRun",
      "josim::MQMSG_RealTimeStop",
      "afsim_demo::AirMoverConfig",
      "afsim_demo::AirEntityConfig",
      "afsim_demo::RadarSensorConfig",
      "afsim_demo::WeaponConfig",
      "afsim_demo::GroundTargetConfig",
      "afsim_demo::TargetAssignmentCommand",
      "afsim_demo::WeaponLaunchCommand",
      "afsim_demo::AirEntityState",
      "afsim_demo::GroundTargetState",
      "afsim_demo::WeaponInventoryState",
      "afsim_demo::SensorDetection",
      "afsim_demo::TrackState",
      "afsim_demo::WeaponFlyoutState",
      "afsim_demo::EngagementResult",
      "afsim_demo::DamageAssessment"
    ]));
    expect(workspace.network.topics).toHaveLength(20);
    expect(workspace.network.topics.every((topic) => topic.eligible)).toBe(true);
    const scenarioPath = resolve(import.meta.dirname, "../../../../examples/josim-gateway-workspace/scenario/afsim_demo_parameters.json");
    const scenario = JSON.parse(await fs.readFile(scenarioPath, "utf8")) as {
      topic_samples: Record<string, { direction: "input" | "output"; publisher: string; message: Record<string, unknown> }>;
    };
    const afsimTopics = workspace.network.topics.filter((topic) => topic.topicPath.startsWith("afsim/"));
    expect(Object.keys(scenario.topic_samples).sort()).toEqual(afsimTopics.map((topic) => topic.topicPath).sort());
    for (const [topicPath, sample] of Object.entries(scenario.topic_samples)) {
      const topic = afsimTopics.find((item) => item.topicPath === topicPath)!;
      const type = workspace.types.find((item) => item.id === topic.typeId)!;
      const publisher = workspace.network.clientLibraryProfiles.find((profile) => profile.name === sample.publisher)!;
      expect(Object.keys(sample.message).sort(), topicPath).toEqual(type.fields.map((field) => field.name).sort());
      expect(publisher.topicSelections, topicPath).toContainEqual(expect.objectContaining({ topicId: topic.id, direction: "publish" }));
    }
    expect(workspace.network.bindings.map((binding) => binding.topicPath)).toEqual(["$RTRun", "$RTStop", "$Ping"]);
    expect(workspace.network.gatewayProfiles[0]).toMatchObject({
      name: "Realtime Control Gateway",
      nodeName: "Realtime Control Gateway",
      topicSelections: [
        { topicId: "topic:realtime-run", direction: "receive" },
        { topicId: "topic:realtime-stop", direction: "receive" },
        { topicId: "topic:heartbeat", direction: "publish" }
      ]
    });
    const launchCommand = workspace.types.find((type) => type.qualifiedName === "afsim_demo::WeaponLaunchCommand")!;
    expect(launchCommand.note).toContain("确定性快照");
    expect(launchCommand.fields.find((field) => field.name === "engagement_id")?.note).toContain("相同的交战编号");
    expect(workspace.network.projectTopology.participants).toHaveLength(7);
    expect(workspace.network.projectTopology.flows).toHaveLength(31);
    expect(workspace.network.projectTopology.flows).toEqual(expect.arrayContaining([
      expect.objectContaining({ contractId: "topic:afsim-air-entity-state", publisherProjectName: "AFSIM Air Entity and Sensor Model", subscriberProjectName: "AFSIM Multi Domain Track Processor" }),
      expect.objectContaining({ contractId: "topic:afsim-track-state", publisherProjectName: "AFSIM Multi Domain Track Processor", subscriberProjectName: "AFSIM Weapon and Engagement Model" }),
      expect.objectContaining({ contractId: "topic:afsim-engagement-result", publisherProjectName: "AFSIM Weapon and Engagement Model", subscriberProjectName: "AFSIM Damage Assessment Model" }),
      expect.objectContaining({ contractId: "topic:afsim-damage-assessment", publisherProjectName: "AFSIM Damage Assessment Model", subscriberProjectName: "AFSIM Scenario and C2 Controller" })
    ]));
    const afsimPreview = await previewClientLibraryProject({ workspaceRoot: root, profileId: "client-library-profile:afsim-aircraft-model" });
    expect(afsimPreview.ready).toBe(true);
    expect(afsimPreview.files.find((file) => file.relativePath === "include/afsim_air_topics.h")?.content).toContain("afsim_air_set_air_entity_state");
    expect(afsimPreview.files.find((file) => file.relativePath === "include/afsim_air_topics.h")?.content).toContain("afsim_air_get_weapon_launch_command");
    const preview = await previewJosimGatewayProject({ workspaceRoot: root, profileId: "gateway-profile:realtime-control" });
    expect(preview.ready).toBe(false);
    expect(preview.diagnostics.map((item) => item.message)).toContain("必须配置 JOSim 根目录。");
  }, 30_000);

  it("creates a deterministic project from the real JOSim realtime-run layout and preserves user handlers", async () => {
    const { root, josimRoot } = await fixture();
    let workspace = await scanWorkspace(root);
    const runType = workspace.types.find((type) => type.qualifiedName === "josim::MQMSG_RealTimeRun")!;
    expect(runType.layout).toMatchObject({ size: 12, pack: 1, partial: false });

    workspace = await createTopic({
      workspaceRoot: root,
      name: "JOSim Real Time Run",
      topicPath: "$RTRun",
      typeId: runType.id,
      wireFormat: "raw-struct",
      queueDepth: 256,
      overflowPolicy: "drop-oldest"
    });
    const topic = workspace.network.topics[0];
    expect(topic).toMatchObject({ topicPath: "$RTRun", eligible: true, protocolName: "josim::MQMSG_RealTimeRun" });
    expect(topic.schemaHash).toMatch(/^[a-f0-9]{64}$/);
    workspace = await createTopic({
      workspaceRoot: root,
      name: "JOSim Real Time Run Mirror",
      topicPath: "$RTRun.Mirror",
      typeId: runType.id,
      wireFormat: "protovault-framed-v1",
      queueDepth: 1,
      overflowPolicy: "latest"
    });
    const mirrorTopic = workspace.network.topics.find((item) => item.topicPath === "$RTRun.Mirror")!;

    workspace = await createGatewayProfile({
      workspaceRoot: root,
      name: "Realtime Control Gateway",
      projectName: "josim_realtime_gateway",
      dllName: "realtime_processor",
      cppNamespace: "demo::josim",
      outputDirectory: "generated/protovault/realtime-gateway",
      josimRoot,
      integrationMode: "package",
      gatewayMode: "communication-only",
      subscriberName: "realtime-control",
      workerThreads: 2,
      topicSelections: [
        { topicId: topic.id, direction: "receive" },
        { topicId: mirrorTopic.id, direction: "both" }
      ]
    });
    const profile = workspace.network.gatewayProfiles[0];
    const firstPreview = await previewJosimGatewayProject({ workspaceRoot: root, profileId: profile.id });
    const secondPreview = await previewJosimGatewayProject({ workspaceRoot: root, profileId: profile.id });
    expect(firstPreview.ready).toBe(true);
    expect(secondPreview.files).toEqual(firstPreview.files);
    expect(firstPreview.files.map((file) => file.relativePath)).toContain("processor/user/topic_handlers.cpp");

    const generated = await generateJosimGatewayProject({ workspaceRoot: root, profileId: profile.id });
    expect(generated.writtenFiles).toContain("CMakeLists.txt");
    const handlerPath = join(generated.outputPath, "processor", "user", "topic_handlers.cpp");
    await fs.writeFile(handlerPath, "// custom user handler\n", "utf8");
    const regenerated = await generateJosimGatewayProject({ workspaceRoot: root, profileId: profile.id });
    expect(regenerated.preservedUserFiles).toContain("processor/user/topic_handlers.cpp");
    expect(await fs.readFile(handlerPath, "utf8")).toBe("// custom user handler\n");
    const contracts = await fs.readFile(join(generated.outputPath, "generated", "include", "protovault", "topic_contracts.hpp"), "utf8");
    expect(contracts).toContain("MQMSG_RealTimeRun");
    const descriptorIds = [...contracts.slice(contracts.indexOf("kTopics[]"), contracts.indexOf("kTopicCount")).matchAll(/\{ (0x[a-f0-9]+ULL),/gi)].map((match) => match[1]);
    expect(descriptorIds).toHaveLength(2);
    expect(new Set(descriptorIds).size).toBe(2);
  }, 30_000);

  it("blocks unsafe pointer payloads before any project is written", async () => {
    const { root, josimRoot } = await fixture();
    let workspace = await scanWorkspace(root);
    const unsafe = workspace.types.find((type) => type.qualifiedName === "josim::UnsafeMessage")!;
    workspace = await createTopic({ workspaceRoot: root, name: "Unsafe", topicPath: "unsafe", typeId: unsafe.id });
    const topic = workspace.network.topics[0];
    expect(topic.eligible).toBe(false);
    expect(topic.diagnostics.join(" ")).toContain("不安全");
    await expect(createTopic({
      workspaceRoot: root,
      name: "Unbounded",
      topicPath: "unbounded",
      typeId: unsafe.id,
      queueDepth: 1_000_001
    })).rejects.toThrow("不能超过 1000000");
    await expect(createGatewayProfile({
      workspaceRoot: root,
      name: "Invalid Namespace",
      projectName: "invalid_namespace",
      dllName: "invalid_namespace_processor",
      cppNamespace: "invalid-name",
      outputDirectory: "generated/protovault/invalid-namespace",
      josimRoot,
      subscriberName: "invalid",
      topicSelections: [{ topicId: topic.id, direction: "receive" }]
    })).rejects.toThrow("C++ namespace");
    workspace = await createGatewayProfile({
      workspaceRoot: root,
      name: "Unsafe Gateway",
      projectName: "unsafe_gateway",
      dllName: "unsafe_processor",
      cppNamespace: "demo",
      outputDirectory: "generated/protovault/unsafe",
      josimRoot,
      subscriberName: "unsafe",
      topicSelections: [{ topicId: topic.id, direction: "receive" }]
    });
    const preview = await previewJosimGatewayProject({ workspaceRoot: root, profileId: workspace.network.gatewayProfiles[0].id });
    expect(preview.ready).toBe(false);
    await expect(generateJosimGatewayProject({ workspaceRoot: root, profileId: workspace.network.gatewayProfiles[0].id })).rejects.toThrow("不安全");
    await expect(fs.access(preview.outputPath)).rejects.toThrow();

    await expect(updateTopic({ ...topic, workspaceRoot: root, topicId: topic.id, typeId: unsafe.id })).resolves.toBeDefined();
  }, 30_000);

  it.runIf(Boolean(realJosimRoot))("configures, builds and dispatches a real JOSim-compatible payload", async () => {
    const { root } = await fixture();
    let workspace = await scanWorkspace(root);
    const runType = workspace.types.find((type) => type.qualifiedName === "josim::MQMSG_RealTimeRun")!;
    workspace = await createTopic({
      workspaceRoot: root,
      name: "JOSim Real Time Run",
      topicPath: "$RTRun",
      typeId: runType.id,
      queueDepth: 256,
      overflowPolicy: "drop-oldest"
    });
    const rawTopic = workspace.network.topics[0];
    workspace = await createTopic({
      workspaceRoot: root,
      name: "JOSim Real Time Run Framed",
      topicPath: "$RTRun.Framed",
      typeId: runType.id,
      wireFormat: "protovault-framed-v1",
      queueDepth: 1,
      overflowPolicy: "latest"
    });
    const framedTopic = workspace.network.topics.find((topic) => topic.topicPath === "$RTRun.Framed")!;
    workspace = await createGatewayProfile({
      workspaceRoot: root,
      name: "JOSim Integration Gateway",
      projectName: "josim_integration_gateway",
      dllName: "josim_integration_processor",
      cppNamespace: "protovault::integration",
      outputDirectory: "generated/protovault/josim-integration",
      josimRoot: realJosimRoot!,
      integrationMode: "package",
      gatewayMode: "communication-only",
      subscriberName: "protovault-integration-test",
      workerThreads: 2,
      topicSelections: [
        { topicId: rawTopic.id, direction: "receive" },
        { topicId: framedTopic.id, direction: "both" }
      ]
    });
    const report = await generateJosimGatewayProject({
      workspaceRoot: root,
      profileId: workspace.network.gatewayProfiles[0].id
    });
    const buildPath = join(report.outputPath, "build");
    const commandOptions = { cwd: report.outputPath, maxBuffer: 16 * 1024 * 1024 };
    const previousVcTargetsPath = process.env.VCTargetsPath;
    if (process.platform === "win32") {
      process.env.VCTargetsPath = join(
        process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)",
        "Microsoft Visual Studio", "2022", "BuildTools", "MSBuild", "Microsoft", "VC", "v170"
      ) + "\\";
    }
    try {
      await execFileAsync("cmake", [
        "-S", report.outputPath,
        "-B", buildPath,
        "-G", realCmakeGenerator,
        "-A", "x64",
        `-DJOSIM_ROOT=${realJosimRoot}`,
        "-DBUILD_TESTING=ON"
      ], commandOptions);
      await execFileAsync("cmake", ["--build", buildPath, "--config", "Release", "--parallel"], commandOptions);
      await execFileAsync("ctest", ["--test-dir", buildPath, "-C", "Release", "--output-on-failure"], commandOptions);
    } finally {
      if (previousVcTargetsPath === undefined) delete process.env.VCTargetsPath;
      else process.env.VCTargetsPath = previousVcTargetsPath;
    }
    await expect(fs.access(join(buildPath, "Release", "josim_integration_gateway.exe"))).resolves.toBeUndefined();
    await expect(fs.access(join(buildPath, "Release", "josim_integration_processor.dll"))).resolves.toBeUndefined();
  }, 120_000);
});
