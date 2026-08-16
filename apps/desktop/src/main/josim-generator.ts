import { createHash, randomUUID } from "node:crypto";
import { existsSync, promises as fs } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import type {
  GatewayGenerationFile,
  GatewayGenerationPreview,
  GeneratedGatewayProjectReport,
  WorkspaceGatewayProfileView,
  WorkspaceGatewayTopicSelection,
  WorkspaceTopicView,
  WorkspaceTypeView,
  WorkspaceView
} from "../shared/workspace";

type GenerationDiagnostic = GatewayGenerationPreview["diagnostics"][number];

const UNSAFE_FIELD_TYPE = /(?:\*|&&?|\bstd\s*::\s*(?:string|wstring|vector|map|unordered_map|list|deque|set|function|unique_ptr|shared_ptr)\b)/;

function normalizeSlash(value: string): string {
  return value.replaceAll("\\", "/");
}

function cleanIdentifier(value: string, fallback: string): string {
  const normalized = value.trim().replace(/[^A-Za-z0-9_]+/g, "_").replace(/^([^A-Za-z_])/, "_$1");
  return normalized || fallback;
}

function cppStringLiteral(value: string): string {
  return JSON.stringify(value).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
}

function cppCommentText(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replaceAll("*/", "* /").trim();
}

function pascalIdentifier(value: string, fallback: string): string {
  const words = value.trim().split(/[^A-Za-z0-9]+/).filter(Boolean);
  const result = words.map((word) => `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`).join("");
  return cleanIdentifier(result, fallback);
}

function namespaceParts(value: string): string[] {
  return value.split("::").map((part) => cleanIdentifier(part, "generated")).filter(Boolean);
}

function openNamespaces(parts: string[]): string {
  return parts.map((part) => `namespace ${part} {`).join("\n");
}

function closeNamespaces(parts: string[]): string {
  return [...parts].reverse().map((part) => `} // namespace ${part}`).join("\n");
}

export function protocolSchemaHash(type: WorkspaceTypeView): string {
  const canonical = {
    qualifiedName: type.qualifiedName,
    kind: type.kind,
    pack: type.pack ?? null,
    underlyingType: type.underlyingType ?? null,
    size: type.layout?.size ?? null,
    alignment: type.layout?.alignment ?? null,
    fields: type.fields.map((field) => ({
      name: field.name,
      type: field.canonicalType ?? field.type,
      bitField: Boolean(field.bitField),
      offset: type.layout?.fields.find((layout) => layout.fieldId === field.id)?.offset ?? null,
      size: type.layout?.fields.find((layout) => layout.fieldId === field.id)?.size ?? null
    })),
    values: type.values.map((value) => ({ name: value.name, value: value.value ?? null }))
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export function protocolGenerationDiagnostics(type: WorkspaceTypeView | undefined): string[] {
  if (!type) return ["Topic 引用的协议类型不存在。"];
  const diagnostics: string[] = [];
  if (type.kind !== "struct") diagnostics.push("当前只支持为 struct 生成 JOSim Topic 代码。");
  if (!type.layout || type.layout.size === undefined) diagnostics.push("协议缺少确定的 sizeof 布局。");
  if (type.layout?.partial) diagnostics.push("协议布局不完整，不能安全地进行字节级传输。");
  if (type.fields.length === 0) diagnostics.push("协议没有可传输字段。");
  for (const field of type.fields) {
    const canonical = field.canonicalType ?? field.type;
    if (field.bitField) diagnostics.push(`字段 ${field.name} 是位域，首版生成器不支持。`);
    if (UNSAFE_FIELD_TYPE.test(canonical)) diagnostics.push(`字段 ${field.name} 使用不安全的运行期类型：${canonical}。`);
    if (/\[\s*\]$/.test(canonical)) diagnostics.push(`字段 ${field.name} 是柔性数组，无法确定载荷大小。`);
    const layout = type.layout?.fields.find((item) => item.fieldId === field.id);
    if (layout && !layout.supported) diagnostics.push(`字段 ${field.name} 的布局不受支持：${layout.reason ?? "未知原因"}。`);
  }
  return [...new Set(diagnostics)];
}

function topicIdLiteral(topic: WorkspaceTopicView): string {
  const hash = createHash("sha256").update(`protovault-topic-v1\0${topic.id}\0${topic.topicPath}`).digest("hex");
  return `0x${hash.slice(0, 16)}ULL`;
}

function topicSymbol(topic: WorkspaceTopicView): string {
  return pascalIdentifier(topic.name || topic.topicPath, "Topic");
}

function relativeHeader(workspace: WorkspaceView, type: WorkspaceTypeView): string | null {
  const path = normalizeSlash(relative(workspace.rootPath, type.file));
  return path.startsWith("../") || path === ".." ? null : path;
}

function selectedTopics(workspace: WorkspaceView, profile: WorkspaceGatewayProfileView): Array<{
  topic: WorkspaceTopicView;
  type: WorkspaceTypeView;
  selection: WorkspaceGatewayTopicSelection;
}> {
  const topicById = new Map(workspace.network.topics.map((topic) => [topic.id, topic]));
  const typeById = new Map(workspace.types.map((type) => [type.id, type]));
  return profile.topicSelections.flatMap((selection) => {
    const topic = topicById.get(selection.topicId);
    const type = topic ? typeById.get(topic.typeId) : undefined;
    return topic && type ? [{ topic, type, selection }] : [];
  });
}

function renderContracts(workspace: WorkspaceView, profile: WorkspaceGatewayProfileView, topics: ReturnType<typeof selectedTopics>): string {
  const includes = [...new Set(topics.map(({ type }) => relativeHeader(workspace, type)).filter((path): path is string => Boolean(path)))].sort();
  const parts = namespaceParts(profile.cppNamespace);
  const overflowPolicies: Record<WorkspaceTopicView["overflowPolicy"], string> = {
    latest: "OverflowPolicy::Latest",
    "drop-oldest": "OverflowPolicy::DropOldest",
    "drop-newest": "OverflowPolicy::DropNewest",
    reject: "OverflowPolicy::Reject"
  };
  const descriptors = topics.map(({ topic, type }) => `  { ${topicIdLiteral(topic)}, ${cppStringLiteral(topic.topicPath)}, ${cppStringLiteral(type.qualifiedName)}, ${cppStringLiteral(topic.schemaHash ?? "")}, ${type.layout?.size ?? 0}u, ${topic.matchMode === "prefix" ? "true" : "false"}, ${topic.wireFormat === "protovault-framed-v1" ? "true" : "false"}, ${topic.queueDepth}u, ${overflowPolicies[topic.overflowPolicy]} }`).join(",\n");
  return `#pragma once

#include <cstddef>
#include <cstdint>
${includes.map((path) => `#include "${path}"`).join("\n")}

${openNamespaces(parts)}

enum class OverflowPolicy {
  Latest,
  DropOldest,
  DropNewest,
  Reject
};

struct TopicDescriptor {
  std::uint64_t id;
  const char* path;
  const char* type_name;
  const char* schema_hash;
  std::size_t payload_size;
  bool prefix_match;
  bool framed;
  std::size_t queue_depth;
  OverflowPolicy overflow_policy;
};

static const TopicDescriptor kTopics[] = {
${descriptors}
};

static const std::size_t kTopicCount = sizeof(kTopics) / sizeof(kTopics[0]);

${topics.map(({ topic, type }) => `struct ${topicSymbol(topic)}Topic {
  typedef ${type.qualifiedName} Payload;
  static std::uint64_t Id() { return ${topicIdLiteral(topic)}; }
  static const char* Path() { return ${cppStringLiteral(topic.topicPath)}; }
  static const char* SchemaHash() { return ${cppStringLiteral(topic.schemaHash ?? "")}; }
};`).join("\n\n")}

${closeNamespaces(parts)}
`;
}

function renderProcessorApi(): string {
  return `#pragma once

#include <cstddef>
#include <cstdint>

#if defined(_WIN32)
#  if defined(PV_PROCESSOR_BUILD)
#    define PV_PROCESSOR_API __declspec(dllexport)
#  else
#    define PV_PROCESSOR_API __declspec(dllimport)
#  endif
#else
#  define PV_PROCESSOR_API __attribute__((visibility("default")))
#endif

extern "C" {

struct PVHostApiV1 {
  std::uint32_t abi_version;
  void* context;
  int (*publish)(void* context, std::uint64_t topic_id, const void* payload, std::size_t payload_size);
};

struct PVMessageContextV1 {
  std::uint32_t abi_version;
  std::uint64_t topic_id;
  const char* topic_path;
  const char* schema_hash;
  std::uint64_t sequence;
  const PVHostApiV1* host;
};

struct PVProcessorHandle;

PV_PROCESSOR_API int pv_processor_create(const PVHostApiV1* host, PVProcessorHandle** processor);
PV_PROCESSOR_API int pv_processor_on_message(PVProcessorHandle* processor, const PVMessageContextV1* context, const void* payload, std::size_t payload_size);
PV_PROCESSOR_API void pv_processor_stop(PVProcessorHandle* processor);
PV_PROCESSOR_API void pv_processor_destroy(PVProcessorHandle* processor);

}
`;
}

function renderHandlerHeader(profile: WorkspaceGatewayProfileView, topics: ReturnType<typeof selectedTopics>): string {
  const parts = namespaceParts(profile.cppNamespace);
  const receive = topics.filter(({ selection }) => selection.direction === "receive" || selection.direction === "both");
  return `#pragma once

#include "protovault/processor_api.h"
#include "protovault/topic_contracts.hpp"

${openNamespaces(parts)}

class TopicHandlers {
public:
${receive.length ? receive.map(({ topic, type }) => `  void On${topicSymbol(topic)}(const ${type.qualifiedName}& value, const PVMessageContextV1& context);`).join("\n") : "  void OnIdle();"}
};

${closeNamespaces(parts)}
`;
}

function renderHandlerSource(profile: WorkspaceGatewayProfileView, topics: ReturnType<typeof selectedTopics>): string {
  const parts = namespaceParts(profile.cppNamespace);
  const receive = topics.filter(({ selection }) => selection.direction === "receive" || selection.direction === "both");
  const bodies = receive.length ? receive.map(({ topic, type }) => `void TopicHandlers::On${topicSymbol(topic)}(const ${type.qualifiedName}& value, const PVMessageContextV1& context) {
  // USER CODE: 在这里处理 ${cppCommentText(topic.topicPath)}。该文件在重新生成时不会被覆盖。
  (void)value;
  (void)context;
}`).join("\n\n") : `void TopicHandlers::OnIdle() {
  // USER CODE: 当前 Profile 没有接收 Topic。
}`;
  return `#include "topic_handlers.hpp"

${openNamespaces(parts)}

${bodies}

${closeNamespaces(parts)}
`;
}

function renderProcessorExports(profile: WorkspaceGatewayProfileView, topics: ReturnType<typeof selectedTopics>): string {
  const ns = namespaceParts(profile.cppNamespace).join("::");
  const receive = topics.filter(({ selection }) => selection.direction === "receive" || selection.direction === "both");
  const cases = receive.map(({ topic, type }) => `    case ${topicIdLiteral(topic)}: {
      if (payload_size != sizeof(${type.qualifiedName})) return -3;
      ${type.qualifiedName} value;
      std::memcpy(&value, payload, sizeof(value));
      processor->handlers.On${topicSymbol(topic)}(value, *context);
      return 0;
    }`).join("\n");
  return `#define PV_PROCESSOR_BUILD
#include "protovault/processor_api.h"
#include "topic_handlers.hpp"

#include <cstring>
#include <new>

struct PVProcessorHandle {
  const PVHostApiV1* host;
  ${ns}::TopicHandlers handlers;
};

extern "C" PV_PROCESSOR_API int pv_processor_create(const PVHostApiV1* host, PVProcessorHandle** processor) {
  if (!host || host->abi_version != 1 || !processor) return -1;
  *processor = new (std::nothrow) PVProcessorHandle{host, ${ns}::TopicHandlers()};
  return *processor ? 0 : -2;
}

extern "C" PV_PROCESSOR_API int pv_processor_on_message(PVProcessorHandle* processor, const PVMessageContextV1* context, const void* payload, std::size_t payload_size) {
  if (!processor || !context || !payload) return -1;
  switch (context->topic_id) {
${cases}
    default: return -2;
  }
}

extern "C" PV_PROCESSOR_API void pv_processor_stop(PVProcessorHandle* processor) {
  (void)processor;
}

extern "C" PV_PROCESSOR_API void pv_processor_destroy(PVProcessorHandle* processor) {
  delete processor;
}
`;
}

function renderGatewayHost(profile: WorkspaceGatewayProfileView, topics: ReturnType<typeof selectedTopics>): string {
  const ns = namespaceParts(profile.cppNamespace).join("::");
  const receive = topics.filter(({ selection }) => selection.direction === "receive" || selection.direction === "both");
  const subscribe = receive.map(({ topic }) => `  rc = mq->Subscribe(${cppStringLiteral(topic.topicPath)}, std::strlen(${cppStringLiteral(topic.topicPath)}), ${cppStringLiteral(profile.subscriberName)}, [&runtime](const void* topic, std::size_t topic_size, const void* data, std::size_t data_size) {
    runtime.Enqueue(topic, topic_size, data, data_size);
  });
  if (rc != 0) { std::cerr << ${cppStringLiteral(`Subscribe failed: ${topic.topicPath}, rc=`)} << rc << std::endl; return 20 + -rc; }`).join("\n");
  const unsubscribe = receive.map(({ topic }) => `  mq->Unsubscribe(${cppStringLiteral(topic.topicPath)}, std::strlen(${cppStringLiteral(topic.topicPath)}), ${cppStringLiteral(profile.subscriberName)});`).join("\n");
  return `#include <josim/JOSimGateway.h>

#include "protovault/processor_api.h"
#include "protovault/topic_contracts.hpp"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <csignal>
#include <cstring>
#include <deque>
#include <iostream>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#if defined(_WIN32)
#include <windows.h>
#else
#include <dlfcn.h>
#endif

namespace {
std::atomic<bool> g_stop(false);
void OnSignal(int) { g_stop.store(true); }

typedef int (*CreateProcessorFn)(const PVHostApiV1*, PVProcessorHandle**);
typedef int (*OnMessageFn)(PVProcessorHandle*, const PVMessageContextV1*, const void*, std::size_t);
typedef void (*StopProcessorFn)(PVProcessorHandle*);
typedef void (*DestroyProcessorFn)(PVProcessorHandle*);

struct Plugin {
#if defined(_WIN32)
  HMODULE handle;
#else
  void* handle;
#endif
  CreateProcessorFn create;
  OnMessageFn on_message;
  StopProcessorFn stop;
  DestroyProcessorFn destroy;
};

void* FindSymbol(Plugin& plugin, const char* name) {
#if defined(_WIN32)
  return reinterpret_cast<void*>(GetProcAddress(plugin.handle, name));
#else
  return dlsym(plugin.handle, name);
#endif
}

bool LoadPlugin(const char* path, Plugin& plugin) {
#if defined(_WIN32)
  plugin.handle = LoadLibraryA(path);
#else
  plugin.handle = dlopen(path, RTLD_NOW);
#endif
  if (!plugin.handle) return false;
  plugin.create = reinterpret_cast<CreateProcessorFn>(FindSymbol(plugin, "pv_processor_create"));
  plugin.on_message = reinterpret_cast<OnMessageFn>(FindSymbol(plugin, "pv_processor_on_message"));
  plugin.stop = reinterpret_cast<StopProcessorFn>(FindSymbol(plugin, "pv_processor_stop"));
  plugin.destroy = reinterpret_cast<DestroyProcessorFn>(FindSymbol(plugin, "pv_processor_destroy"));
  return plugin.create && plugin.on_message && plugin.stop && plugin.destroy;
}

void UnloadPlugin(Plugin& plugin) {
  if (!plugin.handle) return;
#if defined(_WIN32)
  FreeLibrary(plugin.handle);
#else
  dlclose(plugin.handle);
#endif
  plugin.handle = 0;
}

#pragma pack(push, 1)
struct FrameHeaderV1 {
  std::uint32_t magic;
  std::uint16_t version;
  std::uint16_t header_size;
  std::uint64_t topic_id;
  std::uint32_t payload_size;
  unsigned char schema_hash[32];
};
#pragma pack(pop)

static const std::uint32_t kFrameMagic = 0x31564650u; // "PVF1" in little endian.

int HexNibble(char value) {
  if (value >= '0' && value <= '9') return value - '0';
  if (value >= 'a' && value <= 'f') return value - 'a' + 10;
  if (value >= 'A' && value <= 'F') return value - 'A' + 10;
  return -1;
}

bool DecodeSchemaHash(const char* source, unsigned char output[32]) {
  if (!source || std::strlen(source) != 64u) return false;
  for (std::size_t i = 0; i < 32u; ++i) {
    const int high = HexNibble(source[i * 2u]);
    const int low = HexNibble(source[i * 2u + 1u]);
    if (high < 0 || low < 0) return false;
    output[i] = static_cast<unsigned char>((high << 4) | low);
  }
  return true;
}

bool TopicMatches(const std::string& actual, const ${ns}::TopicDescriptor& descriptor) {
  if (!descriptor.prefix_match) return actual == descriptor.path;
  const std::size_t prefix_size = std::strlen(descriptor.path);
  return actual.size() >= prefix_size && actual.compare(0u, prefix_size, descriptor.path) == 0;
}

struct QueuedMessage {
  std::uint64_t topic_id;
  std::string topic_path;
  std::string schema_hash;
  std::uint64_t sequence;
  std::vector<unsigned char> payload;
};

class Runtime {
public:
  Runtime(josim::MQ* mq, Plugin* plugin, PVProcessorHandle* processor)
      : mq_(mq), plugin_(plugin), processor_(processor), host_api_{1u, this, &Runtime::PublishThunk}, stopping_(false), sequence_(0) {}

  void SetProcessor(PVProcessorHandle* processor) { processor_ = processor; }

  void Start(std::size_t worker_count) {
    for (std::size_t i = 0; i < worker_count; ++i) workers_.push_back(std::thread(&Runtime::Worker, this));
  }

  void Stop() {
    {
      std::lock_guard<std::mutex> lock(mutex_);
      stopping_ = true;
    }
    cv_.notify_all();
    for (std::size_t i = 0; i < workers_.size(); ++i) if (workers_[i].joinable()) workers_[i].join();
  }

  bool Enqueue(const void* topic, std::size_t topic_size, const void* data, std::size_t data_size) {
    const std::string path(static_cast<const char*>(topic), topic_size);
    const ${ns}::TopicDescriptor* descriptor = 0;
    for (std::size_t i = 0; i < ${ns}::kTopicCount; ++i) {
      if (TopicMatches(path, ${ns}::kTopics[i])) { descriptor = &${ns}::kTopics[i]; break; }
    }
    if (!descriptor) return false;
    const unsigned char* payload = static_cast<const unsigned char*>(data);
    std::size_t payload_size = data_size;
    if (descriptor->framed) {
      if (data_size < sizeof(FrameHeaderV1)) return false;
      FrameHeaderV1 header;
      std::memcpy(&header, data, sizeof(header));
      unsigned char expected_hash[32];
      if (header.magic != kFrameMagic || header.version != 1u || header.header_size != sizeof(FrameHeaderV1)
          || header.topic_id != descriptor->id || header.payload_size != descriptor->payload_size
          || data_size != sizeof(FrameHeaderV1) + header.payload_size
          || !DecodeSchemaHash(descriptor->schema_hash, expected_hash)
          || std::memcmp(header.schema_hash, expected_hash, sizeof(expected_hash)) != 0) return false;
      payload += sizeof(FrameHeaderV1);
      payload_size = header.payload_size;
    }
    if (payload_size != descriptor->payload_size) return false;
    QueuedMessage message;
    message.topic_id = descriptor->id;
    message.topic_path = descriptor->path;
    message.schema_hash = descriptor->schema_hash;
    message.sequence = ++sequence_;
    message.payload.assign(payload, payload + payload_size);
    {
      std::lock_guard<std::mutex> lock(mutex_);
      const std::size_t pending = static_cast<std::size_t>(std::count_if(queue_.begin(), queue_.end(), [descriptor](const QueuedMessage& item) { return item.topic_id == descriptor->id; }));
      if (descriptor->overflow_policy == ${ns}::OverflowPolicy::Latest) {
        queue_.erase(std::remove_if(queue_.begin(), queue_.end(), [descriptor](const QueuedMessage& item) { return item.topic_id == descriptor->id; }), queue_.end());
      } else if (pending >= descriptor->queue_depth) {
        if (descriptor->overflow_policy == ${ns}::OverflowPolicy::DropOldest) {
          const std::deque<QueuedMessage>::iterator oldest = std::find_if(queue_.begin(), queue_.end(), [descriptor](const QueuedMessage& item) { return item.topic_id == descriptor->id; });
          if (oldest != queue_.end()) queue_.erase(oldest);
        } else {
          if (descriptor->overflow_policy == ${ns}::OverflowPolicy::Reject) std::cerr << "Topic queue rejected message: " << descriptor->path << std::endl;
          return false;
        }
      }
      queue_.push_back(message);
    }
    cv_.notify_one();
    return true;
  }

  int Publish(std::uint64_t topic_id, const void* payload, std::size_t payload_size) {
    for (std::size_t i = 0; i < ${ns}::kTopicCount; ++i) {
      const ${ns}::TopicDescriptor& descriptor = ${ns}::kTopics[i];
      if (descriptor.id != topic_id) continue;
      if (descriptor.payload_size != payload_size) return -2;
      if (!descriptor.framed) {
        mq_->Publish(descriptor.path, std::strlen(descriptor.path), payload, payload_size);
        return 0;
      }
      FrameHeaderV1 header = {};
      header.magic = kFrameMagic;
      header.version = 1u;
      header.header_size = static_cast<std::uint16_t>(sizeof(FrameHeaderV1));
      header.topic_id = descriptor.id;
      header.payload_size = static_cast<std::uint32_t>(payload_size);
      if (!DecodeSchemaHash(descriptor.schema_hash, header.schema_hash)) return -3;
      std::vector<unsigned char> frame(sizeof(header) + payload_size);
      std::memcpy(frame.data(), &header, sizeof(header));
      std::memcpy(frame.data() + sizeof(header), payload, payload_size);
      mq_->Publish(descriptor.path, std::strlen(descriptor.path), frame.data(), frame.size());
      return 0;
    }
    return -1;
  }

private:
  void Worker() {
    for (;;) {
      QueuedMessage message;
      {
        std::unique_lock<std::mutex> lock(mutex_);
        cv_.wait(lock, [this] { return stopping_ || !queue_.empty(); });
        if (stopping_ && queue_.empty()) return;
        message = queue_.front();
        queue_.pop_front();
      }
      PVMessageContextV1 context = {1u, message.topic_id, message.topic_path.c_str(), message.schema_hash.c_str(), message.sequence, &host_api_};
      plugin_->on_message(processor_, &context, message.payload.data(), message.payload.size());
    }
  }

public:
  static int PublishThunk(void* context, std::uint64_t topic_id, const void* payload, std::size_t payload_size) {
    return static_cast<Runtime*>(context)->Publish(topic_id, payload, payload_size);
  }
  const PVHostApiV1* HostApi() const { return &host_api_; }

private:
  josim::MQ* mq_;
  Plugin* plugin_;
  PVProcessorHandle* processor_;
  PVHostApiV1 host_api_;
  std::mutex mutex_;
  std::condition_variable cv_;
  std::deque<QueuedMessage> queue_;
  std::vector<std::thread> workers_;
  bool stopping_;
  std::atomic<std::uint64_t> sequence_;
};
} // namespace

int main(int argc, char** argv) {
  if (argc < 3) {
    std::cerr << "Usage: ${profile.projectName} <gateway-config.json> <processor-library>" << std::endl;
    return 2;
  }
  std::signal(SIGINT, OnSignal);
  std::signal(SIGTERM, OnSignal);

  josim::JOSimGatewayArgs args;
  args.config_file_path = argv[1];
  args.flags = ${profile.gatewayMode === "simulation-federate" ? "JOSIM_FED_FLAG_SIMULATION" : "JOSIM_FED_FLAG_COMMUNICATION_ONLY"};
  args.details = "Generated by ProtoVault";
  if (args.flags & JOSIM_FED_FLAG_SIMULATION) {
    std::cerr << "simulation-federate mode requires a generated IFed implementation; use communication-only in this release." << std::endl;
    return 3;
  }
  int rc = josim::JOSimGatewayStartup(&args, 0, 0, 3000);
  if (rc != 0) return rc;
  josim::MQ* mq = josim::GetJOSimGatewayMQ();
  if (!mq) return 4;

  Plugin plugin = {};
  if (!LoadPlugin(argv[2], plugin)) return 5;
  Runtime runtime(mq, &plugin, 0);
  PVProcessorHandle* processor = 0;
  rc = plugin.create(runtime.HostApi(), &processor);
  if (rc != 0 || !processor) { UnloadPlugin(plugin); return 6; }

  runtime.SetProcessor(processor);
  runtime.Start(${profile.workerThreads}u);
${subscribe}

  while (!g_stop.load() && josim::GetJOSimGatewaySingleton()->GetState() == josim::Gateway::Online) {
    std::this_thread::sleep_for(std::chrono::milliseconds(100));
  }

${unsubscribe}
  runtime.Stop();
  plugin.stop(processor);
  plugin.destroy(processor);
  UnloadPlugin(plugin);
  josim::Gateway* gateway = josim::GetJOSimGatewaySingleton();
  if (gateway->GetState() == josim::Gateway::Online) gateway->Exit();
  if (gateway->GetState() == josim::Gateway::Offline || gateway->GetState() == josim::Gateway::Initialized) gateway->Uninit();
  return 0;
}
`;
}

function renderCMake(workspace: WorkspaceView, profile: WorkspaceGatewayProfileView): string {
  const project = cleanIdentifier(profile.projectName, "protovault_gateway");
  const dll = cleanIdentifier(profile.dllName, `${project}_processor`);
  return `cmake_minimum_required(VERSION 3.21)
project(${project} LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 11)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
set(JOSIM_ROOT "${normalizeSlash(profile.josimRoot)}" CACHE PATH "JOSim SDK or source root")
set(PROTOCOL_WORKSPACE_ROOT "${normalizeSlash(workspace.rootPath)}" CACHE PATH "ProtoVault workspace root")

if("${profile.integrationMode}" STREQUAL "source")
  add_subdirectory("\${JOSIM_ROOT}" "\${CMAKE_BINARY_DIR}/josim" EXCLUDE_FROM_ALL)
  set(PV_JOSIM_GATEWAY_TARGET JOSimGateway)
else()
  list(APPEND CMAKE_MODULE_PATH "\${JOSIM_ROOT}/cmake")
  find_package(JOSim REQUIRED COMPONENTS Gateway Network)
  set(PV_JOSIM_GATEWAY_TARGET JOSim::Gateway)
endif()

add_library(${dll} SHARED
  processor/generated/processor_exports.cpp
  processor/user/topic_handlers.cpp
)
target_include_directories(${dll} PRIVATE
  generated/include
  processor/user
  "\${PROTOCOL_WORKSPACE_ROOT}"
)
target_compile_definitions(${dll} PRIVATE PV_PROCESSOR_BUILD)

add_executable(${project}
  gateway_host/main.cpp
)
target_include_directories(${project} PRIVATE
  generated/include
  "\${PROTOCOL_WORKSPACE_ROOT}"
)
target_link_libraries(${project} PRIVATE \${PV_JOSIM_GATEWAY_TARGET})

if(MSVC)
  target_compile_options(${dll} PRIVATE /utf-8)
  target_compile_options(${project} PRIVATE /utf-8)
endif()

if(WIN32 AND EXISTS "\${JOSIM_ROOT}/bin")
  file(GLOB PV_JOSIM_RUNTIME_DLLS "\${JOSIM_ROOT}/bin/*.dll")
  if(PV_JOSIM_RUNTIME_DLLS)
    add_custom_command(TARGET ${project} POST_BUILD
      COMMAND \${CMAKE_COMMAND} -E copy_if_different \${PV_JOSIM_RUNTIME_DLLS} "$<TARGET_FILE_DIR:${project}>"
      COMMAND_EXPAND_LISTS
      COMMENT "Copying JOSim runtime dependencies"
    )
  endif()
endif()

include(CTest)
if(BUILD_TESTING)
  add_executable(${project}_processor_smoke tests/processor_smoke.cpp)
  target_include_directories(${project}_processor_smoke PRIVATE generated/include "\${PROTOCOL_WORKSPACE_ROOT}")
  target_link_libraries(${project}_processor_smoke PRIVATE ${dll})
  if(MSVC)
    target_compile_options(${project}_processor_smoke PRIVATE /utf-8)
  endif()
  add_test(NAME ${project}_processor_smoke COMMAND ${project}_processor_smoke)
endif()
`;
}

function renderProcessorSmoke(profile: WorkspaceGatewayProfileView, topics: ReturnType<typeof selectedTopics>): string {
  const receive = topics.find(({ selection }) => selection.direction === "receive" || selection.direction === "both");
  if (!receive) return `#include "protovault/processor_api.h"\nint main() { return 0; }\n`;
  return `#include "protovault/processor_api.h"
#include "protovault/topic_contracts.hpp"

#include <cstring>

int Publish(void*, std::uint64_t, const void*, std::size_t) { return 0; }

int main() {
  PVHostApiV1 host = {1u, 0, &Publish};
  PVProcessorHandle* processor = 0;
  if (pv_processor_create(&host, &processor) != 0 || !processor) return 1;
  ${receive.type.qualifiedName} value = {};
  PVMessageContextV1 context = {1u, ${topicIdLiteral(receive.topic)}, ${cppStringLiteral(receive.topic.topicPath)}, ${cppStringLiteral(receive.topic.schemaHash ?? "")}, 1u, &host};
  const int rc = pv_processor_on_message(processor, &context, &value, sizeof(value));
  const int invalid = pv_processor_on_message(processor, &context, &value, sizeof(value) - 1u);
  pv_processor_stop(processor);
  pv_processor_destroy(processor);
  return rc == 0 && invalid != 0 ? 0 : 2;
}
`;
}

function renderGatewayConfig(profile: WorkspaceGatewayProfileView): string {
  return `${JSON.stringify({
    version: "1.0.0",
    auto_generate_federate_name: false,
    federate_name: profile.projectName,
    software_name: profile.name,
    workstation_name: "localhost",
    workstation_ip: "127.0.0.1",
    meta_data: { generated_by: "ProtoVault", profile_id: profile.id },
    network: {
      configurations: [{ name: "broker", type: "BrokerMQ", server_ip: "127.0.0.1", input_port: 5555, output_port: 5556 }],
      used_configuration: "broker"
    }
  }, null, 2)}\n`;
}

function renderReadme(profile: WorkspaceGatewayProfileView, topics: ReturnType<typeof selectedTopics>): string {
  return `# ${profile.name}

Generated by ProtoVault. The gateway executable owns JOSimGateway lifecycle and loads the processor shared library at runtime. Topic queue limits, overflow policies, prefix matching and ProtoVault framed-v1 validation are compiled from the selected Topic contracts.

## Topics

${topics.map(({ topic, type, selection }) => `- \`${topic.topicPath}\` → \`${type.qualifiedName}\` (${selection.direction}, ${topic.wireFormat})`).join("\n")}

## Build

\`\`\`powershell
cmake -S . -B build -DJOSIM_ROOT="${profile.josimRoot.replaceAll("\\", "\\\\")}" -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
ctest --test-dir build -C Release --output-on-failure
\`\`\`

Edit only files under \`processor/user\`. Generated files are replaced on regeneration.

On Windows the build copies JOSim runtime DLLs from \`JOSIM_ROOT/bin\` next to the gateway executable. The generated processor library is built into the same configuration directory.
`;
}

export function createJosimGatewayGenerationPreview(workspace: WorkspaceView, profile: WorkspaceGatewayProfileView): GatewayGenerationPreview {
  const diagnostics: GenerationDiagnostic[] = [];
  const outputPath = resolve(workspace.rootPath, profile.outputDirectory);
  const outputRelative = normalizeSlash(relative(workspace.rootPath, outputPath));
  if (!outputRelative || outputRelative === "." || outputRelative.startsWith("../") || outputRelative === "..") {
    diagnostics.push({ severity: "error", message: "输出目录必须位于当前工作区内，且不能是工作区根目录。" });
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(profile.projectName)) diagnostics.push({ severity: "error", message: "工程名称必须是合法的 CMake/C++ 标识符。" });
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(profile.dllName)) diagnostics.push({ severity: "error", message: "DLL 名称必须是合法的 CMake 标识符。" });
  if (!/^[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*$/.test(profile.cppNamespace)) diagnostics.push({ severity: "error", message: "C++ namespace 必须由合法标识符和 :: 组成。" });
  if (profile.gatewayMode === "simulation-federate") diagnostics.push({ severity: "error", message: "当前生成器尚未生成 IFed 生命周期实现，请先使用 Communication Only。" });
  if (!profile.josimRoot.trim()) diagnostics.push({ severity: "error", message: "必须配置 JOSim 根目录。" });
  else {
    if (!existsSync(join(profile.josimRoot, "include", "josim", "JOSimGateway.h"))) diagnostics.push({ severity: "error", message: "JOSim 根目录缺少 include/josim/JOSimGateway.h。" });
    if (profile.integrationMode === "package" && !existsSync(join(profile.josimRoot, "cmake", "FindJOSim.cmake"))) diagnostics.push({ severity: "error", message: "Package 集成需要 JOSim 根目录下的 cmake/FindJOSim.cmake。" });
    if (profile.integrationMode === "source" && !existsSync(join(profile.josimRoot, "CMakeLists.txt"))) diagnostics.push({ severity: "error", message: "Source 集成需要 JOSim 根目录下的 CMakeLists.txt。" });
  }
  const topics = selectedTopics(workspace, profile);
  if (topics.length !== profile.topicSelections.length) diagnostics.push({ severity: "error", message: "Profile 中存在已删除或无法解析的 Topic。" });
  if (topics.length === 0) diagnostics.push({ severity: "error", message: "至少选择一个 Topic。" });
  for (const { topic, type } of topics) {
    for (const message of protocolGenerationDiagnostics(type)) diagnostics.push({ severity: "error", message: `${topic.name}: ${message}` });
    if (!relativeHeader(workspace, type)) diagnostics.push({ severity: "error", message: `${topic.name}: 协议 Header 不在当前工作区内。` });
    if (topic.matchMode === "prefix") diagnostics.push({ severity: "warning", message: `${topic.name}: 前缀订阅会接收子 Topic；生成的 Host 会对所有匹配消息执行相同的 Schema 和载荷大小校验。` });
  }
  const duplicatePaths = topics.map(({ topic }) => topic.topicPath).filter((path, index, all) => all.indexOf(path) !== index);
  if (duplicatePaths.length) diagnostics.push({ severity: "error", message: `Topic 路径重复：${[...new Set(duplicatePaths)].join(", ")}` });
  const symbols = topics.map(({ topic }) => topicSymbol(topic));
  const duplicateSymbols = symbols.filter((symbol, index, all) => all.indexOf(symbol) !== index);
  if (duplicateSymbols.length) diagnostics.push({ severity: "error", message: `Topic 名称生成了重复的 C++ 标识符：${[...new Set(duplicateSymbols)].join(", ")}。请调整 Topic 名称。` });
  const files: GatewayGenerationFile[] = [
    { relativePath: "README.md", ownership: "generated", content: renderReadme(profile, topics) },
    { relativePath: "CMakeLists.txt", ownership: "generated", content: renderCMake(workspace, profile) },
    { relativePath: "config/gateway.json", ownership: "generated", content: renderGatewayConfig(profile) },
    { relativePath: "generated/include/protovault/topic_contracts.hpp", ownership: "generated", content: renderContracts(workspace, profile, topics) },
    { relativePath: "generated/include/protovault/processor_api.h", ownership: "generated", content: renderProcessorApi() },
    { relativePath: "gateway_host/main.cpp", ownership: "generated", content: renderGatewayHost(profile, topics) },
    { relativePath: "processor/generated/processor_exports.cpp", ownership: "generated", content: renderProcessorExports(profile, topics) },
    { relativePath: "processor/user/topic_handlers.hpp", ownership: "user", content: renderHandlerHeader(profile, topics) },
    { relativePath: "processor/user/topic_handlers.cpp", ownership: "user", content: renderHandlerSource(profile, topics) },
    { relativePath: "tests/processor_smoke.cpp", ownership: "generated", content: renderProcessorSmoke(profile, topics) }
  ];
  return {
    profileId: profile.id,
    projectName: profile.projectName,
    outputPath,
    ready: !diagnostics.some((item) => item.severity === "error"),
    diagnostics,
    files,
    selectedTopicCount: topics.length,
    receiveTopicCount: topics.filter(({ selection }) => selection.direction !== "publish").length,
    publishTopicCount: topics.filter(({ selection }) => selection.direction !== "receive").length
  };
}

async function pathExists(path: string): Promise<boolean> {
  try { await fs.access(path); return true; } catch { return false; }
}

async function atomicReplaceDirectory(stagePath: string, outputPath: string): Promise<void> {
  const backupPath = `${outputPath}.protovault-backup-${randomUUID()}`;
  const hadOutput = await pathExists(outputPath);
  if (hadOutput) await fs.rename(outputPath, backupPath);
  try {
    await fs.rename(stagePath, outputPath);
    if (hadOutput) await fs.rm(backupPath, { recursive: true, force: true });
  } catch (error) {
    if (await pathExists(outputPath)) await fs.rm(outputPath, { recursive: true, force: true });
    if (hadOutput && await pathExists(backupPath)) await fs.rename(backupPath, outputPath);
    throw error;
  }
}

export async function writeJosimGatewayGeneration(preview: GatewayGenerationPreview): Promise<GeneratedGatewayProjectReport> {
  if (!preview.ready) throw new Error(preview.diagnostics.filter((item) => item.severity === "error").map((item) => item.message).join("\n"));
  const stagePath = join(dirname(preview.outputPath), `.${basename(preview.outputPath)}.protovault-stage-${randomUUID()}`);
  await fs.mkdir(stagePath, { recursive: true });
  const writtenFiles: string[] = [];
  const preservedUserFiles: string[] = [];
  try {
    for (const file of preview.files) {
      const target = join(stagePath, file.relativePath);
      await fs.mkdir(dirname(target), { recursive: true });
      const existing = join(preview.outputPath, file.relativePath);
      if (file.ownership === "user" && await pathExists(existing)) {
        await fs.copyFile(existing, target);
        preservedUserFiles.push(file.relativePath);
      } else {
        await fs.writeFile(target, file.content, "utf8");
        writtenFiles.push(file.relativePath);
      }
    }
    const manifest = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      profileId: preview.profileId,
      projectName: preview.projectName,
      files: preview.files.map((file) => ({
        relativePath: file.relativePath,
        ownership: file.ownership,
        contentHash: createHash("sha256").update(file.content).digest("hex")
      }))
    };
    await fs.mkdir(join(stagePath, ".protovault"), { recursive: true });
    await fs.writeFile(join(stagePath, ".protovault", "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    writtenFiles.push(".protovault/manifest.json");
    await fs.mkdir(dirname(preview.outputPath), { recursive: true });
    await atomicReplaceDirectory(stagePath, preview.outputPath);
    return { ...preview, generatedAt: manifest.generatedAt, writtenFiles, preservedUserFiles };
  } catch (error) {
    await fs.rm(stagePath, { recursive: true, force: true });
    throw error;
  }
}
