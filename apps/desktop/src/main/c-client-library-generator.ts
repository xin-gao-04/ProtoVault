import { createHash } from "node:crypto";
import { relative, resolve } from "node:path";
import type {
  ClientLibraryGenerationPreview,
  GatewayGenerationFile,
  WorkspaceClientLibraryProfileView,
  WorkspaceGatewayTopicSelection,
  WorkspaceTopicView,
  WorkspaceTypeView,
  WorkspaceView
} from "../shared/workspace";
import { protocolGenerationDiagnostics, protocolSchemaHash } from "./josim-generator";

type GenerationDiagnostic = ClientLibraryGenerationPreview["diagnostics"][number];
type SelectedTopic = { topic: WorkspaceTopicView; type: WorkspaceTypeView; selection: WorkspaceGatewayTopicSelection };

const C_BUILTINS = new Map<string, string>([
  ["std::int8_t", "int8_t"], ["int8_t", "int8_t"],
  ["std::uint8_t", "uint8_t"], ["uint8_t", "uint8_t"],
  ["std::int16_t", "int16_t"], ["int16_t", "int16_t"],
  ["std::uint16_t", "uint16_t"], ["uint16_t", "uint16_t"],
  ["std::int32_t", "int32_t"], ["int32_t", "int32_t"],
  ["std::uint32_t", "uint32_t"], ["uint32_t", "uint32_t"],
  ["std::int64_t", "int64_t"], ["int64_t", "int64_t"],
  ["std::uint64_t", "uint64_t"], ["uint64_t", "uint64_t"],
  ["signed char", "signed char"], ["unsigned char", "unsigned char"], ["char", "char"],
  ["short", "short"], ["short int", "short"], ["signed short", "short"], ["signed short int", "short"],
  ["unsigned short", "unsigned short"], ["unsigned short int", "unsigned short"],
  ["int", "int"], ["signed", "int"], ["signed int", "int"], ["unsigned", "unsigned int"], ["unsigned int", "unsigned int"],
  ["long", "long"], ["long int", "long"], ["signed long", "long"], ["signed long int", "long"],
  ["unsigned long", "unsigned long"], ["unsigned long int", "unsigned long"],
  ["long long", "long long"], ["long long int", "long long"], ["signed long long", "long long"],
  ["unsigned long long", "unsigned long long"], ["unsigned long long int", "unsigned long long"],
  ["float", "float"], ["double", "double"], ["long double", "long double"],
  ["bool", "uint8_t"], ["std::byte", "uint8_t"], ["char8_t", "uint8_t"],
  ["char16_t", "uint16_t"], ["char32_t", "uint32_t"]
]);

function normalizeSlash(value: string): string {
  return value.replaceAll("\\", "/");
}

function cleanIdentifier(value: string, fallback: string): string {
  const normalized = value.trim().replace(/[^A-Za-z0-9_]+/g, "_").replace(/^([^A-Za-z_])/, "_$1");
  return normalized || fallback;
}

function macroIdentifier(value: string, fallback: string): string {
  return cleanIdentifier(value, fallback).toUpperCase();
}

function cStringLiteral(value: string): string {
  return JSON.stringify(value).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
}

function cleanGeneratedTemplate(value: string): string {
  return value
    .replaceAll("\n+", "\n")
    .replace("  int stop_requested;\n};", "  int stop_requested;\n  int mutex_initialized;\n};")
    .replace(
      /  ([A-Za-z_][A-Za-z0-9_]*)_mutex_init\(&client->mutex\);\n  for \(i =/,
      "  $1_mutex_init(&client->mutex);\n  client->mutex_initialized = 1;\n  for (i ="
    )
    .replace(
      /  if \(client->publish_endpoint \|\| client->subscribe_endpoint\) ([A-Za-z_][A-Za-z0-9_]*)_mutex_destroy\(&client->mutex\);/,
      "  if (client->mutex_initialized) $1_mutex_destroy(&client->mutex);"
    );
}

function baseTypeName(value: string): string {
  return value
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\b(?:const|volatile|struct|class|enum)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function arraySuffix(value: string): string {
  return [...value.matchAll(/\[\s*(\d+)\s*\]/g)].map((match) => `[${match[1]}]`).join("");
}

function typeSymbol(prefix: string, type: WorkspaceTypeView): string {
  return `${cleanIdentifier(prefix, "pv")}_type_${cleanIdentifier(type.qualifiedName.replaceAll("::", "_"), type.name)}`;
}

function topicSymbol(topic: WorkspaceTopicView): string {
  return cleanIdentifier(topic.semanticName || topic.name || topic.topicPath, "topic").toLowerCase();
}

function topicIdHex(topic: WorkspaceTopicView): string {
  return createHash("sha256").update(`protovault-topic-v1\0${topic.id}\0${topic.topicPath}`).digest("hex").slice(0, 16);
}

function topicIdLiteral(topic: WorkspaceTopicView): string {
  return `0x${topicIdHex(topic)}ULL`;
}

function selectedTopics(workspace: WorkspaceView, profile: WorkspaceClientLibraryProfileView): SelectedTopic[] {
  const topicById = new Map(workspace.network.topics.map((topic) => [topic.id, topic]));
  const typeById = new Map(workspace.types.map((type) => [type.id, type]));
  return profile.topicSelections.flatMap((selection) => {
    const topic = topicById.get(selection.topicId);
    const type = topic ? typeById.get(topic.typeId) : undefined;
    return topic && type ? [{ topic, type, selection }] : [];
  });
}

function resolveWorkspaceType(workspace: WorkspaceView, fieldType: string): WorkspaceTypeView | undefined {
  const base = baseTypeName(fieldType);
  return workspace.types.find((type) => type.qualifiedName === base || type.name === base);
}

function collectTypeClosure(workspace: WorkspaceView, roots: WorkspaceTypeView[]): { ordered: WorkspaceTypeView[]; diagnostics: string[] } {
  const ordered: WorkspaceTypeView[] = [];
  const diagnostics: string[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(type: WorkspaceTypeView): void {
    if (visited.has(type.id)) return;
    if (visiting.has(type.id)) {
      diagnostics.push(`类型 ${type.qualifiedName} 存在按值循环依赖，无法生成 C 数据结构。`);
      return;
    }
    visiting.add(type.id);
    if (type.kind === "struct") {
      for (const field of type.fields) {
        const raw = field.canonicalType ?? field.type;
        const base = baseTypeName(raw);
        if (C_BUILTINS.has(base)) continue;
        const dependency = resolveWorkspaceType(workspace, raw);
        if (!dependency) diagnostics.push(`${type.qualifiedName}::${field.name} 的类型 ${base} 无法映射为 C 类型。`);
        else visit(dependency);
      }
    }
    visiting.delete(type.id);
    visited.add(type.id);
    ordered.push(type);
  }

  for (const root of roots) visit(root);
  return { ordered, diagnostics: [...new Set(diagnostics)] };
}

function cFieldType(workspace: WorkspaceView, prefix: string, raw: string): string | null {
  const base = baseTypeName(raw);
  const builtin = C_BUILTINS.get(base);
  if (builtin) return builtin;
  const type = resolveWorkspaceType(workspace, raw);
  return type ? typeSymbol(prefix, type) : null;
}

function renderContractTypes(workspace: WorkspaceView, profile: WorkspaceClientLibraryProfileView, topics: SelectedTopic[]): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  const closure = collectTypeClosure(workspace, topics.map(({ type }) => type));
  const declarations = closure.ordered.map((type) => {
    const symbol = typeSymbol(prefix, type);
    if (type.kind === "enum") {
      const underlying = C_BUILTINS.get(baseTypeName(type.underlyingType ?? "int")) ?? "int";
      const values = type.values.map((value, index) => `#define ${macro}_${cleanIdentifier(type.name, "ENUM").toUpperCase()}_${cleanIdentifier(value.name, `VALUE_${index}`).toUpperCase()} ((${symbol})${value.value ?? index})`).join("\n");
      return `typedef ${underlying} ${symbol};\n${values}`;
    }
    const fields = type.fields.map((field) => {
      const raw = field.canonicalType ?? field.type;
      const mapped = cFieldType(workspace, prefix, raw) ?? "unsigned char";
      return `  ${mapped} ${cleanIdentifier(field.name, "field")}${arraySuffix(raw)};`;
    }).join("\n");
    const pack = type.pack ?? type.layout?.pack;
    return `${pack ? `#pragma pack(push, ${pack})\n` : ""}typedef struct ${symbol} {\n${fields}\n} ${symbol};\n${pack ? "#pragma pack(pop)\n" : ""}typedef char ${symbol}_size_check[(sizeof(${symbol}) == ${type.layout?.size ?? 0}u) ? 1 : -1];`;
  }).join("\n\n");
  return `#ifndef ${macro}_CONTRACTS_H\n#define ${macro}_CONTRACTS_H\n\n#include <stddef.h>\n#include <stdint.h>\n\n#ifdef __cplusplus\nextern \"C\" {\n#endif\n\n${declarations}\n\n#ifdef __cplusplus\n}\n#endif\n\n#endif\n`;
}

function renderPublicApi(profile: WorkspaceClientLibraryProfileView): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  return `#ifndef ${macro}_CLIENT_H\n#define ${macro}_CLIENT_H\n\n#include <stddef.h>\n#include <stdint.h>\n\n#if defined(_WIN32)\n+#  if defined(${macro}_CLIENT_BUILD) && defined(${macro}_BUILD_SHARED)\n+#    define ${macro}_API __declspec(dllexport)\n+#  elif defined(${macro}_BUILD_SHARED)\n+#    define ${macro}_API __declspec(dllimport)\n+#  else\n+#    define ${macro}_API\n+#  endif\n+#else\n+#  define ${macro}_API\n+#endif\n+\n+#ifdef __cplusplus\n+extern \"C\" {\n+#endif\n+\n+typedef struct ${prefix}_client ${prefix}_client;\n+\n+typedef enum ${prefix}_result {\n+  ${macro}_OK = 0,\n+  ${macro}_E_INVALID = -1,\n+  ${macro}_E_NOMEM = -2,\n+  ${macro}_E_STATE = -3,\n+  ${macro}_E_NOT_FOUND = -4,\n+  ${macro}_E_SIZE = -5,\n+  ${macro}_E_NO_DATA = -6,\n+  ${macro}_E_STALE = -7,\n+  ${macro}_E_TRANSPORT = -8\n+} ${prefix}_result;\n+\n+typedef struct ${prefix}_client_config {\n+  const char* publish_endpoint;\n+  const char* subscribe_endpoint;\n+  int publish_bind;\n+  int subscribe_bind;\n+  unsigned int io_threads;\n+} ${prefix}_client_config;\n+\n+typedef struct ${prefix}_sample_info {\n+  uint64_t sequence;\n+  uint64_t received_at_ms;\n+  int stale;\n+} ${prefix}_sample_info;\n+\n+${macro}_API void ${prefix}_client_config_default(${prefix}_client_config* config);\n+${macro}_API int ${prefix}_client_create(const ${prefix}_client_config* config, ${prefix}_client** client);\n+${macro}_API int ${prefix}_client_start(${prefix}_client* client);\n+${macro}_API void ${prefix}_client_stop(${prefix}_client* client);\n+${macro}_API void ${prefix}_client_destroy(${prefix}_client* client);\n+${macro}_API int ${prefix}_client_set(${prefix}_client* client, uint64_t topic_id, const void* value, size_t value_size);\n+${macro}_API int ${prefix}_client_get(${prefix}_client* client, uint64_t topic_id, void* value, size_t value_size, ${prefix}_sample_info* info);\n+${macro}_API int ${prefix}_client_publish_now(${prefix}_client* client, uint64_t topic_id);\n+${macro}_API const char* ${prefix}_result_string(int result);\n+\n+#ifdef __cplusplus\n+}\n+#endif\n+\n+#endif\n`;
}

function renderTopicApi(profile: WorkspaceClientLibraryProfileView, topics: SelectedTopic[]): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  const declarations = topics.map(({ topic, type, selection }) => {
    const symbol = topicSymbol(topic);
    const payload = typeSymbol(prefix, type);
    const lines = [`#define ${macro}_TOPIC_${symbol.toUpperCase()} ${topicIdLiteral(topic)}`];
    if (selection.direction !== "receive") lines.push(`${macro}_API int ${prefix}_set_${symbol}(${prefix}_client* client, const ${payload}* value);`);
    if (selection.direction !== "publish") lines.push(`${macro}_API int ${prefix}_get_${symbol}(${prefix}_client* client, ${payload}* value, ${prefix}_sample_info* info);`);
    if (selection.direction !== "receive") lines.push(`${macro}_API int ${prefix}_publish_${symbol}_now(${prefix}_client* client);`);
    return lines.join("\n");
  }).join("\n\n");
  return `#ifndef ${macro}_TOPICS_H\n#define ${macro}_TOPICS_H\n\n#include \"${prefix}_client.h\"\n#include \"${prefix}_contracts.h\"\n\n#ifdef __cplusplus\n+extern \"C\" {\n+#endif\n+\n${declarations}\n\n#ifdef __cplusplus\n+}\n+#endif\n+\n+#endif\n`;
}

function renderInternalHeader(profile: WorkspaceClientLibraryProfileView): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  return `#ifndef ${macro}_INTERNAL_H\n#define ${macro}_INTERNAL_H\n\n#include \"${prefix}_client.h\"\n#include <stddef.h>\n#include <stdint.h>\n\n#define ${macro}_DIRECTION_PUBLISH 1u\n#define ${macro}_DIRECTION_RECEIVE 2u\n#define ${macro}_WIRE_RAW 0u\n#define ${macro}_WIRE_FRAMED_V1 1u\n\n+typedef struct ${prefix}_topic_descriptor {\n+  uint64_t id;\n+  const char* path;\n+  const char* schema_hash;\n+  size_t payload_size;\n+  unsigned int direction;\n+  unsigned int wire_format;\n+  unsigned int prefix_match;\n+  unsigned int publication_period_ms;\n+  unsigned int cache_ttl_ms;\n+} ${prefix}_topic_descriptor;\n+\n+extern const ${prefix}_topic_descriptor ${prefix}_topic_descriptors[];\n+extern const size_t ${prefix}_topic_descriptor_count;\n+\n+typedef struct ${prefix}_transport_config {\n+  const char* publish_endpoint;\n+  const char* subscribe_endpoint;\n+  int publish_bind;\n+  int subscribe_bind;\n+  unsigned int io_threads;\n+  int enable_publish;\n+  int enable_subscribe;\n+} ${prefix}_transport_config;\n+\n+typedef struct ${prefix}_transport ${prefix}_transport;\n+int ${prefix}_transport_open(const ${prefix}_transport_config* config, ${prefix}_transport** transport);\n+int ${prefix}_transport_publish(${prefix}_transport* transport, const char* topic, const void* data, size_t data_size);\n+int ${prefix}_transport_receive(${prefix}_transport* transport, char* topic, size_t topic_capacity, void* data, size_t data_capacity, size_t* data_size, unsigned int timeout_ms);\n+void ${prefix}_transport_close(${prefix}_transport* transport);\n+\n+#endif\n`;
}

function renderTopicTable(profile: WorkspaceClientLibraryProfileView, topics: SelectedTopic[]): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  const descriptors = topics.map(({ topic, type, selection }) => {
    const direction = selection.direction === "both" ? `${macro}_DIRECTION_PUBLISH | ${macro}_DIRECTION_RECEIVE` : selection.direction === "publish" ? `${macro}_DIRECTION_PUBLISH` : `${macro}_DIRECTION_RECEIVE`;
    return `  { ${topicIdLiteral(topic)}, ${cStringLiteral(topic.topicPath)}, ${cStringLiteral(topic.schemaHash ?? protocolSchemaHash(type))}, sizeof(${typeSymbol(prefix, type)}), ${direction}, ${topic.wireFormat === "protovault-framed-v1" ? `${macro}_WIRE_FRAMED_V1` : `${macro}_WIRE_RAW`}, ${topic.matchMode === "prefix" ? "1u" : "0u"}, ${topic.publicationPeriodMs}u, ${topic.cacheTtlMs}u }`;
  }).join(",\n");
  const wrappers = topics.map(({ topic, type, selection }) => {
    const symbol = topicSymbol(topic);
    const payload = typeSymbol(prefix, type);
    const lines: string[] = [];
    if (selection.direction !== "receive") lines.push(`int ${prefix}_set_${symbol}(${prefix}_client* client, const ${payload}* value) { return ${prefix}_client_set(client, ${topicIdLiteral(topic)}, value, sizeof(*value)); }`);
    if (selection.direction !== "publish") lines.push(`int ${prefix}_get_${symbol}(${prefix}_client* client, ${payload}* value, ${prefix}_sample_info* info) { return ${prefix}_client_get(client, ${topicIdLiteral(topic)}, value, sizeof(*value), info); }`);
    if (selection.direction !== "receive") lines.push(`int ${prefix}_publish_${symbol}_now(${prefix}_client* client) { return ${prefix}_client_publish_now(client, ${topicIdLiteral(topic)}); }`);
    return lines.join("\n");
  }).join("\n\n");
  return `#include \"${prefix}_topics.h\"\n#include \"${prefix}_internal.h\"\n\nconst ${prefix}_topic_descriptor ${prefix}_topic_descriptors[] = {\n${descriptors}\n};\n\nconst size_t ${prefix}_topic_descriptor_count = sizeof(${prefix}_topic_descriptors) / sizeof(${prefix}_topic_descriptors[0]);\n\n${wrappers}\n`;
}

function renderRuntime(profile: WorkspaceClientLibraryProfileView): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  return `#include \"${prefix}_internal.h\"\n\n#include <stdlib.h>\n#include <string.h>\n\n#if defined(_WIN32)\n+#  include <process.h>\n+#  include <windows.h>\n+typedef HANDLE ${prefix}_thread;\n+typedef CRITICAL_SECTION ${prefix}_mutex;\n+static void ${prefix}_mutex_init(${prefix}_mutex* value) { InitializeCriticalSection(value); }\n+static void ${prefix}_mutex_destroy(${prefix}_mutex* value) { DeleteCriticalSection(value); }\n+static void ${prefix}_mutex_lock(${prefix}_mutex* value) { EnterCriticalSection(value); }\n+static void ${prefix}_mutex_unlock(${prefix}_mutex* value) { LeaveCriticalSection(value); }\n+static uint64_t ${prefix}_now_ms(void) { return (uint64_t)GetTickCount64(); }\n+static void ${prefix}_sleep_ms(unsigned int value) { Sleep(value); }\n+#else\n+#  include <pthread.h>\n+#  include <sys/time.h>\n+#  include <unistd.h>\n+typedef pthread_t ${prefix}_thread;\n+typedef pthread_mutex_t ${prefix}_mutex;\n+static void ${prefix}_mutex_init(${prefix}_mutex* value) { (void)pthread_mutex_init(value, 0); }\n+static void ${prefix}_mutex_destroy(${prefix}_mutex* value) { (void)pthread_mutex_destroy(value); }\n+static void ${prefix}_mutex_lock(${prefix}_mutex* value) { (void)pthread_mutex_lock(value); }\n+static void ${prefix}_mutex_unlock(${prefix}_mutex* value) { (void)pthread_mutex_unlock(value); }\n+static uint64_t ${prefix}_now_ms(void) { struct timeval value; gettimeofday(&value, 0); return ((uint64_t)value.tv_sec * 1000u) + ((uint64_t)value.tv_usec / 1000u); }\n+static void ${prefix}_sleep_ms(unsigned int value) { usleep((unsigned int)(value * 1000u)); }\n+#endif\n+\n+#pragma pack(push, 1)\n+typedef struct ${prefix}_frame_header_v1 {\n+  uint32_t magic;\n+  uint16_t version;\n+  uint16_t header_size;\n+  uint64_t topic_id;\n+  uint32_t payload_size;\n+  unsigned char schema_hash[32];\n+} ${prefix}_frame_header_v1;\n+#pragma pack(pop)\n+\n+#define ${macro}_FRAME_MAGIC 0x31564650u\n+\n+typedef struct ${prefix}_topic_slot {\n+  unsigned char* publish_value;\n+  unsigned char* receive_value;\n+  uint64_t publish_sequence;\n+  uint64_t receive_sequence;\n+  uint64_t last_publish_ms;\n+  uint64_t received_at_ms;\n+  int has_publish;\n+  int has_receive;\n+  int force_publish;\n+} ${prefix}_topic_slot;\n+\n+struct ${prefix}_client {\n+  ${prefix}_client_config config;\n+  char* publish_endpoint;\n+  char* subscribe_endpoint;\n+  ${prefix}_topic_slot* slots;\n+  ${prefix}_transport* transport;\n+  ${prefix}_thread worker;\n+  ${prefix}_mutex mutex;\n+  int running;\n+  int stop_requested;\n+};\n+\n+static char* ${prefix}_copy_string(const char* value) {\n+  size_t size;\n+  char* result;\n+  if (!value) return 0;\n+  size = strlen(value) + 1u;\n+  result = (char*)malloc(size);\n+  if (result) memcpy(result, value, size);\n+  return result;\n+}\n+\n+static int ${prefix}_hex_nibble(char value) {\n+  if (value >= '0' && value <= '9') return value - '0';\n+  if (value >= 'a' && value <= 'f') return value - 'a' + 10;\n+  if (value >= 'A' && value <= 'F') return value - 'A' + 10;\n+  return -1;\n+}\n+\n+static int ${prefix}_decode_hash(const char* value, unsigned char output[32]) {\n+  size_t i;\n+  int high;\n+  int low;\n+  if (!value || strlen(value) != 64u) return 0;\n+  for (i = 0; i < 32u; ++i) {\n+    high = ${prefix}_hex_nibble(value[i * 2u]);\n+    low = ${prefix}_hex_nibble(value[i * 2u + 1u]);\n+    if (high < 0 || low < 0) return 0;\n+    output[i] = (unsigned char)((high << 4) | low);\n+  }\n+  return 1;\n+}\n+\n+static int ${prefix}_topic_matches(const char* actual, const ${prefix}_topic_descriptor* descriptor) {\n+  size_t prefix_size;\n+  if (!descriptor->prefix_match) return strcmp(actual, descriptor->path) == 0;\n+  prefix_size = strlen(descriptor->path);\n+  return strncmp(actual, descriptor->path, prefix_size) == 0;\n+}\n+\n+static size_t ${prefix}_find_topic_id(uint64_t id) {\n+  size_t i;\n+  for (i = 0; i < ${prefix}_topic_descriptor_count; ++i) if (${prefix}_topic_descriptors[i].id == id) return i;\n+  return ${prefix}_topic_descriptor_count;\n+}\n+\n+static size_t ${prefix}_find_topic_path(const char* path) {\n+  size_t i;\n+  for (i = 0; i < ${prefix}_topic_descriptor_count; ++i) if (${prefix}_topic_matches(path, &${prefix}_topic_descriptors[i])) return i;\n+  return ${prefix}_topic_descriptor_count;\n+}\n+\n+static void ${prefix}_accept_receive(${prefix}_client* client, const char* path, const unsigned char* bytes, size_t size) {\n+  size_t index;\n+  const ${prefix}_topic_descriptor* descriptor;\n+  const unsigned char* payload;\n+  size_t payload_size;\n+  ${prefix}_frame_header_v1 header;\n+  unsigned char hash[32];\n+  index = ${prefix}_find_topic_path(path);\n+  if (index == ${prefix}_topic_descriptor_count) return;\n+  descriptor = &${prefix}_topic_descriptors[index];\n+  if ((descriptor->direction & ${macro}_DIRECTION_RECEIVE) == 0u) return;\n+  payload = bytes;\n+  payload_size = size;\n+  if (descriptor->wire_format == ${macro}_WIRE_FRAMED_V1) {\n+    if (size < sizeof(header)) return;\n+    memcpy(&header, bytes, sizeof(header));\n+    if (!${prefix}_decode_hash(descriptor->schema_hash, hash)) return;\n+    if (header.magic != ${macro}_FRAME_MAGIC || header.version != 1u || header.header_size != sizeof(header) || header.topic_id != descriptor->id || header.payload_size != descriptor->payload_size || size != sizeof(header) + header.payload_size || memcmp(hash, header.schema_hash, sizeof(hash)) != 0) return;\n+    payload = bytes + sizeof(header);\n+    payload_size = header.payload_size;\n+  }\n+  if (payload_size != descriptor->payload_size) return;\n+  ${prefix}_mutex_lock(&client->mutex);\n+  memcpy(client->slots[index].receive_value, payload, payload_size);\n+  client->slots[index].receive_sequence += 1u;\n+  client->slots[index].received_at_ms = ${prefix}_now_ms();\n+  client->slots[index].has_receive = 1;\n+  ${prefix}_mutex_unlock(&client->mutex);\n+}\n+\n+static void ${prefix}_publish_due(${prefix}_client* client, uint64_t now) {\n+  size_t i;\n+  const ${prefix}_topic_descriptor* descriptor;\n+  unsigned char* wire;\n+  unsigned char* snapshot;\n+  size_t wire_size;\n+  int should_publish;\n+  ${prefix}_frame_header_v1 header;\n+  for (i = 0; i < ${prefix}_topic_descriptor_count; ++i) {\n+    descriptor = &${prefix}_topic_descriptors[i];\n+    if ((descriptor->direction & ${macro}_DIRECTION_PUBLISH) == 0u) continue;\n+    should_publish = 0;\n+    snapshot = (unsigned char*)malloc(descriptor->payload_size);\n+    if (!snapshot) continue;\n+    ${prefix}_mutex_lock(&client->mutex);\n+    if (client->slots[i].has_publish && (client->slots[i].force_publish || client->slots[i].last_publish_ms == 0u || now - client->slots[i].last_publish_ms >= descriptor->publication_period_ms)) {\n+      memcpy(snapshot, client->slots[i].publish_value, descriptor->payload_size);\n+      client->slots[i].force_publish = 0;\n+      client->slots[i].last_publish_ms = now;\n+      client->slots[i].publish_sequence += 1u;\n+      should_publish = 1;\n+    }\n+    ${prefix}_mutex_unlock(&client->mutex);\n+    if (!should_publish) { free(snapshot); continue; }\n+    wire = snapshot;\n+    wire_size = descriptor->payload_size;\n+    if (descriptor->wire_format == ${macro}_WIRE_FRAMED_V1) {\n+      wire_size = sizeof(header) + descriptor->payload_size;\n+      wire = (unsigned char*)malloc(wire_size);\n+      if (!wire) { free(snapshot); continue; }\n+      memset(&header, 0, sizeof(header));\n+      header.magic = ${macro}_FRAME_MAGIC;\n+      header.version = 1u;\n+      header.header_size = (uint16_t)sizeof(header);\n+      header.topic_id = descriptor->id;\n+      header.payload_size = (uint32_t)descriptor->payload_size;\n+      if (!${prefix}_decode_hash(descriptor->schema_hash, header.schema_hash)) { free(wire); free(snapshot); continue; }\n+      memcpy(wire, &header, sizeof(header));\n+      memcpy(wire + sizeof(header), snapshot, descriptor->payload_size);\n+    }\n+    (void)${prefix}_transport_publish(client->transport, descriptor->path, wire, wire_size);\n+    if (wire != snapshot) free(wire);\n+    free(snapshot);\n+  }\n+}\n+\n+static int ${prefix}_should_stop(${prefix}_client* client) {\n+  int result;\n+  ${prefix}_mutex_lock(&client->mutex);\n+  result = client->stop_requested;\n+  ${prefix}_mutex_unlock(&client->mutex);\n+  return result;\n+}\n+\n+static void ${prefix}_worker_loop(${prefix}_client* client) {\n+  char topic[1024];\n+  unsigned char* data;\n+  size_t capacity;\n+  size_t data_size;\n+  size_t i;\n+  int rc;\n+  capacity = 1u;\n+  for (i = 0; i < ${prefix}_topic_descriptor_count; ++i) if (${prefix}_topic_descriptors[i].payload_size + sizeof(${prefix}_frame_header_v1) > capacity) capacity = ${prefix}_topic_descriptors[i].payload_size + sizeof(${prefix}_frame_header_v1);\n+  data = (unsigned char*)malloc(capacity);\n+  if (!data) return;\n+  while (!${prefix}_should_stop(client)) {\n+    data_size = 0u;\n+    rc = ${prefix}_transport_receive(client->transport, topic, sizeof(topic), data, capacity, &data_size, 5u);\n+    if (rc > 0) ${prefix}_accept_receive(client, topic, data, data_size);\n+    ${prefix}_publish_due(client, ${prefix}_now_ms());\n+    if (rc == 0) ${prefix}_sleep_ms(1u);\n+  }\n+  free(data);\n+}\n+\n+#if defined(_WIN32)\n+static unsigned __stdcall ${prefix}_worker_entry(void* value) { ${prefix}_worker_loop((${prefix}_client*)value); return 0u; }\n+#else\n+static void* ${prefix}_worker_entry(void* value) { ${prefix}_worker_loop((${prefix}_client*)value); return 0; }\n+#endif\n+\n+void ${prefix}_client_config_default(${prefix}_client_config* config) {\n+  if (!config) return;\n+  config->publish_endpoint = ${cStringLiteral(profile.publishEndpoint)};\n+  config->subscribe_endpoint = ${cStringLiteral(profile.subscribeEndpoint)};\n+  config->publish_bind = ${profile.publishMode === "bind" ? "1" : "0"};\n+  config->subscribe_bind = ${profile.subscribeMode === "bind" ? "1" : "0"};\n+  config->io_threads = ${profile.ioThreads}u;\n+}\n+\n+int ${prefix}_client_create(const ${prefix}_client_config* config, ${prefix}_client** output) {\n+  ${prefix}_client* client;\n+  size_t i;\n+  if (!config || !output || !config->publish_endpoint || !config->subscribe_endpoint) return ${macro}_E_INVALID;\n+  client = (${prefix}_client*)calloc(1u, sizeof(*client));\n+  if (!client) return ${macro}_E_NOMEM;\n+  client->publish_endpoint = ${prefix}_copy_string(config->publish_endpoint);\n+  client->subscribe_endpoint = ${prefix}_copy_string(config->subscribe_endpoint);\n+  client->slots = (${prefix}_topic_slot*)calloc(${prefix}_topic_descriptor_count, sizeof(*client->slots));\n+  if (!client->publish_endpoint || !client->subscribe_endpoint || !client->slots) { ${prefix}_client_destroy(client); return ${macro}_E_NOMEM; }\n+  client->config = *config;\n+  client->config.publish_endpoint = client->publish_endpoint;\n+  client->config.subscribe_endpoint = client->subscribe_endpoint;\n+  ${prefix}_mutex_init(&client->mutex);\n+  for (i = 0; i < ${prefix}_topic_descriptor_count; ++i) {\n+    if ((${prefix}_topic_descriptors[i].direction & ${macro}_DIRECTION_PUBLISH) != 0u) client->slots[i].publish_value = (unsigned char*)malloc(${prefix}_topic_descriptors[i].payload_size);\n+    if ((${prefix}_topic_descriptors[i].direction & ${macro}_DIRECTION_RECEIVE) != 0u) client->slots[i].receive_value = (unsigned char*)malloc(${prefix}_topic_descriptors[i].payload_size);\n+    if (((${prefix}_topic_descriptors[i].direction & ${macro}_DIRECTION_PUBLISH) != 0u && !client->slots[i].publish_value) || ((${prefix}_topic_descriptors[i].direction & ${macro}_DIRECTION_RECEIVE) != 0u && !client->slots[i].receive_value)) { ${prefix}_client_destroy(client); return ${macro}_E_NOMEM; }\n+  }\n+  *output = client;\n+  return ${macro}_OK;\n+}\n+\n+int ${prefix}_client_start(${prefix}_client* client) {\n+  ${prefix}_transport_config transport_config;\n+  size_t i;\n+  int enable_publish;\n+  int enable_subscribe;\n+  if (!client || client->running) return ${macro}_E_STATE;\n+  enable_publish = 0;\n+  enable_subscribe = 0;\n+  for (i = 0; i < ${prefix}_topic_descriptor_count; ++i) {\n+    if ((${prefix}_topic_descriptors[i].direction & ${macro}_DIRECTION_PUBLISH) != 0u) enable_publish = 1;\n+    if ((${prefix}_topic_descriptors[i].direction & ${macro}_DIRECTION_RECEIVE) != 0u) enable_subscribe = 1;\n+  }\n+  transport_config.publish_endpoint = client->config.publish_endpoint;\n+  transport_config.subscribe_endpoint = client->config.subscribe_endpoint;\n+  transport_config.publish_bind = client->config.publish_bind;\n+  transport_config.subscribe_bind = client->config.subscribe_bind;\n+  transport_config.io_threads = client->config.io_threads;\n+  transport_config.enable_publish = enable_publish;\n+  transport_config.enable_subscribe = enable_subscribe;\n+  if (${prefix}_transport_open(&transport_config, &client->transport) != 0) return ${macro}_E_TRANSPORT;\n+  client->stop_requested = 0;\n+#if defined(_WIN32)\n+  client->worker = (HANDLE)_beginthreadex(0, 0, &${prefix}_worker_entry, client, 0, 0);\n+  if (!client->worker) { ${prefix}_transport_close(client->transport); client->transport = 0; return ${macro}_E_STATE; }\n+#else\n+  if (pthread_create(&client->worker, 0, &${prefix}_worker_entry, client) != 0) { ${prefix}_transport_close(client->transport); client->transport = 0; return ${macro}_E_STATE; }\n+#endif\n+  client->running = 1;\n+  return ${macro}_OK;\n+}\n+\n+void ${prefix}_client_stop(${prefix}_client* client) {\n+  if (!client || !client->running) return;\n+  ${prefix}_mutex_lock(&client->mutex);\n+  client->stop_requested = 1;\n+  ${prefix}_mutex_unlock(&client->mutex);\n+#if defined(_WIN32)\n+  WaitForSingleObject(client->worker, INFINITE);\n+  CloseHandle(client->worker);\n+#else\n+  (void)pthread_join(client->worker, 0);\n+#endif\n+  ${prefix}_transport_close(client->transport);\n+  client->transport = 0;\n+  client->running = 0;\n+}\n+\n+void ${prefix}_client_destroy(${prefix}_client* client) {\n+  size_t i;\n+  if (!client) return;\n+  ${prefix}_client_stop(client);\n+  if (client->slots) {\n+    for (i = 0; i < ${prefix}_topic_descriptor_count; ++i) { free(client->slots[i].publish_value); free(client->slots[i].receive_value); }\n+    free(client->slots);\n+  }\n+  if (client->publish_endpoint || client->subscribe_endpoint) ${prefix}_mutex_destroy(&client->mutex);\n+  free(client->publish_endpoint);\n+  free(client->subscribe_endpoint);\n+  free(client);\n+}\n+\n+int ${prefix}_client_set(${prefix}_client* client, uint64_t topic_id, const void* value, size_t value_size) {\n+  size_t index;\n+  if (!client || !value) return ${macro}_E_INVALID;\n+  index = ${prefix}_find_topic_id(topic_id);\n+  if (index == ${prefix}_topic_descriptor_count) return ${macro}_E_NOT_FOUND;\n+  if ((${prefix}_topic_descriptors[index].direction & ${macro}_DIRECTION_PUBLISH) == 0u) return ${macro}_E_STATE;\n+  if (value_size != ${prefix}_topic_descriptors[index].payload_size) return ${macro}_E_SIZE;\n+  ${prefix}_mutex_lock(&client->mutex);\n+  memcpy(client->slots[index].publish_value, value, value_size);\n+  client->slots[index].has_publish = 1;\n+  ${prefix}_mutex_unlock(&client->mutex);\n+  return ${macro}_OK;\n+}\n+\n+int ${prefix}_client_get(${prefix}_client* client, uint64_t topic_id, void* value, size_t value_size, ${prefix}_sample_info* info) {\n+  size_t index;\n+  uint64_t now;\n+  int stale;\n+  if (!client || !value) return ${macro}_E_INVALID;\n+  index = ${prefix}_find_topic_id(topic_id);\n+  if (index == ${prefix}_topic_descriptor_count) return ${macro}_E_NOT_FOUND;\n+  if ((${prefix}_topic_descriptors[index].direction & ${macro}_DIRECTION_RECEIVE) == 0u) return ${macro}_E_STATE;\n+  if (value_size != ${prefix}_topic_descriptors[index].payload_size) return ${macro}_E_SIZE;\n+  now = ${prefix}_now_ms();\n+  ${prefix}_mutex_lock(&client->mutex);\n+  if (!client->slots[index].has_receive) { ${prefix}_mutex_unlock(&client->mutex); return ${macro}_E_NO_DATA; }\n+  memcpy(value, client->slots[index].receive_value, value_size);\n+  stale = ${prefix}_topic_descriptors[index].cache_ttl_ms > 0u && now - client->slots[index].received_at_ms > ${prefix}_topic_descriptors[index].cache_ttl_ms;\n+  if (info) { info->sequence = client->slots[index].receive_sequence; info->received_at_ms = client->slots[index].received_at_ms; info->stale = stale; }\n+  ${prefix}_mutex_unlock(&client->mutex);\n+  return stale ? ${macro}_E_STALE : ${macro}_OK;\n+}\n+\n+int ${prefix}_client_publish_now(${prefix}_client* client, uint64_t topic_id) {\n+  size_t index;\n+  if (!client) return ${macro}_E_INVALID;\n+  index = ${prefix}_find_topic_id(topic_id);\n+  if (index == ${prefix}_topic_descriptor_count) return ${macro}_E_NOT_FOUND;\n+  if ((${prefix}_topic_descriptors[index].direction & ${macro}_DIRECTION_PUBLISH) == 0u) return ${macro}_E_STATE;\n+  ${prefix}_mutex_lock(&client->mutex);\n+  client->slots[index].force_publish = 1;\n+  ${prefix}_mutex_unlock(&client->mutex);\n+  return ${macro}_OK;\n+}\n+\n+const char* ${prefix}_result_string(int result) {\n+  switch (result) {\n+    case ${macro}_OK: return \"ok\"; case ${macro}_E_INVALID: return \"invalid argument\"; case ${macro}_E_NOMEM: return \"out of memory\"; case ${macro}_E_STATE: return \"invalid state\"; case ${macro}_E_NOT_FOUND: return \"topic not found\"; case ${macro}_E_SIZE: return \"payload size mismatch\"; case ${macro}_E_NO_DATA: return \"no cached sample\"; case ${macro}_E_STALE: return \"cached sample is stale\"; case ${macro}_E_TRANSPORT: return \"transport failure\"; default: return \"unknown result\";\n+  }\n+}\n`;
}

function renderZmqTransport(profile: WorkspaceClientLibraryProfileView): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  return `#include \"${prefix}_internal.h\"\n#include <zmq.h>\n#include <stdlib.h>\n#include <string.h>\n\nstruct ${prefix}_transport { void* context; void* publisher; void* subscriber; };\n\nstatic int ${prefix}_configure_socket(void* socket) { int linger; linger = 0; return zmq_setsockopt(socket, ZMQ_LINGER, &linger, sizeof(linger)); }\n\nint ${prefix}_transport_open(const ${prefix}_transport_config* config, ${prefix}_transport** output) {\n+  ${prefix}_transport* transport;\n+  int rc;\n+  if (!config || !output) return -1;\n+  transport = (${prefix}_transport*)calloc(1u, sizeof(*transport));\n+  if (!transport) return -2;\n+  transport->context = zmq_ctx_new();\n+  if (!transport->context) { free(transport); return -3; }\n+  (void)zmq_ctx_set(transport->context, ZMQ_IO_THREADS, (int)(config->io_threads ? config->io_threads : 1u));\n+  if (config->enable_publish) {\n+    transport->publisher = zmq_socket(transport->context, ZMQ_PUB);\n+    if (!transport->publisher || ${prefix}_configure_socket(transport->publisher) != 0) { ${prefix}_transport_close(transport); return -4; }\n+    rc = config->publish_bind ? zmq_bind(transport->publisher, config->publish_endpoint) : zmq_connect(transport->publisher, config->publish_endpoint);\n+    if (rc != 0) { ${prefix}_transport_close(transport); return -5; }\n+  }\n+  if (config->enable_subscribe) {\n+    transport->subscriber = zmq_socket(transport->context, ZMQ_SUB);\n+    if (!transport->subscriber || ${prefix}_configure_socket(transport->subscriber) != 0) { ${prefix}_transport_close(transport); return -6; }\n+    if (zmq_setsockopt(transport->subscriber, ZMQ_SUBSCRIBE, \"\", 0u) != 0) { ${prefix}_transport_close(transport); return -7; }\n+    rc = config->subscribe_bind ? zmq_bind(transport->subscriber, config->subscribe_endpoint) : zmq_connect(transport->subscriber, config->subscribe_endpoint);\n+    if (rc != 0) { ${prefix}_transport_close(transport); return -8; }\n+  }\n+  *output = transport;\n+  return 0;\n+}\n+\n+int ${prefix}_transport_publish(${prefix}_transport* transport, const char* topic, const void* data, size_t data_size) {\n+  int rc;\n+  if (!transport || !transport->publisher || !topic || (!data && data_size)) return -1;\n+  rc = zmq_send(transport->publisher, topic, strlen(topic), ZMQ_SNDMORE);\n+  if (rc < 0) return -2;\n+  rc = zmq_send(transport->publisher, data, data_size, 0);\n+  return rc < 0 ? -3 : 0;\n+}\n+\n+int ${prefix}_transport_receive(${prefix}_transport* transport, char* topic, size_t topic_capacity, void* data, size_t data_capacity, size_t* data_size, unsigned int timeout_ms) {\n+  zmq_pollitem_t item;\n+  zmq_msg_t topic_message;\n+  zmq_msg_t data_message;\n+  size_t topic_size;\n+  size_t payload_size;\n+  int rc;\n+  if (!transport || !transport->subscriber) return 0;\n+  item.socket = transport->subscriber; item.fd = 0; item.events = ZMQ_POLLIN; item.revents = 0;\n+  rc = zmq_poll(&item, 1, (long)timeout_ms);\n+  if (rc <= 0 || (item.revents & ZMQ_POLLIN) == 0) return rc < 0 ? -1 : 0;\n+  zmq_msg_init(&topic_message);\n+  zmq_msg_init(&data_message);\n+  if (zmq_msg_recv(&topic_message, transport->subscriber, 0) < 0 || zmq_msg_recv(&data_message, transport->subscriber, 0) < 0) { zmq_msg_close(&topic_message); zmq_msg_close(&data_message); return -2; }\n+  topic_size = zmq_msg_size(&topic_message);\n+  payload_size = zmq_msg_size(&data_message);\n+  if (topic_size + 1u > topic_capacity || payload_size > data_capacity) { zmq_msg_close(&topic_message); zmq_msg_close(&data_message); return -3; }\n+  memcpy(topic, zmq_msg_data(&topic_message), topic_size); topic[topic_size] = '\\0';\n+  memcpy(data, zmq_msg_data(&data_message), payload_size); *data_size = payload_size;\n+  zmq_msg_close(&topic_message); zmq_msg_close(&data_message);\n+  return 1;\n+}\n+\n+void ${prefix}_transport_close(${prefix}_transport* transport) {\n+  if (!transport) return;\n+  if (transport->subscriber) zmq_close(transport->subscriber);\n+  if (transport->publisher) zmq_close(transport->publisher);\n+  if (transport->context) zmq_ctx_term(transport->context);\n+  free(transport);\n+}\n`;
}

function renderMockTransport(profile: WorkspaceClientLibraryProfileView): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  return `#include \"${prefix}_internal.h\"\n#include <stdlib.h>\n#include <string.h>\n\nstruct ${prefix}_transport { char topic[1024]; unsigned char* data; size_t size; int ready; };\n+int ${prefix}_transport_open(const ${prefix}_transport_config* config, ${prefix}_transport** output) { (void)config; *output = (${prefix}_transport*)calloc(1u, sizeof(**output)); return *output ? 0 : -1; }\n+int ${prefix}_transport_publish(${prefix}_transport* transport, const char* topic, const void* data, size_t data_size) { size_t topic_size; unsigned char* next; if (!transport) return -1; topic_size = strlen(topic); if (topic_size >= sizeof(transport->topic)) return -2; next = (unsigned char*)realloc(transport->data, data_size); if (!next && data_size) return -3; transport->data = next; memcpy(transport->topic, topic, topic_size + 1u); if (data_size) memcpy(transport->data, data, data_size); transport->size = data_size; transport->ready = 1; return 0; }\n+int ${prefix}_transport_receive(${prefix}_transport* transport, char* topic, size_t topic_capacity, void* data, size_t data_capacity, size_t* data_size, unsigned int timeout_ms) { size_t topic_size; (void)timeout_ms; if (!transport || !transport->ready) return 0; topic_size = strlen(transport->topic); if (topic_size + 1u > topic_capacity || transport->size > data_capacity) return -1; memcpy(topic, transport->topic, topic_size + 1u); if (transport->size) memcpy(data, transport->data, transport->size); *data_size = transport->size; transport->ready = 0; return 1; }\n+void ${prefix}_transport_close(${prefix}_transport* transport) { if (!transport) return; free(transport->data); free(transport); }\n`;
}

function renderCMake(profile: WorkspaceClientLibraryProfileView): string {
  const project = cleanIdentifier(profile.projectName, "protovault_client");
  const library = cleanIdentifier(profile.libraryName, "protovault_client");
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  return `cmake_minimum_required(VERSION 3.15)\nproject(${project} VERSION 1.0.0 LANGUAGES C)\n\nset(CMAKE_C_STANDARD 90)\nset(CMAKE_C_STANDARD_REQUIRED ON)\nset(CMAKE_C_EXTENSIONS ON)\nset(PV_TRANSPORT \"zmq\" CACHE STRING \"Transport adapter: zmq or mock\")\nset_property(CACHE PV_TRANSPORT PROPERTY STRINGS zmq mock)\noption(PV_BUILD_SHARED \"Build a shared library\" OFF)\n\nset(PV_SOURCES\n  src/${prefix}_runtime.c\n  src/${prefix}_topics.c\n)\nif(PV_TRANSPORT STREQUAL \"zmq\")\n  list(APPEND PV_SOURCES src/transports/${prefix}_transport_zmq.c)\nelse()\n  list(APPEND PV_SOURCES src/transports/${prefix}_transport_mock.c)\nendif()\n\nif(PV_BUILD_SHARED)\n  add_library(${library} SHARED \${PV_SOURCES})\n  target_compile_definitions(${library} PRIVATE ${macro}_BUILD_SHARED)\n  target_compile_definitions(${library} PUBLIC ${macro}_BUILD_SHARED)\nelse()\n  add_library(${library} STATIC \${PV_SOURCES})\nendif()\nadd_library(${project}::client ALIAS ${library})\n\ntarget_include_directories(${library}\n  PUBLIC $<BUILD_INTERFACE:\${CMAKE_CURRENT_SOURCE_DIR}/include>\n  PRIVATE \${CMAKE_CURRENT_SOURCE_DIR}/src\n)\ntarget_compile_definitions(${library} PRIVATE ${macro}_CLIENT_BUILD)\n\nif(PV_TRANSPORT STREQUAL \"zmq\")\n  find_package(ZeroMQ CONFIG QUIET)\n  if(TARGET libzmq)\n    target_link_libraries(${library} PRIVATE libzmq)\n  elseif(TARGET libzmq-static)\n    target_link_libraries(${library} PRIVATE libzmq-static)\n  elseif(TARGET ZeroMQ::ZeroMQ)\n    target_link_libraries(${library} PRIVATE ZeroMQ::ZeroMQ)\n  else()\n    find_path(ZEROMQ_INCLUDE_DIR zmq.h)\n    find_library(ZEROMQ_LIBRARY NAMES libzmq-v142-mt-4_3_5 libzmq-v141-mt-4_3_5 libzmq zmq)\n    if(NOT ZEROMQ_INCLUDE_DIR OR NOT ZEROMQ_LIBRARY)\n      message(FATAL_ERROR \"ZeroMQ was not found. Install libzmq, set CMAKE_PREFIX_PATH, or configure -DPV_TRANSPORT=mock for generated-library tests.\")\n    endif()\n    target_include_directories(${library} PRIVATE \${ZEROMQ_INCLUDE_DIR})\n    target_link_libraries(${library} PRIVATE \${ZEROMQ_LIBRARY})\n  endif()\n+endif()\n+\n+if(NOT WIN32)\n+  find_package(Threads REQUIRED)\n+  target_link_libraries(${library} PRIVATE Threads::Threads)\n+endif()\n+\n+if(MSVC)\n+  target_compile_definitions(${library} PRIVATE _CRT_SECURE_NO_WARNINGS)\n+  target_compile_options(${library} PRIVATE /W4)\n+else()\n+  target_compile_options(${library} PRIVATE -Wall -Wextra -Wpedantic)\n+endif()\n+\n+include(CTest)\n+if(BUILD_TESTING AND PV_TRANSPORT STREQUAL \"mock\")\n+  add_executable(${project}_cache_smoke tests/cache_smoke.c)\n+  target_link_libraries(${project}_cache_smoke PRIVATE ${library})\n+  add_test(NAME ${project}_cache_smoke COMMAND ${project}_cache_smoke)\n+endif()\n`;
}

function renderSmoke(profile: WorkspaceClientLibraryProfileView, topics: SelectedTopic[]): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  const both = topics.find(({ selection }) => selection.direction === "both");
  if (!both) return `#include \"${prefix}_topics.h\"\nint main(void) { ${prefix}_client_config config; ${prefix}_client_config_default(&config); return config.io_threads > 0u ? 0 : 1; }\n`;
  const symbol = topicSymbol(both.topic);
  const payload = typeSymbol(prefix, both.type);
  return `#include \"${prefix}_topics.h\"\n#include <string.h>\n+#if defined(_WIN32)\n+#include <windows.h>\n+#else\n+#include <unistd.h>\n+#endif\n+int main(void) {\n+  ${prefix}_client_config config; ${prefix}_client* client; ${payload} sent; ${payload} received; ${prefix}_sample_info info; int rc; int attempt;\n+  memset(&sent, 0x2a, sizeof(sent)); memset(&received, 0, sizeof(received));\n+  ${prefix}_client_config_default(&config);\n+  if (${prefix}_client_create(&config, &client) != ${macro}_OK) return 1;\n+  if (${prefix}_client_start(client) != ${macro}_OK) return 2;\n+  if (${prefix}_set_${symbol}(client, &sent) != ${macro}_OK) return 3;\n+  (void)${prefix}_publish_${symbol}_now(client);\n+  rc = ${macro}_E_NO_DATA;\n+  for (attempt = 0; attempt < 100 && rc == ${macro}_E_NO_DATA; ++attempt) {\n+#if defined(_WIN32)\n+    Sleep(5u);\n+#else\n+    usleep(5000u);\n+#endif\n+    rc = ${prefix}_get_${symbol}(client, &received, &info);\n+  }\n+  ${prefix}_client_stop(client); ${prefix}_client_destroy(client);\n+  return rc == ${macro}_OK && memcmp(&sent, &received, sizeof(sent)) == 0 && info.sequence > 0u ? 0 : 4;\n+}\n`;
}

function renderExample(profile: WorkspaceClientLibraryProfileView, topics: SelectedTopic[]): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const macro = macroIdentifier(prefix, "PV");
  const publisher = topics.find(({ selection }) => selection.direction !== "receive");
  const receiver = topics.find(({ selection }) => selection.direction !== "publish");
  return `#include \"${prefix}_topics.h\"\n#include <stdio.h>\n#include <string.h>\n\nint main(void) {\n+  ${prefix}_client_config config;\n+  ${prefix}_client* client;\n+  int rc;\n+  ${prefix}_client_config_default(&config);\n+  rc = ${prefix}_client_create(&config, &client);\n+  if (rc != ${macro}_OK) return 1;\n+  rc = ${prefix}_client_start(client);\n+  if (rc != ${macro}_OK) { ${prefix}_client_destroy(client); return 2; }\n+${publisher ? `  { ${typeSymbol(prefix, publisher.type)} value; memset(&value, 0, sizeof(value)); (void)${prefix}_set_${topicSymbol(publisher.topic)}(client, &value); }` : "  /* This profile contains no publishing DataContract. */"}\n+${receiver ? `  { ${typeSymbol(prefix, receiver.type)} value; ${prefix}_sample_info info; rc = ${prefix}_get_${topicSymbol(receiver.topic)}(client, &value, &info); printf(\"cache result: %s\\n\", ${prefix}_result_string(rc)); }` : "  /* This profile contains no receiving DataContract. */"}\n+  ${prefix}_client_stop(client);\n+  ${prefix}_client_destroy(client);\n+  return 0;\n+}\n`;
}

function renderReadme(profile: WorkspaceClientLibraryProfileView, topics: SelectedTopic[]): string {
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  return `# ${profile.name}\n\nThis C client library was generated from approved ProtoVault DataContracts. Application code writes publishing snapshots through typed \`${prefix}_set_*\` functions and reads the latest subscribed sample through typed \`${prefix}_get_*\` functions. A background worker owns all transport I/O, periodic publishing and receive-cache updates.\n\n## DataContracts\n\n${topics.map(({ topic, type, selection }) => `- \`${topic.semanticName}\` v${topic.contractVersion}: \`${topic.topicPath}\` → \`${type.qualifiedName}\` (${selection.direction}, publish ${topic.publicationPeriodMs} ms, cache TTL ${topic.cacheTtlMs} ms)`).join("\n")}\n\n## Build with ZeroMQ\n\n\`\`\`powershell\ncmake -S . -B build -DPV_TRANSPORT=zmq -DCMAKE_PREFIX_PATH=\"D:/path/to/libzmq\"\ncmake --build build --config Release\n\`\`\`\n\n## Transport-independent smoke test\n\n\`\`\`powershell\ncmake -S . -B build-mock -DPV_TRANSPORT=mock -DBUILD_TESTING=ON\ncmake --build build-mock --config Release\nctest --test-dir build-mock -C Release --output-on-failure\n\`\`\`\n\nThe generated source is C90-oriented and uses a stable C ABI. The supported Windows baseline is Visual Studio 2015 through Visual Studio 2022. Older compilers may require a compatible \`stdint.h\` and a CMake/toolchain adjustment. The transport boundary is \`src/${prefix}_internal.h\`; add future DDS or shared-memory adapters without changing the public typed API.\n`;
}

export function cClientGenerationDiagnostics(workspace: WorkspaceView, type: WorkspaceTypeView | undefined): string[] {
  const base = protocolGenerationDiagnostics(type).map((message) => message.replace("JOSim Topic", "C 客户端"));
  if (!type) return base;
  const closure = collectTypeClosure(workspace, [type]);
  for (const dependency of closure.ordered) {
    if (dependency.kind === "enum" && !dependency.underlyingType) base.push(`枚举 ${dependency.qualifiedName} 未声明固定底层类型，C ABI 不稳定。`);
    for (const field of dependency.fields) {
      const raw = field.canonicalType ?? field.type;
      if (/\[[^\d\]\s][^\]]*\]|\[\s*\]/.test(raw)) base.push(`${dependency.qualifiedName}::${field.name} 不是固定长度数组。`);
      if (/\bwchar_t\b/.test(raw)) base.push(`${dependency.qualifiedName}::${field.name} 使用 wchar_t，其大小在编译器之间不稳定。`);
    }
  }
  return [...new Set([...base, ...closure.diagnostics])];
}

export function createClientLibraryGenerationPreview(workspace: WorkspaceView, profile: WorkspaceClientLibraryProfileView): ClientLibraryGenerationPreview {
  const diagnostics: GenerationDiagnostic[] = [];
  const outputPath = resolve(workspace.rootPath, profile.outputDirectory);
  const outputRelative = normalizeSlash(relative(workspace.rootPath, outputPath));
  if (!outputRelative || outputRelative === "." || outputRelative.startsWith("../") || outputRelative === "..") diagnostics.push({ severity: "error", message: "输出目录必须位于当前工作区内，且不能是工作区根目录。" });
  for (const [label, value] of [["工程名称", profile.projectName], ["库名称", profile.libraryName], ["API 前缀", profile.apiPrefix]] as const) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) diagnostics.push({ severity: "error", message: `${label}必须是合法的 C 标识符。` });
  }
  if (profile.transport !== "zmq") diagnostics.push({ severity: "error", message: `当前版本尚未实现传输适配器：${profile.transport}。` });
  if (!profile.publishEndpoint.trim() || !profile.subscribeEndpoint.trim()) diagnostics.push({ severity: "error", message: "ZMQ 发布和订阅端点都必须填写。" });
  const topics = selectedTopics(workspace, profile);
  if (topics.length !== profile.topicSelections.length) diagnostics.push({ severity: "error", message: "Profile 中存在已删除或无法解析的 DataContract。" });
  if (topics.length === 0) diagnostics.push({ severity: "error", message: "至少选择一个 DataContract。" });
  for (const { topic, type } of topics) {
    if (topic.status !== "approved") diagnostics.push({ severity: "error", message: `${topic.name}: 只有 approved DataContract 可以进入库生成。` });
    for (const message of cClientGenerationDiagnostics(workspace, type)) diagnostics.push({ severity: "error", message: `${topic.name}: ${message}` });
  }
  const duplicatePaths = topics.map(({ topic }) => topic.topicPath).filter((path, index, all) => all.indexOf(path) !== index);
  if (duplicatePaths.length) diagnostics.push({ severity: "error", message: `Topic 路径重复：${[...new Set(duplicatePaths)].join(", ")}` });
  const symbols = topics.map(({ topic }) => topicSymbol(topic));
  const duplicateSymbols = symbols.filter((symbol, index, all) => all.indexOf(symbol) !== index);
  if (duplicateSymbols.length) diagnostics.push({ severity: "error", message: `DataContract 生成了重复的 C API 名称：${[...new Set(duplicateSymbols)].join(", ")}。` });
  const prefix = cleanIdentifier(profile.apiPrefix, "pv");
  const files = ([
    { relativePath: "README.md", ownership: "generated", content: renderReadme(profile, topics) },
    { relativePath: "CMakeLists.txt", ownership: "generated", content: renderCMake(profile) },
    { relativePath: `include/${prefix}_client.h`, ownership: "generated", content: renderPublicApi(profile) },
    { relativePath: `include/${prefix}_contracts.h`, ownership: "generated", content: renderContractTypes(workspace, profile, topics) },
    { relativePath: `include/${prefix}_topics.h`, ownership: "generated", content: renderTopicApi(profile, topics) },
    { relativePath: `src/${prefix}_internal.h`, ownership: "generated", content: renderInternalHeader(profile) },
    { relativePath: `src/${prefix}_runtime.c`, ownership: "generated", content: renderRuntime(profile) },
    { relativePath: `src/${prefix}_topics.c`, ownership: "generated", content: renderTopicTable(profile, topics) },
    { relativePath: `src/transports/${prefix}_transport_zmq.c`, ownership: "generated", content: renderZmqTransport(profile) },
    { relativePath: `src/transports/${prefix}_transport_mock.c`, ownership: "generated", content: renderMockTransport(profile) },
    { relativePath: "examples/basic.c", ownership: "generated", content: renderExample(profile, topics) },
    { relativePath: "tests/cache_smoke.c", ownership: "generated", content: renderSmoke(profile, topics) }
  ] satisfies GatewayGenerationFile[]).map((file): GatewayGenerationFile => ({ ...file, content: cleanGeneratedTemplate(file.content) }));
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
