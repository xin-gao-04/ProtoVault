import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  clearWorkspaceRuntimeCaches,
  createHeader,
  deleteHeader,
  scanWorkspace,
  updateField,
  updateHeaderContent,
  updateWorkspaceIncludePaths
} from "./workspace";

describe("workspace local file scenarios", () => {
  it("rejects single-file opens while preserving empty folders in an empty workspace", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-empty-"));
    try {
      await mkdir(resolve(root, "empty", "nested"), { recursive: true });
      await writeFile(resolve(root, "README.md"), "# not a header\n", "utf8");

      await expect(scanWorkspace(resolve(root, "README.md"))).rejects.toThrow("请选择工作区文件夹");

      const workspace = await scanWorkspace(root);
      expect(workspace.files).toEqual([]);
      expect(workspace.types).toEqual([]);
      expect(workspace.diagnostics).toEqual(expect.arrayContaining([
        expect.objectContaining({ severity: "warning", message: expect.stringContaining("未在该工作区中发现") })
      ]));
      expect(workspace.directories.map((directory) => directory.relativePath)).toEqual(expect.arrayContaining([
        "empty",
        "empty/nested"
      ]));

      const record = JSON.parse(await readFile(resolve(root, ".protocol", "workspace.json"), "utf8")) as {
        counts: { directories: number; headers: number; types: number; diagnostics: number };
        directories: Array<{ path: string }>;
      };
      expect(record.counts.headers).toBe(0);
      expect(record.counts.types).toBe(0);
      expect(record.counts.diagnostics).toBeGreaterThanOrEqual(1);
      expect(record.directories.map((directory) => directory.path)).toEqual(expect.arrayContaining(["empty", "empty/nested"]));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);

  it("scans many local headers and filters generated, vendor, build, and metadata folders", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-many-"));
    try {
      await mkdir(resolve(root, "headers", "module-a"), { recursive: true });
      await mkdir(resolve(root, "headers", "module-b", "empty"), { recursive: true });
      await mkdir(resolve(root, ".protocol", "generated"), { recursive: true });
      await mkdir(resolve(root, "node_modules", "noise"), { recursive: true });
      await mkdir(resolve(root, "vendor", "sdk"), { recursive: true });
      await mkdir(resolve(root, "build-debug", "generated"), { recursive: true });
      await mkdir(resolve(root, "cmake-build-release", "generated"), { recursive: true });

      for (let index = 0; index < 10; index += 1) {
        const module = index % 2 === 0 ? "module-a" : "module-b";
        await writeFile(resolve(root, "headers", module, `packet_${index}.hpp`), `#pragma once
#include <cstdint>
namespace demo::${module.replace("-", "_")} {
struct Packet${index} {
  std::uint32_t id;
  std::uint16_t sequence;
};
}
`, "utf8");
      }
      await writeFile(resolve(root, ".protocol", "generated", "ignored.hpp"), "struct ProtocolGeneratedNoise { int value; };\n", "utf8");
      await writeFile(resolve(root, "node_modules", "noise", "ignored.hpp"), "struct NodeModuleNoise { int value; };\n", "utf8");
      await writeFile(resolve(root, "vendor", "sdk", "ignored.hpp"), "struct VendorNoise { int value; };\n", "utf8");
      await writeFile(resolve(root, "build-debug", "generated", "ignored.hpp"), "struct BuildNoise { int value; };\n", "utf8");
      await writeFile(resolve(root, "cmake-build-release", "generated", "ignored.hpp"), "struct CMakeNoise { int value; };\n", "utf8");

      const progress: string[] = [];
      const workspace = await scanWorkspace(root, {
        onProgress: (event) => progress.push(`${event.phase}:${event.current}/${event.total}`)
      });

      expect(workspace.files).toHaveLength(10);
      expect(workspace.types).toHaveLength(10);
      expect(workspace.files.every((file) => file.relativePath.startsWith("headers/"))).toBe(true);
      expect(workspace.types.map((type) => type.qualifiedName)).toEqual(expect.arrayContaining([
        "demo::module_a::Packet0",
        "demo::module_b::Packet1",
        "demo::module_a::Packet8",
        "demo::module_b::Packet9"
      ]));
      expect(workspace.types.map((type) => type.qualifiedName).join("\n")).not.toContain("Noise");
      expect(workspace.directories.map((directory) => directory.relativePath)).toContain("headers/module-b/empty");
      expect(workspace.directories.map((directory) => directory.relativePath).some((path) => path.startsWith(".protocol"))).toBe(false);
      expect(progress.some((event) => event.startsWith("discover:"))).toBe(true);
      expect(progress.some((event) => event.startsWith("read:10/10"))).toBe(true);
      expect(progress.some((event) => event.startsWith("parse:10/10"))).toBe(true);
      expect(progress.at(-1)).toBe("done:1/1");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 45_000);

  it("reuses unchanged Header parses and invalidates include dependents", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-cache-"));
    try {
      await mkdir(resolve(root, "headers"), { recursive: true });
      await writeFile(resolve(root, "headers", "base.hpp"), `#pragma once
struct BasePacket { int value; };
`, "utf8");
      await writeFile(resolve(root, "headers", "derived.hpp"), `#pragma once
#include "base.hpp"
struct DerivedPacket { BasePacket base; };
`, "utf8");

      await scanWorkspace(root);
      clearWorkspaceRuntimeCaches();
      const cachedMessages: string[] = [];
      const cached = await scanWorkspace(root, {
        onProgress: (event) => {
          if (event.phase === "parse") cachedMessages.push(event.message);
        }
      });
      expect(cached.types.map((type) => type.name)).toEqual(expect.arrayContaining(["BasePacket", "DerivedPacket"]));
      expect(cachedMessages.some((message) => message.includes("复用缓存"))).toBe(true);
      expect(cached.index).toMatchObject({ engine: "sqlite", cacheHits: 2, parsedHeaders: 0, cachedHeaderCount: 2 });

      await writeFile(resolve(root, "headers", "base.hpp"), `#pragma once
struct BasePacket { int value; int sequence; };
`, "utf8");
      const invalidatedMessages: string[] = [];
      const invalidated = await scanWorkspace(root, {
        onProgress: (event) => {
          if (event.phase === "parse") invalidatedMessages.push(event.message);
        }
      });
      expect(invalidated.types.find((type) => type.name === "BasePacket")?.fields.map((field) => field.name)).toContain("sequence");
      expect(invalidatedMessages.some((message) => message.includes("复用缓存"))).toBe(false);
      expect(invalidated.index).toMatchObject({ engine: "sqlite", cacheHits: 0, parsedHeaders: 2, cachedHeaderCount: 2 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);

  it("uses workspace-scoped additional include paths without importing external directories", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-extra-include-workspace-"));
    const dependencyRoot = await mkdtemp(resolve(tmpdir(), "protovault-local-extra-include-dependency-"));
    try {
      await mkdir(resolve(root, "headers"), { recursive: true });
      await mkdir(resolve(dependencyRoot, "sub"), { recursive: true });
      await writeFile(resolve(dependencyRoot, "detail.hpp"), `#pragma once
#include <cstdint>
namespace external {
struct DependencyDetail { std::uint32_t id; };
}
`, "utf8");
      await writeFile(resolve(dependencyRoot, "sub", "detail.hpp"), `#pragma once
namespace external { struct WrongSiblingDetail { int ignored; }; }
`, "utf8");
      await writeFile(resolve(dependencyRoot, "sub", "external_packet.hpp"), `#pragma once
#include <detail.hpp>
namespace external {
struct DependencyPacket { DependencyDetail detail; };
}
`, "utf8");
      await writeFile(resolve(root, "headers", "consumer.hpp"), `#pragma once
#include <sub/external_packet.hpp>
#include <cstdint>
namespace local {
struct ConsumerPacket {
  external::DependencyPacket dependency;
  std::uint32_t sequence;
};
}
`, "utf8");

      const withoutSetting = await scanWorkspace(root);
      expect(withoutSetting.diagnostics.some((diagnostic) => diagnostic.severity === "error" && diagnostic.message.includes("external_packet.hpp"))).toBe(true);

      const relativeDependencyRoot = relative(root, dependencyRoot);
      const configured = await updateWorkspaceIncludePaths({
        workspaceRoot: root,
        includePaths: [relativeDependencyRoot, dependencyRoot]
      });
      expect(configured.additionalIncludePaths).toEqual([relativeDependencyRoot]);
      expect(configured.files.map((file) => file.relativePath)).toEqual(["headers/consumer.hpp"]);
      expect(configured.types.map((type) => type.qualifiedName)).toContain("local::ConsumerPacket");
      expect(configured.diagnostics.some((diagnostic) => diagnostic.severity === "error" && diagnostic.message.includes("external_packet.hpp"))).toBe(false);

      const consumer = configured.types.find((type) => type.qualifiedName === "local::ConsumerPacket");
      const sequence = consumer?.fields.find((field) => field.name === "sequence");
      expect(consumer && sequence).toBeTruthy();
      const edited = await updateField({
        workspaceRoot: root,
        typeId: consumer!.id,
        fieldId: sequence!.id,
        fieldType: "std::uint16_t",
        fieldName: "sequence"
      });
      expect(edited.types.find((type) => type.qualifiedName === "local::ConsumerPacket")?.fields.find((field) => field.name === "sequence")?.type).toBe("std::uint16_t");

      const record = JSON.parse(await readFile(resolve(root, ".protocol", "workspace.json"), "utf8")) as {
        settings: { additionalIncludePaths: string[] };
      };
      expect(record.settings.additionalIncludePaths).toEqual([relativeDependencyRoot]);

      await writeFile(resolve(dependencyRoot, "detail.hpp"), `#pragma once
#include <cstdint>
namespace external {
struct DependencyDetail { std::uint32_t id; std::uint16_t revision; };
}
`, "utf8");
      clearWorkspaceRuntimeCaches();
      const afterExternalChange = await scanWorkspace(root);
      expect(afterExternalChange.index?.parsedHeaders).toBe(1);
      expect(afterExternalChange.types.map((type) => type.qualifiedName)).toContain("local::ConsumerPacket");

      const removed = await updateWorkspaceIncludePaths({ workspaceRoot: root, includePaths: [] });
      expect(removed.additionalIncludePaths).toEqual([]);
      expect(removed.diagnostics.some((diagnostic) => diagnostic.severity === "error" && diagnostic.message.includes("external_packet.hpp"))).toBe(true);

      await expect(updateWorkspaceIncludePaths({
        workspaceRoot: root,
        includePaths: [resolve(root, "missing-include-directory")]
      })).rejects.toThrow("补充依赖路径不存在或不是目录");
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(dependencyRoot, { recursive: true, force: true });
    }
  }, 45_000);

  it("fingerprints the same include target that Clang selects across workspace and external roots", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-include-order-z-workspace-"));
    const dependencyRoot = await mkdtemp(resolve(tmpdir(), "protovault-include-order-a-dependency-"));
    try {
      await mkdir(resolve(root, "headers"), { recursive: true });
      await writeFile(resolve(root, "headers", "detail.hpp"), `#pragma once
namespace collision { struct Detail { int workspaceValue; }; }
`, "utf8");
      await writeFile(resolve(dependencyRoot, "detail.hpp"), `#pragma once
namespace collision { struct Detail { int externalValue; }; }
`, "utf8");
      await writeFile(resolve(dependencyRoot, "wrapper.hpp"), `#pragma once
#include <detail.hpp>
namespace external { struct Wrapper { collision::Detail detail; }; }
`, "utf8");
      await writeFile(resolve(root, "headers", "consumer.hpp"), `#pragma once
#include <wrapper.hpp>
namespace local { struct Consumer { external::Wrapper value; }; }
`, "utf8");

      const configured = await updateWorkspaceIncludePaths({ workspaceRoot: root, includePaths: [dependencyRoot] });
      expect(configured.diagnostics.filter((diagnostic) => diagnostic.severity === "error")).toEqual([]);
      expect(configured.types.map((type) => type.qualifiedName)).toEqual(expect.arrayContaining([
        "collision::Detail",
        "local::Consumer"
      ]));

      clearWorkspaceRuntimeCaches();
      const warm = await scanWorkspace(root);
      expect(warm.index).toMatchObject({ cacheHits: 2, parsedHeaders: 0 });

      await writeFile(resolve(root, "headers", "detail.hpp"), `#pragma once
namespace collision { struct Detail { int workspaceValue; int revision; }; }
`, "utf8");
      clearWorkspaceRuntimeCaches();
      const invalidated = await scanWorkspace(root);
      expect(invalidated.index).toMatchObject({ cacheHits: 0, parsedHeaders: 2 });
      expect(invalidated.types.find((type) => type.qualifiedName === "collision::Detail")?.fields.map((field) => field.name)).toEqual([
        "workspaceValue",
        "revision"
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(dependencyRoot, { recursive: true, force: true });
    }
  }, 45_000);

  it("keeps the last valid in-memory IR when a previously valid Header breaks", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-last-valid-"));
    try {
      await mkdir(resolve(root, "headers"), { recursive: true });
      const headerPath = resolve(root, "headers", "packet.hpp");
      await writeFile(headerPath, "#pragma once\nstruct Packet { int id; };\n", "utf8");
      const valid = await scanWorkspace(root);
      expect(valid.types.find((type) => type.name === "Packet")?.fields.map((field) => field.name)).toEqual(["id"]);

      clearWorkspaceRuntimeCaches();
      await writeFile(headerPath, "#pragma once\nstruct Packet { int id int sequence; };\n", "utf8");
      const broken = await scanWorkspace(root);
      expect(broken.types.find((type) => type.name === "Packet")?.fields.map((field) => field.name)).toEqual(["id"]);
      expect(broken.diagnostics.some((diagnostic) => diagnostic.message.includes("上次有效"))).toBe(true);

      await writeFile(headerPath, "#pragma once\nstruct Packet { int id; int sequence; };\n", "utf8");
      const repaired = await scanWorkspace(root);
      expect(repaired.types.find((type) => type.name === "Packet")?.fields.map((field) => field.name)).toEqual(["id", "sequence"]);
      expect(repaired.diagnostics).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);

  it("cancels an obsolete scan before Clang work continues", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-abort-"));
    try {
      await mkdir(resolve(root, "headers"), { recursive: true });
      await writeFile(resolve(root, "headers", "packet.hpp"), "#pragma once\nstruct Packet { int id; };\n", "utf8");
      const controller = new AbortController();
      const scan = scanWorkspace(root, {
        signal: controller.signal,
        onProgress: (event) => {
          if (event.phase === "parse" && event.current === 0) controller.abort();
        }
      });
      await expect(scan).rejects.toMatchObject({ name: "AbortError", message: expect.stringContaining("取消") });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);

  it("parses std::byte when project headers also load the MSVC type traits library", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-byte-traits-"));
    try {
      await mkdir(resolve(root, "headers"), { recursive: true });
      await writeFile(resolve(root, "headers", "byte_packet.hpp"), `#pragma once
#include <cstddef>
#include <cstdint>
#include <type_traits>
namespace demo {
struct BytePacket {
  std::byte flags;
  std::uint32_t sequence;
};
}
`, "utf8");

      const workspace = await scanWorkspace(root);
      expect(workspace.types.find((type) => type.qualifiedName === "demo::BytePacket")?.fields.map((field) => field.type)).toEqual([
        "std::byte",
        "std::uint32_t"
      ]);
      expect(workspace.diagnostics.map((diagnostic) => diagnostic.message).join("\n")).not.toContain("undeclared identifier 'byte'");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);

  it("recovers a non-self-contained Header through a unique workspace type declaration", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-dependency-recovery-"));
    try {
      await mkdir(resolve(root, "headers"), { recursive: true });
      await writeFile(resolve(root, "headers", "shared.hpp"), "#pragma once\nstruct SharedState { int value; };\n", "utf8");
      await writeFile(resolve(root, "headers", "consumer.hpp"), "#pragma once\nstruct ConsumerState { SharedState state; };\n", "utf8");

      const workspace = await scanWorkspace(root);
      expect(workspace.types.map((type) => type.name)).toEqual(expect.arrayContaining(["SharedState", "ConsumerState"]));
      expect(workspace.diagnostics).toEqual(expect.arrayContaining([
        expect.objectContaining({
          severity: "warning",
          file: resolve(root, "headers", "consumer.hpp"),
          message: expect.stringContaining("Header 依赖恢复")
        })
      ]));
      clearWorkspaceRuntimeCaches();
      const cached = await scanWorkspace(root);
      expect(cached.index).toMatchObject({ engine: "sqlite", cacheHits: 2, parsedHeaders: 0 });
      expect(cached.diagnostics.some((diagnostic) => diagnostic.message.includes("Header 依赖恢复"))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);

  it("reports broken headers without losing valid local protocol files", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-broken-"));
    try {
      await mkdir(resolve(root, "headers"), { recursive: true });
      await writeFile(resolve(root, "headers", "good.hpp"), `#pragma once
#include <cstdint>
namespace demo {
struct GoodPacket {
  std::uint32_t id;
};
}
`, "utf8");
      await writeFile(resolve(root, "headers", "missing_include.hpp"), `#pragma once
#include "does_not_exist.hpp"
namespace demo {
struct MissingIncludePacket {
  std::uint32_t id;
};
}
`, "utf8");
      await writeFile(resolve(root, "headers", "syntax_error.hpp"), `#pragma once
namespace demo {
enum class Broken {
  One = 1
  Two,
};
}
`, "utf8");

      const workspace = await scanWorkspace(root);
      expect(workspace.files.map((file) => file.relativePath).sort()).toEqual([
        "headers/good.hpp",
        "headers/missing_include.hpp",
        "headers/syntax_error.hpp"
      ]);
      expect(workspace.types.map((type) => type.qualifiedName)).toContain("demo::GoodPacket");
      expect(workspace.diagnostics.length).toBeGreaterThanOrEqual(2);
      expect(workspace.diagnostics.map((diagnostic) => diagnostic.file?.replaceAll("\\", "/")).join("\n")).toContain("headers/");
      expect(workspace.diagnostics.map((diagnostic) => diagnostic.message).join("\n")).toMatch(/file not found|missing|expected|error/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);

  it("guards local write operations against path escape and non-header targets", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-guards-"));
    try {
      await expect(createHeader({ workspaceRoot: root, relativePath: "../escape.hpp" })).rejects.toThrow("上级目录");
      await expect(createHeader({ workspaceRoot: root, relativePath: "headers/not-header.txt" })).rejects.toThrow("Header 文件必须使用");

      await createHeader({ workspaceRoot: root, relativePath: "headers/safe.hpp" });
      await mkdir(resolve(root, "docs"), { recursive: true });
      await writeFile(resolve(root, "docs", "notes.txt"), "not a header\n", "utf8");
      await writeFile(resolve(root, "..", "outside-protovault-test.hpp"), "#pragma once\n", "utf8").catch(() => undefined);

      await expect(updateHeaderContent({
        workspaceRoot: root,
        headerPath: resolve(root, "..", "outside-protovault-test.hpp"),
        content: "#pragma once\n"
      })).rejects.toThrow("目标路径必须位于当前工作区内");
      await expect(updateHeaderContent({
        workspaceRoot: root,
        headerPath: resolve(root, "docs", "notes.txt"),
        content: "changed\n"
      })).rejects.toThrow("只能编辑 Header 文件内容");
      await expect(deleteHeader({
        workspaceRoot: root,
        headerPath: resolve(root, "..", "outside-protovault-test.hpp")
      })).rejects.toThrow("目标路径必须位于当前工作区内");

      const safeHeader = await readFile(resolve(root, "headers", "safe.hpp"), "utf8");
      expect(safeHeader).toContain("namespace protovault");
    } finally {
      await rm(resolve(root, "..", "outside-protovault-test.hpp"), { force: true });
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);

  it("handles unicode and spaced header paths as first-class local workspace files", async () => {
    const root = await mkdtemp(resolve(tmpdir(), "protovault-local-unicode-"));
    try {
      await mkdir(resolve(root, "headers", "带 空格"), { recursive: true });
      const headerPath = resolve(root, "headers", "带 空格", "协议.hpp");
      await writeFile(headerPath, `#pragma once
namespace demo::unicode_path {
struct Packet {
  bool ok;
  char code;
};
}
`, "utf8");

      const workspace = await scanWorkspace(root);
      expect(workspace.files.map((file) => file.relativePath)).toEqual(["headers/带 空格/协议.hpp"]);
      const packet = workspace.types.find((type) => type.qualifiedName === "demo::unicode_path::Packet");
      expect(packet?.file).toBe(headerPath);
      expect(packet?.fields.map((field) => [field.name, field.type])).toEqual([["ok", "bool"], ["code", "char"]]);

      const record = JSON.parse(await readFile(resolve(root, ".protocol", "workspace.json"), "utf8")) as {
        headers: Array<{ path: string }>;
      };
      expect(record.headers.map((header) => header.path)).toEqual(["headers/带 空格/协议.hpp"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);
});
