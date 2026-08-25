import { afterEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import {
  createClientLibraryProfile,
  createTopic,
  generateClientLibraryProject,
  previewClientLibraryProject,
  scanWorkspace,
  updateTopic
} from "./workspace";

const execFileAsync = promisify(execFile);
const roots: string[] = [];
const runBuild = process.env.PROTOVAULT_RUN_C_CODEGEN_BUILD === "1";
const cmakeGenerator = process.env.PROTOVAULT_CMAKE_GENERATOR?.trim() || "Visual Studio 17 2022";

async function fixture(): Promise<string> {
  const root = await fs.mkdtemp(join(tmpdir(), "protovault-c-client-"));
  roots.push(root);
  await fs.mkdir(join(root, "headers"), { recursive: true });
  await fs.writeFile(join(root, "headers", "telemetry.hpp"), `#pragma once
#include <cstdint>
namespace demo {
enum class Health : std::uint8_t { Good = 0, Bad = 1 };
#pragma pack(push, 1)
struct Telemetry {
  std::uint32_t sequence;
  float value;
  Health health;
};
#pragma pack(pop)
}
`, "utf8");
  return root;
}

async function compileMockProject(outputPath: string): Promise<void> {
  const buildPath = join(outputPath, "build-mock");
  const args = ["-S", outputPath, "-B", buildPath, "-G", cmakeGenerator, "-DPV_TRANSPORT=mock", "-DBUILD_TESTING=ON"];
  if (process.platform === "win32") args.push("-A", "x64");
  const previousVcTargetsPath = process.env.VCTargetsPath;
  if (process.platform === "win32") {
    process.env.VCTargetsPath = join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Microsoft Visual Studio", "2022", "BuildTools", "MSBuild", "Microsoft", "VC", "v170") + "\\";
  }
  try {
    await execFileAsync("cmake", args, { cwd: outputPath, maxBuffer: 16 * 1024 * 1024 });
    await execFileAsync("cmake", ["--build", buildPath, "--config", "Release", "--parallel"], { cwd: outputPath, maxBuffer: 16 * 1024 * 1024 });
    await execFileAsync("ctest", ["--test-dir", buildPath, "-C", "Release", "--output-on-failure"], { cwd: outputPath, maxBuffer: 16 * 1024 * 1024 });
  } finally {
    if (previousVcTargetsPath === undefined) delete process.env.VCTargetsPath;
    else process.env.VCTargetsPath = previousVcTargetsPath;
  }
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe("C client library generator", () => {
  it("prevents accidental duplicate semantic contracts while allowing an explicit new version", async () => {
    const root = await fixture();
    let workspace = await scanWorkspace(root);
    const type = workspace.types.find((item) => item.qualifiedName === "demo::Telemetry")!;
    workspace = await createTopic({
      workspaceRoot: root,
      name: "Telemetry State",
      semanticName: "telemetry_state",
      topicPath: "telemetry/state",
      typeId: type.id,
      contractVersion: "1.0.0"
    });
    const current = workspace.network.topics[0];

    await expect(createTopic({
      workspaceRoot: root,
      name: "Telemetry Duplicate",
      semanticName: "Telemetry-State",
      topicPath: "telemetry/duplicate",
      typeId: type.id,
      contractVersion: "1.0.0"
    })).rejects.toThrow("数据结构已绑定同语义 DataContract");

    workspace = await createTopic({
      workspaceRoot: root,
      name: "Telemetry State v1.1",
      semanticName: "telemetry_state",
      topicPath: "telemetry/state/v1_1",
      typeId: type.id,
      contractVersion: "1.1.0",
      supersedesContractId: current.id
    });
    expect(workspace.network.topics).toEqual(expect.arrayContaining([
      expect.objectContaining({ contractVersion: "1.1.0", supersedesContractId: current.id })
    ]));

    workspace = await createTopic({ workspaceRoot: root, name: "平台状态", semanticName: "平台状态", topicPath: "telemetry/platform-state", typeId: type.id });
    await expect(createTopic({ workspaceRoot: root, name: "平台指令", semanticName: "平台指令", topicPath: "telemetry/platform-command", typeId: type.id })).resolves.toBeDefined();
  });

  it("generates a transport-neutral typed cache library with a ZMQ adapter", async () => {
    const root = await fixture();
    let workspace = await scanWorkspace(root);
    const type = workspace.types.find((item) => item.qualifiedName === "demo::Telemetry")!;
    workspace = await createTopic({
      workspaceRoot: root,
      name: "Telemetry State",
      semanticName: "telemetry_state",
      topicPath: "simulation/telemetry/state",
      typeId: type.id,
      contractVersion: "1.0.0",
      status: "approved",
      compatibility: "exact",
      owner: "simulation-platform",
      unitSystem: "SI",
      timeSemantics: "wall-clock receive time",
      publicationPeriodMs: 20,
      cacheTtlMs: 500,
      wireFormat: "protovault-framed-v1",
      queueDepth: 1,
      overflowPolicy: "latest"
    });
    const contract = workspace.network.topics[0];
    expect(contract).toMatchObject({ semanticName: "telemetry_state", status: "approved", publicationPeriodMs: 20 });

    workspace = await createClientLibraryProfile({
      workspaceRoot: root,
      name: "Telemetry C Client",
      projectName: "telemetry_client_project",
      libraryName: "telemetry_client",
      apiPrefix: "tlm",
      outputDirectory: "generated/telemetry-client",
      transport: "zmq",
      publishEndpoint: "tcp://*:5556",
      publishMode: "bind",
      subscribeEndpoint: "tcp://127.0.0.1:5556",
      subscribeMode: "connect",
      ioThreads: 1,
      topicSelections: [{ topicId: contract.id, direction: "both" }]
    });
    const profile = workspace.network.clientLibraryProfiles[0];
    expect(workspace.network.ontology?.objects).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: contract.id, kind: "data-contract", version: "1.0.0", status: "approved" }),
      expect.objectContaining({ id: profile.id, kind: "client-library-profile" }),
      expect.objectContaining({ id: "transport:zmq", kind: "transport-adapter" })
    ]));
    expect(workspace.network.ontology?.relations).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "binds-type", fromId: contract.id, toId: type.id }),
      expect.objectContaining({ kind: "uses-transport", fromId: profile.id, toId: "transport:zmq" }),
      expect.objectContaining({ kind: "publishes", fromId: profile.id, toId: contract.id }),
      expect.objectContaining({ kind: "subscribes", fromId: profile.id, toId: contract.id })
    ]));
    const preview = await previewClientLibraryProject({ workspaceRoot: root, profileId: profile.id });
    expect(preview.ready).toBe(true);
    expect(preview.files.map((file) => file.relativePath)).toEqual(expect.arrayContaining([
      "include/tlm_topics.h",
      "src/tlm_runtime.c",
      "src/transports/tlm_transport_zmq.c",
      "src/transports/tlm_transport_mock.c"
    ]));
    expect(preview.files.every((file) => !file.content.includes("\n+"))).toBe(true);
    expect(preview.files.find((file) => file.relativePath === "include/tlm_topics.h")?.content).toContain("tlm_set_telemetry_state");
    expect(preview.files.find((file) => file.relativePath === "include/tlm_topics.h")?.content).toContain("tlm_get_telemetry_state");
    expect(preview.files.find((file) => file.relativePath === "src/tlm_runtime.c")?.content).toContain("client->mutex_initialized = 1");

    const report = await generateClientLibraryProject({ workspaceRoot: root, profileId: profile.id });
    expect(report.writtenFiles).toContain("CMakeLists.txt");
    await expect(fs.access(join(report.outputPath, "include", "tlm_contracts.h"))).resolves.toBeUndefined();

    if (runBuild) {
      await compileMockProject(report.outputPath);
    }
  }, runBuild ? 120_000 : 30_000);

  it("generates every checked-in AFSIM-style project profile from the complete scenario", async () => {
    const root = await fs.mkdtemp(join(tmpdir(), "protovault-afsim-client-"));
    roots.push(root);
    const exampleRoot = resolve(import.meta.dirname, "../../../../examples/josim-gateway-workspace");
    await fs.cp(join(exampleRoot, "headers"), join(root, "headers"), { recursive: true });
    await fs.cp(join(exampleRoot, ".protocol", "network"), join(root, ".protocol", "network"), { recursive: true });
    const workspace = await scanWorkspace(root);
    expect(workspace.network.clientLibraryProfiles).toHaveLength(6);
    expect(workspace.network.projectTopology.flows).toHaveLength(31);
    const reports = new Map<string, Awaited<ReturnType<typeof generateClientLibraryProject>>>();
    for (const profile of workspace.network.clientLibraryProfiles) {
      const profilePreview = await previewClientLibraryProject({ workspaceRoot: root, profileId: profile.id });
      expect(profilePreview.ready, profile.name).toBe(true);
      expect(profilePreview.files.map((file) => file.relativePath), profile.name).toEqual(expect.arrayContaining([
        "CMakeLists.txt",
        `include/${profile.apiPrefix}_contracts.h`,
        `include/${profile.apiPrefix}_topics.h`,
        `src/${profile.apiPrefix}_runtime.c`,
        `src/transports/${profile.apiPrefix}_transport_zmq.c`,
        `src/transports/${profile.apiPrefix}_transport_mock.c`
      ]));
      const profileReport = await generateClientLibraryProject({ workspaceRoot: root, profileId: profile.id });
      reports.set(profile.id, profileReport);
      await expect(fs.access(join(profileReport.outputPath, "include", `${profile.apiPrefix}_topics.h`))).resolves.toBeUndefined();
      if (runBuild) await compileMockProject(profileReport.outputPath);
    }
    const preview = await previewClientLibraryProject({ workspaceRoot: root, profileId: "client-library-profile:afsim-controller" });
    expect(preview.files.find((file) => file.relativePath === "include/afsim_ctrl_contracts.h")?.content).toContain("position_covariance[9]");
    expect(preview.files.find((file) => file.relativePath === "include/afsim_ctrl_topics.h")?.content).toContain("afsim_ctrl_set_weapon_launch_command");
    expect(preview.files.find((file) => file.relativePath === "include/afsim_ctrl_topics.h")?.content).toContain("afsim_ctrl_get_damage_assessment");
    const report = reports.get("client-library-profile:afsim-controller")!;
    await expect(fs.access(join(report.outputPath, "include", "afsim_ctrl_topics.h"))).resolves.toBeUndefined();
  }, runBuild ? 180_000 : 90_000);

  it("enforces review and approval immutability", async () => {
    const root = await fixture();
    let workspace = await scanWorkspace(root);
    const type = workspace.types.find((item) => item.qualifiedName === "demo::Telemetry")!;
    workspace = await createTopic({ workspaceRoot: root, name: "Telemetry", topicPath: "telemetry", typeId: type.id, owner: "team", status: "draft" });
    let contract = workspace.network.topics[0];
    workspace = await updateTopic({ ...contract, workspaceRoot: root, topicId: contract.id, status: "review" });
    contract = workspace.network.topics[0];
    await expect(updateTopic({ ...contract, workspaceRoot: root, topicId: contract.id, topicPath: "telemetry/changed" })).rejects.toThrow("内容冻结");
    workspace = await updateTopic({ ...contract, workspaceRoot: root, topicId: contract.id, status: "approved" });
    contract = workspace.network.topics[0];
    await expect(updateTopic({ ...contract, workspaceRoot: root, topicId: contract.id, publicationPeriodMs: 1 })).rejects.toThrow("内容冻结");
    await expect(updateTopic({ ...contract, workspaceRoot: root, topicId: contract.id, status: "deprecated" })).resolves.toBeDefined();
  }, 30_000);
});
