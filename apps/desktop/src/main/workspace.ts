import { createHash, randomUUID } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { createWriteStream, promises as fs } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { promisify, TextDecoder } from "node:util";
import { workspaceViewSchema } from "@protovault/contracts";
import {
  nextEnumValue,
  renderEnumDeclaration,
  renderEnumValueDeclaration,
  renderFieldDeclaration,
  renderNewHeader,
  renderStructDeclaration
} from "./header-generator";
import {
  createJosimGatewayGenerationPreview,
  protocolGenerationDiagnostics,
  protocolSchemaHash,
  writeJosimGatewayGeneration
} from "./josim-generator";
import { createClientLibraryGenerationPreview } from "./c-client-library-generator";
import { validateGeneratedClientLibraryWithMock } from "./client-library-validator";
import { WorkspaceIndex } from "./workspace-index";
import type {
  AddFieldInput,
  AddEnumValueInput,
  CreateBaselineTagInput,
  ConvertWorkspaceHeadersToUtf8Input,
  CreateEnumInput,
  CreateHeaderInput,
  CreateGatewayProfileInput,
  CreateClientLibraryProfileInput,
  CreateNetworkFlowViewInput,
  CreateNetworkLinkInput,
  CreateNetworkNodeInput,
  CreateProtocolBindingInput,
  CreateTopicInput,
  CreateStructInput,
  DeleteEnumInput,
  DeleteEnumValueInput,
  DeleteHeaderInput,
  DeleteGatewayProfileInput,
  DeleteClientLibraryProfileInput,
  DeleteFieldInput,
  DeleteNetworkFlowViewInput,
  DeleteNetworkLinkInput,
  DeleteNetworkNodeInput,
  DeleteProtocolBindingInput,
  DeleteTopicInput,
  DeleteStructInput,
  GenerateDocumentInput,
  GenerateJosimGatewayProjectInput,
  GenerateClientLibraryProjectInput,
  GenerateNetworkReportInput,
  GeneratedDocumentReport,
  GeneratedGatewayProjectReport,
  GeneratedClientLibraryProjectReport,
  GatewayGenerationPreview,
  ClientLibraryGenerationPreview,
  ClientLibraryMockValidationReport,
  GatewayMode,
  GatewayTopicDirection,
  ClientTransportKind,
  TransportEndpointMode,
  DataContractStatus,
  DataContractCompatibility,
  GitBranchInfo,
  GitCommitFileChange,
  GitCheckoutBranchInput,
  GitCommitInput,
  GitCreateBranchInput,
  GitCommitGraphEntry,
  GitDiffInput,
  GitFileDiff,
  GitOperationResult,
  GitPathInput,
  GitSemanticDiffInput,
  GitTagInfo,
  GitWorkspaceInput,
  GitWorkspaceStatus,
  PasteFieldsInput,
  RenameEnumInput,
  RenameHeaderInput,
  RenameStructInput,
  ReorderFieldsInput,
  ReorderStructsInput,
  SemanticChange,
  SemanticDiffReport,
  NetworkNodeKind,
  NetworkTransportKind,
  JOSimIntegrationMode,
  ProtocolBaselineSummary,
  ProtocolBindingCriticality,
  TopicMatchMode,
  TopicOverflowPolicy,
  TopicWireFormat,
  UpdateGatewayProfileInput,
  UpdateClientLibraryProfileInput,
  UpdateNetworkLinkInput,
  UpdateNetworkFlowViewInput,
  UpdateNetworkNodeInput,
  UpdateProtocolBindingInput,
  UpdateTopicInput,
  UpdateDataFlowInput,
  UpdateEnumValueInput,
  UpdateFieldInput,
  UpdateHeaderContentInput,
  UpdateHeaderIncludesInput,
  UpdateNoteInput,
  UpdateWorkspaceIncludePathsInput,
  WorkspaceDirectoryView,
  WorkspaceDiagnostic,
  WorkspaceEncodingConversionResult,
  WorkspaceEnumValueView,
  WorkspaceFieldLayoutView,
  WorkspaceFileView,
  WorkspaceHeaderEncoding,
  WorkspaceLintIssue,
  WorkspaceLintReport,
  WorkspaceMemoryLayoutView,
  WorkspaceNetworkMapView,
  WorkspaceNetworkNodeView,
  WorkspaceNetworkLinkView,
  WorkspaceProtocolBindingView,
  WorkspaceTopicView,
  WorkspaceGatewayProfileView,
  WorkspaceClientLibraryProfileView,
  WorkspaceProtocolOntologyView,
  WorkspaceProjectTopologyView,
  WorkspaceFlowView,
  WorkspaceScanProgress,
  WorkspaceTypeView,
  WorkspaceView
} from "../shared/workspace";

const execFileAsync = promisify(execFile);
const HEADER_EXTENSIONS = new Set([".h", ".hh", ".hpp", ".hxx"]);
const AST_DUMP_DEFAULT_MAX_MB = 256;
const AST_DUMP_STDERR_MAX_BYTES = 2 * 1024 * 1024;
const DESKTOP_ROOT_FROM_MAIN = resolve(__dirname, "..", "..");
const PROTOVAULT_TOOLS_DIR = "protovault-tools";
const CLANG_COMPAT_DIR = "clang-compat";
let cachedClangPath: string | undefined;
let cachedGitPath: string | undefined;
const HEADER_PARSE_CACHE_LIMIT = 4096;
const HEADER_PARSER_CACHE_VERSION = "7";
const GIT_OUTPUT_MAX_BYTES = 16 * 1024 * 1024;
const headerParseCache = new Map<string, { fingerprint: string; types: WorkspaceTypeView[]; diagnostics: WorkspaceDiagnostic[] }>();
const gitRepositoryContextCache = new Map<string, Promise<GitRepositoryContext | null>>();
const IGNORED_DIRECTORY_NAMES = new Set([
  ".cache",
  ".git",
  ".protocol",
  ".vs",
  "coverage",
  "debug",
  "dist",
  "obj",
  "node_modules",
  "out",
  "playwright-report",
  "release",
  "test-results"
]);
const VENDOR_DIRECTORY_NAMES = new Set([
  "boost",
  "deps",
  "dependencies",
  "eigen",
  "external",
  "extern",
  "fmt",
  "glm",
  "googletest",
  "gtest",
  "nlohmann",
  "pugixml",
  "rapidjson",
  "spdlog",
  "third-party",
  "third_party",
  "vendor",
  "vendors",
  "yaml-cpp"
]);

const BASE_TYPE_SIZE: Record<string, { size: number; alignment: number }> = {
  "std::int8_t": { size: 1, alignment: 1 },
  "std::uint8_t": { size: 1, alignment: 1 },
  "std::int16_t": { size: 2, alignment: 2 },
  "std::uint16_t": { size: 2, alignment: 2 },
  "std::int32_t": { size: 4, alignment: 4 },
  "std::uint32_t": { size: 4, alignment: 4 },
  "std::int64_t": { size: 8, alignment: 8 },
  "std::uint64_t": { size: 8, alignment: 8 },
  int8_t: { size: 1, alignment: 1 },
  uint8_t: { size: 1, alignment: 1 },
  int16_t: { size: 2, alignment: 2 },
  uint16_t: { size: 2, alignment: 2 },
  int32_t: { size: 4, alignment: 4 },
  uint32_t: { size: 4, alignment: 4 },
  int64_t: { size: 8, alignment: 8 },
  uint64_t: { size: 8, alignment: 8 },
  float: { size: 4, alignment: 4 },
  double: { size: 8, alignment: 8 },
  "long double": { size: 8, alignment: 8 },
  bool: { size: 1, alignment: 1 },
  char: { size: 1, alignment: 1 },
  "signed char": { size: 1, alignment: 1 },
  "unsigned char": { size: 1, alignment: 1 },
  char8_t: { size: 1, alignment: 1 },
  char16_t: { size: 2, alignment: 2 },
  char32_t: { size: 4, alignment: 4 },
  wchar_t: { size: 2, alignment: 2 },
  short: { size: 2, alignment: 2 },
  "short int": { size: 2, alignment: 2 },
  "signed short": { size: 2, alignment: 2 },
  "signed short int": { size: 2, alignment: 2 },
  "unsigned short": { size: 2, alignment: 2 },
  "unsigned short int": { size: 2, alignment: 2 },
  int: { size: 4, alignment: 4 },
  signed: { size: 4, alignment: 4 },
  "signed int": { size: 4, alignment: 4 },
  unsigned: { size: 4, alignment: 4 },
  "unsigned int": { size: 4, alignment: 4 },
  long: { size: 4, alignment: 4 },
  "long int": { size: 4, alignment: 4 },
  "signed long": { size: 4, alignment: 4 },
  "signed long int": { size: 4, alignment: 4 },
  "unsigned long": { size: 4, alignment: 4 },
  "unsigned long int": { size: 4, alignment: 4 },
  "long long": { size: 8, alignment: 8 },
  "long long int": { size: 8, alignment: 8 },
  "signed long long": { size: 8, alignment: 8 },
  "signed long long int": { size: 8, alignment: 8 },
  "unsigned long long": { size: 8, alignment: 8 },
  "unsigned long long int": { size: 8, alignment: 8 },
  "std::byte": { size: 1, alignment: 1 }
};

// Windows x64 uses LLP64: long/wchar_t are 4/2 bytes and long double is 8 bytes.
// Clang normalizes legal spelling variants (for example `short unsigned int`) to
// the canonical names represented above before they reach the AST view.
const CANONICAL_CPP_TYPE_SIZE = BASE_TYPE_SIZE;

const NETWORK_NODE_KINDS = new Set<NetworkNodeKind>([
  "simulator",
  "model",
  "service",
  "gateway",
  "storage",
  "visualization",
  "hardware",
  "external",
  "other"
]);

const NETWORK_TRANSPORT_KINDS = new Set<NetworkTransportKind>(["udp", "tcp", "dds", "shared-memory", "file", "mq", "custom", "manual"]);
const PROTOCOL_BINDING_CRITICALITIES = new Set<ProtocolBindingCriticality>(["low", "normal", "high", "critical"]);
const NETWORK_FLOW_VIEW_SOURCES = new Set<WorkspaceFlowView["source"]>(["manual", "derived", "ai"]);
const TOPIC_MATCH_MODES = new Set<TopicMatchMode>(["exact", "prefix"]);
const TOPIC_WIRE_FORMATS = new Set<TopicWireFormat>(["raw-struct", "protovault-framed-v1"]);
const TOPIC_OVERFLOW_POLICIES = new Set<TopicOverflowPolicy>(["latest", "drop-oldest", "drop-newest", "reject"]);
const DATA_CONTRACT_STATUSES = new Set<DataContractStatus>(["draft", "review", "approved", "deprecated"]);
const DATA_CONTRACT_COMPATIBILITIES = new Set<DataContractCompatibility>(["exact", "backward", "forward", "full"]);
const GATEWAY_TOPIC_DIRECTIONS = new Set<GatewayTopicDirection>(["receive", "publish", "both"]);
const GATEWAY_MODES = new Set<GatewayMode>(["communication-only", "simulation-federate"]);
const JOSIM_INTEGRATION_MODES = new Set<JOSimIntegrationMode>(["package", "source"]);
const CLIENT_TRANSPORT_KINDS = new Set<ClientTransportKind>(["zmq"]);
const TRANSPORT_ENDPOINT_MODES = new Set<TransportEndpointMode>(["bind", "connect"]);

type SizeInfo = { size: number; alignment: number; supported: true } | { supported: false; reason: string };

interface ScanWorkspaceOptions {
  onProgress?: (progress: WorkspaceScanProgress) => void;
  signal?: AbortSignal;
}

interface AstNode {
  id?: string;
  kind?: string;
  name?: string;
  completeDefinition?: boolean;
  isBitfield?: boolean;
  scopedEnumTag?: string;
  type?: { qualType?: string; desugaredQualType?: string };
  value?: string | boolean;
  loc?: AstLocation;
  range?: { begin?: AstLocation; end?: AstLocation };
  inner?: AstNode[];
}

interface HeaderScanResult {
  types: WorkspaceTypeView[];
  hadErrors: boolean;
}

class ClangAstDumpError extends Error {
  astOutput = "";

  constructor(message: string) {
    super(message);
    this.name = "ClangAstDumpError";
  }
}

interface AstLocation {
  file?: string;
  line?: number;
  col?: number;
  includedFrom?: { file?: string };
  spellingLoc?: AstLocation;
  expansionLoc?: AstLocation;
}

function pathFromLocation(location?: AstLocation): string | undefined {
  return location?.file
    ?? location?.spellingLoc?.file
    ?? location?.expansionLoc?.file;
}

function hasIncludedFrom(location?: AstLocation): boolean {
  return Boolean(location?.includedFrom ?? location?.spellingLoc?.includedFrom ?? location?.expansionLoc?.includedFrom);
}

function scanAbortError(): Error {
  const error = new Error("工作区扫描已取消。");
  error.name = "AbortError";
  return error;
}

function throwIfScanAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw scanAbortError();
}

interface WorkspaceDiscovery {
  directories: string[];
  headers: string[];
}

interface GitRepositoryContext {
  repositoryRoot: string;
  workspaceRelativePath: string;
}

function shouldSkipDirectory(name: string): boolean {
  const normalized = name.toLowerCase();
  const includeVendorHeaders = ["1", "true", "yes"].includes((process.env.PROTOVAULT_INCLUDE_VENDOR_HEADERS ?? "").toLowerCase());
  return IGNORED_DIRECTORY_NAMES.has(normalized)
    || (!includeVendorHeaders && VENDOR_DIRECTORY_NAMES.has(normalized))
    || normalized.startsWith("build")
    || normalized.startsWith("cmake-build");
}

function includeRootsForHeaders(root: string, headers: string[], additionalIncludeRoots: string[] = []): string[] {
  const workspaceRoots = new Set<string>([resolve(root)]);
  for (const header of headers) {
    let current = dirname(header);
    while (isInsideWorkspace(current, root)) {
      workspaceRoots.add(resolve(current));
      if (current === root) break;
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  const ordered: string[] = [];
  const seen = new Set<string>();
  const append = (path: string): void => {
    const normalized = resolve(path);
    const identity = normalized.toLowerCase();
    if (seen.has(identity)) return;
    seen.add(identity);
    ordered.push(normalized);
  };
  append(root);
  [...workspaceRoots]
    .filter((path) => resolve(path).toLowerCase() !== resolve(root).toLowerCase())
    .sort((left, right) => left.localeCompare(right))
    .forEach(append);
  additionalIncludeRoots.forEach(append);
  return ordered;
}

async function discoverWorkspace(root: string, signal?: AbortSignal): Promise<WorkspaceDiscovery> {
  const directories: string[] = [];
  const headers: string[] = [];
  async function walk(current: string): Promise<void> {
    throwIfScanAborted(signal);
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      throwIfScanAborted(signal);
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        if (shouldSkipDirectory(entry.name)) continue;
        directories.push(fullPath);
        await walk(fullPath);
      } else if (HEADER_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        headers.push(fullPath);
      }
    }
  }
  await walk(root);
  return {
    directories: directories.sort((a, b) => a.localeCompare(b)),
    headers: headers.sort((a, b) => a.localeCompare(b))
  };
}

function electronResourcesPath(): string | undefined {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  return resourcesPath ? resolve(resourcesPath) : undefined;
}

function optionalJoin(root: string | undefined, ...segments: string[]): string | undefined {
  return root ? join(root, ...segments) : undefined;
}

async function executableWorks(candidate: string | undefined, versionArgs = ["--version"]): Promise<string | undefined> {
  if (!candidate) return undefined;
  try {
    await execFileAsync(candidate, versionArgs, { windowsHide: true });
    return candidate;
  } catch {
    return undefined;
  }
}

function bundledToolCandidate(relativeToolPath: string): Array<string | undefined> {
  return [
    optionalJoin(electronResourcesPath(), PROTOVAULT_TOOLS_DIR, ...relativeToolPath.split("/")),
    join(DESKTOP_ROOT_FROM_MAIN, "vendor-tools", ...relativeToolPath.split("/"))
  ];
}

async function firstWorkingExecutable(candidates: Array<string | undefined>, versionArgs = ["--version"]): Promise<string | undefined> {
  for (const candidate of candidates) {
    const working = await executableWorks(candidate, versionArgs);
    if (working) return working;
  }
  return undefined;
}

async function findClang(): Promise<string> {
  if (cachedClangPath) return cachedClangPath;
  const configured = process.env.PROTOVAULT_CLANG_PATH;
  const candidates = [
    configured,
    ...bundledToolCandidate("llvm/bin/clang++.exe"),
    "C:\\Program Files\\LLVM\\bin\\clang++.exe",
    "clang++.exe"
  ];
  const clang = await firstWorkingExecutable(candidates);
  if (!clang) {
    throw new Error("未找到 Clang。发布包应内置 LLVM/Clang；开发模式请安装 LLVM，或设置 PROTOVAULT_CLANG_PATH。");
  }
  cachedClangPath = clang;
  return clang;
}

async function clangCompatibilityIncludeRoots(): Promise<string[]> {
  const candidates = [
    optionalJoin(electronResourcesPath(), CLANG_COMPAT_DIR),
    join(DESKTOP_ROOT_FROM_MAIN, "resources", CLANG_COMPAT_DIR)
  ].filter(Boolean) as string[];
  const roots: string[] = [];
  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate);
      if (stat.isDirectory()) roots.push(candidate);
    } catch {
      // Optional compatibility include path.
    }
  }
  return [...new Set(roots)];
}

async function clangCommonArgs(includeRoots: string[]): Promise<string[]> {
  const compatibilityRoots = await clangCompatibilityIncludeRoots();
  return [
    ...compatibilityRoots.flatMap((includeRoot) => ["-isystem", includeRoot]),
    ...includeRoots.flatMap((includeRoot) => ["-I", includeRoot])
  ];
}

async function findGit(): Promise<string> {
  if (cachedGitPath) return cachedGitPath;
  const configured = process.env.PROTOVAULT_GIT_PATH;
  const candidates = [
    configured,
    ...bundledToolCandidate("git/cmd/git.exe"),
    ...bundledToolCandidate("git/mingw64/bin/git.exe"),
    "C:\\Program Files\\Git\\cmd\\git.exe",
    "git"
  ];
  const gitPath = await firstWorkingExecutable(candidates);
  if (!gitPath) {
    throw new Error("未找到 Git。发布包应内置 Git；开发模式请安装 Git，或设置 PROTOVAULT_GIT_PATH。");
  }
  cachedGitPath = gitPath;
  return gitPath;
}

function gitRuntimeEnv(gitPath: string): NodeJS.ProcessEnv {
  const normalized = resolve(gitPath);
  const lower = normalized.toLowerCase();
  const root = lower.endsWith("\\cmd\\git.exe") || lower.endsWith("/cmd/git.exe")
    ? resolve(dirname(normalized), "..")
    : lower.endsWith("\\mingw64\\bin\\git.exe") || lower.endsWith("/mingw64/bin/git.exe")
      ? resolve(dirname(normalized), "..", "..")
      : undefined;
  const extraPath = root
    ? [join(root, "cmd"), join(root, "mingw64", "bin"), join(root, "usr", "bin")]
    : [dirname(normalized)];
  return {
    ...process.env,
    PATH: [...extraPath, process.env.PATH ?? ""].filter(Boolean).join(";")
  };
}

function stableId(kind: string, qualifiedName: string): string {
  return `${kind}:${createHash("sha1").update(qualifiedName).digest("hex").slice(0, 16)}`;
}

function contentHash(content: string | Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

interface DecodedHeaderSource {
  content: string;
  encoding: WorkspaceHeaderEncoding;
  rawHash: string;
}

function decodeHeaderBuffer(buffer: Buffer): DecodedHeaderSource {
  const rawHash = contentHash(buffer);
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return { content: buffer.subarray(3).toString("utf8"), encoding: "utf8-bom", rawHash };
  }
  try {
    return { content: new TextDecoder("utf-8", { fatal: true }).decode(buffer), encoding: "utf8", rawHash };
  } catch {
    try {
      return { content: new TextDecoder("gb18030", { fatal: true }).decode(buffer), encoding: "gb18030", rawHash };
    } catch {
      return { content: buffer.toString("utf8"), encoding: "unknown", rawHash };
    }
  }
}

async function readHeaderSource(path: string): Promise<DecodedHeaderSource> {
  return decodeHeaderBuffer(await fs.readFile(path));
}

async function readEditableHeaderContent(path: string): Promise<string> {
  const source = await readHeaderSource(path);
  if (source.encoding === "gb18030") {
    throw new Error("当前 Header 使用 GBK/GB18030 编码。请先在工作区设置中执行“批量转为 UTF-8”，再进行结构化编辑。");
  }
  if (source.encoding === "unknown") {
    throw new Error("当前 Header 编码无法可靠识别。请先将文件转换为 UTF-8，再进行结构化编辑。");
  }
  return source.content;
}

function resolveSourcePath(file: string | undefined, workspaceRoot: string, fallback: string): string {
  if (!file) return fallback;
  return resolve(isAbsolute(file) ? file : join(workspaceRoot, file));
}

function isInsideWorkspace(file: string, workspaceRoot: string): boolean {
  const relativePath = relative(workspaceRoot, file);
  return relativePath === "" || (!relativePath.startsWith("..") && !isAbsolute(relativePath));
}

function assertWorkspaceFile(workspaceRoot: string, filePath: string): string {
  const root = resolve(workspaceRoot);
  const target = resolve(filePath);
  if (!isInsideWorkspace(target, root)) throw new Error("目标路径必须位于当前工作区内。");
  return target;
}

function sanitizeHeaderRelativePath(relativePath: string): string {
  const normalized = relativePath.trim().replaceAll("\\", "/").replace(/^\/+/, "");
  if (!normalized) throw new Error("Header 相对路径不能为空。");
  if (normalized.split("/").some((segment) => segment === ".." || segment === "")) {
    throw new Error("Header 相对路径不能包含空目录或上级目录。");
  }
  const extension = extname(normalized).toLowerCase();
  if (!HEADER_EXTENSIONS.has(extension)) throw new Error("Header 文件必须使用 .h、.hh、.hpp 或 .hxx 后缀。");
  return normalized;
}

function sanitizeCppIdentifier(name: string, label: string): string {
  const trimmed = name.trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed)) throw new Error(`${label} 必须是合法 C++ 标识符。`);
  return trimmed;
}

function sanitizeCppType(type: string): string {
  const trimmed = type.trim();
  if (!trimmed || /[;{}]/.test(trimmed)) throw new Error("字段类型不能为空，且不能包含 ;、{ 或 }。");
  return trimmed;
}

function sanitizeFieldInitializer(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (/[;]|\/\//.test(trimmed) || /\/\*/.test(trimmed)) throw new Error("字段初始化值不能包含注释或分号。");
  if (/[{}]/.test(trimmed) && trimmed !== "{}") throw new Error("当前只支持空聚合初始化 {}，或基础字面量初始化。");
  return trimmed;
}

function normalizeRelativePath(value: string): string {
  return value.replaceAll("\\", "/").replace(/^\/+/, "");
}

function includeReferenceForHeader(root: string, headerPath: string): string {
  return relative(root, headerPath).replaceAll("\\", "/");
}

function resolveInternalInclude(root: string, sourceHeader: string, includeValue: string, headerByRelativePath: Map<string, string>): string | null {
  const normalized = normalizeRelativePath(includeValue);
  const direct = headerByRelativePath.get(normalized);
  if (direct) return direct;
  const sibling = normalizeRelativePath(relative(root, resolve(dirname(sourceHeader), includeValue)));
  return headerByRelativePath.get(sibling) ?? null;
}

function wouldCreateIncludeCycle(graph: Map<string, Set<string>>, from: string, to: string): boolean {
  if (from === to) return true;
  const visited = new Set<string>();
  const stack = [to];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === from) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const next of graph.get(current) ?? []) stack.push(next);
  }
  return false;
}

function rewriteInternalIncludes(content: string, includeReferences: string[], headerByInclude: Map<string, string>): string {
  const lines = content.split(/\r?\n/);
  const output: string[] = [];
  let inserted = false;
  let lastIncludeIndex = -1;
  const requested = includeReferences.map((includePath) => `#include "${includePath}"`);

  for (const line of lines) {
    const match = line.match(/^\s*#\s*include\s*"([^"]+)"\s*$/);
    if (match && headerByInclude.has(normalizeRelativePath(match[1]))) {
      if (!inserted) {
        output.push(...requested);
        inserted = true;
      }
      lastIncludeIndex = output.length - 1;
      continue;
    }
    output.push(line);
    if (/^\s*#\s*include\b/.test(line)) lastIncludeIndex = output.length - 1;
  }

  if (!inserted && requested.length > 0) {
    const insertAt = lastIncludeIndex >= 0 ? lastIncludeIndex + 1 : 0;
    output.splice(insertAt, 0, ...requested);
  }
  return output.join("\n");
}

function structPattern(structName: string): RegExp {
  return new RegExp(`(struct\\s+)${structName}(\\s*\\{[\\s\\S]*?\\n\\s*\\};)`);
}

function enumPattern(enumName: string): RegExp {
  return new RegExp(`(enum\\s+(?:class\\s+)?)${enumName}([^\\{]*\\{[\\s\\S]*?\\n\\s*\\};)`);
}

function enumBlockPattern(enumName: string): RegExp {
  return new RegExp(`(enum\\s+(?:class\\s+)?${enumName}[^\\{]*\\{)([\\s\\S]*?)(\\n\\s*\\};)`);
}

function ensureEnumBodyTrailingComma(body: string): string {
  const lines = body.trimEnd().split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index] ?? "";
    if (!line.trim() || isCommentOnlyLine(line)) continue;
    if (!line.trimEnd().endsWith(",")) {
      lines[index] = `${line.trimEnd()},`;
    }
    break;
  }
  return lines.join("\n");
}

const BRIEF_COMMENT_TAG = "@brief";
const LEGACY_NOTE_COMMENT_TAG = "@protovault-note:";
const CONTROLLED_LINE_COMMENT_PATTERN = new RegExp(`^\\s*///\\s*(?:${escapeRegExp(BRIEF_COMMENT_TAG)}\\b|${escapeRegExp(LEGACY_NOTE_COMMENT_TAG)})(?:\\s?(.*))?$`);

interface SourceCommentBlock {
  start: number;
  end: number;
  note: string;
}

function isCommentOnlyLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*") || trimmed.endsWith("*/");
}

function stripCommentTag(text: string): string {
  return text
    .replace(new RegExp(`^\\s*${escapeRegExp(LEGACY_NOTE_COMMENT_TAG)}\\s*`), "")
    .replace(new RegExp(`^\\s*${escapeRegExp(BRIEF_COMMENT_TAG)}\\b\\s*`), "")
    .trimEnd();
}

function lineCommentText(line: string): string | undefined {
  const match = line.match(/^\s*\/\/\/?!?\s?(.*)$/);
  return match ? stripCommentTag(match[1] ?? "") : undefined;
}

function splitInlineLineComment(line: string): { code: string; note?: string } {
  const index = line.indexOf("//");
  if (index < 0) return { code: line };
  const note = line.slice(index + 2).trim();
  return { code: line.slice(0, index).trimEnd(), note: note || undefined };
}

function inlineFieldComment(lines: string[], line?: number): string | undefined {
  if (!line) return undefined;
  const text = lines[line - 1];
  if (text === undefined) return undefined;
  return splitInlineLineComment(text).note;
}

function fieldInitializerFromLine(lines: string[], line?: number): string | undefined {
  if (!line) return undefined;
  const raw = lines[line - 1];
  if (raw === undefined) return undefined;
  const code = splitInlineLineComment(raw).code;
  const match = code.match(/=\s*(.*?)\s*;?\s*$/);
  return match?.[1]?.trim() || undefined;
}

function blockCommentText(lines: string[]): string {
  const raw = lines.join("\n")
    .replace(/^\s*\/\*!?\*?/, "")
    .replace(/\*\/\s*$/, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\*\s?/, "").trimEnd());
  return stripCommentTag(raw.join("\n").trim());
}

function commentBlockBefore(lines: string[], lineIndex: number): SourceCommentBlock | undefined {
  if (lineIndex <= 0 || lineIndex > lines.length) return undefined;
  const previous = lines[lineIndex - 1] ?? "";
  const lineText = lineCommentText(previous);
  if (lineText !== undefined) {
    const collected: string[] = [];
    let start = lineIndex - 1;
    for (let index = lineIndex - 1; index >= 0; index -= 1) {
      const text = lineCommentText(lines[index] ?? "");
      if (text === undefined) break;
      collected.unshift(text);
      start = index;
    }
    return { start, end: lineIndex, note: collected.join("\n").trim() };
  }

  if (previous.trimEnd().endsWith("*/")) {
    let start = lineIndex - 1;
    for (let index = lineIndex - 1; index >= 0; index -= 1) {
      start = index;
      if ((lines[index] ?? "").includes("/*")) break;
    }
    if ((lines[start] ?? "").includes("/*")) {
      return { start, end: lineIndex, note: blockCommentText(lines.slice(start, lineIndex)) };
    }
  }
  return undefined;
}

interface SourceLineBlock {
  id: string;
  start: number;
  end: number;
  lines: string[];
}

function sourceLineEnding(content: string): "\r\n" | "\n" {
  return content.includes("\r\n") ? "\r\n" : "\n";
}

function assertExactOrder(currentIds: string[], orderedIds: string[], label: string): void {
  if (orderedIds.length !== currentIds.length || new Set(orderedIds).size !== orderedIds.length) {
    throw new Error(`${label}排序列表必须完整且不能包含重复项。`);
  }
  const current = new Set(currentIds);
  if (orderedIds.some((id) => !current.has(id))) throw new Error(`${label}排序列表包含不属于当前对象的成员。`);
}

function replaceBlocksInSlots(lines: string[], blocks: SourceLineBlock[], orderedIds: string[]): string[] {
  const slots = [...blocks].sort((left, right) => left.start - right.start);
  for (let index = 1; index < slots.length; index += 1) {
    if (slots[index - 1].end > slots[index].start) {
      throw new Error("源码成员共享同一声明行或注释块，暂不能安全拖拽排序。");
    }
  }
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const output = [...lines];
  for (let index = slots.length - 1; index >= 0; index -= 1) {
    const slot = slots[index];
    const replacement = byId.get(orderedIds[index]);
    if (!replacement) throw new Error("无法找到排序目标的源码块。");
    output.splice(slot.start, slot.end - slot.start, ...replacement.lines);
  }
  return output;
}

function fieldSourceBlock(lines: string[], field: WorkspaceTypeView["fields"][number]): SourceLineBlock {
  if (!field.location?.line) throw new Error(`字段 ${field.name} 缺少源码位置，暂不能拖拽排序。`);
  const lineIndex = field.location.line - 1;
  const line = lines[lineIndex] ?? "";
  if (!new RegExp(`\\b${escapeRegExp(field.name)}\\b`).test(line) || !line.includes(";")) {
    throw new Error(`无法在 Header 中定位字段声明行：${field.name}`);
  }
  const comment = commentBlockBefore(lines, lineIndex);
  const start = comment?.start ?? lineIndex;
  return { id: field.id, start, end: lineIndex + 1, lines: lines.slice(start, lineIndex + 1) };
}

function structDeclarationEndLineIndex(lines: string[], declarationLineIndex: number, name: string): number {
  const sanitized = stripCommentsPreserveLines(lines.slice(declarationLineIndex).join("\n")).split(/\r?\n/);
  let depth = 0;
  let opened = false;
  for (let offset = 0; offset < sanitized.length; offset += 1) {
    const line = sanitized[offset] ?? "";
    const opens = countOccurrences(line, "{");
    const closes = countOccurrences(line, "}");
    if (opens > 0) opened = true;
    depth += opens - closes;
    if (opened && depth === 0) {
      if (!/}\s*;/.test(line)) throw new Error(`无法确认 struct ${name} 的声明结束位置。`);
      return declarationLineIndex + offset + 1;
    }
  }
  throw new Error(`无法在 Header 中定位 struct ${name} 的完整声明。`);
}

function structSourceBlock(lines: string[], type: WorkspaceTypeView): SourceLineBlock {
  if (!type.location?.line) throw new Error(`struct ${type.name} 缺少源码位置，暂不能拖拽排序。`);
  const declarationLineIndex = type.location.line - 1;
  if (!new RegExp(`\\bstruct\\s+${escapeRegExp(type.name)}\\b`).test(lines[declarationLineIndex] ?? "")) {
    throw new Error(`无法在 Header 中定位 struct ${type.name} 的声明起点。`);
  }
  const comment = commentBlockBefore(lines, declarationLineIndex);
  const start = comment?.start ?? declarationLineIndex;
  const end = structDeclarationEndLineIndex(lines, declarationLineIndex, type.name);
  return { id: type.id, start, end, lines: lines.slice(start, end) };
}

async function atomicWriteFile(targetPath: string, content: string): Promise<void> {
  await fs.mkdir(dirname(targetPath), { recursive: true });
  const tempPath = join(dirname(targetPath), `.${basename(targetPath)}.${process.pid}.${Date.now()}.tmp`);
  await fs.writeFile(tempPath, content, "utf8");
  await fs.rename(tempPath, targetPath);
}

interface WorkspaceMetadata {
  schemaVersion: 1;
  notes: Record<string, string>;
  dataFlows: Record<string, { producers: string[]; consumers: string[] }>;
}

interface WorkspaceScanSettings {
  additionalIncludePaths: string[];
}

interface SourceNoteScan {
  notes: Record<string, string>;
  targetIds: Set<string>;
}

function metadataPath(root: string): string {
  return join(root, ".protocol", "meta", "metadata.json");
}

function workspaceRecordPath(root: string): string {
  return join(root, ".protocol", "workspace.json");
}

function normalizeAdditionalIncludePaths(root: string, values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const normalized: string[] = [];
  const identities = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed || trimmed.includes("\0")) continue;
    const displayPath = trimmed.replaceAll("/", "\\");
    const identity = resolve(isAbsolute(displayPath) ? displayPath : join(root, displayPath)).toLowerCase();
    if (identities.has(identity)) continue;
    identities.add(identity);
    normalized.push(displayPath);
  }
  return normalized;
}

async function readWorkspaceSettings(root: string): Promise<WorkspaceScanSettings> {
  try {
    const parsed = JSON.parse(await fs.readFile(workspaceRecordPath(root), "utf8")) as {
      settings?: { additionalIncludePaths?: unknown };
    };
    return { additionalIncludePaths: normalizeAdditionalIncludePaths(root, parsed.settings?.additionalIncludePaths) };
  } catch {
    return { additionalIncludePaths: [] };
  }
}

async function resolveAdditionalIncludeRoots(root: string, configuredPaths: string[]): Promise<{
  roots: string[];
  diagnostics: WorkspaceDiagnostic[];
}> {
  const roots: string[] = [];
  const diagnostics: WorkspaceDiagnostic[] = [];
  const seen = new Set<string>();
  for (const configuredPath of configuredPaths) {
    const target = resolve(isAbsolute(configuredPath) ? configuredPath : join(root, configuredPath));
    const identity = target.toLowerCase();
    if (seen.has(identity)) continue;
    seen.add(identity);
    try {
      const stat = await fs.stat(target);
      if (!stat.isDirectory()) throw new Error("不是目录");
      roots.push(target);
    } catch {
      diagnostics.push({
        severity: "warning",
        message: `补充依赖路径不可用，已跳过：${configuredPath}`
      });
    }
  }
  return { roots, diagnostics };
}

async function writeWorkspaceSettings(root: string, additionalIncludePaths: string[]): Promise<void> {
  const recordPath = workspaceRecordPath(root);
  let record: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(await fs.readFile(recordPath, "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) record = parsed as Record<string, unknown>;
  } catch {
    // A first-time setting save intentionally creates the record before scanning.
  }
  const existingSettings = record.settings && typeof record.settings === "object" && !Array.isArray(record.settings)
    ? record.settings as Record<string, unknown>
    : {};
  const nextRecord = {
    ...record,
    schemaVersion: 1,
    workspace: record.workspace ?? { name: basename(root), rootPath: root },
    settings: { ...existingSettings, additionalIncludePaths }
  };
  await atomicWriteFile(recordPath, `${JSON.stringify(nextRecord, null, 2)}\n`);
}

async function readMetadata(root: string): Promise<WorkspaceMetadata> {
  try {
    const parsed = JSON.parse(await fs.readFile(metadataPath(root), "utf8")) as Partial<WorkspaceMetadata>;
    return { schemaVersion: 1, notes: parsed.notes ?? {}, dataFlows: normalizeMetadataDataFlows(parsed.dataFlows) };
  } catch {
    return { schemaVersion: 1, notes: {}, dataFlows: {} };
  }
}

async function writeMetadata(root: string, metadata: WorkspaceMetadata): Promise<void> {
  await atomicWriteFile(metadataPath(root), `${JSON.stringify(metadata, null, 2)}\n`);
}

function mergeMetadataWithSourceNotes(metadata: WorkspaceMetadata, sourceScan: SourceNoteScan): WorkspaceMetadata {
  const notes = { ...metadata.notes };
  for (const targetId of sourceScan.targetIds) {
    if (sourceScan.notes[targetId]) notes[targetId] = sourceScan.notes[targetId];
    else delete notes[targetId];
  }
  return { schemaVersion: 1, notes, dataFlows: metadata.dataFlows };
}

function metadataEquals(left: WorkspaceMetadata, right: WorkspaceMetadata): boolean {
  return JSON.stringify(left.notes) === JSON.stringify(right.notes)
    && JSON.stringify(left.dataFlows) === JSON.stringify(right.dataFlows);
}

function applyMetadata(workspace: WorkspaceView, metadata: WorkspaceMetadata): WorkspaceView {
  return {
    ...workspace,
    types: workspace.types.map((type) => ({
      ...type,
      note: metadata.notes[type.id],
      dataFlow: metadata.dataFlows[type.id],
      fields: type.fields.map((field) => ({ ...field, note: metadata.notes[field.id] })),
      values: type.values.map((value) => ({ ...value, note: metadata.notes[value.id] }))
    }))
  };
}

function normalizeMetadataDataFlows(value: unknown): Record<string, { producers: string[]; consumers: string[] }> {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, { producers: string[]; consumers: string[] }> = {};
  for (const [id, flow] of Object.entries(value as Record<string, unknown>)) {
    if (!flow || typeof flow !== "object") continue;
    const candidate = flow as { producers?: unknown; consumers?: unknown };
    const producers = normalizeFlowTags(candidate.producers);
    const consumers = normalizeFlowTags(candidate.consumers);
    if (producers.length > 0 || consumers.length > 0) result[id] = { producers, consumers };
  }
  return result;
}

function normalizeFlowTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => typeof item === "string" ? item.trim() : "").filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function networkPath(root: string): string {
  return join(root, ".protocol", "network", "network.json");
}

function emptyNetworkMap(updatedAt?: string): WorkspaceNetworkMapView {
  return {
    schemaVersion: 2,
    nodes: [],
    links: [],
    bindings: [],
    topics: [],
    gatewayProfiles: [],
    clientLibraryProfiles: [],
    views: [],
    projectTopology: { participants: [], flows: [], issues: [] },
    updatedAt
  };
}

function cleanOptionalText(value: unknown): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return text || undefined;
}

function cleanRequiredText(value: string, label: string): string {
  const text = value.trim();
  if (!text) throw new Error(`${label} 不能为空。`);
  return text;
}

function normalizePositiveNumber(value: unknown, fallback: number, label: string): number {
  const numberValue = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numberValue) || numberValue <= 0) throw new Error(`${label} 必须大于 0。`);
  return numberValue;
}

function normalizeNonNegativeNumber(value: unknown, label: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const numberValue = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numberValue) || numberValue < 0) throw new Error(`${label} 不能小于 0。`);
  return numberValue;
}

function normalizePositiveInteger(value: unknown, fallback: number, label: string): number {
  const numberValue = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(numberValue) || numberValue <= 0) throw new Error(`${label} 必须是大于 0 的整数。`);
  return numberValue;
}

function normalizeNonNegativeInteger(value: unknown, fallback: number, label: string): number {
  const numberValue = value === undefined || value === null || value === "" ? fallback : typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(numberValue) || numberValue < 0) throw new Error(`${label} 必须是非负整数。`);
  return numberValue;
}

function parseNetworkNodeKind(value: unknown): NetworkNodeKind {
  return typeof value === "string" && NETWORK_NODE_KINDS.has(value as NetworkNodeKind)
    ? value as NetworkNodeKind
    : "other";
}

function parseNetworkTransport(value: unknown): NetworkTransportKind {
  return typeof value === "string" && NETWORK_TRANSPORT_KINDS.has(value as NetworkTransportKind)
    ? value as NetworkTransportKind
    : "manual";
}

function parseProtocolBindingCriticality(value: unknown): ProtocolBindingCriticality {
  return typeof value === "string" && PROTOCOL_BINDING_CRITICALITIES.has(value as ProtocolBindingCriticality)
    ? value as ProtocolBindingCriticality
    : "normal";
}

function parseTopicMatchMode(value: unknown): TopicMatchMode {
  return typeof value === "string" && TOPIC_MATCH_MODES.has(value as TopicMatchMode) ? value as TopicMatchMode : "exact";
}

function parseTopicWireFormat(value: unknown): TopicWireFormat {
  return typeof value === "string" && TOPIC_WIRE_FORMATS.has(value as TopicWireFormat) ? value as TopicWireFormat : "raw-struct";
}

function parseTopicOverflowPolicy(value: unknown): TopicOverflowPolicy {
  return typeof value === "string" && TOPIC_OVERFLOW_POLICIES.has(value as TopicOverflowPolicy) ? value as TopicOverflowPolicy : "drop-oldest";
}

function parseDataContractStatus(value: unknown): DataContractStatus {
  return typeof value === "string" && DATA_CONTRACT_STATUSES.has(value as DataContractStatus) ? value as DataContractStatus : "approved";
}

function parseDataContractCompatibility(value: unknown): DataContractCompatibility {
  return typeof value === "string" && DATA_CONTRACT_COMPATIBILITIES.has(value as DataContractCompatibility) ? value as DataContractCompatibility : "exact";
}

function parseGatewayMode(value: unknown): GatewayMode {
  return typeof value === "string" && GATEWAY_MODES.has(value as GatewayMode) ? value as GatewayMode : "communication-only";
}

function parseJosimIntegrationMode(value: unknown): JOSimIntegrationMode {
  return typeof value === "string" && JOSIM_INTEGRATION_MODES.has(value as JOSimIntegrationMode) ? value as JOSimIntegrationMode : "package";
}

function parseClientTransportKind(value: unknown): ClientTransportKind {
  return typeof value === "string" && CLIENT_TRANSPORT_KINDS.has(value as ClientTransportKind) ? value as ClientTransportKind : "zmq";
}

function parseTransportEndpointMode(value: unknown, fallback: TransportEndpointMode): TransportEndpointMode {
  return typeof value === "string" && TRANSPORT_ENDPOINT_MODES.has(value as TransportEndpointMode) ? value as TransportEndpointMode : fallback;
}

function createNetworkId(prefix: string): string {
  return `${prefix}:${randomUUID()}`;
}

function normalizeNetworkMap(value: unknown): WorkspaceNetworkMapView {
  if (!value || typeof value !== "object") return emptyNetworkMap();
  const parsed = value as Partial<WorkspaceNetworkMapView>;
  const nodes = Array.isArray(parsed.nodes)
    ? parsed.nodes.flatMap((node): WorkspaceNetworkNodeView[] => {
        if (!node || typeof node !== "object") return [];
        const candidate = node as Partial<WorkspaceNetworkNodeView>;
        const id = cleanOptionalText(candidate.id);
        const name = cleanOptionalText(candidate.name);
        if (!id || !name) return [];
        return [{
          id,
          name,
          kind: parseNetworkNodeKind(candidate.kind),
          role: cleanOptionalText(candidate.role),
          subsystem: cleanOptionalText(candidate.subsystem),
          host: cleanOptionalText(candidate.host),
          process: cleanOptionalText(candidate.process),
          hardwareProfile: cleanOptionalText(candidate.hardwareProfile),
          softwareProfile: cleanOptionalText(candidate.softwareProfile),
          notes: cleanOptionalText(candidate.notes),
          outgoingLinkCount: 0,
          incomingLinkCount: 0,
          outgoingBandwidthBps: 0,
          incomingBandwidthBps: 0
        }];
      })
    : [];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const links = Array.isArray(parsed.links)
    ? parsed.links.flatMap((link): WorkspaceNetworkLinkView[] => {
        if (!link || typeof link !== "object") return [];
        const candidate = link as Partial<WorkspaceNetworkLinkView>;
        const id = cleanOptionalText(candidate.id);
        const name = cleanOptionalText(candidate.name);
        const fromNodeId = cleanOptionalText(candidate.fromNodeId);
        const toNodeId = cleanOptionalText(candidate.toNodeId);
        if (!id || !name || !fromNodeId || !toNodeId || !nodeIds.has(fromNodeId) || !nodeIds.has(toNodeId)) return [];
        return [{
          id,
          name,
          fromNodeId,
          toNodeId,
          transport: parseNetworkTransport(candidate.transport),
          endpoint: cleanOptionalText(candidate.endpoint),
          latencyBudgetMs: normalizeNonNegativeNumber(candidate.latencyBudgetMs, "延迟预算"),
          bandwidthLimitMbps: normalizeNonNegativeNumber(candidate.bandwidthLimitMbps, "带宽上限"),
          critical: Boolean(candidate.critical),
          notes: cleanOptionalText(candidate.notes),
          bindingCount: 0,
          estimatedBandwidthBps: 0
        }];
      })
    : [];
  const linkIds = new Set(links.map((link) => link.id));
  const topics = Array.isArray(parsed.topics)
    ? parsed.topics.flatMap((topic): WorkspaceTopicView[] => {
        if (!topic || typeof topic !== "object") return [];
        const candidate = topic as Partial<WorkspaceTopicView>;
        const id = cleanOptionalText(candidate.id);
        const name = cleanOptionalText(candidate.name);
        const topicPath = cleanOptionalText(candidate.topicPath);
        const typeId = cleanOptionalText(candidate.typeId);
        if (!id || !name || !topicPath || !typeId) return [];
        return [{
          id,
          name,
          topicPath,
          typeId,
          semanticName: cleanOptionalText(candidate.semanticName) ?? name,
          contractVersion: cleanOptionalText(candidate.contractVersion) ?? "1.0.0",
          status: parseDataContractStatus(candidate.status),
          compatibility: parseDataContractCompatibility(candidate.compatibility),
          owner: cleanOptionalText(candidate.owner),
          unitSystem: cleanOptionalText(candidate.unitSystem),
          coordinateFrame: cleanOptionalText(candidate.coordinateFrame),
          timeSemantics: cleanOptionalText(candidate.timeSemantics),
          publicationPeriodMs: normalizePositiveInteger(candidate.publicationPeriodMs ?? 1000, 1000, "定时发布周期"),
          cacheTtlMs: normalizeNonNegativeInteger(candidate.cacheTtlMs ?? 0, 0, "缓存有效期"),
          supersedesContractId: cleanOptionalText(candidate.supersedesContractId),
          matchMode: parseTopicMatchMode(candidate.matchMode),
          wireFormat: parseTopicWireFormat(candidate.wireFormat),
          queueDepth: normalizePositiveInteger(candidate.queueDepth ?? 1024, 1024, "Topic 队列深度"),
          overflowPolicy: parseTopicOverflowPolicy(candidate.overflowPolicy),
          eligible: false,
          diagnostics: [],
          notes: cleanOptionalText(candidate.notes)
        }];
      })
    : [];
  const topicIds = new Set(topics.map((topic) => topic.id));
  const bindings = Array.isArray(parsed.bindings)
    ? parsed.bindings.flatMap((binding): WorkspaceProtocolBindingView[] => {
        if (!binding || typeof binding !== "object") return [];
        const candidate = binding as Partial<WorkspaceProtocolBindingView>;
        const id = cleanOptionalText(candidate.id);
        const name = cleanOptionalText(candidate.name);
        const linkId = cleanOptionalText(candidate.linkId);
        const typeId = cleanOptionalText(candidate.typeId);
        if (!id || !name || !linkId || !typeId || !linkIds.has(linkId)) return [];
        return [{
          id,
          name,
          linkId,
          typeId,
          topicId: topicIds.has(cleanOptionalText(candidate.topicId) ?? "") ? cleanOptionalText(candidate.topicId) : undefined,
          dataName: cleanOptionalText(candidate.dataName),
          frequencyHz: normalizeNonNegativeNumber(candidate.frequencyHz, "发送频率") ?? 0,
          batchSize: normalizePositiveInteger(candidate.batchSize ?? 1, 1, "批量大小"),
          peakMultiplier: normalizePositiveNumber(candidate.peakMultiplier ?? 1, 1, "峰值倍数"),
          criticality: parseProtocolBindingCriticality(candidate.criticality),
          notes: cleanOptionalText(candidate.notes),
          estimatedBandwidthBps: 0
        }];
      })
    : [];
  const gatewayProfiles = Array.isArray(parsed.gatewayProfiles)
    ? parsed.gatewayProfiles.flatMap((profile): WorkspaceGatewayProfileView[] => {
        if (!profile || typeof profile !== "object") return [];
        const candidate = profile as Partial<WorkspaceGatewayProfileView>;
        const id = cleanOptionalText(candidate.id);
        const name = cleanOptionalText(candidate.name);
        const projectName = cleanOptionalText(candidate.projectName);
        const dllName = cleanOptionalText(candidate.dllName);
        const cppNamespace = cleanOptionalText(candidate.cppNamespace);
        const outputDirectory = cleanOptionalText(candidate.outputDirectory);
        const subscriberName = cleanOptionalText(candidate.subscriberName);
        if (!id || !name || !projectName || !dllName || !cppNamespace || !outputDirectory || !subscriberName) return [];
        const topicSelections = Array.isArray(candidate.topicSelections)
          ? candidate.topicSelections.flatMap((selection) => {
              if (!selection || typeof selection !== "object") return [];
              const topicId = cleanOptionalText((selection as { topicId?: unknown }).topicId);
              const direction = cleanOptionalText((selection as { direction?: unknown }).direction) as GatewayTopicDirection | undefined;
              if (!topicId || !topicIds.has(topicId) || !direction || !GATEWAY_TOPIC_DIRECTIONS.has(direction)) return [];
              return [{ topicId, direction }];
            })
          : [];
        const nodeId = cleanOptionalText(candidate.nodeId);
        return [{
          id,
          name,
          nodeId: nodeId && nodeIds.has(nodeId) ? nodeId : undefined,
          projectName,
          dllName,
          cppNamespace,
          outputDirectory,
          josimRoot: cleanOptionalText(candidate.josimRoot) ?? "",
          integrationMode: parseJosimIntegrationMode(candidate.integrationMode),
          gatewayMode: parseGatewayMode(candidate.gatewayMode),
          subscriberName,
          workerThreads: normalizePositiveInteger(candidate.workerThreads ?? 1, 1, "Gateway 工作线程数"),
          topicSelections,
          updatedAt: cleanOptionalText(candidate.updatedAt)
        }];
      })
    : [];
  const clientLibraryProfiles = Array.isArray(parsed.clientLibraryProfiles)
    ? parsed.clientLibraryProfiles.flatMap((profile): WorkspaceClientLibraryProfileView[] => {
        if (!profile || typeof profile !== "object") return [];
        const candidate = profile as Partial<WorkspaceClientLibraryProfileView>;
        const id = cleanOptionalText(candidate.id);
        const name = cleanOptionalText(candidate.name);
        const projectName = cleanOptionalText(candidate.projectName);
        const libraryName = cleanOptionalText(candidate.libraryName);
        const apiPrefix = cleanOptionalText(candidate.apiPrefix);
        const outputDirectory = cleanOptionalText(candidate.outputDirectory);
        const publishEndpoint = cleanOptionalText(candidate.publishEndpoint);
        const subscribeEndpoint = cleanOptionalText(candidate.subscribeEndpoint);
        if (!id || !name || !projectName || !libraryName || !apiPrefix || !outputDirectory || !publishEndpoint || !subscribeEndpoint) return [];
        const topicSelections = Array.isArray(candidate.topicSelections)
          ? candidate.topicSelections.flatMap((selection) => {
              if (!selection || typeof selection !== "object") return [];
              const topicId = cleanOptionalText((selection as { topicId?: unknown }).topicId);
              const direction = cleanOptionalText((selection as { direction?: unknown }).direction) as GatewayTopicDirection | undefined;
              if (!topicId || !topicIds.has(topicId) || !direction || !GATEWAY_TOPIC_DIRECTIONS.has(direction)) return [];
              return [{ topicId, direction }];
            })
          : [];
        const nodeId = cleanOptionalText(candidate.nodeId);
        return [{
          id,
          name,
          nodeId: nodeId && nodeIds.has(nodeId) ? nodeId : undefined,
          projectName,
          libraryName,
          apiPrefix,
          outputDirectory,
          transport: parseClientTransportKind(candidate.transport),
          publishEndpoint,
          publishMode: parseTransportEndpointMode(candidate.publishMode, "bind"),
          subscribeEndpoint,
          subscribeMode: parseTransportEndpointMode(candidate.subscribeMode, "connect"),
          ioThreads: normalizePositiveInteger(candidate.ioThreads ?? 1, 1, "传输 I/O 线程数"),
          topicSelections,
          updatedAt: cleanOptionalText(candidate.updatedAt)
        }];
      })
    : [];
  const views = Array.isArray(parsed.views)
    ? parsed.views.flatMap((view): WorkspaceNetworkMapView["views"] => {
        if (!view || typeof view !== "object") return [];
        const candidate = view as Partial<WorkspaceNetworkMapView["views"][number]>;
        const id = cleanOptionalText(candidate.id);
        const name = cleanOptionalText(candidate.name);
        if (!id || !name) return [];
        const source = candidate.source === "derived" || candidate.source === "ai" ? candidate.source : "manual";
        return [{ id, name, source, description: cleanOptionalText(candidate.description), filter: cleanOptionalText(candidate.filter) }];
      })
    : [];
  return {
    schemaVersion: 2,
    nodes,
    links,
    bindings,
    topics,
    gatewayProfiles,
    clientLibraryProfiles,
    views,
    projectTopology: { participants: [], flows: [], issues: [] },
    updatedAt: cleanOptionalText(parsed.updatedAt)
  };
}

async function readNetworkMap(root: string): Promise<WorkspaceNetworkMapView> {
  try {
    return normalizeNetworkMap(JSON.parse(await fs.readFile(networkPath(root), "utf8")) as unknown);
  } catch {
    return emptyNetworkMap();
  }
}

function networkMapForStorage(network: WorkspaceNetworkMapView) {
  return {
    schemaVersion: 2,
    nodes: network.nodes.map((node) => ({
      id: node.id,
      name: node.name,
      kind: node.kind,
      role: node.role,
      subsystem: node.subsystem,
      host: node.host,
      process: node.process,
      hardwareProfile: node.hardwareProfile,
      softwareProfile: node.softwareProfile,
      notes: node.notes
    })),
    links: network.links.map((link) => ({
      id: link.id,
      name: link.name,
      fromNodeId: link.fromNodeId,
      toNodeId: link.toNodeId,
      transport: link.transport,
      endpoint: link.endpoint,
      latencyBudgetMs: link.latencyBudgetMs,
      bandwidthLimitMbps: link.bandwidthLimitMbps,
      critical: link.critical,
      notes: link.notes
    })),
    bindings: network.bindings.map((binding) => ({
      id: binding.id,
      name: binding.name,
      linkId: binding.linkId,
      typeId: binding.typeId,
      topicId: binding.topicId,
      dataName: binding.dataName,
      frequencyHz: binding.frequencyHz,
      batchSize: binding.batchSize,
      peakMultiplier: binding.peakMultiplier,
      criticality: binding.criticality,
      notes: binding.notes
    })),
    topics: network.topics.map((topic) => ({
      id: topic.id,
      name: topic.name,
      topicPath: topic.topicPath,
      typeId: topic.typeId,
      semanticName: topic.semanticName,
      contractVersion: topic.contractVersion,
      status: topic.status,
      compatibility: topic.compatibility,
      owner: topic.owner,
      unitSystem: topic.unitSystem,
      coordinateFrame: topic.coordinateFrame,
      timeSemantics: topic.timeSemantics,
      publicationPeriodMs: topic.publicationPeriodMs,
      cacheTtlMs: topic.cacheTtlMs,
      supersedesContractId: topic.supersedesContractId,
      matchMode: topic.matchMode,
      wireFormat: topic.wireFormat,
      queueDepth: topic.queueDepth,
      overflowPolicy: topic.overflowPolicy,
      notes: topic.notes
    })),
    gatewayProfiles: network.gatewayProfiles.map((profile) => ({
      id: profile.id,
      name: profile.name,
      nodeId: profile.nodeId,
      projectName: profile.projectName,
      dllName: profile.dllName,
      cppNamespace: profile.cppNamespace,
      outputDirectory: profile.outputDirectory,
      josimRoot: profile.josimRoot,
      integrationMode: profile.integrationMode,
      gatewayMode: profile.gatewayMode,
      subscriberName: profile.subscriberName,
      workerThreads: profile.workerThreads,
      topicSelections: profile.topicSelections,
      updatedAt: profile.updatedAt
    })),
    clientLibraryProfiles: network.clientLibraryProfiles.map((profile) => ({
      id: profile.id,
      name: profile.name,
      nodeId: profile.nodeId,
      projectName: profile.projectName,
      libraryName: profile.libraryName,
      apiPrefix: profile.apiPrefix,
      outputDirectory: profile.outputDirectory,
      transport: profile.transport,
      publishEndpoint: profile.publishEndpoint,
      publishMode: profile.publishMode,
      subscribeEndpoint: profile.subscribeEndpoint,
      subscribeMode: profile.subscribeMode,
      ioThreads: profile.ioThreads,
      topicSelections: profile.topicSelections,
      updatedAt: profile.updatedAt
    })),
    views: network.views,
    updatedAt: new Date().toISOString()
  };
}

async function writeNetworkMap(root: string, network: WorkspaceNetworkMapView): Promise<void> {
  await atomicWriteFile(networkPath(root), `${JSON.stringify(networkMapForStorage(network), null, 2)}\n`);
}

function protocolPayloadSize(type: WorkspaceTypeView | undefined): number | undefined {
  if (!type) return undefined;
  if (type.layout?.size !== undefined) return type.layout.size;
  if (type.layout?.dataSize !== undefined) return type.layout.dataSize;
  return undefined;
}

export function buildProtocolOntology(network: WorkspaceNetworkMapView, types: WorkspaceTypeView[]): WorkspaceProtocolOntologyView {
  const objectById = new Map<string, WorkspaceProtocolOntologyView["objects"][number]>();
  const relationById = new Map<string, WorkspaceProtocolOntologyView["relations"][number]>();
  const addObject = (object: WorkspaceProtocolOntologyView["objects"][number]): void => {
    if (!objectById.has(object.id)) objectById.set(object.id, object);
  };
  const addRelation = (kind: WorkspaceProtocolOntologyView["relations"][number]["kind"], fromId: string, toId: string): void => {
    const id = `${kind}:${fromId}:${toId}`;
    if (!relationById.has(id)) relationById.set(id, { id, kind, fromId, toId });
  };
  for (const type of types) addObject({ id: type.id, kind: "data-structure", name: type.qualifiedName });
  for (const node of network.nodes) addObject({ id: node.id, kind: "network-node", name: node.name });
  for (const link of network.links) addObject({ id: link.id, kind: "network-link", name: link.name });
  for (const topic of network.topics) {
    addObject({ id: topic.id, kind: "data-contract", name: topic.semanticName, status: topic.status, version: topic.contractVersion });
    addRelation("binds-type", topic.id, topic.typeId);
    if (topic.supersedesContractId) addRelation("supersedes", topic.id, topic.supersedesContractId);
  }
  for (const binding of network.bindings) if (binding.topicId) addRelation("carried-by", binding.topicId, binding.linkId);
  if (network.gatewayProfiles.length > 0) addObject({ id: "transport:josim", kind: "transport-adapter", name: "JOSim Gateway" });
  for (const profile of network.gatewayProfiles) {
    addObject({ id: profile.id, kind: "gateway-profile", name: profile.name });
    addRelation("uses-transport", profile.id, "transport:josim");
    if (profile.nodeId) addRelation("deployed-to", profile.id, profile.nodeId);
    for (const selection of profile.topicSelections) {
      if (selection.direction !== "receive") addRelation("publishes", profile.id, selection.topicId);
      if (selection.direction !== "publish") addRelation("subscribes", profile.id, selection.topicId);
    }
  }
  for (const transport of [...new Set(network.clientLibraryProfiles.map((profile) => profile.transport))]) {
    addObject({ id: `transport:${transport}`, kind: "transport-adapter", name: transport.toUpperCase() });
  }
  for (const profile of network.clientLibraryProfiles) {
    addObject({ id: profile.id, kind: "client-library-profile", name: profile.name });
    addRelation("uses-transport", profile.id, `transport:${profile.transport}`);
    if (profile.nodeId) addRelation("deployed-to", profile.id, profile.nodeId);
    for (const selection of profile.topicSelections) {
      if (selection.direction !== "receive") addRelation("publishes", profile.id, selection.topicId);
      if (selection.direction !== "publish") addRelation("subscribes", profile.id, selection.topicId);
    }
  }
  return { objects: [...objectById.values()], relations: [...relationById.values()] };
}

export function buildProjectTopology(network: WorkspaceNetworkMapView, types: WorkspaceTypeView[]): WorkspaceProjectTopologyView {
  const participants: WorkspaceProjectTopologyView["participants"] = [
    ...network.gatewayProfiles.map((profile) => ({
      id: `project:${profile.id}`,
      profileId: profile.id,
      kind: "josim-gateway" as const,
      name: profile.name,
      projectName: profile.projectName,
      transport: "josim",
      publishTopicIds: profile.topicSelections.filter((selection) => selection.direction !== "receive").map((selection) => selection.topicId),
      subscribeTopicIds: profile.topicSelections.filter((selection) => selection.direction !== "publish").map((selection) => selection.topicId)
    })),
    ...network.clientLibraryProfiles.map((profile) => ({
      id: `project:${profile.id}`,
      profileId: profile.id,
      kind: "c-client" as const,
      name: profile.name,
      projectName: profile.projectName,
      transport: profile.transport,
      publishEndpoint: profile.publishEndpoint,
      subscribeEndpoint: profile.subscribeEndpoint,
      publishTopicIds: profile.topicSelections.filter((selection) => selection.direction !== "receive").map((selection) => selection.topicId),
      subscribeTopicIds: profile.topicSelections.filter((selection) => selection.direction !== "publish").map((selection) => selection.topicId)
    }))
  ];
  const typeById = new Map(types.map((type) => [type.id, type]));
  const publishersByTopic = new Map<string, typeof participants>();
  const subscribersByTopic = new Map<string, typeof participants>();
  const flows: WorkspaceProjectTopologyView["flows"] = [];
  const issues: WorkspaceProjectTopologyView["issues"] = [];

  const addParticipantByTopic = (index: Map<string, typeof participants>, topicId: string, participant: typeof participants[number]): void => {
    const current = index.get(topicId);
    if (current) current.push(participant);
    else index.set(topicId, [participant]);
  };
  for (const participant of participants) {
    for (const topicId of new Set(participant.publishTopicIds)) addParticipantByTopic(publishersByTopic, topicId, participant);
    for (const topicId of new Set(participant.subscribeTopicIds)) addParticipantByTopic(subscribersByTopic, topicId, participant);
  }

  if (participants.length === 0) {
    issues.push({ id: "project-topology:no-project", kind: "no-project", message: "尚未创建项目配置；网络拓扑将在项目选择发布/订阅 DataContract 后自动出现。", projectIds: [] });
  }

  for (const contract of network.topics) {
    const publishers = publishersByTopic.get(contract.id) ?? [];
    const subscribers = subscribersByTopic.get(contract.id) ?? [];
    if (publishers.length === 0 && subscribers.length > 0) {
      issues.push({ id: `project-topology:no-publisher:${contract.id}`, kind: "no-publisher", message: `${contract.name} 有订阅项目，但没有发布项目。`, contractId: contract.id, projectIds: subscribers.map((item) => item.id) });
    }
    if (subscribers.length === 0 && publishers.length > 0) {
      issues.push({ id: `project-topology:no-subscriber:${contract.id}`, kind: "no-subscriber", message: `${contract.name} 有发布项目，但没有订阅项目。`, contractId: contract.id, projectIds: publishers.map((item) => item.id) });
    }
    const type = typeById.get(contract.typeId);
    const payloadSize = protocolPayloadSize(type);
    const estimatedBandwidthBps = payloadSize === undefined ? 0 : payloadSize * 1000 / contract.publicationPeriodMs;
    for (const publisher of publishers) {
      for (const subscriber of subscribers) {
        const requiresBridge = publisher.transport !== subscriber.transport;
        const id = `project-flow:${publisher.profileId}:${subscriber.profileId}:${contract.id}`;
        flows.push({
          id,
          contractId: contract.id,
          contractName: contract.name,
          topicPath: contract.topicPath,
          typeId: contract.typeId,
          typeName: type?.qualifiedName,
          publisherProjectId: publisher.id,
          publisherProjectName: publisher.name,
          subscriberProjectId: subscriber.id,
          subscriberProjectName: subscriber.name,
          transport: requiresBridge ? `${publisher.transport} → ${subscriber.transport}` : publisher.transport,
          publicationPeriodMs: contract.publicationPeriodMs,
          payloadSize,
          estimatedBandwidthBps,
          requiresBridge
        });
        if (requiresBridge) {
          issues.push({ id: `project-topology:bridge:${id}`, kind: "transport-bridge", message: `${publisher.name} 与 ${subscriber.name} 对 ${contract.name} 使用不同传输，需要桥接适配器。`, contractId: contract.id, projectIds: [publisher.id, subscriber.id] });
        }
      }
    }
  }

  return { participants, flows, issues };
}

function enrichNetworkMap(network: WorkspaceNetworkMapView, types: WorkspaceTypeView[]): WorkspaceNetworkMapView {
  const typeById = new Map(types.map((type) => [type.id, type]));
  const enrichedTopics = network.topics.map((topic) => {
    const type = typeById.get(topic.typeId);
    const diagnostics = protocolGenerationDiagnostics(type);
    return {
      ...topic,
      protocolName: type?.qualifiedName,
      schemaHash: type ? protocolSchemaHash(type) : undefined,
      eligible: diagnostics.length === 0,
      diagnostics
    };
  });
  const topicById = new Map(enrichedTopics.map((topic) => [topic.id, topic]));
  const nodeById = new Map(network.nodes.map((node) => [node.id, node]));
  const enrichedNodes = network.nodes.map((node) => ({
    ...node,
    outgoingLinkCount: 0,
    incomingLinkCount: 0,
    outgoingBandwidthBps: 0,
    incomingBandwidthBps: 0
  }));
  const enrichedNodeById = new Map(enrichedNodes.map((node) => [node.id, node]));
  const enrichedLinks = network.links.map((link) => ({
    ...link,
    fromNodeName: nodeById.get(link.fromNodeId)?.name,
    toNodeName: nodeById.get(link.toNodeId)?.name,
    bindingCount: 0,
    estimatedBandwidthBps: 0
  }));
  const enrichedLinkById = new Map(enrichedLinks.map((link) => [link.id, link]));
  const enrichedBindings = network.bindings.map((binding) => {
    const type = typeById.get(binding.typeId);
    const payloadSize = protocolPayloadSize(type);
    const estimatedBandwidthBps = payloadSize === undefined
      ? 0
      : payloadSize * binding.frequencyHz * binding.batchSize * binding.peakMultiplier;
    return {
      ...binding,
      protocolName: type?.qualifiedName,
      topicName: binding.topicId ? topicById.get(binding.topicId)?.name : undefined,
      topicPath: binding.topicId ? topicById.get(binding.topicId)?.topicPath : undefined,
      linkName: enrichedLinkById.get(binding.linkId)?.name,
      payloadSize,
      estimatedBandwidthBps
    };
  });

  for (const binding of enrichedBindings) {
    const link = enrichedLinkById.get(binding.linkId);
    if (!link) continue;
    link.bindingCount += 1;
    link.estimatedBandwidthBps += binding.estimatedBandwidthBps;
  }
  for (const link of enrichedLinks) {
    const source = enrichedNodeById.get(link.fromNodeId);
    const target = enrichedNodeById.get(link.toNodeId);
    if (source) {
      source.outgoingLinkCount += 1;
      source.outgoingBandwidthBps += link.estimatedBandwidthBps;
    }
    if (target) {
      target.incomingLinkCount += 1;
      target.incomingBandwidthBps += link.estimatedBandwidthBps;
    }
  }

  const gatewayProfiles = network.gatewayProfiles.map((profile) => ({
    ...profile,
    nodeName: profile.nodeId ? nodeById.get(profile.nodeId)?.name : undefined
  }));
  const clientLibraryProfiles = network.clientLibraryProfiles.map((profile) => ({
    ...profile,
    nodeName: profile.nodeId ? nodeById.get(profile.nodeId)?.name : undefined
  }));
  const ontologySource = { ...network, nodes: enrichedNodes, links: enrichedLinks, bindings: enrichedBindings, topics: enrichedTopics, gatewayProfiles, clientLibraryProfiles };
  return {
    ...network,
    nodes: enrichedNodes,
    links: enrichedLinks,
    bindings: enrichedBindings,
    topics: enrichedTopics,
    gatewayProfiles,
    clientLibraryProfiles,
    projectTopology: buildProjectTopology(ontologySource, types),
    ontology: buildProtocolOntology(ontologySource, types)
  };
}

async function collectSourceNotes(types: WorkspaceTypeView[]): Promise<SourceNoteScan> {
  const notes: Record<string, string> = {};
  const targetIds = new Set<string>();
  const contentByFile = new Map<string, string[]>();

  async function linesFor(file: string): Promise<string[]> {
    const cached = contentByFile.get(file);
    if (cached) return cached;
    const lines = (await readHeaderSource(file)).content.split(/\r?\n/);
    contentByFile.set(file, lines);
    return lines;
  }

  async function noteBefore(file: string, line?: number): Promise<string | undefined> {
    if (!line) return undefined;
    const lines = await linesFor(file);
    const lineIndex = line - 1;
    if (lineIndex <= 0 || lineIndex > lines.length) return undefined;
    const note = commentBlockBefore(lines, lineIndex)?.note.trim();
    return note || undefined;
  }

  for (const type of types) {
    targetIds.add(type.id);
    const typeNote = await noteBefore(type.file, type.location?.line);
    if (typeNote) notes[type.id] = typeNote;
    for (const field of type.fields) {
      targetIds.add(field.id);
      const lines = await linesFor(type.file);
      const fieldNote = inlineFieldComment(lines, field.location?.line) ?? await noteBefore(type.file, field.location?.line);
      if (fieldNote) notes[field.id] = fieldNote;
    }
    for (const value of type.values) {
      targetIds.add(value.id);
      const valueNote = await noteBefore(type.file, value.location?.line);
      if (valueNote) notes[value.id] = valueNote;
    }
  }

  return { notes, targetIds };
}

function emitProgress(options: ScanWorkspaceOptions | undefined, progress: WorkspaceScanProgress): void {
  options?.onProgress?.(progress);
}

function validateWorkspaceContract(workspace: WorkspaceView): WorkspaceView {
  workspaceViewSchema.parse(workspace);
  return workspace;
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, mapper: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }));
  return results;
}

function clangParseConcurrency(): number {
  const configured = Number(process.env.PROTOVAULT_SCAN_CONCURRENCY);
  if (Number.isInteger(configured) && configured > 0) return Math.min(configured, 8);
  return Math.max(1, Math.min(2, cpus().length));
}

function headerReadConcurrency(): number {
  const configured = Number(process.env.PROTOVAULT_READ_CONCURRENCY);
  if (Number.isInteger(configured) && configured > 0) return Math.min(configured, 32);
  return Math.max(1, Math.min(12, cpus().length * 2));
}

function astDumpMaxBytes(): number {
  const configured = Number(process.env.PROTOVAULT_AST_DUMP_MAX_MB);
  const value = Number.isFinite(configured) && configured > 0 ? configured : AST_DUMP_DEFAULT_MAX_MB;
  return Math.floor(Math.min(Math.max(value, 16), 2048) * 1024 * 1024);
}

function formatBytes(value: number): string {
  if (value >= 1024 * 1024) return `${Math.round(value / 1024 / 1024)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${value} B`;
}

function quoteCommandArg(value: string): string {
  return /\s/.test(value) ? `"${value.replaceAll("\"", "\\\"")}"` : value;
}

async function runClangAstDump(clang: string, args: string[], root: string, header: string, signal?: AbortSignal): Promise<string> {
  throwIfScanAborted(signal);
  const maxBytes = astDumpMaxBytes();
  const astPath = join(tmpdir(), `protovault-ast-${process.pid}-${Date.now()}-${randomUUID()}.json`);
  const command = [clang, ...args].map(quoteCommandArg).join(" ");
  let stderr = "";
  let stdoutBytes = 0;
  let exceeded = false;

  try {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      let settled = false;
      let streamError: unknown;
      const output = createWriteStream(astPath);
      const child = spawn(clang, args, { cwd: root, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      const abortHandler = (): void => {
        child.kill();
      };

      const finish = (error?: unknown): void => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", abortHandler);
        if (error) rejectPromise(error);
        else resolvePromise();
      };

      if (signal?.aborted) {
        abortHandler();
        return;
      }
      signal?.addEventListener("abort", abortHandler, { once: true });

      output.on("error", (error) => {
        streamError = error;
        child.kill();
      });
      output.on("drain", () => child.stdout.resume());

      child.stdout.on("data", (chunk: Buffer) => {
        stdoutBytes += chunk.length;
        if (stdoutBytes > maxBytes) {
          exceeded = true;
          child.kill();
          return;
        }
        if (!output.write(chunk)) child.stdout.pause();
      });

      child.stderr.on("data", (chunk: Buffer) => {
        if (stderr.length >= AST_DUMP_STDERR_MAX_BYTES) return;
        const remaining = AST_DUMP_STDERR_MAX_BYTES - stderr.length;
        stderr += chunk.toString("utf8").slice(0, remaining);
      });

      child.on("error", (error) => {
        output.end(() => finish(signal?.aborted ? scanAbortError() : error));
      });

      child.on("close", (code, terminationSignal) => {
        output.end(() => {
          if (signal?.aborted) {
            finish(scanAbortError());
            return;
          }
          if (streamError) {
            finish(streamError);
            return;
          }
          if (exceeded) {
            const relativeHeader = relative(root, header).replaceAll("\\", "/");
            finish(new Error([
              `Clang AST 输出超过 ${formatBytes(maxBytes)}，已停止解析 ${relativeHeader}。`,
              "这通常说明该 Header 展开了大型第三方库或项目实现细节，例如 rapidjson、pugixml、复杂宏或深层 include。",
              `可临时设置 PROTOVAULT_AST_DUMP_MAX_MB=512 或 1024 提高上限；更推荐后续在工作区配置中排除第三方 include 目录。`
            ].join("\n")));
            return;
          }
          if (code !== 0) {
            finish(new ClangAstDumpError(`Command failed: ${command}\n${stderr || `clang exited with code ${code}${terminationSignal ? `, signal ${terminationSignal}` : ""}`}`));
            return;
          }
          finish();
        });
      });
    }).catch(async (error) => {
      if (error instanceof ClangAstDumpError && stdoutBytes > 0) {
        error.astOutput = await fs.readFile(astPath, "utf8").catch(() => "");
      }
      throw error;
    });
    return await fs.readFile(astPath, "utf8");
  } finally {
    await fs.rm(astPath, { force: true });
  }
}

function applyMemoryLayouts(types: WorkspaceTypeView[]): WorkspaceTypeView[] {
  return types.map((type) => ({
    ...type,
    layout: estimateTypeLayout(types, type)
  }));
}

function estimateTypeLayout(types: WorkspaceTypeView[], type: WorkspaceTypeView): WorkspaceMemoryLayoutView {
  if (type.kind === "enum") {
    const enumSize = estimateEnumSize(type);
    if (!enumSize.supported) {
      return {
        dataSize: 0,
        paddingBytes: 0,
        partial: true,
        source: "estimated",
        fields: []
      };
    }
    return {
      size: enumSize.size,
      alignment: enumSize.alignment,
      dataSize: enumSize.size,
      paddingBytes: 0,
      partial: !enumSize.supported,
      source: "estimated",
      fields: []
    };
  }
  return estimateStructLayout(types, type, new Set([type.id]));
}

function estimateStructLayout(types: WorkspaceTypeView[], type: WorkspaceTypeView, visited: Set<string>): WorkspaceMemoryLayoutView {
  let offset = 0;
  let maxAlignment = 1;
  let dataSize = 0;
  let paddingBytes = 0;
  let partial = false;
  const fields: WorkspaceFieldLayoutView[] = [];

  for (const field of type.fields) {
    const info: SizeInfo = field.bitField
      ? { supported: false, reason: "位域布局依赖目标编译器 ABI，当前不做跨编译器估算。" }
      : estimateFieldTypeSize(types, field.type, visited, field.canonicalType);
    if (!info.supported) {
      partial = true;
      fields.push({
        fieldId: field.id,
        name: field.name,
        type: field.type,
        paddingBefore: 0,
        paddingAfter: 0,
        supported: false,
        reason: info.reason
      });
      continue;
    }

    const effectiveAlignment = applyPackAlignment(info.alignment, type.pack);
    const paddingBefore = alignUp(offset, effectiveAlignment) - offset;
    paddingBytes += paddingBefore;
    offset += paddingBefore;
    fields.push({
      fieldId: field.id,
      name: field.name,
      type: field.type,
      offset,
      size: info.size,
      alignment: effectiveAlignment,
      paddingBefore,
      paddingAfter: 0,
      supported: true
    });
    offset += info.size;
    dataSize += info.size;
    maxAlignment = Math.max(maxAlignment, effectiveAlignment);
  }

  const size = partial ? undefined : alignUp(offset, maxAlignment);
  if (!partial && size !== undefined) paddingBytes += size - offset;
  for (let index = 0; index < fields.length; index += 1) {
    const current = fields[index];
    if (!current.supported || current.offset === undefined || current.size === undefined) continue;
    const next = fields.slice(index + 1).find((field) => field.supported && field.offset !== undefined);
    const end = current.offset + current.size;
    current.paddingAfter = next?.offset === undefined ? (size ?? end) - end : next.offset - end;
  }

  return {
    size,
    alignment: partial ? undefined : maxAlignment,
    dataSize,
    paddingBytes,
    partial,
    pack: type.pack,
    source: "estimated",
    fields
  };
}

function estimateFieldTypeSize(
  types: WorkspaceTypeView[],
  rawType: string,
  visited: Set<string>,
  canonicalType?: string
): SizeInfo {
  const normalized = normalizeFieldTypeValue(rawType);
  if (!normalized) return { supported: false, reason: "字段类型格式暂不支持。" };
  const scalar = estimateScalarTypeSize(types, normalized.coreType, visited);
  if (scalar.supported) {
    return { supported: true, size: scalar.size * normalized.arrayLength, alignment: scalar.alignment };
  }

  const canonical = canonicalType ? normalizeFieldTypeValue(canonicalType) : null;
  if (!canonical) return scalar;
  const canonicalScalar = CANONICAL_CPP_TYPE_SIZE[canonical.coreType] ?? BASE_TYPE_SIZE[canonical.coreType];
  if (!canonicalScalar) return scalar;
  return {
    supported: true,
    size: canonicalScalar.size * canonical.arrayLength,
    alignment: canonicalScalar.alignment
  };
}

function estimateScalarTypeSize(types: WorkspaceTypeView[], typeName: string, visited: Set<string>): SizeInfo {
  const base = BASE_TYPE_SIZE[typeName];
  if (base) return { supported: true, ...base };

  const referencedType = resolveReferencedType(types, typeName);
  if (!referencedType) return { supported: false, reason: `未在当前工作区类型索引中找到 ${typeName}。` };
  if (referencedType.kind === "enum") return estimateEnumSize(referencedType);
  if (visited.has(referencedType.id)) return { supported: false, reason: "递归结构体引用暂不参与布局估算。" };

  const nested = estimateStructLayout(types, referencedType, new Set(visited).add(referencedType.id));
  if (nested.size === undefined || nested.alignment === undefined || nested.partial) {
    return { supported: false, reason: `${referencedType.name} 的布局未完全解析。` };
  }
  return { supported: true, size: nested.size, alignment: nested.alignment };
}

function estimateEnumSize(type: WorkspaceTypeView): SizeInfo {
  const underlying = type.underlyingType ?? "int32_t";
  const base = BASE_TYPE_SIZE[underlying];
  if (!base) return { supported: false, reason: `${type.name} 的枚举底层类型 ${underlying} 暂不支持。` };
  return { supported: true, ...base };
}

function resolveReferencedType(types: WorkspaceTypeView[], typeName: string): WorkspaceTypeView | undefined {
  return types.find((type) => type.qualifiedName === typeName)
    ?? types.find((type) => type.name === typeName);
}

function normalizeFieldTypeValue(value: string): { coreType: string; arrayLength: number } | null {
  let coreType = value.trim();
  let arrayLength = 1;
  while (true) {
    const array = coreType.match(/^(.*?)\s*\[\s*([1-9][0-9]*)\s*\]\s*$/);
    if (!array) break;
    coreType = array[1].trim();
    arrayLength *= Number(array[2]);
  }
  if (!coreType) return null;
  if (/[[\]]/.test(coreType) || !Number.isSafeInteger(arrayLength)) return null;
  return { coreType, arrayLength };
}

function applyPackAlignment(alignment: number, pack: number | undefined): number {
  return pack ? Math.min(alignment, pack) : alignment;
}

function alignUp(value: number, alignment: number): number {
  return Math.ceil(value / alignment) * alignment;
}

function enumValue(node: AstNode): number | undefined {
  const raw = node.value ?? node.inner?.find((child) => child.value !== undefined)?.value;
  if (typeof raw === "boolean") return raw ? 1 : 0;
  if (typeof raw !== "string") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function collectEnumValues(node: AstNode, qualifiedName: string, sourceFile: string): WorkspaceEnumValueView[] {
  let nextImplicitValue = 0;
  return (node.inner ?? [])
    .filter((child) => child.kind === "EnumConstantDecl" && child.name)
    .map((child) => {
      const explicitValue = enumValue(child);
      const value = explicitValue ?? nextImplicitValue;
      nextImplicitValue = value + 1;
      return {
        id: stableId("enum-value", `${qualifiedName}::${child.name}`),
        name: child.name!,
        value,
        location: child.loc?.line ? { file: sourceFile, line: child.loc.line, column: child.loc.col ?? 1 } : undefined
      };
    });
}

function collectTypes(root: AstNode, workspaceRoot: string, defaultFile: string): WorkspaceTypeView[] {
  const types: WorkspaceTypeView[] = [];
  const seen = new Set<string>();

  function visit(node: AstNode, scopes: string[], inheritedFile?: string): void {
    const ownLocatedFile = pathFromLocation(node.loc) ?? pathFromLocation(node.range?.begin);
    const isIncludedDeclaration = !ownLocatedFile && (hasIncludedFrom(node.loc) || hasIncludedFrom(node.range?.begin));
    const inferredFile = ownLocatedFile ?? (isIncludedDeclaration ? undefined : defaultFile);
    const traversalFile = inferredFile ?? inheritedFile;
    const nodeFile = traversalFile ? resolveSourcePath(traversalFile, workspaceRoot, defaultFile) : undefined;
    const declarationScopes = node.kind === "NamespaceDecl" && node.name ? [...scopes, node.name] : scopes;
    const childScopes = node.kind === "CXXRecordDecl" && node.completeDefinition && node.name
      ? [...declarationScopes, node.name]
      : declarationScopes;
    const isWorkspaceNode = nodeFile ? isInsideWorkspace(nodeFile, workspaceRoot) : false;

    if (isWorkspaceNode && node.name && ((node.kind === "CXXRecordDecl" && node.completeDefinition) || node.kind === "EnumDecl")) {
      if (!inferredFile) {
        for (const child of node.inner ?? []) visit(child, childScopes, traversalFile);
        return;
      }
      const kind = node.kind === "EnumDecl" ? "enum" : "struct";
      const qualifiedName = [...declarationScopes, node.name].join("::");
      const sourceFile = resolveSourcePath(inferredFile, workspaceRoot, defaultFile);
      const id = stableId(kind, qualifiedName);
      if (!seen.has(id)) {
        seen.add(id);
        types.push({
          id,
          kind,
          name: node.name,
          qualifiedName,
          file: sourceFile,
          location: node.loc?.line ? { file: sourceFile, line: node.loc.line, column: node.loc.col ?? 1 } : undefined,
          fields: (node.inner ?? []).filter((child) => child.kind === "FieldDecl" && child.name).map((child) => ({
            id: stableId("field", `${qualifiedName}::${child.name}`),
            name: child.name!,
            type: child.type?.qualType ?? "<unknown>",
            canonicalType: child.type?.desugaredQualType && child.type.desugaredQualType !== child.type.qualType
              ? child.type.desugaredQualType
              : undefined,
            bitField: child.isBitfield || undefined,
            location: child.loc?.line ? { file: sourceFile, line: child.loc.line, column: child.loc.col ?? 1 } : undefined
          })),
          values: node.kind === "EnumDecl" ? collectEnumValues(node, qualifiedName, sourceFile) : []
        });
      }
    }
    for (const child of node.inner ?? []) visit(child, childScopes, traversalFile);
  }

  visit(root, [], defaultFile);
  return types;
}

function applyHeaderLayoutHints(types: WorkspaceTypeView[], content: string): WorkspaceTypeView[] {
  const lines = content.split(/\r?\n/);
  return types.map((type) => {
    const line = type.location?.line;
    const pack = line ? detectPackAtLine(content, line) : undefined;
    const underlyingType = type.kind === "enum" && line ? detectEnumUnderlyingType(content, line, type.name) : undefined;
    return {
      ...type,
      pack,
      underlyingType: underlyingType ?? type.underlyingType,
      fields: type.fields.map((field) => ({
        ...field,
        initializer: fieldInitializerFromLine(lines, field.location?.line)
      }))
    };
  });
}

function detectPackAtLine(content: string, lineNumber: number): number | undefined {
  const lines = content.split(/\r?\n/).slice(0, Math.max(0, lineNumber - 1));
  const stack: Array<number | undefined> = [];
  let current: number | undefined;
  for (const line of lines) {
    const push = line.match(/^\s*#\s*pragma\s+pack\s*\(\s*push\s*(?:,\s*([0-9]+))?\s*\)/);
    if (push) {
      stack.push(current);
      if (push[1]) current = Number(push[1]);
      continue;
    }
    const set = line.match(/^\s*#\s*pragma\s+pack\s*\(\s*([0-9]+)\s*\)/);
    if (set) {
      current = Number(set[1]);
      continue;
    }
    if (/^\s*#\s*pragma\s+pack\s*\(\s*pop\s*\)/.test(line)) {
      current = stack.pop();
    }
  }
  return current;
}

function detectEnumUnderlyingType(content: string, lineNumber: number, enumName: string): string | undefined {
  const lines = content.split(/\r?\n/);
  const escapedName = escapeRegExp(enumName);
  const window = lines.slice(Math.max(0, lineNumber - 1), Math.min(lines.length, lineNumber + 4)).join(" ");
  const match = window.match(new RegExp(`\\benum\\s+(?:class\\s+)?${escapedName}\\s*:\\s*([^\\{]+?)\\s*\\{`));
  return match?.[1]?.trim().replace(/\s+/g, " ");
}

function stripCommentsPreserveLines(content: string): string {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\r\n]/g, " "))
    .replace(/\/\/.*$/gm, "");
}

function countOccurrences(value: string, char: string): number {
  return [...value].filter((item) => item === char).length;
}

function structCandidateName(declarationPrefix: string): string | undefined {
  const normalized = declarationPrefix
    .replace(/\[\[[\s\S]*?\]\]/g, " ")
    .replace(/\b(?:alignas|__declspec)\s*\([^()]*\)/g, " ")
    .replace(/\b__attribute__\s*\(\([^)]*\)\)/g, " ")
    .replace(/\bfinal\b/g, " ")
    .trim();
  if (!normalized || /[*&=\[\],]/.test(normalized)) return undefined;
  const tokens = normalized.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  if (tokens.length === 1) return tokens[0];
  // Export macros commonly appear between `struct` and its name. Only accept
  // multiple tokens when every prefix token looks like a macro, otherwise a
  // declaration such as `struct Packet value;` would incorrectly add `value`.
  if (tokens.length > 1 && tokens.slice(0, -1).every((token) => /^[A-Z_][A-Z0-9_]*$/.test(token))) {
    return tokens[tokens.length - 1];
  }
  return undefined;
}

function sourceScopesAtLine(content: string, targetLine: number): string[] {
  const lines = stripCommentsPreserveLines(content).split(/\r?\n/);
  const stack: Array<{ name: string; depth: number }> = [];
  let braceDepth = 0;

  for (let index = 0; index < Math.min(targetLine, lines.length); index += 1) {
    while (stack.length > 0 && braceDepth < stack[stack.length - 1].depth) stack.pop();
    const line = lines[index];
    for (const match of line.matchAll(/\bnamespace\s+([A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*)\s*\{/g)) {
      for (const part of match[1].split("::")) {
        stack.push({ name: part, depth: braceDepth + 1 });
      }
    }
    if (index + 1 < targetLine) {
      for (const match of line.matchAll(/\bstruct\s+([^{};:]*?)\s*\{/g)) {
        const name = structCandidateName(match[1]);
        if (name) stack.push({ name, depth: braceDepth + 1 });
      }
    }
    if (index + 1 >= targetLine) break;
    braceDepth += countOccurrences(line, "{") - countOccurrences(line, "}");
  }
  return stack.map((item) => item.name);
}

function extractAstDumpCandidateNames(content: string): string[] {
  const withoutLineComments = stripCommentsPreserveLines(content);
  const names = new Set<string>();
  for (const match of withoutLineComments.matchAll(/\bstruct\s+([^{};:]*?)(?=\s*[:{;])/g)) {
    const name = structCandidateName(match[1]);
    if (name) names.add(name);
  }
  for (const match of withoutLineComments.matchAll(/\benum\s+(?:class\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*(?=[:\{])/g)) {
    names.add(match[1]);
  }
  for (const match of withoutLineComments.matchAll(/\btypedef\s+struct(?:\s+[A-Za-z_][A-Za-z0-9_]*)?\s*\{[\s\S]*?\}\s*([A-Za-z_][A-Za-z0-9_]*)\s*;/g)) {
    names.add(match[1]);
  }
  return [...names];
}

function lineAtOffset(content: string, offset: number): number {
  return content.slice(0, offset).split(/\r?\n/).length;
}

function unsupportedSourcePolicy(content: string, header: string): {
  diagnostics: WorkspaceDiagnostic[];
  excludedTypeNames: Set<string>;
} {
  const source = stripCommentsPreserveLines(content);
  const diagnostics: WorkspaceDiagnostic[] = [];
  const excludedTypeNames = new Set<string>();
  const seen = new Set<string>();
  const add = (offset: number, message: string, severity: WorkspaceDiagnostic["severity"] = "warning"): void => {
    const line = lineAtOffset(source, offset);
    const key = `${line}:${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    diagnostics.push({ severity, file: header, line, column: 1, message });
  };

  for (const match of source.matchAll(/\btemplate\s*<[^;{}]*>\s*(?:struct|class)\s+([A-Za-z_][A-Za-z0-9_]*)/gs)) {
    excludedTypeNames.add(match[1]);
    add(match.index, `模板类型 ${match[1]} 超出 MVP 可编辑协议范围，已保留在源码视图但不会进入结构化 IR。`);
  }
  for (const match of source.matchAll(/\bstruct\s+([^{};:]*?)\s*:[^{;]+\{/g)) {
    const name = structCandidateName(match[1]);
    if (!name) continue;
    excludedTypeNames.add(name);
    add(match.index, `继承结构 ${name} 超出 MVP 可编辑协议范围，已保留在源码视图但不会进入结构化 IR。`);
  }
  for (const match of source.matchAll(/\bunion\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/g)) {
    add(match.index, `union ${match[1]} 暂不支持结构化编辑，已保留在源码视图。`);
  }
  const classMatches = [...source.matchAll(/(^|[;}\r\n])\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:final\s*)?(?:[:{])/g)];
  if (classMatches.length > 0) {
    const first = classMatches[0];
    add(first.index, `class ${first[2]}${classMatches.length > 1 ? ` 等 ${classMatches.length} 个 class` : ""} 暂不支持结构化编辑；协议类型请使用 struct，源码仍可直接查看和修复。`);
  }
  for (const match of source.matchAll(/\bstruct\s*\{/g)) {
    if (/\btypedef\s*$/.test(source.slice(Math.max(0, match.index - 40), match.index))) continue;
    add(match.index, "匿名 struct 暂不支持稳定 ID 与结构化编辑，已保留在源码视图。");
  }
  for (const match of source.matchAll(/^\s*#\s*define\b[^\r\n]*(?:\bstruct\b|\benum\b|\bclass\b|\bunion\b)/gm)) {
    add(match.index, "检测到宏生成的类型声明；宏定义不会进入结构化 IR，请在源码视图中维护。");
  }
  for (const match of source.matchAll(/^\s*#\s*if\s+.+$/gm)) {
    add(match.index, "检测到条件编译表达式；当前仅解析本机 Clang 配置选中的分支，其他分支不会进入结构化 IR。");
  }
  return { diagnostics, excludedTypeNames };
}

function declarationEndLine(content: string, startLine: number): number {
  const lines = stripCommentsPreserveLines(content).split(/\r?\n/);
  let depth = 0;
  let bodyStarted = false;
  for (let index = Math.max(0, startLine - 1); index < lines.length; index += 1) {
    for (const char of lines[index]) {
      if (char === "{") {
        depth += 1;
        bodyStarted = true;
      } else if (char === "}" && bodyStarted) {
        depth -= 1;
        if (depth === 0) return index + 1;
      }
    }
  }
  return startLine;
}

function diagnosticTouchesType(diagnostic: WorkspaceDiagnostic, type: WorkspaceTypeView, content: string): boolean {
  if (!diagnostic.line || !type.location?.line) return false;
  if (diagnostic.file && resolve(diagnostic.file).toLowerCase() !== resolve(type.file).toLowerCase()) return false;
  return diagnostic.line >= type.location.line && diagnostic.line <= declarationEndLine(content, type.location.line);
}

interface AstSourceLineRange {
  file: string;
  startLine: number;
  endLine: number;
}

function collectAstMethodRanges(documents: AstNode[], workspaceRoot: string, header: string): AstSourceLineRange[] {
  const methodKinds = new Set(["CXXMethodDecl", "CXXConstructorDecl", "CXXDestructorDecl", "CXXConversionDecl"]);
  const ranges: AstSourceLineRange[] = [];
  const visit = (node: AstNode): void => {
    if (node.kind && methodKinds.has(node.kind)) {
      const startLocation = node.range?.begin ?? node.loc;
      const endLocation = node.range?.end ?? node.loc ?? startLocation;
      const startLine = startLocation?.line ?? node.loc?.line;
      const endLine = endLocation?.line ?? startLine;
      if (startLine !== undefined) {
        ranges.push({
          file: resolveSourcePath(pathFromLocation(node.loc) ?? pathFromLocation(startLocation) ?? header, workspaceRoot, header),
          startLine,
          endLine: Math.max(startLine, endLine ?? startLine)
        });
      }
    }
    for (const child of node.inner ?? []) visit(child);
  };
  documents.forEach(visit);
  return ranges;
}

function diagnosticTouchesMethod(diagnostic: WorkspaceDiagnostic, methodRanges: AstSourceLineRange[]): boolean {
  if (!diagnostic.line) return false;
  return methodRanges.some((range) => {
    if (diagnostic.file && resolve(diagnostic.file).toLowerCase() !== resolve(range.file).toLowerCase()) return false;
    return diagnostic.line! >= range.startLine && diagnostic.line! <= range.endLine;
  });
}

function workspaceTypeDeclarationHeaders(files: WorkspaceFileView[]): Map<string, string> {
  const declarations = new Map<string, Set<string>>();
  for (const file of files) {
    for (const name of extractAstDumpCandidateNames(file.content)) {
      const paths = declarations.get(name) ?? new Set<string>();
      paths.add(file.path);
      declarations.set(name, paths);
    }
  }
  return new Map([...declarations.entries()]
    .filter(([, paths]) => paths.size === 1)
    .map(([name, paths]) => [name, [...paths][0]]));
}

function unknownWorkspaceTypeName(error: unknown): string | undefined {
  const message = error instanceof Error ? error.message : String(error);
  return message.match(/unknown type name ['‘]([^'’]+)['’]/)?.[1];
}

function parseAstDumpDocuments(stdout: string): AstNode[] {
  const text = stdout.trim();
  if (!text) return [];
  const documents: AstNode[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (start === -1) {
      if (/\s/.test(char)) continue;
      if (char !== "{") throw new Error(`无法解析 Clang AST JSON：意外字符 ${char}`);
      start = index;
      depth = 0;
    }

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "\"") {
      inString = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        documents.push(JSON.parse(text.slice(start, index + 1)) as AstNode);
        start = -1;
      }
    }
  }

  if (start !== -1) throw new Error("无法解析 Clang AST JSON：输出不完整。");
  return documents;
}

function collectAstDocumentTypes(
  documents: AstNode[],
  workspaceRoot: string,
  header: string,
  candidateName: string
): WorkspaceTypeView[] {
  const collected = documents.flatMap((document) => collectTypes(document, workspaceRoot, header));
  if (collected.some((type) => type.name === candidateName)) return collected;

  const typedef = documents.find((document) => document.kind === "TypedefDecl" && document.name === candidateName);
  const anonymousRecord = documents.find((document) => document.kind === "CXXRecordDecl" && document.completeDefinition && !document.name);
  if (!typedef || !anonymousRecord) return collected;
  return [
    ...collected,
    ...collectTypes({ ...anonymousRecord, name: candidateName }, workspaceRoot, header)
  ];
}

function collectAstUnsupportedDiagnostics(
  documents: AstNode[],
  workspaceRoot: string,
  header: string
): WorkspaceDiagnostic[] {
  const diagnostics: WorkspaceDiagnostic[] = [];
  const methodKinds = new Set(["CXXMethodDecl", "CXXConstructorDecl", "CXXDestructorDecl", "CXXConversionDecl"]);
  const seen = new Set<string>();

  const add = (node: AstNode, message: string): void => {
    const locatedFile = pathFromLocation(node.loc) ?? pathFromLocation(node.range?.begin) ?? header;
    const sourceFile = resolveSourcePath(locatedFile, workspaceRoot, header);
    if (!isInsideWorkspace(sourceFile, workspaceRoot)) return;
    const diagnostic: WorkspaceDiagnostic = {
      severity: "warning",
      file: sourceFile,
      line: node.loc?.line ?? node.range?.begin?.line,
      column: node.loc?.col ?? node.range?.begin?.col,
      message
    };
    const key = `${diagnostic.file}:${diagnostic.line ?? ""}:${diagnostic.column ?? ""}:${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    diagnostics.push(diagnostic);
  };

  const visit = (node: AstNode): void => {
    if (node.kind === "FieldDecl" && node.isBitfield && node.name) {
      add(node, `位域字段 ${node.name} 已识别，但暂不参与可靠的跨编译器布局估算。`);
    } else if (node.kind && methodKinds.has(node.kind) && node.name) {
      add(node, `成员函数 ${node.name} 不属于数据协议字段，已从结构化 IR 中忽略。`);
    }
    for (const child of node.inner ?? []) visit(child);
  };
  documents.forEach(visit);
  return diagnostics;
}

function applySourceNamespaceHints(types: WorkspaceTypeView[], content: string): WorkspaceTypeView[] {
  return types.map((type) => {
    if (!type.location?.line) return type;
    const scopes = sourceScopesAtLine(content, type.location.line);
    if (scopes.length === 0) return type;
    const qualifiedName = [...scopes, type.name].join("::");
    return {
      ...type,
      id: stableId(type.kind, qualifiedName),
      qualifiedName,
      fields: type.fields.map((field) => ({
        ...field,
        id: stableId("field", `${qualifiedName}::${field.name}`)
      })),
      values: type.values.map((value) => ({
        ...value,
        id: stableId("enum-value", `${qualifiedName}::${value.name}`)
      }))
    };
  });
}

async function scanHeader(
  clang: string,
  header: string,
  root: string,
  includeRoots: string[],
  content: string,
  recoveryHeaders: Map<string, string>,
  onDependencyRecovery?: (missingType: string, dependencyHeader: string) => void,
  onDiagnostic?: (diagnostic: WorkspaceDiagnostic) => void,
  signal?: AbortSignal
): Promise<HeaderScanResult> {
  const includeArgs = await clangCommonArgs(includeRoots);
  const candidateNames = extractAstDumpCandidateNames(content);
  const policy = unsupportedSourcePolicy(content, header);
  const emittedDiagnostics = new Set<string>();
  const emitDiagnostic = (diagnostic: WorkspaceDiagnostic): void => {
    const key = `${diagnostic.severity}:${diagnostic.file ?? ""}:${diagnostic.line ?? ""}:${diagnostic.column ?? ""}:${diagnostic.message}`;
    if (emittedDiagnostics.has(key)) return;
    emittedDiagnostics.add(key);
    onDiagnostic?.(diagnostic);
  };
  policy.diagnostics.forEach(emitDiagnostic);
  if (candidateNames.length === 0) return { types: [], hadErrors: false };

  const types: WorkspaceTypeView[] = [];
  const forcedIncludes: string[] = [];
  const astUnsupportedDiagnostics: WorkspaceDiagnostic[] = [];
  let hadErrors = false;
  for (const candidateName of candidateNames) {
    throwIfScanAborted(signal);
    let stdout = "";
    while (true) {
      try {
        stdout = await runClangAstDump(clang, [
          "-x", "c++-header", "-std=c++20", ...includeArgs,
          ...forcedIncludes.flatMap((dependencyHeader) => ["-include", dependencyHeader]),
          "-Xclang", "-ast-dump=json", "-Xclang", `-ast-dump-filter=${candidateName}`,
          "-fsyntax-only", header
        ], root, header, signal);
        break;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        const missingType = unknownWorkspaceTypeName(error);
        const dependencyHeader = missingType ? recoveryHeaders.get(missingType) : undefined;
        const alreadyIncluded = dependencyHeader && forcedIncludes.some((path) => resolve(path).toLowerCase() === resolve(dependencyHeader).toLowerCase());
        const sameHeader = dependencyHeader && resolve(dependencyHeader).toLowerCase() === resolve(header).toLowerCase();
        if (missingType && dependencyHeader && !alreadyIncluded && !sameHeader && forcedIncludes.length < 4) {
          forcedIncludes.push(dependencyHeader);
          onDependencyRecovery?.(missingType, dependencyHeader);
          continue;
        }
        if (!(error instanceof ClangAstDumpError) || !error.astOutput.trim()) throw error;

        hadErrors = true;
        const compilerDiagnostics = parseClangDiagnostics(error.message, header);
        const effectiveDiagnostics = compilerDiagnostics.length > 0
          ? compilerDiagnostics
          : [diagnosticFromError(header, error)];
        effectiveDiagnostics.forEach(emitDiagnostic);
        const documents = parseAstDumpDocuments(error.astOutput);
        astUnsupportedDiagnostics.push(...collectAstUnsupportedDiagnostics(documents, root, header));
        const methodRanges = collectAstMethodRanges(documents, root, header);
        const recovered = collectAstDocumentTypes(documents, root, header, candidateName)
          .filter((type) => !policy.excludedTypeNames.has(type.name))
          .filter((type) => !effectiveDiagnostics.some((diagnostic) =>
            diagnosticTouchesType(diagnostic, type, content) && !diagnosticTouchesMethod(diagnostic, methodRanges)
          ));
        types.push(...recovered);
        stdout = "";
        break;
      }
    }
    const documents = parseAstDumpDocuments(stdout);
    astUnsupportedDiagnostics.push(...collectAstUnsupportedDiagnostics(documents, root, header));
    types.push(...collectAstDocumentTypes(documents, root, header, candidateName)
      .filter((type) => !policy.excludedTypeNames.has(type.name)));
  }
  const methodDiagnostics = [...new Map(astUnsupportedDiagnostics
    .filter((diagnostic) => diagnostic.message.startsWith("成员函数 "))
    .map((diagnostic) => [`${diagnostic.file}:${diagnostic.line}:${diagnostic.column}:${diagnostic.message}`, diagnostic])).values()];
  if (methodDiagnostics.length > 0) {
    const first = methodDiagnostics[0];
    const firstName = first.message.match(/^成员函数\s+(\S+)/)?.[1] ?? "<unknown>";
    emitDiagnostic({
      ...first,
      message: `成员函数 ${firstName}${methodDiagnostics.length > 1 ? ` 等 ${methodDiagnostics.length} 项` : ""}不属于数据协议字段，已从结构化 IR 中忽略。`
    });
  }
  astUnsupportedDiagnostics
    .filter((diagnostic) => !diagnostic.message.startsWith("成员函数 "))
    .forEach(emitDiagnostic);
  const namespacedTypes = applySourceNamespaceHints(types, content);
  const deduplicated = new Map(namespacedTypes.map((type) => [type.id, type]));
  return { types: applyHeaderLayoutHints([...deduplicated.values()], content), hadErrors };
}

async function validateHeaderContent(root: string, header: string, content: string): Promise<void> {
  const clang = await findClang();
  const discovery = await discoverWorkspace(root);
  const settings = await readWorkspaceSettings(root);
  const includeSettings = await resolveAdditionalIncludeRoots(root, settings.additionalIncludePaths);
  const includeArgs = await clangCommonArgs(includeRootsForHeaders(root, [header, ...discovery.headers], includeSettings.roots));
  const tempPath = join(dirname(header), `.${basename(header)}.${process.pid}.${Date.now()}.validate${extname(header) || ".hpp"}`);
  await fs.writeFile(tempPath, content, "utf8");
  try {
    await execFileAsync(clang, [
      "-x", "c++-header", "-std=c++20", ...includeArgs,
      "-fsyntax-only", tempPath
    ], { cwd: root, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`生成内容未通过 C++ 语法检查，已取消写入：${message}`);
  } finally {
    await fs.rm(tempPath, { force: true });
  }
}

function diagnosticFromError(file: string | undefined, error: unknown): WorkspaceDiagnostic {
  const message = error instanceof Error ? error.message : String(error);
  const parsed = parseClangDiagnostics(message, file)[0];
  return {
    severity: parsed?.severity ?? "error",
    file: parsed?.file ?? file,
    line: parsed?.line,
    column: parsed?.column,
    message: parsed?.message ?? message
  };
}

function parseClangDiagnostics(message: string, fallbackFile?: string): WorkspaceDiagnostic[] {
  const normalizedFallback = fallbackFile?.replaceAll("\\", "/");
  const lines = message.split(/\r?\n/);
  const diagnostics: WorkspaceDiagnostic[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const match = line.match(/^(.+?):(\d+):(\d+):\s*(fatal error|error|warning):\s*(.+)$/);
    if (!match) continue;
    const file = match[1].replaceAll("\\", "/");
    const diagnostic: WorkspaceDiagnostic = {
      severity: match[4] === "warning" ? "warning" : "error",
      file: normalizedFallback && file.endsWith(basename(normalizedFallback)) ? fallbackFile : match[1],
      line: Number(match[2]),
      column: Number(match[3]),
      message: match[5]
    };
    const key = `${diagnostic.file}:${diagnostic.line}:${diagnostic.column}:${diagnostic.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics.push(diagnostic);
  }
  return diagnostics;
}

interface HeaderIncludeDirective {
  value: string;
  quoted: boolean;
}

function parseHeaderIncludeDirectives(content: string): HeaderIncludeDirective[] {
  return [...content.matchAll(/^\s*#\s*include\s*(?:"([^"\r\n]+)"|<([^>\r\n]+)>)/gm)].map((match) => ({
    value: match[1] ?? match[2],
    quoted: Boolean(match[1])
  }));
}

async function readFileView(path: string, root: string): Promise<WorkspaceFileView> {
  const source = await readHeaderSource(path);
  const content = source.content;
  const includes = parseHeaderIncludeDirectives(content).map((directive) => directive.value);
  return {
    path,
    relativePath: relative(root, path).replaceAll("\\", "/"),
    includes,
    content,
    contentHash: source.rawHash,
    encoding: source.encoding
  };
}

async function headerDependencyFingerprints(
  root: string,
  files: WorkspaceFileView[],
  clang: string,
  includeRoots: string[]
): Promise<Map<string, string>> {
  const fileByPath = new Map(files.map((file) => [file.path, file]));
  const workspacePathByIdentity = new Map(files.map((file) => [resolve(file.path).toLowerCase(), file.path]));
  const externalContentHashes = new Map<string, { path: string; hash: string }>();
  const externalDependencyLoads = new Map<string, Promise<string[]>>();

  async function resolveExistingInclude(sourcePath: string, includeValue: string, quoted: boolean): Promise<string | undefined> {
    const candidates = [
      ...(quoted ? [resolve(dirname(sourcePath), includeValue)] : []),
      ...includeRoots.map((includeRoot) => resolve(includeRoot, includeValue))
    ];
    const seen = new Set<string>();
    for (const candidate of candidates) {
      const normalized = resolve(candidate);
      const identity = normalized.toLowerCase();
      if (seen.has(identity)) continue;
      seen.add(identity);
      const workspacePath = workspacePathByIdentity.get(identity);
      if (workspacePath) return workspacePath;
      try {
        if ((await fs.stat(normalized)).isFile()) return normalized;
      } catch {
        // System and compiler-provided headers are intentionally not fingerprinted here.
      }
    }
    return undefined;
  }

  function loadExternalDependencies(header: string): Promise<string[]> {
    const normalized = resolve(header);
    const identity = normalized.toLowerCase();
    const existing = externalDependencyLoads.get(identity);
    if (existing) return existing;
    const load = (async () => {
      try {
        const source = await readHeaderSource(normalized);
        const content = source.content;
        externalContentHashes.set(identity, { path: normalized, hash: source.rawHash });
        const dependencies: string[] = [];
        for (const directive of parseHeaderIncludeDirectives(content)) {
          const next = await resolveExistingInclude(normalized, directive.value, directive.quoted);
          if (next) dependencies.push(next);
        }
        return dependencies;
      } catch {
        // Clang will report the missing or unreadable dependency with a source location.
        return [];
      }
    })();
    externalDependencyLoads.set(identity, load);
    return load;
  }

  const resolvedDependencies = new Map(await Promise.all(files.map(async (file) => {
    const internal: string[] = [];
    const external: string[] = [];
    for (const directive of parseHeaderIncludeDirectives(file.content)) {
      const dependency = await resolveExistingInclude(file.path, directive.value, directive.quoted);
      if (!dependency) continue;
      const workspacePath = workspacePathByIdentity.get(resolve(dependency).toLowerCase());
      if (workspacePath) internal.push(workspacePath);
      else external.push(dependency);
    }
    return [file.path, { internal, external }] as const;
  })));
  const includeRootsSignature = includeRoots
    .map((includeRoot) => resolve(includeRoot).toLowerCase())
    .join("\n");
  const fingerprints = await Promise.all(files.map(async (file) => {
    const reachable = new Set<string>();
    const externalReachable = new Set<string>();

    async function visitDependency(header: string): Promise<void> {
      const normalized = resolve(header);
      const identity = normalized.toLowerCase();
      const workspacePath = workspacePathByIdentity.get(identity);
      if (workspacePath) {
        if (reachable.has(workspacePath)) return;
        reachable.add(workspacePath);
        const dependencies = resolvedDependencies.get(workspacePath);
        for (const dependency of dependencies?.internal ?? []) await visitDependency(dependency);
        for (const dependency of dependencies?.external ?? []) await visitDependency(dependency);
        return;
      }
      if (externalReachable.has(identity)) return;
      externalReachable.add(identity);
      for (const dependency of await loadExternalDependencies(normalized)) await visitDependency(dependency);
    }

    await visitDependency(file.path);
    const externalEntries = [...externalReachable]
      .map((identity) => {
        const dependency = externalContentHashes.get(identity);
        return dependency ? `external:${dependency.path.toLowerCase()}:${dependency.hash}` : `external:${identity}:missing`;
      })
      .sort((left, right) => left.localeCompare(right));
    const fingerprint = createHash("sha256")
      .update(HEADER_PARSER_CACHE_VERSION)
      .update("\0")
      .update(clang)
      .update("\0")
      .update(includeRootsSignature)
      .update("\0")
      .update([...reachable]
        .sort((left, right) => left.localeCompare(right))
        .map((path) => `${normalizeRelativePath(relative(root, path))}:${fileByPath.get(path)?.contentHash ?? "missing"}`)
        .concat(externalEntries)
        .join("\n"))
      .digest("hex");
    return [file.path, fingerprint] as const;
  }));
  return new Map(fingerprints);
}

function cachedHeaderEntry(header: string, fingerprint: string): { types: WorkspaceTypeView[]; diagnostics: WorkspaceDiagnostic[] } | undefined {
  const key = resolve(header).toLowerCase();
  const cached = headerParseCache.get(key);
  if (!cached || cached.fingerprint !== fingerprint) return undefined;
  headerParseCache.delete(key);
  headerParseCache.set(key, cached);
  return { types: cached.types, diagnostics: cached.diagnostics };
}

function lastValidHeaderTypes(header: string): WorkspaceTypeView[] | undefined {
  return headerParseCache.get(resolve(header).toLowerCase())?.types;
}

function cacheHeaderTypes(header: string, fingerprint: string, types: WorkspaceTypeView[], diagnostics: WorkspaceDiagnostic[] = []): void {
  const key = resolve(header).toLowerCase();
  headerParseCache.delete(key);
  headerParseCache.set(key, { fingerprint, types, diagnostics });
  while (headerParseCache.size > HEADER_PARSE_CACHE_LIMIT) {
    const oldestKey = headerParseCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    headerParseCache.delete(oldestKey);
  }
}

function discardStaleHeaderCache(root: string, headers: string[]): void {
  const normalizedRoot = `${resolve(root).toLowerCase()}\\`;
  const active = new Set(headers.map((header) => resolve(header).toLowerCase()));
  for (const key of headerParseCache.keys()) {
    if (key.startsWith(normalizedRoot) && !active.has(key)) headerParseCache.delete(key);
  }
}

function readDirectoryView(path: string, root: string): WorkspaceDirectoryView {
  return { path, relativePath: relative(root, path).replaceAll("\\", "/") };
}

async function writeWorkspaceRecord(workspace: WorkspaceView): Promise<string> {
  const protocolRoot = join(workspace.rootPath, ".protocol");
  const recordPath = workspaceRecordPath(workspace.rootPath);
  const tempPath = join(protocolRoot, `workspace.${process.pid}.${Date.now()}.tmp`);
  const record = {
    schemaVersion: 1,
    workspace: {
      name: workspace.name,
      rootPath: workspace.rootPath
    },
    settings: {
      additionalIncludePaths: workspace.additionalIncludePaths
    },
    scannedAt: new Date().toISOString(),
    index: workspace.index,
    counts: {
      directories: workspace.directories.length,
      headers: workspace.files.length,
      types: workspace.types.length,
      diagnostics: workspace.diagnostics.length,
      networkNodes: workspace.network.nodes.length,
      networkLinks: workspace.network.links.length,
      protocolBindings: workspace.network.bindings.length,
      flowViews: workspace.network.views.length
    },
    directories: workspace.directories.map((directory) => ({
      path: directory.relativePath
    })),
    headers: workspace.files.map((file) => ({
      path: file.relativePath,
      contentHash: file.contentHash,
      includes: file.includes
    })),
    types: workspace.types.map((type) => ({
      id: type.id,
      kind: type.kind,
      qualifiedName: type.qualifiedName,
      file: relative(workspace.rootPath, type.file).replaceAll("\\", "/")
    })),
    network: {
      nodes: workspace.network.nodes.map((node) => ({ id: node.id, name: node.name, kind: node.kind })),
      links: workspace.network.links.map((link) => ({
        id: link.id,
        name: link.name,
        from: link.fromNodeName ?? link.fromNodeId,
        to: link.toNodeName ?? link.toNodeId,
        transport: link.transport,
        estimatedBandwidthBps: link.estimatedBandwidthBps
      })),
      bindings: workspace.network.bindings.map((binding) => ({
        id: binding.id,
        name: binding.name,
        protocolName: binding.protocolName ?? binding.typeId,
        linkName: binding.linkName ?? binding.linkId,
        estimatedBandwidthBps: binding.estimatedBandwidthBps
      })),
      views: workspace.network.views.map((view) => ({
        id: view.id,
        name: view.name,
        source: view.source,
        filter: view.filter
      }))
    },
    diagnostics: workspace.diagnostics
  };

  await fs.mkdir(protocolRoot, { recursive: true });
  await fs.writeFile(tempPath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  await fs.rename(tempPath, recordPath);
  return recordPath;
}

export async function scanWorkspace(rootPath: string, options?: ScanWorkspaceOptions): Promise<WorkspaceView> {
  const root = resolve(rootPath);
  throwIfScanAborted(options?.signal);
  emitProgress(options, { phase: "discover", message: "正在检查工作区目录…", current: 0, total: 1 });
  const stat = await fs.stat(root);
  if (!stat.isDirectory()) throw new Error("请选择工作区文件夹，而不是单个文件。");

  const scanSettings = await readWorkspaceSettings(root);
  const additionalIncludeRoots = await resolveAdditionalIncludeRoots(root, scanSettings.additionalIncludePaths);
  const discovery = await discoverWorkspace(root, options?.signal);
  const headers = discovery.headers;
  discardStaleHeaderCache(root, headers);
  const directories = discovery.directories.map((directory) => readDirectoryView(directory, root));
  emitProgress(options, { phase: "read", message: `发现 ${headers.length} 个 Header，正在读取文件…`, current: 0, total: Math.max(headers.length, 1) });
  let readHeaders = 0;
  const files = await mapWithConcurrency(headers, headerReadConcurrency(), async (header) => {
    throwIfScanAborted(options?.signal);
    const file = await readFileView(header, root);
    readHeaders += 1;
    emitProgress(options, {
      phase: "read",
      message: `读取 Header：${relative(root, header).replaceAll("\\", "/")}`,
      current: readHeaders,
      total: Math.max(headers.length, 1),
      file: header
    });
    return file;
  });
  const contentByHeader = new Map(files.map((file) => [file.path, file.content]));
  const diagnostics: WorkspaceView["diagnostics"] = [...additionalIncludeRoots.diagnostics];
  let scanner = "Clang AST";
  let types: WorkspaceTypeView[] = [];
  let cacheHits = 0;
  let parsedHeaderCount = 0;
  let indexView: WorkspaceView["index"];
  let workspaceIndex = await WorkspaceIndex.open(root).catch((error) => {
    diagnostics.push({ severity: "warning", message: `持久索引不可用，将使用会话缓存：${error instanceof Error ? error.message : String(error)}` });
    return undefined;
  });
  try {
    workspaceIndex?.deleteMissingHeaders(files.map((file) => file.relativePath));
  } catch (error) {
    diagnostics.push({ severity: "warning", message: `持久索引维护失败，将使用会话缓存：${error instanceof Error ? error.message : String(error)}` });
    workspaceIndex?.close();
    workspaceIndex = undefined;
  }

  if (headers.length === 0) {
    diagnostics.push({ severity: "warning", message: "未在该工作区中发现 C/C++ Header 文件。" });
  } else {
    try {
      const clang = await findClang();
      const includeRoots = includeRootsForHeaders(root, headers, additionalIncludeRoots.roots);
      const dependencyFingerprints = await headerDependencyFingerprints(root, files, clang, includeRoots);
      const recoveryHeaders = workspaceTypeDeclarationHeaders(files);
      scanner = `Clang AST · ${workspaceIndex ? "SQLite Index · " : ""}${clang}${additionalIncludeRoots.roots.length > 0 ? ` · 补充依赖 ${additionalIncludeRoots.roots.length}` : ""}`;
      emitProgress(options, { phase: "parse", message: "正在启动 Clang AST 扫描…", current: 0, total: headers.length });
      let parsedHeaders = 0;
      const validResults = new Array<boolean>(headers.length).fill(false);
      const headerDiagnostics = Array.from({ length: headers.length }, () => [] as WorkspaceDiagnostic[]);
      const batches = await mapWithConcurrency(headers, clangParseConcurrency(), async (header, headerIndex) => {
        throwIfScanAborted(options?.signal);
        let usedCache = false;
        try {
          const file = files[headerIndex];
          if (file.encoding === "gb18030" || file.encoding === "unknown") {
            const encodingDiagnostic: WorkspaceDiagnostic = {
              severity: file.encoding === "unknown" ? "error" : "warning",
              file: header,
              message: file.encoding === "gb18030"
                ? "检测到 GBK/GB18030 Header。源码已按原编码正确显示，但 Clang 仅接受 UTF-8；请在工作区设置中执行“批量转为 UTF-8”后重新扫描。"
                : "Header 编码无法可靠识别，已跳过 Clang 解析；请先转换为 UTF-8。"
            };
            headerDiagnostics[headerIndex].push(encodingDiagnostic);
            diagnostics.push(encodingDiagnostic);
            const relativeHeader = file.relativePath;
            return lastValidHeaderTypes(header) ?? workspaceIndex?.getLastValidHeaderTypes(relativeHeader) ?? [];
          }
          const fingerprint = dependencyFingerprints.get(header) ?? contentHash(contentByHeader.get(header) ?? "");
          const relativeHeader = file.relativePath;
          const cached = cachedHeaderEntry(header, fingerprint) ?? workspaceIndex?.getHeaderEntry(relativeHeader, fingerprint);
          if (cached) {
            usedCache = true;
            cacheHits += 1;
            validResults[headerIndex] = true;
            headerDiagnostics[headerIndex].push(...cached.diagnostics);
            diagnostics.push(...cached.diagnostics);
            cacheHeaderTypes(header, fingerprint, cached.types, cached.diagnostics);
            return cached.types;
          }
          const scanResult = await scanHeader(
            clang,
            header,
            root,
            includeRoots,
            file.content,
            recoveryHeaders,
            (missingType, dependencyHeader) => headerDiagnostics[headerIndex].push({
              severity: "warning",
              file: header,
              message: `Header 依赖恢复：当前文件未直接提供 ${missingType}，已临时包含 ${normalizeRelativePath(relative(root, dependencyHeader))} 完成只读解析；建议在源文件中补充明确的 #include。`
            }),
            (diagnostic) => headerDiagnostics[headerIndex].push(diagnostic),
            options?.signal
          );
          parsedHeaderCount += 1;
          if (scanResult.hadErrors) {
            const fallback = lastValidHeaderTypes(header) ?? workspaceIndex?.getLastValidHeaderTypes(relativeHeader) ?? [];
            const merged = new Map(fallback.map((type) => [type.id, type]));
            for (const type of scanResult.types) merged.set(type.id, type);
            if (fallback.length > 0) {
              headerDiagnostics[headerIndex].push({
                severity: "warning",
                file: header,
                message: `当前 Header 存在编译错误：已更新 ${scanResult.types.length} 个健康声明，并为错误声明保留上次有效 IR；修复源码后重新扫描即可完全恢复。`
              });
            }
            diagnostics.push(...headerDiagnostics[headerIndex]);
            return [...merged.values()];
          }
          validResults[headerIndex] = true;
          diagnostics.push(...headerDiagnostics[headerIndex]);
          cacheHeaderTypes(header, fingerprint, scanResult.types, headerDiagnostics[headerIndex]);
          return scanResult.types;
        }
        catch (error) {
          if (error instanceof Error && error.name === "AbortError") throw error;
          diagnostics.push(diagnosticFromError(header, error));
          const relativeHeader = files[headerIndex]?.relativePath ?? normalizeRelativePath(relative(root, header));
          const fallback = lastValidHeaderTypes(header) ?? workspaceIndex?.getLastValidHeaderTypes(relativeHeader);
          if (fallback && fallback.length > 0) {
            cacheHeaderTypes(header, `last-valid:${contentHash(JSON.stringify(fallback))}`, fallback);
            diagnostics.push({
              severity: "warning",
              file: header,
              message: `当前 Header 解析失败，已保留上次有效的 ${fallback.length} 个协议类型；修复源码后重新扫描即可恢复最新 IR。`
            });
          }
          return fallback ?? [];
        } finally {
          parsedHeaders += 1;
          emitProgress(options, {
            phase: "parse",
            message: `${usedCache ? "复用缓存" : "解析 Header"}：${relative(root, header).replaceAll("\\", "/")}${cacheHits > 0 ? ` · 缓存 ${cacheHits}` : ""}`,
            current: parsedHeaders,
            total: headers.length,
            file: header
          });
        }
      });
      const reconciledBatches = batches.map((batch, index) => {
        const file = files[index];
        const fingerprint = dependencyFingerprints.get(headers[index]) ?? contentHash(file?.content ?? "");
        const reconciled = workspaceIndex?.reconcileHeaderIdentities(file.relativePath, batch) ?? batch;
        if (validResults[index]) {
          cacheHeaderTypes(headers[index], fingerprint, reconciled, headerDiagnostics[index]);
          workspaceIndex?.putHeaderTypes(file.relativePath, file.contentHash, fingerprint, reconciled, headerDiagnostics[index]);
        }
        return reconciled;
      });
      const deduplicated = new Map(reconciledBatches.flat().map((type) => [type.id, type]));
      types = applyMemoryLayouts([...deduplicated.values()].sort((a, b) => a.qualifiedName.localeCompare(b.qualifiedName)));
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
      diagnostics.push(diagnosticFromError(undefined, error));
      const fallbackTypes = headers.flatMap((header, index) => lastValidHeaderTypes(header) ?? workspaceIndex?.getLastValidHeaderTypes(files[index].relativePath) ?? []);
      if (fallbackTypes.length > 0) {
        types = applyMemoryLayouts([...new Map(fallbackTypes.map((type) => [type.id, type])).values()]);
        diagnostics.push({ severity: "warning", message: `Clang 扫描不可用，当前展示上次有效的 ${types.length} 个协议类型。` });
      }
    } finally {
      if (workspaceIndex) {
        try {
          const stats = workspaceIndex.stats();
          indexView = { engine: "sqlite", path: workspaceIndex.path, cacheHits, parsedHeaders: parsedHeaderCount, ...stats };
        } catch (error) {
          diagnostics.push({ severity: "warning", message: `索引统计读取失败：${error instanceof Error ? error.message : String(error)}` });
        }
      }
      workspaceIndex?.close();
    }
  }
  if (headers.length === 0) {
    if (workspaceIndex) {
      try {
        const stats = workspaceIndex.stats();
        indexView = { engine: "sqlite", path: workspaceIndex.path, cacheHits: 0, parsedHeaders: 0, ...stats };
      } catch (error) {
        diagnostics.push({ severity: "warning", message: `索引统计读取失败：${error instanceof Error ? error.message : String(error)}` });
      }
    }
    workspaceIndex?.close();
  }
  indexView ??= {
    engine: "memory",
    cacheHits,
    parsedHeaders: parsedHeaderCount,
    cachedHeaderCount: headerParseCache.size,
    activeIdentityCount: types.length + types.reduce((total, type) => total + type.fields.length + type.values.length, 0)
  };
  throwIfScanAborted(options?.signal);

  let workspace: WorkspaceView = {
    name: basename(root),
    rootPath: root,
    additionalIncludePaths: scanSettings.additionalIncludePaths,
    directories,
    files,
    types,
    network: enrichNetworkMap(await readNetworkMap(root), types),
    diagnostics,
    scanner,
    index: indexView
  };
  emitProgress(options, { phase: "metadata", message: "正在合并 Header 注释与协议元数据…", current: 0, total: 1 });
  throwIfScanAborted(options?.signal);
  const diskMetadata = await readMetadata(root);
  const sourceNotes = await collectSourceNotes(types);
  const metadata = mergeMetadataWithSourceNotes(diskMetadata, sourceNotes);
  if (!metadataEquals(diskMetadata, metadata)) {
    await writeMetadata(root, metadata);
  }
  workspace = applyMetadata(workspace, metadata);
  try {
    workspace.metadataPath = await writeWorkspaceRecord(workspace);
  } catch (error) {
    diagnostics.push({ severity: "warning", message: `目录记录写入失败：${error instanceof Error ? error.message : String(error)}` });
  }

  emitProgress(options, { phase: "done", message: `扫描完成：${files.length} Headers · ${types.length} Types`, current: 1, total: 1 });
  return validateWorkspaceContract(workspace);
}

export async function updateWorkspaceIncludePaths(input: UpdateWorkspaceIncludePathsInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const rootStat = await fs.stat(root);
  if (!rootStat.isDirectory()) throw new Error("请选择工作区文件夹，而不是单个文件。");
  const configuredPaths = normalizeAdditionalIncludePaths(root, input.includePaths);
  for (const configuredPath of configuredPaths) {
    const target = resolve(isAbsolute(configuredPath) ? configuredPath : join(root, configuredPath));
    try {
      if (!(await fs.stat(target)).isDirectory()) throw new Error("不是目录");
    } catch {
      throw new Error(`补充依赖路径不存在或不是目录：${configuredPath}`);
    }
  }
  await writeWorkspaceSettings(root, configuredPaths);
  return scanWorkspace(root);
}

export function clearWorkspaceRuntimeCaches(): void {
  headerParseCache.clear();
  gitRepositoryContextCache.clear();
}

export function sampleWorkspacePath(appPath: string): string {
  if (process.env.PROTOVAULT_SAMPLE_WORKSPACE) return resolve(process.env.PROTOVAULT_SAMPLE_WORKSPACE);
  return resolve(appPath, "..", "..", "examples");
}

function reportRelativePath(root: string, target: string): string {
  return relative(root, target).replaceAll("\\", "/");
}

function issue(
  ruleId: string,
  severity: WorkspaceLintIssue["severity"],
  message: string,
  target?: { id?: string; file?: string; location?: { file: string; line: number; column: number } }
): WorkspaceLintIssue {
  const file = target?.location?.file ?? target?.file;
  return {
    id: stableId("lint", `${ruleId}:${target?.id ?? file ?? message}:${message}`),
    ruleId,
    severity,
    message,
    targetId: target?.id,
    file,
    line: target?.location?.line,
    column: target?.location?.column
  };
}

export async function lintWorkspace(rootPath: string): Promise<WorkspaceLintReport> {
  const workspace = await scanWorkspace(rootPath);
  return lintWorkspaceView(workspace);
}

function lintWorkspaceView(workspace: WorkspaceView): WorkspaceLintReport {
  const issues: WorkspaceLintIssue[] = [];
  const normalizedBaseTypes = new Set(Object.keys(BASE_TYPE_SIZE));

  for (const diagnostic of workspace.diagnostics) {
    issues.push(issue("scan.diagnostic", diagnostic.severity, diagnostic.message, { file: diagnostic.file }));
  }

  for (const type of workspace.types) {
    if (!type.note) {
      issues.push(issue("metadata.type-note-missing", "suggestion", `${type.qualifiedName} 缺少类型语义注释。`, { id: type.id, file: type.file, location: type.location }));
    }
    if (type.kind === "enum") {
      if (type.values.length === 0) {
        issues.push(issue("enum.empty", "warning", `${type.qualifiedName} 没有枚举项。`, { id: type.id, file: type.file, location: type.location }));
      }
      if (!type.underlyingType || !normalizedBaseTypes.has(type.underlyingType)) {
        issues.push(issue("enum.underlying-type", "warning", `${type.qualifiedName} 未声明 MVP 支持的定宽底层类型。`, { id: type.id, file: type.file, location: type.location }));
      }
      const seenValues = new Map<number, WorkspaceEnumValueView>();
      for (const value of type.values) {
        if (!value.note) {
          issues.push(issue("metadata.enum-value-note-missing", "suggestion", `${type.qualifiedName}::${value.name} 缺少枚举项注释。`, { id: value.id, file: type.file, location: value.location }));
        }
        if (value.value !== undefined) {
          const existing = seenValues.get(value.value);
          if (existing) {
            issues.push(issue("enum.duplicate-value", "warning", `${type.qualifiedName} 中 ${existing.name} 与 ${value.name} 使用相同枚举值 ${value.value}。`, { id: value.id, file: type.file, location: value.location }));
          }
          seenValues.set(value.value, value);
        }
      }
      continue;
    }

    const layout = type.layout;
    if (layout?.partial) {
      issues.push(issue("layout.partial", "warning", `${type.qualifiedName} 的内存布局未完全解析。`, { id: type.id, file: type.file, location: type.location }));
    }
    if (layout?.size && layout.paddingBytes > 0 && layout.paddingBytes / layout.size >= 0.2) {
      issues.push(issue("layout.padding-ratio", "suggestion", `${type.qualifiedName} padding 占比 ${Math.round(layout.paddingBytes / layout.size * 100)}%，建议检查字段顺序。`, { id: type.id, file: type.file, location: type.location }));
    }
    for (const field of type.fields) {
      const normalized = normalizeFieldTypeValue(field.type);
      if (!field.note) {
        issues.push(issue("metadata.field-note-missing", "suggestion", `${type.qualifiedName}::${field.name} 缺少字段注释。`, { id: field.id, file: type.file, location: field.location }));
      }
      if (/[*&]/.test(field.type) || /\b(std::vector|std::string|std::map|std::array|QString)\b/.test(field.type)) {
        issues.push(issue("type.unsupported-runtime", "error", `${type.qualifiedName}::${field.name} 使用了 MVP 不支持的运行期/指针/引用类型：${field.type}。`, { id: field.id, file: type.file, location: field.location }));
      } else if (normalized && !BASE_TYPE_SIZE[normalized.coreType] && !resolveReferencedType(workspace.types, normalized.coreType)) {
        issues.push(issue("type.unresolved", "warning", `${type.qualifiedName}::${field.name} 的类型未在工作区索引中解析：${field.type}。`, { id: field.id, file: type.file, location: field.location }));
      }
      const fieldLayout = layout?.fields.find((item) => item.fieldId === field.id);
      if (fieldLayout && !fieldLayout.supported) {
        issues.push(issue("layout.field-unsupported", "warning", `${type.qualifiedName}::${field.name} 无法参与布局分析：${fieldLayout.reason ?? field.type}。`, { id: field.id, file: type.file, location: field.location }));
      }
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    issueCount: issues.length,
    errorCount: issues.filter((item) => item.severity === "error").length,
    warningCount: issues.filter((item) => item.severity === "warning").length,
    suggestionCount: issues.filter((item) => item.severity === "suggestion").length,
    issues
  };
}

function markdownTable(rows: string[][]): string {
  if (rows.length === 0) return "";
  const [header, ...body] = rows;
  return [
    `| ${header.map(escapeMarkdownCell).join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...body.map((row) => `| ${row.map(escapeMarkdownCell).join(" | ")} |`)
  ].join("\n");
}

function escapeMarkdownCell(value: string): string {
  return value.replaceAll("|", "\\|").replace(/\r?\n/g, "<br>");
}

export async function generateProtocolDocument(input: GenerateDocumentInput): Promise<GeneratedDocumentReport> {
  const workspace = await scanWorkspace(input.workspaceRoot);
  const lint = lintWorkspaceView(workspace);
  const generatedAt = new Date().toISOString();
  const lines: string[] = [
    `# ${workspace.name} 协议文档`,
    "",
    `生成时间：${generatedAt}`,
    "",
    "## 工作区摘要",
    "",
    markdownTable([
      ["指标", "值"],
      ["工作区", workspace.rootPath],
      ["Header", String(workspace.files.length)],
      ["协议类型", String(workspace.types.length)],
      ["扫描器", workspace.scanner],
      ["Lint 问题", `${lint.issueCount}（错误 ${lint.errorCount} / 警告 ${lint.warningCount} / 建议 ${lint.suggestionCount}）`]
    ]),
    "",
    "## Header 清单",
    "",
    markdownTable([
      ["Header", "Include 数"],
      ...workspace.files.map((file) => [file.relativePath, String(file.includes.length)])
    ]),
    ""
  ];

  for (const type of workspace.types) {
    lines.push(`## ${type.kind === "struct" ? "Struct" : "Enum"} ${type.qualifiedName}`, "");
    lines.push(`文件：\`${reportRelativePath(workspace.rootPath, type.file)}${type.location ? `:${type.location.line}` : ""}\``);
    if (type.note) lines.push("", `说明：${type.note}`);
    if (type.kind === "struct") {
      const layout = type.layout;
      lines.push("", "### 布局", "");
      lines.push(markdownTable([
        ["大小", "对齐", "数据字节", "Padding", "Pack", "状态"],
        [
          layout?.size === undefined ? "未完全解析" : `${layout.size} B`,
          layout?.alignment === undefined ? "—" : `${layout.alignment} B`,
          `${layout?.dataSize ?? 0} B`,
          `${layout?.paddingBytes ?? 0} B`,
          layout?.pack ? String(layout.pack) : "默认 ABI",
          layout?.partial ? "部分支持" : "已完成"
        ]
      ]));
      lines.push("", "### 字段", "");
      lines.push(markdownTable([
        ["字段", "类型", "Offset", "大小", "注释"],
        ...type.fields.map((field) => {
          const fieldLayout = layout?.fields.find((item) => item.fieldId === field.id);
          return [
            field.name,
            `\`${field.type}\``,
            fieldLayout?.offset === undefined ? "—" : `${fieldLayout.offset} B`,
            fieldLayout?.size === undefined ? "—" : `${fieldLayout.size} B`,
            field.note ?? ""
          ];
        })
      ]));
    } else {
      lines.push("", "### 枚举项", "");
      lines.push(markdownTable([
        ["枚举项", "值", "注释"],
        ...type.values.map((value) => [value.name, value.value === undefined ? "自动" : String(value.value), value.note ?? ""])
      ]));
    }
    lines.push("");
  }

  lines.push("## Lint 摘要", "");
  if (lint.issues.length === 0) {
    lines.push("未发现 Lint 问题。", "");
  } else {
    lines.push(markdownTable([
      ["等级", "规则", "位置", "说明"],
      ...lint.issues.map((item) => [
        item.severity,
        item.ruleId,
        item.file ? `${reportRelativePath(workspace.rootPath, item.file)}${item.line ? `:${item.line}` : ""}` : "—",
        item.message
      ])
    ]), "");
  }

  const content = `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
  const target = join(workspace.rootPath, ".protocol", "reports", "protocol-documentation.md");
  await atomicWriteFile(target, content);
  return { generatedAt, path: target, relativePath: reportRelativePath(workspace.rootPath, target), content };
}

interface NetworkReportAnalysis {
  nodes: WorkspaceNetworkNodeView[];
  links: WorkspaceNetworkLinkView[];
  bindings: WorkspaceProtocolBindingView[];
  totalBandwidthBps: number;
  busiestNode?: WorkspaceNetworkNodeView;
  busiestLink?: WorkspaceNetworkLinkView;
  warnings: string[];
}

function networkReportFlowViewOptions(workspace: WorkspaceView): WorkspaceFlowView[] {
  return [
    { id: "derived:all", name: "全量网络", description: "展示当前网络地图的所有节点、链路和协议载荷。", filter: "", source: "derived" },
    { id: "derived:critical", name: "关键与高风险", description: "自动聚合关键链路、高关键等级绑定和超过带宽上限的链路。", filter: "critical", source: "derived" },
    ...workspace.network.views
  ];
}

function networkReportFilterTerms(filter?: string): string[] {
  return [...new Set((filter ?? "")
    .split(/[,，;\s]+/u)
    .map((term) => term.trim().toLowerCase())
    .filter(Boolean))];
}

function networkReportEntityText(workspace: WorkspaceView, context: {
  node?: WorkspaceNetworkNodeView;
  link?: WorkspaceNetworkLinkView;
  binding?: WorkspaceProtocolBindingView;
}): string {
  const type = context.binding ? workspace.types.find((item) => item.id === context.binding?.typeId) : undefined;
  const link = context.link ?? (context.binding ? workspace.network.links.find((item) => item.id === context.binding?.linkId) : undefined);
  const fromNode = link ? workspace.network.nodes.find((node) => node.id === link.fromNodeId) : undefined;
  const toNode = link ? workspace.network.nodes.find((node) => node.id === link.toNodeId) : undefined;
  return [
    context.node?.name,
    context.node?.kind,
    context.node?.role,
    context.node?.subsystem,
    context.node?.host,
    context.node?.process,
    context.node?.hardwareProfile,
    context.node?.softwareProfile,
    context.node?.notes,
    link?.name,
    link?.transport,
    link?.endpoint,
    link?.notes,
    fromNode?.name,
    fromNode?.kind,
    fromNode?.subsystem,
    toNode?.name,
    toNode?.kind,
    toNode?.subsystem,
    context.binding?.name,
    context.binding?.dataName,
    context.binding?.protocolName,
    context.binding?.criticality,
    context.binding?.notes,
    type?.name,
    type?.qualifiedName,
    type?.note
  ].filter(Boolean).join(" ").toLowerCase();
}

function networkReportEntityMatches(terms: string[], workspace: WorkspaceView, context: {
  node?: WorkspaceNetworkNodeView;
  link?: WorkspaceNetworkLinkView;
  binding?: WorkspaceProtocolBindingView;
}): boolean {
  if (terms.length === 0) return true;
  const link = context.link ?? (context.binding ? workspace.network.links.find((item) => item.id === context.binding?.linkId) : undefined);
  const overLimit = link ? isNetworkReportLinkOverLimit(link) : false;
  const critical = Boolean(link?.critical)
    || context.binding?.criticality === "high"
    || context.binding?.criticality === "critical"
    || overLimit;
  const highRate = (context.binding?.frequencyHz ?? 0) >= 30 || (context.binding?.estimatedBandwidthBps ?? link?.estimatedBandwidthBps ?? 0) >= 1024 * 64;
  const text = networkReportEntityText(workspace, context);
  return terms.some((term) => {
    if (["critical", "关键", "risk", "风险"].includes(term)) return critical;
    if (["high", "高频", "大流量", "hot"].includes(term)) return highRate || critical;
    if (["over", "over-limit", "超限", "瓶颈"].includes(term)) return overLimit;
    return text.includes(term);
  });
}

function isNetworkReportLinkOverLimit(link: WorkspaceNetworkLinkView): boolean {
  if (!link.bandwidthLimitMbps || link.bandwidthLimitMbps <= 0) return false;
  return link.estimatedBandwidthBps > link.bandwidthLimitMbps * 125_000;
}

function networkNodeBottleneckHints(node: WorkspaceNetworkNodeView): string[] {
  const hints: string[] = [];
  const total = node.incomingBandwidthBps + node.outgoingBandwidthBps;
  if (total >= 1024 * 1024 && !node.hardwareProfile?.trim()) {
    hints.push(`节点 ${node.name} 吞吐已到 ${formatReportBandwidth(total)}，建议补充 CPU/GPU/网卡/内存画像。`);
  }
  if (total >= 1024 * 1024 && !node.softwareProfile?.trim()) {
    hints.push(`节点 ${node.name} 吞吐较高，建议补充线程、队列、运行时和序列化策略。`);
  }
  if (node.outgoingLinkCount + node.incomingLinkCount >= 4) {
    hints.push(`节点 ${node.name} 连接数较多（出 ${node.outgoingLinkCount} / 入 ${node.incomingLinkCount}），适合作为架构评审重点。`);
  }
  if (node.kind === "gateway" && total >= 512 * 1024) {
    hints.push(`网关节点 ${node.name} 存在汇聚压力，建议检查转发队列、背压和丢包策略。`);
  }
  if (node.kind === "storage" && node.incomingBandwidthBps >= 512 * 1024) {
    hints.push(`存储节点 ${node.name} 写入压力较高，建议补充落盘频率、批量策略和 IO 上限。`);
  }
  return hints;
}

function protocolBindingBottleneckHints(binding: WorkspaceProtocolBindingView, link?: WorkspaceNetworkLinkView): string[] {
  const hints: string[] = [];
  if (binding.payloadSize === undefined) {
    hints.push(`协议 ${binding.name} 缺少载荷大小，带宽估算可靠性不足。`);
  }
  if (binding.peakMultiplier > 2) {
    hints.push(`协议 ${binding.name} 峰值系数为 x${binding.peakMultiplier}，建议确认突发来源和缓冲策略。`);
  }
  if (binding.estimatedBandwidthBps >= 1024 * 1024) {
    hints.push(`协议 ${binding.name} 单项吞吐 ${formatReportBandwidth(binding.estimatedBandwidthBps)}，建议优先审查字段布局和传输频率。`);
  }
  if (link && isNetworkReportLinkOverLimit(link)) {
    hints.push(`链路 ${link.name} 已超过配置带宽上限，${binding.name} 可能参与瓶颈。`);
  }
  return hints;
}

function deriveNetworkReportAnalysis(workspace: WorkspaceView, view: WorkspaceFlowView): NetworkReportAnalysis {
  const terms = networkReportFilterTerms(view.filter);
  const linkById = new Map(workspace.network.links.map((link) => [link.id, link]));
  const nodeById = new Map(workspace.network.nodes.map((node) => [node.id, node]));

  const matchedBindings = workspace.network.bindings.filter((binding) => {
    const link = linkById.get(binding.linkId);
    return networkReportEntityMatches(terms, workspace, { binding, link });
  });
  const matchedLinkIds = new Set(matchedBindings.map((binding) => binding.linkId));
  const matchedLinks = workspace.network.links.filter((link) => {
    if (matchedLinkIds.has(link.id)) return true;
    if (networkReportEntityMatches(terms, workspace, { link })) return true;
    const from = nodeById.get(link.fromNodeId);
    const to = nodeById.get(link.toNodeId);
    return networkReportEntityMatches(terms, workspace, { node: from }) || networkReportEntityMatches(terms, workspace, { node: to });
  });
  for (const link of matchedLinks) matchedLinkIds.add(link.id);
  const nodeIds = new Set<string>();
  for (const link of matchedLinks) {
    nodeIds.add(link.fromNodeId);
    nodeIds.add(link.toNodeId);
  }
  for (const node of workspace.network.nodes) {
    if (networkReportEntityMatches(terms, workspace, { node })) nodeIds.add(node.id);
  }
  const matchedNodes = workspace.network.nodes.filter((node) => nodeIds.has(node.id));
  const matchedBindingIds = new Set(matchedBindings.map((binding) => binding.id));
  for (const binding of workspace.network.bindings) {
    if (matchedLinkIds.has(binding.linkId)) matchedBindingIds.add(binding.id);
  }
  const bindings = workspace.network.bindings.filter((binding) => matchedBindingIds.has(binding.id));
  const links = matchedLinks.length > 0 || terms.length > 0 ? matchedLinks : workspace.network.links;
  const nodes = matchedNodes.length > 0 || terms.length > 0 ? matchedNodes : workspace.network.nodes;
  const totalBandwidthBps = bindings.reduce((sum, binding) => sum + binding.estimatedBandwidthBps, 0);
  const busiestNode = [...nodes].sort((a, b) => (b.incomingBandwidthBps + b.outgoingBandwidthBps) - (a.incomingBandwidthBps + a.outgoingBandwidthBps))[0];
  const busiestLink = [...links].sort((a, b) => b.estimatedBandwidthBps - a.estimatedBandwidthBps)[0];
  const warnings = new Set<string>();
  for (const link of links) {
    if (link.critical) warnings.add(`关键链路：${link.name}`);
    if (isNetworkReportLinkOverLimit(link)) warnings.add(`链路超限：${link.name} ${formatReportBandwidth(link.estimatedBandwidthBps)} / ${link.bandwidthLimitMbps} Mbps`);
  }
  for (const binding of bindings) {
    if (binding.criticality === "critical") warnings.add(`关键协议：${binding.name}`);
    if (binding.criticality === "high") warnings.add(`高优先级协议：${binding.name}`);
    const link = linkById.get(binding.linkId);
    for (const hint of protocolBindingBottleneckHints(binding, link)) warnings.add(hint);
  }
  for (const node of nodes) {
    for (const hint of networkNodeBottleneckHints(node)) warnings.add(hint);
  }
  return { nodes, links, bindings, totalBandwidthBps, busiestNode, busiestLink, warnings: [...warnings] };
}

function formatReportBandwidth(value: number): string {
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB/s`;
  if (value >= 1024) return `${(value / 1024).toFixed(2)} KB/s`;
  return `${Math.round(value)} B/s`;
}

function safeReportId(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "network-flow";
}

async function git(root: string, args: string[], options?: { allowFailure?: false; trim?: boolean }): Promise<string>;
async function git(root: string, args: string[], options: { allowFailure: true; trim?: boolean }): Promise<string | null>;
async function git(root: string, args: string[], options?: { allowFailure?: boolean; trim?: boolean }): Promise<string | null> {
  try {
    const gitPath = await findGit();
    const { stdout } = await execFileAsync(gitPath, ["-C", root, "-c", "core.quotepath=false", ...args], {
      encoding: "utf8",
      windowsHide: true,
      env: gitRuntimeEnv(gitPath),
      maxBuffer: GIT_OUTPUT_MAX_BYTES
    });
    return options?.trim === false ? stdout.replace(/\r?\n$/, "") : stdout.trim();
  } catch (error) {
    if (options?.allowFailure) return null;
    const stderr = typeof (error as { stderr?: unknown }).stderr === "string" ? (error as { stderr: string }).stderr.trim() : "";
    const message = stderr || (error instanceof Error ? error.message : String(error));
    throw new Error(message);
  }
}

function normalizeGitPath(value: string): string {
  return value.replaceAll("\\", "/");
}

function assertGitPathInsideRepository(repositoryRoot: string, path: string): string {
  const normalized = validateGitRelativePath(path);
  const target = resolve(repositoryRoot, normalized);
  const relativePath = relative(repositoryRoot, target);
  if (relativePath === "" || relativePath.startsWith("..") || isAbsolute(relativePath)) {
    throw new Error("Git 文件路径必须位于当前仓库内。");
  }
  return target;
}

function parseGitStatusLine(line: string): { indexStatus: string; workingTreeStatus: string; path: string } | null {
  if (!line.trim()) return null;
  const indexStatus = line[0] ?? " ";
  const workingTreeStatus = line[1] ?? " ";
  const rawPath = line.slice(2).trim();
  const renamed = rawPath.includes(" -> ") ? rawPath.split(" -> ").at(-1) ?? rawPath : rawPath;
  return { indexStatus, workingTreeStatus, path: normalizeGitPath(renamed.replace(/^"|"$/g, "")) };
}

async function gitWorkspacePathspec(root: string, repositoryRoot: string): Promise<string> {
  const relativePath = normalizeGitPath(relative(repositoryRoot, root));
  return relativePath && !relativePath.startsWith("..") ? relativePath : ".";
}

async function resolveGitRepositoryContext(workspaceRoot: string): Promise<GitRepositoryContext | null> {
  const root = resolve(workspaceRoot);
  const cacheKey = root.toLowerCase();
  const cached = gitRepositoryContextCache.get(cacheKey);
  if (cached) return cached;

  const pending = (async (): Promise<GitRepositoryContext | null> => {
    const [repositoryRoot, workspacePrefix] = await Promise.all([
      git(root, ["rev-parse", "--show-toplevel"], { allowFailure: true }),
      git(root, ["rev-parse", "--show-prefix"], { allowFailure: true })
    ]);
    if (!repositoryRoot) return null;
    const resolvedRepositoryRoot = resolve(repositoryRoot);
    const gitRelativePath = workspacePrefix === null
      ? await gitWorkspacePathspec(root, resolvedRepositoryRoot)
      : normalizeGitPath(workspacePrefix).replace(/\/+$/, "") || ".";
    return {
      repositoryRoot: resolvedRepositoryRoot,
      workspaceRelativePath: gitRelativePath
    };
  })();
  gitRepositoryContextCache.set(cacheKey, pending);
  try {
    const context = await pending;
    if (!context) gitRepositoryContextCache.delete(cacheKey);
    return context;
  } catch (error) {
    gitRepositoryContextCache.delete(cacheKey);
    throw error;
  }
}

function validateGitRelativePath(path: string): string {
  const normalized = normalizeGitPath(path.trim());
  if (!normalized || normalized.startsWith("../") || normalized.includes("/../") || normalized === ".." || isAbsolute(normalized)) {
    throw new Error("Git 文件路径必须是当前仓库内的相对路径。");
  }
  return normalized;
}

function validateGitCommitHash(value: string): string {
  const hash = value.trim();
  if (!/^[0-9a-fA-F]{7,40}$/.test(hash)) {
    throw new Error("Git 提交版本必须是有效的 commit hash。");
  }
  return hash;
}

function isStagedGitEntry(entry: GitWorkspaceStatus["entries"][number]): boolean {
  return entry.indexStatus.trim() !== "" && entry.indexStatus !== "?";
}

function isGitPathInsidePathspec(path: string, pathspec: string): boolean {
  if (pathspec === ".") return true;
  const normalizedPath = normalizeGitPath(path);
  const normalizedPathspec = normalizeGitPath(pathspec).replace(/\/+$/, "");
  return normalizedPath === normalizedPathspec || normalizedPath.startsWith(`${normalizedPathspec}/`);
}

async function assertGitRepository(workspaceRoot: string): Promise<GitWorkspaceStatus> {
  const status = await getGitStatus(workspaceRoot);
  if (!status.isRepository || !status.repositoryRoot) {
    throw new Error(status.message ?? "当前工作区不在 Git 仓库中。");
  }
  return status;
}

async function gitOperationResult(workspaceRoot: string, message: string, includeRefs = false): Promise<GitOperationResult> {
  return {
    status: await getGitStatus(workspaceRoot),
    branches: includeRefs ? await listGitBranches(workspaceRoot) : undefined,
    tags: includeRefs ? await listGitTags(workspaceRoot) : undefined,
    message
  };
}

export async function getGitStatus(workspaceRoot: string): Promise<GitWorkspaceStatus> {
  const context = await resolveGitRepositoryContext(workspaceRoot);
  if (!context) {
    return {
      isRepository: false,
      isDirty: false,
      hasConflicts: false,
      entries: [],
      message: "当前工作区不在 Git 仓库中。"
    };
  }
  const [currentBranchValue, headCommitValue, latestTagValue, statusOutputValue] = await Promise.all([
    git(context.repositoryRoot, ["branch", "--show-current"], { allowFailure: true }),
    git(context.repositoryRoot, ["rev-parse", "HEAD"], { allowFailure: true }),
    git(context.repositoryRoot, ["describe", "--tags", "--abbrev=0"], { allowFailure: true }),
    git(context.repositoryRoot, ["status", "--porcelain", "--untracked-files=all", "--", context.workspaceRelativePath], { allowFailure: true, trim: false })
  ]);
  const currentBranch = currentBranchValue || undefined;
  const headCommit = headCommitValue || undefined;
  const latestTag = latestTagValue || undefined;
  const statusOutput = statusOutputValue ?? "";
  const entries = statusOutput.split(/\r?\n/).map(parseGitStatusLine).filter((entry): entry is GitWorkspaceStatus["entries"][number] => Boolean(entry));
  const hasConflicts = entries.some((entry) => entry.indexStatus === "U" || entry.workingTreeStatus === "U" || ["AA", "DD"].includes(`${entry.indexStatus}${entry.workingTreeStatus}`));
  return {
    isRepository: true,
    repositoryRoot: context.repositoryRoot,
    workspaceRelativePath: context.workspaceRelativePath,
    currentBranch,
    headCommit,
    headShortCommit: headCommit?.slice(0, 7),
    latestTag,
    isDirty: entries.length > 0,
    hasConflicts,
    entries
  };
}

export async function listGitBranches(workspaceRoot: string): Promise<GitBranchInfo[]> {
  const context = await resolveGitRepositoryContext(workspaceRoot);
  if (!context) return [];
  const output = await git(context.repositoryRoot, ["branch", "--format=%(if)%(HEAD)%(then)*%(else) %(end)%(refname:short)|%(objectname)"], { allowFailure: true }) ?? "";
  return output.split(/\r?\n/).filter(Boolean).map((line) => {
    const current = line.startsWith("*");
    const [name, commit] = line.slice(1).split("|");
    return { name, current, commit };
  });
}

export async function listGitTags(workspaceRoot: string): Promise<GitTagInfo[]> {
  const context = await resolveGitRepositoryContext(workspaceRoot);
  if (!context) return [];
  const output = await git(context.repositoryRoot, ["tag", "--sort=-creatordate", "--format=%(refname:short)|%(objectname)|%(subject)|%(creatordate:iso-strict)"], { allowFailure: true }) ?? "";
  return output.split(/\r?\n/).filter(Boolean).map((line) => {
    const [name, commit, subject, createdAt] = line.split("|");
    return { name, commit, subject, createdAt };
  });
}

async function readGitRevisionFile(repositoryRoot: string, revision: string | ":", path: string): Promise<string> {
  const normalized = validateGitRelativePath(path);
  const spec = revision === ":" ? `:${normalized}` : `${revision}:${normalized}`;
  return await git(repositoryRoot, ["show", spec], { allowFailure: true, trim: false }) ?? "";
}

async function readGitWorkingTreeFile(repositoryRoot: string, path: string): Promise<string> {
  const target = assertGitPathInsideRepository(repositoryRoot, path);
  return await fs.readFile(target, "utf8").catch(() => "");
}

async function getGitStatusEntryForPath(workspaceRoot: string, path: string): Promise<GitWorkspaceStatus["entries"][number]> {
  const status = await assertGitRepository(workspaceRoot);
  const normalized = validateGitRelativePath(path);
  const entry = status.entries.find((item) => item.path === normalized);
  if (entry) return entry;
  const fullStatusOutput = await git(status.repositoryRoot!, ["status", "--porcelain", "--untracked-files=all", "--", normalized], { allowFailure: true, trim: false }) ?? "";
  const parsed = fullStatusOutput.split(/\r?\n/).map(parseGitStatusLine).find((item): item is GitWorkspaceStatus["entries"][number] => Boolean(item));
  return parsed ?? { path: normalized, indexStatus: " ", workingTreeStatus: " " };
}

function parseGitCommitFileChange(line: string): GitCommitFileChange | null {
  if (!line.trim()) return null;
  const parts = line.split("\t");
  const rawStatus = parts[0] ?? "";
  const status = rawStatus[0] ?? "M";
  if ((status === "R" || status === "C") && parts.length >= 3) {
    return {
      status,
      oldPath: normalizeGitPath((parts[1] ?? "").replace(/^"|"$/g, "")),
      path: normalizeGitPath((parts[2] ?? "").replace(/^"|"$/g, ""))
    };
  }
  const path = normalizeGitPath((parts[1] ?? "").replace(/^"|"$/g, ""));
  return path ? { status, path } : null;
}

async function listGitCommitFileChanges(repositoryRoot: string, commit: string, pathspec: string): Promise<GitCommitFileChange[]> {
  const hash = validateGitCommitHash(commit);
  const output = await git(repositoryRoot, [
    "diff-tree",
    "--no-commit-id",
    "--name-status",
    "-r",
    "-M",
    "--root",
    hash,
    "--",
    pathspec
  ], { allowFailure: true, trim: false }) ?? "";
  return output.split(/\r?\n/).map(parseGitCommitFileChange).filter((change): change is GitCommitFileChange => Boolean(change));
}

async function getGitCommitFileDiff(workspaceRoot: string, path: string, commit: string): Promise<GitFileDiff> {
  const status = await assertGitRepository(workspaceRoot);
  const repositoryRoot = status.repositoryRoot!;
  const hash = validateGitCommitHash(commit);
  const normalizedPath = validateGitRelativePath(path);
  const pathspec = status.workspaceRelativePath ?? ".";
  const changes = await listGitCommitFileChanges(repositoryRoot, hash, pathspec);
  const change = changes.find((item) => item.path === normalizedPath || item.oldPath === normalizedPath);
  const changeStatus = change?.status ?? "M";
  const currentPath = change?.path ?? normalizedPath;
  const oldPath = change?.oldPath ?? currentPath;
  const parentsLine = await git(repositoryRoot, ["rev-list", "--parents", "-n", "1", hash], { allowFailure: true }) ?? hash;
  const parent = parentsLine.split(/\s+/)[1];
  const oldContent = !parent || changeStatus === "A"
    ? ""
    : await readGitRevisionFile(repositoryRoot, parent, oldPath);
  const newContent = changeStatus === "D"
    ? ""
    : await readGitRevisionFile(repositoryRoot, hash, currentPath);
  return {
    path: currentPath,
    side: "commit",
    commit: hash,
    status: { path: currentPath, indexStatus: changeStatus, workingTreeStatus: " " },
    oldLabel: parent ? `${parent.slice(0, 7)}:${oldPath}` : "empty",
    newLabel: `${hash.slice(0, 7)}:${currentPath}`,
    oldContent,
    newContent,
    binary: false
  };
}

export async function getGitFileDiff(input: GitDiffInput): Promise<GitFileDiff> {
  if (input.side === "commit") {
    if (!input.commit) throw new Error("打开历史提交 Diff 需要 commit hash。");
    return getGitCommitFileDiff(input.workspaceRoot, input.path, input.commit);
  }
  const status = await assertGitRepository(input.workspaceRoot);
  const path = validateGitRelativePath(input.path);
  const entry = await getGitStatusEntryForPath(input.workspaceRoot, path);
  const isIndexSide = input.side === "index";
  const baseContent = isIndexSide
    ? await readGitRevisionFile(status.repositoryRoot!, "HEAD", path)
    : isStagedGitEntry(entry)
      ? await readGitRevisionFile(status.repositoryRoot!, ":", path)
      : await readGitRevisionFile(status.repositoryRoot!, "HEAD", path);
  const nextContent = isIndexSide
    ? entry.indexStatus === "D" ? "" : await readGitRevisionFile(status.repositoryRoot!, ":", path)
    : entry.workingTreeStatus === "D" ? "" : await readGitWorkingTreeFile(status.repositoryRoot!, path);
  return {
    path,
    side: input.side,
    commit: undefined,
    status: entry,
    oldLabel: isIndexSide ? "HEAD" : isStagedGitEntry(entry) ? "Index" : "HEAD",
    newLabel: isIndexSide ? "Index" : "Working Tree",
    oldContent: baseContent,
    newContent: nextContent,
    binary: false
  };
}

export async function listGitCommitGraph(workspaceRoot: string, limit = 40): Promise<GitCommitGraphEntry[]> {
  const context = await resolveGitRepositoryContext(workspaceRoot);
  if (!context) return [];
  const safeLimit = String(Math.max(1, Math.min(100, Math.floor(limit))));
  const [headCommit, outputValue] = await Promise.all([
    git(context.repositoryRoot, ["rev-parse", "HEAD"], { allowFailure: true }),
    git(context.repositoryRoot, [
      "log",
      `-${safeLimit}`,
      "--date=relative",
      "--name-status",
      "-M",
      "--pretty=format:%x1e%H%x1f%h%x1f%s%x1f%an%x1f%cr%x1f%D",
      "--",
      context.workspaceRelativePath
    ], { allowFailure: true, trim: false })
  ]);
  const output = outputValue ?? "";
  return output.split("\x1e").map((record): GitCommitGraphEntry | null => {
    const lines = record.replace(/^\s+/, "").split(/\r?\n/);
    const metadata = lines.shift();
    if (!metadata) return null;
    const [hash = "", shortHash = "", subject = "", author = "", relativeDate = "", refsRaw = ""] = metadata.split("\x1f");
    if (!hash) return null;
    const refs = refsRaw.split(",").map((ref) => ref.trim()).filter(Boolean);
    const changes = lines.map(parseGitCommitFileChange).filter((change): change is GitCommitFileChange => Boolean(change));
    return {
      hash,
      shortHash,
      subject,
      author,
      relativeDate,
      refs,
      current: headCommit === hash,
      changeCount: changes.length,
      changes
    };
  }).filter((commit): commit is GitCommitGraphEntry => Boolean(commit));
}

export async function stageGitPath(input: GitPathInput): Promise<GitOperationResult> {
  const status = await assertGitRepository(input.workspaceRoot);
  const path = validateGitRelativePath(input.path);
  await git(status.repositoryRoot!, ["add", "--", path]);
  return gitOperationResult(input.workspaceRoot, `已暂存：${path}`);
}

export async function unstageGitPath(input: GitPathInput): Promise<GitOperationResult> {
  const status = await assertGitRepository(input.workspaceRoot);
  const path = validateGitRelativePath(input.path);
  await git(status.repositoryRoot!, ["reset", "--", path]);
  return gitOperationResult(input.workspaceRoot, `已取消暂存：${path}`);
}

export async function stageGitWorkspace(input: GitWorkspaceInput): Promise<GitOperationResult> {
  const status = await assertGitRepository(input.workspaceRoot);
  await git(status.repositoryRoot!, ["add", "--", status.workspaceRelativePath ?? "."]);
  return gitOperationResult(input.workspaceRoot, "已暂存当前工作区所有改动");
}

export async function unstageGitWorkspace(input: GitWorkspaceInput): Promise<GitOperationResult> {
  const status = await assertGitRepository(input.workspaceRoot);
  await git(status.repositoryRoot!, ["reset", "--", status.workspaceRelativePath ?? "."]);
  return gitOperationResult(input.workspaceRoot, "已取消当前工作区所有暂存");
}

export async function commitGitWorkspace(input: GitCommitInput): Promise<GitOperationResult> {
  const message = input.message.trim();
  if (!message) throw new Error("提交信息不能为空。");
  const status = await assertGitRepository(input.workspaceRoot);
  if (status.hasConflicts) throw new Error("当前工作区存在 Git 冲突，请先解决冲突再提交。");
  const stagedEntries = status.entries.filter(isStagedGitEntry);
  if (stagedEntries.length === 0) throw new Error("没有暂存的改动。请先暂存文件再提交。");

  const fullStatusOutput = await git(status.repositoryRoot!, ["status", "--porcelain", "--untracked-files=all"], { allowFailure: true, trim: false }) ?? "";
  const fullEntries = fullStatusOutput.split(/\r?\n/).map(parseGitStatusLine).filter((entry): entry is GitWorkspaceStatus["entries"][number] => Boolean(entry));
  const workspacePathspec = status.workspaceRelativePath ?? ".";
  const stagedOutsideWorkspace = fullEntries.filter((entry) => isStagedGitEntry(entry) && !isGitPathInsidePathspec(entry.path, workspacePathspec));
  if (stagedOutsideWorkspace.length > 0) {
    throw new Error(`仓库中存在当前工作区之外的暂存改动：${stagedOutsideWorkspace.slice(0, 3).map((entry) => entry.path).join(", ")}。请先处理这些暂存项，避免误提交。`);
  }

  await git(status.repositoryRoot!, ["commit", "-m", message]);
  return gitOperationResult(input.workspaceRoot, `已提交：${message}`, true);
}

export async function checkoutGitBranch(input: GitCheckoutBranchInput): Promise<GitOperationResult> {
  const branchName = input.branchName.trim();
  if (!branchName) throw new Error("分支名称不能为空。");
  const status = await assertGitRepository(input.workspaceRoot);
  await git(status.repositoryRoot!, ["switch", branchName]);
  return gitOperationResult(input.workspaceRoot, `已切换分支：${branchName}`, true);
}

export async function createGitBranch(input: GitCreateBranchInput): Promise<GitOperationResult> {
  const branchName = input.branchName.trim();
  if (!branchName) throw new Error("分支名称不能为空。");
  const status = await assertGitRepository(input.workspaceRoot);
  await git(status.repositoryRoot!, input.checkout === false ? ["branch", branchName] : ["switch", "-c", branchName]);
  return gitOperationResult(input.workspaceRoot, input.checkout === false ? `已创建分支：${branchName}` : `已创建并切换分支：${branchName}`, true);
}

export async function generateNetworkReport(input: GenerateNetworkReportInput): Promise<GeneratedDocumentReport> {
  const workspace = await scanWorkspace(input.workspaceRoot);
  const flowViews = networkReportFlowViewOptions(workspace);
  const selectedView = (input.flowViewId ? flowViews.find((view) => view.id === input.flowViewId) : undefined) ?? flowViews[0];
  const analysis = deriveNetworkReportAnalysis(workspace, selectedView);
  const generatedAt = new Date().toISOString();
  const lines: string[] = [
    `# ${workspace.name} 网络数据流报告`,
    "",
    `生成时间：${generatedAt}`,
    "",
    "## 视图摘要",
    "",
    markdownTable([
      ["指标", "值"],
      ["视图", selectedView.name],
      ["来源", selectedView.source],
      ["过滤条件", selectedView.filter || "全量"],
      ["节点", String(analysis.nodes.length)],
      ["链路", String(analysis.links.length)],
      ["协议载荷", String(analysis.bindings.length)],
      ["估算总量", formatReportBandwidth(analysis.totalBandwidthBps)]
    ]),
    "",
    selectedView.description ? `说明：${selectedView.description}` : "说明：从网络事实层派生的业务观察视角。",
    "",
    "## 关键观察",
    ""
  ];

  if (analysis.busiestLink) lines.push(`- 最高链路：${analysis.busiestLink.name}，${formatReportBandwidth(analysis.busiestLink.estimatedBandwidthBps)}。`);
  if (analysis.busiestNode) lines.push(`- 最高节点：${analysis.busiestNode.name}，入 ${formatReportBandwidth(analysis.busiestNode.incomingBandwidthBps)} / 出 ${formatReportBandwidth(analysis.busiestNode.outgoingBandwidthBps)}。`);
  if (!analysis.busiestLink && !analysis.busiestNode) lines.push("- 当前视图没有匹配到网络事实。");
  lines.push("", "## 风险与瓶颈提示", "");
  if (analysis.warnings.length === 0) {
    lines.push("当前视图未发现关键风险。", "");
  } else {
    lines.push(...analysis.warnings.map((warning) => `- ${warning}`), "");
  }

  lines.push("## 协议载荷", "");
  lines.push(markdownTable([
    ["名称", "业务数据", "协议", "链路", "频率", "批量", "峰值系数", "估算带宽", "关键等级"],
    ...analysis.bindings.map((binding) => [
      binding.name,
      binding.dataName || "—",
      binding.protocolName ?? binding.typeId,
      binding.linkName ?? binding.linkId,
      `${binding.frequencyHz} Hz`,
      String(binding.batchSize),
      `x${binding.peakMultiplier}`,
      formatReportBandwidth(binding.estimatedBandwidthBps),
      binding.criticality
    ])
  ]), "");

  lines.push("## 通信链路", "");
  lines.push(markdownTable([
    ["名称", "方向", "传输", "Endpoint", "协议数", "估算带宽", "上限", "关键"],
    ...analysis.links.map((link) => [
      link.name,
      `${link.fromNodeName ?? link.fromNodeId} → ${link.toNodeName ?? link.toNodeId}`,
      link.transport,
      link.endpoint || "—",
      String(link.bindingCount),
      formatReportBandwidth(link.estimatedBandwidthBps),
      link.bandwidthLimitMbps === undefined ? "—" : `${link.bandwidthLimitMbps} Mbps`,
      link.critical ? "是" : "否"
    ])
  ]), "");

  lines.push("## 实体节点", "");
  lines.push(markdownTable([
    ["名称", "类型", "角色", "分系统", "主机/进程", "入", "出", "画像完整度"],
    ...analysis.nodes.map((node) => [
      node.name,
      node.kind,
      node.role || "—",
      node.subsystem || "—",
      [node.host, node.process].filter(Boolean).join(" / ") || "—",
      formatReportBandwidth(node.incomingBandwidthBps),
      formatReportBandwidth(node.outgoingBandwidthBps),
      [node.hardwareProfile ? "硬件" : "", node.softwareProfile ? "软件" : ""].filter(Boolean).join("+") || "待补充"
    ])
  ]), "");

  const content = `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
  const target = join(workspace.rootPath, ".protocol", "reports", `network-flow-${safeReportId(selectedView.id)}.md`);
  await atomicWriteFile(target, content);
  return { generatedAt, path: target, relativePath: reportRelativePath(workspace.rootPath, target), content };
}

interface ProtocolStateFile {
  schemaVersion: 2;
  id: string;
  label?: string;
  createdAt: string;
  workspace: {
    name: string;
    rootPath: string;
    fileCount: number;
    typeCount: number;
  };
  files: Array<{ path: string; contentHash: string }>;
  types: Array<{
    id: string;
    kind: WorkspaceTypeView["kind"];
    name: string;
    qualifiedName: string;
    file: string;
    size?: number;
    fields: Array<{ id: string; name: string; type: string; offset?: number; size?: number }>;
    values: Array<{ id: string; name: string; value?: number }>;
  }>;
}

interface BaselineFile extends ProtocolStateFile {
  schemaVersion: 2;
  tagName: string;
  branch?: string;
  commit?: string;
  shortCommit?: string;
  gitStatus: {
    repositoryRoot?: string;
    workspaceRelativePath?: string;
    clean: boolean;
  };
  network: {
    nodeCount: number;
    linkCount: number;
    bindingCount: number;
    flowViewCount: number;
    nodes: Array<{ id: string; name: string; kind: string }>;
    links: Array<{ id: string; name: string; fromNodeId: string; toNodeId: string; transport: string; estimatedBandwidthBps: number }>;
    bindings: Array<{ id: string; name: string; linkId: string; typeId: string; estimatedBandwidthBps: number; criticality: string }>;
    views: Array<{ id: string; name: string; filter?: string }>;
  };
}

function baselineId(tagName: string): string {
  return tagName.trim().replace(/[^A-Za-z0-9._/-]+/g, "-").replace(/^-+|-+$/g, "").replaceAll("/", "-").slice(0, 80) || "baseline";
}

function baselineSummary(root: string, baseline: BaselineFile, path: string): ProtocolBaselineSummary {
  return {
    id: baseline.id,
    tagName: baseline.tagName,
    branch: baseline.branch,
    commit: baseline.commit,
    shortCommit: baseline.shortCommit,
    createdAt: baseline.createdAt,
    path,
    relativePath: reportRelativePath(root, path),
    typeCount: baseline.workspace.typeCount,
    fileCount: baseline.workspace.fileCount,
    networkNodeCount: baseline.network.nodeCount,
    networkLinkCount: baseline.network.linkCount,
    protocolBindingCount: baseline.network.bindingCount
  };
}

function protocolStateFromWorkspace(workspace: WorkspaceView, id: string, label?: string): ProtocolStateFile {
  return {
    schemaVersion: 2,
    id,
    label,
    createdAt: new Date().toISOString(),
    workspace: {
      name: workspace.name,
      rootPath: workspace.rootPath,
      fileCount: workspace.files.length,
      typeCount: workspace.types.length
    },
    files: workspace.files.map((file) => ({ path: file.relativePath, contentHash: file.contentHash })),
    types: workspace.types.map((type) => ({
      id: type.id,
      kind: type.kind,
      name: type.name,
      qualifiedName: type.qualifiedName,
      file: reportRelativePath(workspace.rootPath, type.file),
      size: type.layout?.size,
      fields: type.fields.map((field) => {
        const layout = type.layout?.fields.find((item) => item.fieldId === field.id);
        return { id: field.id, name: field.name, type: field.type, offset: layout?.offset, size: layout?.size };
      }),
      values: type.values.map((value) => ({ id: value.id, name: value.name, value: value.value }))
    }))
  };
}

async function baselineFromWorkspace(workspace: WorkspaceView, tagName: string, status?: GitWorkspaceStatus): Promise<BaselineFile> {
  const gitStatus = status ?? await getGitStatus(workspace.rootPath);
  const state = protocolStateFromWorkspace(workspace, baselineId(tagName), tagName);
  return {
    ...state,
    schemaVersion: 2,
    tagName,
    branch: gitStatus.currentBranch,
    commit: gitStatus.headCommit,
    shortCommit: gitStatus.headShortCommit,
    gitStatus: {
      repositoryRoot: gitStatus.repositoryRoot,
      workspaceRelativePath: gitStatus.workspaceRelativePath,
      clean: !gitStatus.isDirty && !gitStatus.hasConflicts
    },
    network: {
      nodeCount: workspace.network.nodes.length,
      linkCount: workspace.network.links.length,
      bindingCount: workspace.network.bindings.length,
      flowViewCount: workspace.network.views.length,
      nodes: workspace.network.nodes.map((node) => ({ id: node.id, name: node.name, kind: node.kind })),
      links: workspace.network.links.map((link) => ({
        id: link.id,
        name: link.name,
        fromNodeId: link.fromNodeId,
        toNodeId: link.toNodeId,
        transport: link.transport,
        estimatedBandwidthBps: link.estimatedBandwidthBps
      })),
      bindings: workspace.network.bindings.map((binding) => ({
        id: binding.id,
        name: binding.name,
        linkId: binding.linkId,
        typeId: binding.typeId,
        estimatedBandwidthBps: binding.estimatedBandwidthBps,
        criticality: binding.criticality
      })),
      views: workspace.network.views.map((view) => ({ id: view.id, name: view.name, filter: view.filter }))
    }
  };
}

async function writeBaseline(root: string, baseline: BaselineFile): Promise<string> {
  const target = join(root, ".protocol", "baselines", `${baseline.id}.json`);
  await atomicWriteFile(target, `${JSON.stringify(baseline, null, 2)}\n`);
  return target;
}

async function readBaseline(path: string): Promise<BaselineFile> {
  return JSON.parse(await fs.readFile(path, "utf8")) as BaselineFile;
}

async function latestBaselinePath(root: string): Promise<string | undefined> {
  const directory = join(root, ".protocol", "baselines");
  try {
    const entries = await fs.readdir(directory);
    const baselines = entries.filter((entry) => entry.endsWith(".json")).sort();
    const latest = baselines.at(-1);
    return latest ? join(directory, latest) : undefined;
  } catch {
    return undefined;
  }
}

async function baselinePathForRef(root: string, ref?: string): Promise<string | undefined> {
  if (!ref) return latestBaselinePath(root);
  const direct = resolve(isAbsolute(ref) ? ref : join(root, ref));
  try {
    await fs.stat(direct);
    return direct;
  } catch {
    // Fall through to tag-name lookup.
  }
  const directory = join(root, ".protocol", "baselines");
  try {
    const entries = await fs.readdir(directory);
    for (const entry of entries.filter((item) => item.endsWith(".json")).sort().reverse()) {
      const path = join(directory, entry);
      const baseline = await readBaseline(path);
      if (baseline.tagName === ref || baseline.id === ref) return path;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function sanitizeGitTagName(value: string): string {
  const tag = value.trim();
  if (!tag) throw new Error("Tag 名称不能为空。");
  if (tag.startsWith("-") || tag.endsWith("/") || tag.includes("..") || /[\s~^:?*[\]\\]/.test(tag)) {
    throw new Error("Tag 名称包含 Git 不支持的字符。");
  }
  return tag;
}

export async function createProtocolBaselineTag(input: CreateBaselineTagInput): Promise<ProtocolBaselineSummary> {
  const root = resolve(input.workspaceRoot);
  const tagName = sanitizeGitTagName(input.tagName);
  const status = await getGitStatus(root);
  if (!status.isRepository || !status.repositoryRoot) throw new Error("当前工作区不在 Git 仓库中，无法创建基线 Tag。");
  if (status.hasConflicts) throw new Error("当前工作区存在 Git 冲突，请先解决冲突再创建基线。");
  if (status.isDirty) throw new Error("当前工作区存在未提交改动。创建基线 Tag 前请先提交或清理改动。");
  const existingTag = await git(status.repositoryRoot, ["tag", "--list", tagName], { allowFailure: true });
  if (existingTag?.split(/\r?\n/).includes(tagName)) throw new Error(`Tag 已存在：${tagName}`);
  const workspace = await scanWorkspace(root);
  const baseline = await baselineFromWorkspace(workspace, tagName, status);
  const path = await writeBaseline(root, baseline);
  const message = input.message?.trim() || `ProtoVault protocol baseline ${tagName}\n\nBaseline: ${reportRelativePath(root, path)}\nCommit: ${baseline.commit ?? "unknown"}`;
  await git(status.repositoryRoot, ["tag", "-a", tagName, "-m", message]);
  return baselineSummary(root, baseline, path);
}

function semanticChange(kind: SemanticChange["kind"], severity: SemanticChange["severity"], message: string, targetId?: string, before?: string | number, after?: string | number): SemanticChange {
  return { id: stableId("change", `${kind}:${targetId ?? message}:${before ?? ""}:${after ?? ""}`), kind, severity, message, targetId, before, after };
}

function diffProtocolStates(base: ProtocolStateFile, current: ProtocolStateFile): SemanticChange[] {
  const changes: SemanticChange[] = [];
  const baseTypes = new Map(base.types.map((type) => [type.id, type]));
  const currentTypes = new Map(current.types.map((type) => [type.id, type]));

  for (const [id, currentType] of currentTypes) {
    const baseType = baseTypes.get(id);
    if (!baseType) {
      changes.push(semanticChange("type-added", "compatible", `新增类型 ${currentType.qualifiedName}。`, id));
      continue;
    }
    if (baseType.qualifiedName !== currentType.qualifiedName) {
      changes.push(semanticChange("type-renamed", "review", `类型从 ${baseType.qualifiedName} 重命名为 ${currentType.qualifiedName}。`, id, baseType.qualifiedName, currentType.qualifiedName));
    }
    if (baseType.size !== currentType.size) {
      changes.push(semanticChange("type-size-changed", "review", `${currentType.qualifiedName} 大小从 ${baseType.size ?? "未知"} 变为 ${currentType.size ?? "未知"}。`, id, baseType.size, currentType.size));
    }

    const baseFields = new Map(baseType.fields.map((field) => [field.id, field]));
    const currentFields = new Map(currentType.fields.map((field) => [field.id, field]));
    for (const [fieldId, field] of currentFields) {
      const before = baseFields.get(fieldId);
      if (!before) {
        changes.push(semanticChange("field-added", "compatible", `${currentType.qualifiedName} 新增字段 ${field.name}。`, fieldId));
        continue;
      }
      if (before.name !== field.name) {
        changes.push(semanticChange("field-renamed", "review", `${currentType.qualifiedName} 字段从 ${before.name} 重命名为 ${field.name}。`, fieldId, before.name, field.name));
      }
      if (before.type !== field.type) {
        changes.push(semanticChange("field-type-changed", "breaking", `${currentType.qualifiedName}::${field.name} 类型从 ${before.type} 变为 ${field.type}。`, fieldId, before.type, field.type));
      }
      if (before.offset !== field.offset) {
        changes.push(semanticChange("field-offset-changed", "breaking", `${currentType.qualifiedName}::${field.name} offset 从 ${before.offset ?? "未知"} 变为 ${field.offset ?? "未知"}。`, fieldId, before.offset, field.offset));
      }
    }
    for (const [fieldId, field] of baseFields) {
      if (!currentFields.has(fieldId)) {
        changes.push(semanticChange("field-removed", "breaking", `${baseType.qualifiedName} 删除字段 ${field.name}。`, fieldId));
      }
    }

    const baseValues = new Map(baseType.values.map((value) => [value.id, value]));
    const currentValues = new Map(currentType.values.map((value) => [value.id, value]));
    for (const [valueId, value] of currentValues) {
      const before = baseValues.get(valueId);
      if (!before) {
        changes.push(semanticChange("enum-value-added", "compatible", `${currentType.qualifiedName} 新增枚举项 ${value.name}。`, valueId));
        continue;
      }
      if (before.name !== value.name) {
        changes.push(semanticChange("enum-value-renamed", "review", `${currentType.qualifiedName} 枚举项从 ${before.name} 重命名为 ${value.name}。`, valueId, before.name, value.name));
      }
      if (before.value !== value.value) {
        changes.push(semanticChange("enum-value-number-changed", "breaking", `${currentType.qualifiedName}::${value.name} 值从 ${before.value ?? "自动"} 变为 ${value.value ?? "自动"}。`, valueId, before.value, value.value));
      }
    }
    for (const [valueId, value] of baseValues) {
      if (!currentValues.has(valueId)) {
        changes.push(semanticChange("enum-value-removed", "breaking", `${baseType.qualifiedName} 删除枚举项 ${value.name}。`, valueId));
      }
    }
  }

  for (const [id, baseType] of baseTypes) {
    if (!currentTypes.has(id)) {
      changes.push(semanticChange("type-removed", "breaking", `删除类型 ${baseType.qualifiedName}。`, id));
    }
  }
  return changes;
}

function diffNetworkBaselines(base: BaselineFile, current: BaselineFile): SemanticChange[] {
  const changes: SemanticChange[] = [];
  const baseNodes = new Map(base.network.nodes.map((node) => [node.id, node]));
  const currentNodes = new Map(current.network.nodes.map((node) => [node.id, node]));
  for (const [id, node] of currentNodes) {
    if (!baseNodes.has(id)) changes.push(semanticChange("network-node-added", "compatible", `新增网络节点 ${node.name}。`, id));
  }
  for (const [id, node] of baseNodes) {
    if (!currentNodes.has(id)) changes.push(semanticChange("network-node-removed", "review", `删除网络节点 ${node.name}。`, id));
  }

  const baseLinks = new Map(base.network.links.map((link) => [link.id, link]));
  const currentLinks = new Map(current.network.links.map((link) => [link.id, link]));
  for (const [id, link] of currentLinks) {
    const before = baseLinks.get(id);
    if (!before) {
      changes.push(semanticChange("network-link-added", "compatible", `新增通信链路 ${link.name}。`, id));
      continue;
    }
    if (before.estimatedBandwidthBps !== link.estimatedBandwidthBps) {
      changes.push(semanticChange("network-link-bandwidth-changed", "review", `${link.name} 估算带宽从 ${formatReportBandwidth(before.estimatedBandwidthBps)} 变为 ${formatReportBandwidth(link.estimatedBandwidthBps)}。`, id, before.estimatedBandwidthBps, link.estimatedBandwidthBps));
    }
  }
  for (const [id, link] of baseLinks) {
    if (!currentLinks.has(id)) changes.push(semanticChange("network-link-removed", "review", `删除通信链路 ${link.name}。`, id));
  }

  const baseBindings = new Map(base.network.bindings.map((binding) => [binding.id, binding]));
  const currentBindings = new Map(current.network.bindings.map((binding) => [binding.id, binding]));
  for (const [id, binding] of currentBindings) {
    const before = baseBindings.get(id);
    if (!before) {
      changes.push(semanticChange("protocol-binding-added", "compatible", `新增协议绑定 ${binding.name}。`, id));
      continue;
    }
    if (before.estimatedBandwidthBps !== binding.estimatedBandwidthBps) {
      changes.push(semanticChange("protocol-binding-bandwidth-changed", "review", `${binding.name} 估算带宽从 ${formatReportBandwidth(before.estimatedBandwidthBps)} 变为 ${formatReportBandwidth(binding.estimatedBandwidthBps)}。`, id, before.estimatedBandwidthBps, binding.estimatedBandwidthBps));
    }
  }
  for (const [id, binding] of baseBindings) {
    if (!currentBindings.has(id)) changes.push(semanticChange("protocol-binding-removed", "review", `删除协议绑定 ${binding.name}。`, id));
  }

  const baseViews = new Map(base.network.views.map((view) => [view.id, view]));
  const currentViews = new Map(current.network.views.map((view) => [view.id, view]));
  for (const [id, view] of currentViews) {
    if (!baseViews.has(id)) changes.push(semanticChange("flow-view-added", "compatible", `新增数据流视角 ${view.name}。`, id));
  }
  for (const [id, view] of baseViews) {
    if (!currentViews.has(id)) changes.push(semanticChange("flow-view-removed", "review", `删除数据流视角 ${view.name}。`, id));
  }
  return changes;
}

export async function diffProtocolBaseline(input: GitSemanticDiffInput): Promise<SemanticDiffReport> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const current = await baselineFromWorkspace(workspace, "working-tree");
  const currentPath = await writeBaseline(root, current);
  const basePath = input.baseBaselinePath ? assertWorkspaceFile(root, input.baseBaselinePath) : await baselinePathForRef(root, input.baseRef);
  const base = basePath ? await readBaseline(basePath) : undefined;
  const changes = base ? [...diffProtocolStates(base, current), ...diffNetworkBaselines(base, current)] : [];
  const generatedAt = new Date().toISOString();
  return {
    generatedAt,
    baseBaseline: base && basePath ? baselineSummary(root, base, basePath) : undefined,
    currentBaseline: baselineSummary(root, current, currentPath),
    baseRef: input.baseRef ?? base?.tagName,
    targetRef: "working-tree",
    changeCount: changes.length,
    breakingCount: changes.filter((item) => item.severity === "breaking").length,
    compatibleCount: changes.filter((item) => item.severity === "compatible").length,
    reviewCount: changes.filter((item) => item.severity === "review").length,
    changes
  };
}

export async function createHeader(input: CreateHeaderInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const relativePath = sanitizeHeaderRelativePath(input.relativePath);
  const target = assertWorkspaceFile(root, join(root, relativePath));
  try {
    await fs.stat(target);
    throw new Error(`Header 已存在：${relativePath}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  await atomicWriteFile(target, renderNewHeader(relativePath));
  return scanWorkspace(root);
}

export async function convertWorkspaceHeadersToUtf8(
  input: ConvertWorkspaceHeadersToUtf8Input
): Promise<WorkspaceEncodingConversionResult> {
  const root = resolve(input.workspaceRoot);
  const stat = await fs.stat(root);
  if (!stat.isDirectory()) throw new Error("请选择工作区文件夹，而不是单个文件。");
  const discovery = await discoverWorkspace(root);
  const convertedPaths: string[] = [];
  const failed: WorkspaceEncodingConversionResult["failed"] = [];
  let skippedCount = 0;

  for (const header of discovery.headers) {
    const relativePath = normalizeRelativePath(relative(root, header));
    try {
      const source = await readHeaderSource(header);
      if (source.encoding === "utf8") {
        skippedCount += 1;
        continue;
      }
      if (source.encoding === "unknown") {
        failed.push({ relativePath, message: "编码无法可靠识别，未修改文件。" });
        continue;
      }
      const currentHash = contentHash(await fs.readFile(header));
      if (currentHash !== source.rawHash) {
        failed.push({ relativePath, message: "转换前文件已被外部修改，已跳过以避免覆盖。" });
        continue;
      }
      await atomicWriteFile(header, source.content);
      convertedPaths.push(relativePath);
    } catch (error) {
      failed.push({ relativePath, message: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    workspace: await scanWorkspace(root),
    convertedPaths,
    skippedCount,
    failed
  };
}

export async function createStruct(input: CreateStructInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const header = assertWorkspaceFile(root, input.headerPath);
  const structName = sanitizeCppIdentifier(input.structName, "结构体名称");
  const content = await readEditableHeaderContent(header);
  if (new RegExp(`\\bstruct\\s+${structName}\\b`).test(content)) throw new Error(`结构体已存在：${structName}`);
  const insertion = `\n${renderStructDeclaration(structName)}\n`;
  const namespaceMarker = content.match(/\n}\s*\/\/\s*namespace\s+[A-Za-z0-9_:]+\s*(?=\n|$)/);
  const nextContent = namespaceMarker?.index !== undefined
    ? `${content.slice(0, namespaceMarker.index)}${insertion}${content.slice(namespaceMarker.index)}`
    : `${content.trimEnd()}\n${insertion}\n`;
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function createEnum(input: CreateEnumInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const header = assertWorkspaceFile(root, input.headerPath);
  const enumName = sanitizeCppIdentifier(input.enumName, "枚举名称");
  const content = await readEditableHeaderContent(header);
  if (new RegExp(`\\benum\\s+(?:class\\s+)?${enumName}\\b`).test(content)) throw new Error(`枚举已存在：${enumName}`);
  const insertion = `\n${renderEnumDeclaration(enumName)}\n`;
  const namespaceMarker = content.match(/\n}\s*\/\/\s*namespace\s+[A-Za-z0-9_:]+\s*(?=\n|$)/);
  const nextContent = namespaceMarker?.index !== undefined
    ? `${content.slice(0, namespaceMarker.index)}${insertion}${content.slice(namespaceMarker.index)}`
    : `${content.trimEnd()}\n${insertion}\n`;
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function renameHeader(input: RenameHeaderInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const current = assertWorkspaceFile(root, input.headerPath);
  const newRelativePath = sanitizeHeaderRelativePath(input.newRelativePath);
  const target = assertWorkspaceFile(root, join(root, newRelativePath));
  if (current === target) return scanWorkspace(root);
  try {
    await fs.stat(target);
    throw new Error(`Header 已存在：${newRelativePath}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  await fs.mkdir(dirname(target), { recursive: true });
  await fs.rename(current, target);
  let workspaceIndex: WorkspaceIndex | undefined;
  try {
    workspaceIndex = await WorkspaceIndex.open(root);
    workspaceIndex.moveHeaderPath(
      normalizeRelativePath(relative(root, current)),
      normalizeRelativePath(relative(root, target))
    );
  } catch (error) {
    await fs.rename(target, current).catch(() => undefined);
    throw new Error(`Header 身份索引更新失败，重命名已回滚：${error instanceof Error ? error.message : String(error)}`);
  } finally {
    workspaceIndex?.close();
  }
  return scanWorkspace(root);
}

export async function deleteHeader(input: DeleteHeaderInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const header = assertWorkspaceFile(root, input.headerPath);
  await fs.unlink(header);
  return scanWorkspace(root);
}

export async function updateHeaderContent(input: UpdateHeaderContentInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const header = assertWorkspaceFile(root, input.headerPath);
  if (!HEADER_EXTENSIONS.has(extname(header).toLowerCase())) throw new Error("只能编辑 Header 文件内容。");
  const currentSource = await readHeaderSource(header);
  if (currentSource.encoding !== "utf8") {
    throw new Error("当前 Header 不是无 BOM UTF-8 编码。请先在工作区设置中执行“批量转为 UTF-8”，再保存源码。");
  }
  if (input.expectedHash) {
    if (currentSource.rawHash !== input.expectedHash) {
      throw new Error("Header 已被外部修改，已取消保存以避免静默覆盖。请重新扫描后合并改动。");
    }
  }
  await atomicWriteFile(header, input.content);
  return scanWorkspace(root);
}

export async function updateHeaderIncludes(input: UpdateHeaderIncludesInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const header = assertWorkspaceFile(root, input.headerPath);
  if (!HEADER_EXTENSIONS.has(extname(header).toLowerCase())) throw new Error("只能编辑 Header 依赖。");
  const discovery = await discoverWorkspace(root);
  const headerByRelativePath = new Map(discovery.headers.map((item) => [includeReferenceForHeader(root, item), item]));
  const currentRelativePath = includeReferenceForHeader(root, header);
  if (!headerByRelativePath.has(currentRelativePath)) throw new Error("当前 Header 不在工作区扫描范围内。");

  const includeReferences = [...new Set(input.includeRelativePaths.map(sanitizeHeaderRelativePath))]
    .filter((includePath) => includePath !== currentRelativePath)
    .sort((a, b) => a.localeCompare(b));
  for (const includePath of includeReferences) {
    if (!headerByRelativePath.has(includePath)) throw new Error(`未找到可 include 的 Header：${includePath}`);
  }

  const graph = new Map<string, Set<string>>();
  for (const candidate of discovery.headers) {
    const from = includeReferenceForHeader(root, candidate);
    const content = await readEditableHeaderContent(candidate);
    const includes = [...content.matchAll(/^\s*#\s*include\s*"([^"]+)"/gm)]
      .map((match) => resolveInternalInclude(root, candidate, match[1], headerByRelativePath))
      .filter((target): target is string => Boolean(target))
      .map((target) => includeReferenceForHeader(root, target));
    graph.set(from, new Set(from === currentRelativePath ? includeReferences : includes));
  }
  for (const includePath of includeReferences) {
    if (wouldCreateIncludeCycle(graph, currentRelativePath, includePath)) {
      throw new Error(`已取消保存：${currentRelativePath} include ${includePath} 会形成循环引用。`);
    }
  }

  const content = await readEditableHeaderContent(header);
  const nextContent = rewriteInternalIncludes(content, includeReferences, headerByRelativePath);
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function renameStruct(input: RenameStructInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === input.typeId);
  if (!targetType) throw new Error("未找到要重命名的数据结构。");
  if (targetType.kind !== "struct") throw new Error("当前仅支持重命名 struct。");
  const structName = sanitizeCppIdentifier(input.structName, "结构体名称");
  if (structName !== targetType.name && workspace.types.some((type) => type.file === targetType.file && type.name === structName)) {
    throw new Error(`结构体已存在：${structName}`);
  }
  const header = assertWorkspaceFile(root, targetType.file);
  const content = await readEditableHeaderContent(header);
  const pattern = structPattern(targetType.name);
  const match = pattern.exec(content);
  if (!match) throw new Error(`无法在 Header 中定位 struct ${targetType.name} 的受控编辑区域。`);
  const nextContent = `${content.slice(0, match.index)}${match[1]}${structName}${match[2]}${content.slice(match.index + match[0].length)}`;
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function deleteStruct(input: DeleteStructInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === input.typeId);
  if (!targetType) throw new Error("未找到要删除的数据结构。");
  if (targetType.kind !== "struct") throw new Error("当前仅支持删除 struct。");
  const header = assertWorkspaceFile(root, targetType.file);
  const content = await readEditableHeaderContent(header);
  const pattern = new RegExp(`\\n?struct\\s+${targetType.name}\\s*\\{[\\s\\S]*?\\n\\s*\\};\\n?`);
  const match = pattern.exec(content);
  if (!match) throw new Error(`无法在 Header 中定位 struct ${targetType.name} 的受控编辑区域。`);
  const nextContent = `${content.slice(0, match.index)}\n${content.slice(match.index + match[0].length)}`.replace(/\n{3,}/g, "\n\n");
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function renameEnum(input: RenameEnumInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === input.typeId);
  if (!targetType) throw new Error("未找到要重命名的枚举。");
  if (targetType.kind !== "enum") throw new Error("当前操作只支持 enum。");
  const enumName = sanitizeCppIdentifier(input.enumName, "枚举名称");
  if (enumName !== targetType.name && workspace.types.some((type) => type.file === targetType.file && type.name === enumName)) {
    throw new Error(`类型已存在：${enumName}`);
  }
  const header = assertWorkspaceFile(root, targetType.file);
  const content = await readEditableHeaderContent(header);
  const pattern = enumPattern(targetType.name);
  const match = pattern.exec(content);
  if (!match) throw new Error(`无法在 Header 中定位 enum ${targetType.name} 的受控编辑区域。`);
  const nextContent = `${content.slice(0, match.index)}${match[1]}${enumName}${match[2]}${content.slice(match.index + match[0].length)}`;
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function deleteEnum(input: DeleteEnumInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === input.typeId);
  if (!targetType) throw new Error("未找到要删除的枚举。");
  if (targetType.kind !== "enum") throw new Error("当前操作只支持 enum。");
  const header = assertWorkspaceFile(root, targetType.file);
  const content = await readEditableHeaderContent(header);
  const pattern = new RegExp(`\\n?enum\\s+(?:class\\s+)?${targetType.name}[^\\{]*\\{[\\s\\S]*?\\n\\s*\\};\\n?`);
  const match = pattern.exec(content);
  if (!match) throw new Error(`无法在 Header 中定位 enum ${targetType.name} 的受控编辑区域。`);
  const nextContent = `${content.slice(0, match.index)}\n${content.slice(match.index + match[0].length)}`.replace(/\n{3,}/g, "\n\n");
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function addField(input: AddFieldInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === input.typeId);
  if (!targetType) throw new Error("未找到要编辑的数据结构。");
  if (targetType.kind !== "struct") throw new Error("只能向 struct 添加字段。");
  const header = assertWorkspaceFile(root, targetType.file);
  const fieldType = sanitizeCppType(input.fieldType);
  const fieldName = sanitizeCppIdentifier(input.fieldName, "字段名称");
  const initializer = sanitizeFieldInitializer(input.initializer);
  if (targetType.fields.some((field) => field.name === fieldName)) throw new Error(`字段已存在：${fieldName}`);

  const content = await readEditableHeaderContent(header);
  const lineEnding = sourceLineEnding(content);
  const pattern = new RegExp(`(struct\\s+${targetType.name}\\s*\\{)([\\s\\S]*?)(\\n\\s*\\};)`);
  const match = pattern.exec(content);
  if (!match) throw new Error(`无法在 Header 中定位 struct ${targetType.name} 的受控编辑区域。`);
  const body = match[2].trimEnd();
  const nextBody = `${body}${lineEnding}  ${renderFieldDeclaration(fieldType, fieldName, initializer)}`;
  const nextContent = `${content.slice(0, match.index)}${match[1]}${nextBody}${match[3]}${content.slice(match.index + match[0].length)}`;
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

function uniquePastedFieldName(name: string, usedNames: Set<string>): string {
  if (!usedNames.has(name)) {
    usedNames.add(name);
    return name;
  }
  let suffix = 1;
  while (true) {
    const candidate = suffix === 1 ? `${name}Copy` : `${name}Copy${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    suffix += 1;
  }
}

function inlineCopiedNote(note: string | undefined): string {
  return note?.replace(/\r?\n/g, " ").trim() ?? "";
}

export async function pasteFields(input: PasteFieldsInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  if (input.fields.length === 0) throw new Error("字段剪贴板为空。");
  if (input.fields.length > 256) throw new Error("一次最多粘贴 256 个字段。");
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === input.typeId);
  if (!targetType || targetType.kind !== "struct") throw new Error("只能向 struct 粘贴字段。");
  const header = assertWorkspaceFile(root, targetType.file);
  const usedNames = new Set(targetType.fields.map((field) => field.name));
  const declarations = input.fields.map((field) => {
    const fieldType = sanitizeCppType(field.fieldType);
    const baseName = sanitizeCppIdentifier(field.fieldName, "字段名称");
    const fieldName = uniquePastedFieldName(baseName, usedNames);
    const initializer = sanitizeFieldInitializer(field.initializer);
    const note = inlineCopiedNote(field.note);
    return `  ${renderFieldDeclaration(fieldType, fieldName, initializer)}${note ? ` // ${note}` : ""}`;
  });

  const content = await readEditableHeaderContent(header);
  const lineEnding = sourceLineEnding(content);
  const pattern = new RegExp(`(struct\\s+${targetType.name}\\s*\\{)([\\s\\S]*?)(\\n\\s*\\};)`);
  const match = pattern.exec(content);
  if (!match) throw new Error(`无法在 Header 中定位 struct ${targetType.name} 的受控编辑区域。`);
  const body = match[2].trimEnd();
  const nextBody = `${body}${declarations.map((declaration) => `${lineEnding}${declaration}`).join("")}`;
  const nextContent = `${content.slice(0, match.index)}${match[1]}${nextBody}${match[3]}${content.slice(match.index + match[0].length)}`;
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function reorderFields(input: ReorderFieldsInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === input.typeId);
  if (!targetType || targetType.kind !== "struct") throw new Error("只能调整 struct 字段顺序。");
  const currentFields = [...targetType.fields].sort((left, right) => (left.location?.line ?? 0) - (right.location?.line ?? 0));
  assertExactOrder(currentFields.map((field) => field.id), input.orderedFieldIds, "字段");
  if (currentFields.every((field, index) => field.id === input.orderedFieldIds[index])) return workspace;

  const header = assertWorkspaceFile(root, targetType.file);
  const content = await readEditableHeaderContent(header);
  const lineEnding = sourceLineEnding(content);
  const lines = content.split(/\r?\n/);
  const blocks = currentFields.map((field) => fieldSourceBlock(lines, field));
  const nextContent = replaceBlocksInSlots(lines, blocks, input.orderedFieldIds).join(lineEnding);
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function reorderStructs(input: ReorderStructsInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const header = assertWorkspaceFile(root, input.headerPath);
  const workspace = await scanWorkspace(root);
  const currentStructs = workspace.types
    .filter((type) => type.kind === "struct" && resolve(type.file).toLowerCase() === header.toLowerCase())
    .sort((left, right) => (left.location?.line ?? 0) - (right.location?.line ?? 0));
  assertExactOrder(currentStructs.map((type) => type.id), input.orderedStructIds, "结构体");
  if (currentStructs.every((type, index) => type.id === input.orderedStructIds[index])) return workspace;

  const byId = new Map(currentStructs.map((type) => [type.id, type]));
  for (let index = 0; index < currentStructs.length; index += 1) {
    const desired = byId.get(input.orderedStructIds[index]);
    if (!desired) throw new Error("无法找到要移动的结构体。");
    if (desired.pack !== currentStructs[index].pack) {
      throw new Error("目标位置使用了不同的 #pragma pack；为避免改变 ABI，已取消结构体排序。");
    }
  }

  const content = await readEditableHeaderContent(header);
  const lineEnding = sourceLineEnding(content);
  const lines = content.split(/\r?\n/);
  const blocks = currentStructs.map((type) => structSourceBlock(lines, type));
  const nextContent = replaceBlocksInSlots(lines, blocks, input.orderedStructIds).join(lineEnding);
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

async function findEditableField(root: string, typeId: string, fieldId: string): Promise<{
  workspace: WorkspaceView;
  targetType: WorkspaceTypeView;
  targetField: WorkspaceTypeView["fields"][number];
  header: string;
  lines: string[];
  lineIndex: number;
}> {
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === typeId);
  if (!targetType) throw new Error("未找到要编辑的数据结构。");
  if (targetType.kind !== "struct") throw new Error("只能编辑 struct 字段。");
  const targetField = targetType.fields.find((field) => field.id === fieldId);
  if (!targetField) throw new Error("未找到要编辑的字段。");
  if (!targetField.location?.line) throw new Error("该字段缺少源码位置，暂不能受控编辑。");
  const header = assertWorkspaceFile(root, targetType.file);
  const content = await readEditableHeaderContent(header);
  const lines = content.split(/\r?\n/);
  const lineIndex = targetField.location.line - 1;
  const line = lines[lineIndex] ?? "";
  if (!new RegExp(`\\b${targetField.name}\\b`).test(line) || !line.includes(";")) {
    throw new Error(`无法在 Header 中定位字段声明行：${targetField.name}`);
  }
  return { workspace, targetType, targetField, header, lines, lineIndex };
}

export async function updateField(input: UpdateFieldInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const { workspace, targetType, targetField, header, lines, lineIndex } = await findEditableField(root, input.typeId, input.fieldId);
  const fieldType = sanitizeCppType(input.fieldType);
  const fieldName = sanitizeCppIdentifier(input.fieldName, "字段名称");
  const initializer = sanitizeFieldInitializer(input.initializer);
  if (fieldName !== targetField.name && targetType.fields.some((field) => field.name === fieldName)) {
    throw new Error(`字段已存在：${fieldName}`);
  }
  void workspace;
  const indent = lines[lineIndex]?.match(/^\s*/)?.[0] ?? "  ";
  const inlineNote = splitInlineLineComment(lines[lineIndex] ?? "").note;
  lines[lineIndex] = `${indent}${renderFieldDeclaration(fieldType, fieldName, initializer)}${inlineNote ? ` // ${inlineNote}` : ""}`;
  const nextContent = lines.join("\n");
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function deleteField(input: DeleteFieldInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const { header, lines, lineIndex } = await findEditableField(root, input.typeId, input.fieldId);
  lines.splice(lineIndex, 1);
  await atomicWriteFile(header, lines.join("\n"));
  return scanWorkspace(root);
}

async function findEditableEnumValue(root: string, typeId: string, valueId: string): Promise<{
  targetType: WorkspaceTypeView;
  targetValue: WorkspaceEnumValueView;
  header: string;
  lines: string[];
  lineIndex: number;
}> {
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === typeId);
  if (!targetType) throw new Error("未找到要编辑的枚举。");
  if (targetType.kind !== "enum") throw new Error("只能编辑 enum 枚举项。");
  const targetValue = targetType.values.find((value) => value.id === valueId);
  if (!targetValue) throw new Error("未找到要编辑的枚举项。");
  if (!targetValue.location?.line) throw new Error("该枚举项缺少源码位置，暂不能受控编辑。");
  const header = assertWorkspaceFile(root, targetType.file);
  const content = await readEditableHeaderContent(header);
  const lines = content.split(/\r?\n/);
  const lineIndex = targetValue.location.line - 1;
  const line = lines[lineIndex] ?? "";
  if (!new RegExp(`\\b${targetValue.name}\\b`).test(line)) {
    throw new Error(`无法在 Header 中定位枚举项声明行：${targetValue.name}`);
  }
  return { targetType, targetValue, header, lines, lineIndex };
}

export async function addEnumValue(input: AddEnumValueInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const targetType = workspace.types.find((type) => type.id === input.typeId);
  if (!targetType) throw new Error("未找到要编辑的枚举。");
  if (targetType.kind !== "enum") throw new Error("只能向 enum 添加枚举项。");
  const valueName = sanitizeCppIdentifier(input.valueName, "枚举项名称");
  if (targetType.values.some((value) => value.name === valueName)) throw new Error(`枚举项已存在：${valueName}`);
  const header = assertWorkspaceFile(root, targetType.file);
  const content = await readEditableHeaderContent(header);
  const pattern = enumBlockPattern(targetType.name);
  const match = pattern.exec(content);
  if (!match) throw new Error(`无法在 Header 中定位 enum ${targetType.name} 的受控编辑区域。`);
  const body = ensureEnumBodyTrailingComma(match[2]);
  const explicitValue = input.value ?? nextEnumValue(targetType);
  const nextBody = `${body}\n  ${renderEnumValueDeclaration(valueName, explicitValue)}`;
  const nextContent = `${content.slice(0, match.index)}${match[1]}${nextBody}${match[3]}${content.slice(match.index + match[0].length)}`;
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function updateEnumValue(input: UpdateEnumValueInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const { targetType, targetValue, header, lines, lineIndex } = await findEditableEnumValue(root, input.typeId, input.valueId);
  const valueName = sanitizeCppIdentifier(input.valueName, "枚举项名称");
  if (valueName !== targetValue.name && targetType.values.some((value) => value.name === valueName)) {
    throw new Error(`枚举项已存在：${valueName}`);
  }
  const indent = lines[lineIndex]?.match(/^\s*/)?.[0] ?? "  ";
  lines[lineIndex] = `${indent}${renderEnumValueDeclaration(valueName, input.value)}`;
  const nextContent = lines.join("\n");
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function deleteEnumValue(input: DeleteEnumValueInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const { header, lines, lineIndex } = await findEditableEnumValue(root, input.typeId, input.valueId);
  lines.splice(lineIndex, 1);
  const nextContent = lines.join("\n");
  await validateHeaderContent(root, header, nextContent);
  await atomicWriteFile(header, nextContent);
  return scanWorkspace(root);
}

export async function updateNote(input: UpdateNoteInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const target = findNoteTarget(workspace, input.targetId);
  if (!target) throw new Error("未找到要记录注释的协议对象。");
  const metadata = await readMetadata(root);
  const note = input.note.trim();
  if (note) metadata.notes[input.targetId] = note;
  else delete metadata.notes[input.targetId];
  await writeMetadata(root, metadata);
  await syncNoteToSource(root, target, note);
  return scanWorkspace(root);
}

export async function updateDataFlow(input: UpdateDataFlowInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const target = workspace.types.find((type) => type.id === input.typeId);
  if (!target) throw new Error("未找到要更新数据流标签的协议类型。");
  const metadata = await readMetadata(root);
  const producers = normalizeFlowTags(input.producers);
  const consumers = normalizeFlowTags(input.consumers);
  if (producers.length > 0 || consumers.length > 0) {
    metadata.dataFlows[input.typeId] = { producers, consumers };
  } else {
    delete metadata.dataFlows[input.typeId];
  }
  await writeMetadata(root, metadata);
  return scanWorkspace(root);
}

function networkNodeFromInput(input: CreateNetworkNodeInput | UpdateNetworkNodeInput, id: string): WorkspaceNetworkNodeView {
  const kind = input.kind;
  if (!NETWORK_NODE_KINDS.has(kind)) throw new Error("未知的网络节点类型。");
  return {
    id,
    name: cleanRequiredText(input.name, "节点名称"),
    kind,
    role: cleanOptionalText(input.role),
    subsystem: cleanOptionalText(input.subsystem),
    host: cleanOptionalText(input.host),
    process: cleanOptionalText(input.process),
    hardwareProfile: cleanOptionalText(input.hardwareProfile),
    softwareProfile: cleanOptionalText(input.softwareProfile),
    notes: cleanOptionalText(input.notes),
    outgoingLinkCount: 0,
    incomingLinkCount: 0,
    outgoingBandwidthBps: 0,
    incomingBandwidthBps: 0
  };
}

function networkLinkFromInput(input: CreateNetworkLinkInput | UpdateNetworkLinkInput, id: string, network: WorkspaceNetworkMapView): WorkspaceNetworkLinkView {
  const transport = input.transport;
  if (!NETWORK_TRANSPORT_KINDS.has(transport)) throw new Error("未知的链路传输方式。");
  if (!network.nodes.some((node) => node.id === input.fromNodeId)) throw new Error("链路源节点不存在。");
  if (!network.nodes.some((node) => node.id === input.toNodeId)) throw new Error("链路目标节点不存在。");
  if (input.fromNodeId === input.toNodeId) throw new Error("链路源节点和目标节点不能相同。");
  return {
    id,
    name: cleanRequiredText(input.name, "链路名称"),
    fromNodeId: input.fromNodeId,
    toNodeId: input.toNodeId,
    transport,
    endpoint: cleanOptionalText(input.endpoint),
    latencyBudgetMs: normalizeNonNegativeNumber(input.latencyBudgetMs, "延迟预算"),
    bandwidthLimitMbps: normalizeNonNegativeNumber(input.bandwidthLimitMbps, "带宽上限"),
    critical: Boolean(input.critical),
    notes: cleanOptionalText(input.notes),
    bindingCount: 0,
    estimatedBandwidthBps: 0
  };
}

function protocolBindingFromInput(input: CreateProtocolBindingInput | UpdateProtocolBindingInput, id: string, network: WorkspaceNetworkMapView, workspace: WorkspaceView): WorkspaceProtocolBindingView {
  const criticality = input.criticality ?? "normal";
  if (!PROTOCOL_BINDING_CRITICALITIES.has(criticality)) throw new Error("未知的协议绑定关键等级。");
  if (!network.links.some((link) => link.id === input.linkId)) throw new Error("协议绑定所属链路不存在。");
  if (!workspace.types.some((type) => type.id === input.typeId)) throw new Error("协议绑定引用的协议类型不存在。");
  const topicId = cleanOptionalText(input.topicId);
  const topic = topicId ? network.topics.find((item) => item.id === topicId) : undefined;
  if (topicId && !topic) throw new Error("协议绑定引用的 Topic 不存在。");
  if (topic && topic.typeId !== input.typeId) throw new Error("Topic 和协议绑定必须引用同一种协议类型。");
  return {
    id,
    name: cleanRequiredText(input.name, "协议绑定名称"),
    linkId: input.linkId,
    typeId: input.typeId,
    topicId,
    dataName: cleanOptionalText(input.dataName),
    frequencyHz: normalizeNonNegativeNumber(input.frequencyHz ?? 0, "发送频率") ?? 0,
    batchSize: normalizePositiveInteger(input.batchSize ?? 1, 1, "批量大小"),
    peakMultiplier: normalizePositiveNumber(input.peakMultiplier ?? 1, 1, "峰值倍数"),
    criticality,
    notes: cleanOptionalText(input.notes),
    estimatedBandwidthBps: 0
  };
}

function dataContractSemanticKey(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function topicFromInput(input: CreateTopicInput | UpdateTopicInput, id: string, network: WorkspaceNetworkMapView, workspace: WorkspaceView): WorkspaceTopicView {
  const name = cleanRequiredText(input.name, "DataContract 名称");
  const topicPath = cleanRequiredText(input.topicPath, "Topic 路径");
  if (/\s/.test(topicPath)) throw new Error("Topic 路径不能包含空白字符。");
  if (network.topics.some((topic) => topic.id !== id && topic.topicPath === topicPath)) throw new Error(`Topic 路径已存在：${topicPath}`);
  const type = workspace.types.find((item) => item.id === input.typeId);
  if (!type) throw new Error("Topic 引用的协议类型不存在。");
  const matchMode = input.matchMode ?? "exact";
  const wireFormat = input.wireFormat ?? "protovault-framed-v1";
  const overflowPolicy = input.overflowPolicy ?? "latest";
  const status = input.status ?? "draft";
  const compatibility = input.compatibility ?? "exact";
  const semanticName = cleanRequiredText(input.semanticName ?? name, "DataContract 语义名称");
  const semanticKey = dataContractSemanticKey(semanticName);
  const duplicateSemanticContract = network.topics.find((topic) => topic.id !== id
    && topic.status !== "deprecated"
    && topic.typeId === type.id
    && dataContractSemanticKey(topic.semanticName) === semanticKey);
  if (duplicateSemanticContract && input.supersedesContractId !== duplicateSemanticContract.id) {
    throw new Error(`数据结构已绑定同语义 DataContract：${duplicateSemanticContract.name} v${duplicateSemanticContract.contractVersion}。请复用现有契约、基于它创建新版本，或明确使用不同的语义名称。`);
  }
  const contractVersion = cleanRequiredText(input.contractVersion ?? "0.1.0", "DataContract 版本");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(contractVersion)) throw new Error("DataContract 版本必须使用 SemVer，例如 1.2.0 或 2.0.0-rc.1。");
  if (!DATA_CONTRACT_STATUSES.has(status)) throw new Error("未知的 DataContract 状态。");
  if (!DATA_CONTRACT_COMPATIBILITIES.has(compatibility)) throw new Error("未知的 DataContract 兼容策略。");
  if (!TOPIC_MATCH_MODES.has(matchMode)) throw new Error("未知的 Topic 匹配方式。");
  if (!TOPIC_WIRE_FORMATS.has(wireFormat)) throw new Error("未知的 Topic Wire Format。");
  if (!TOPIC_OVERFLOW_POLICIES.has(overflowPolicy)) throw new Error("未知的 Topic 队列溢出策略。");
  const queueDepth = normalizePositiveInteger(input.queueDepth ?? 1, 1, "Topic 队列深度");
  if (queueDepth > 1_000_000) throw new Error("Topic 队列深度不能超过 1000000。");
  const diagnostics = protocolGenerationDiagnostics(type);
  const publicationPeriodMs = normalizePositiveInteger(input.publicationPeriodMs ?? 1000, 1000, "定时发布周期");
  const cacheTtlMs = normalizeNonNegativeInteger(input.cacheTtlMs ?? 0, 0, "缓存有效期");
  const owner = cleanOptionalText(input.owner);
  if ((status === "review" || status === "approved") && !owner) throw new Error("进入 review/approved 前必须填写 DataContract Owner。");
  if (status === "approved" && diagnostics.length > 0) throw new Error(`DataContract 无法批准：${diagnostics.join("；")}`);
  const supersedesContractId = cleanOptionalText(input.supersedesContractId);
  if (supersedesContractId && supersedesContractId === id) throw new Error("DataContract 不能 supersede 自身。");
  if (supersedesContractId && !network.topics.some((topic) => topic.id === supersedesContractId)) throw new Error("supersedes 引用的 DataContract 不存在。");
  return {
    id,
    name,
    topicPath,
    typeId: type.id,
    semanticName,
    contractVersion,
    status,
    compatibility,
    owner,
    unitSystem: cleanOptionalText(input.unitSystem),
    coordinateFrame: cleanOptionalText(input.coordinateFrame),
    timeSemantics: cleanOptionalText(input.timeSemantics),
    publicationPeriodMs,
    cacheTtlMs,
    supersedesContractId,
    protocolName: type.qualifiedName,
    matchMode,
    wireFormat,
    queueDepth,
    overflowPolicy,
    schemaHash: protocolSchemaHash(type),
    eligible: diagnostics.length === 0,
    diagnostics,
    notes: cleanOptionalText(input.notes)
  };
}

function assertDataContractEditAllowed(current: WorkspaceTopicView, next: WorkspaceTopicView): void {
  const transitions: Record<DataContractStatus, DataContractStatus[]> = {
    draft: ["draft", "review"],
    review: ["draft", "review", "approved"],
    approved: ["approved", "deprecated"],
    deprecated: ["deprecated"]
  };
  if (!transitions[current.status].includes(next.status)) throw new Error(`DataContract 状态不能从 ${current.status} 直接变为 ${next.status}。`);
  if (current.status === "draft" || next.status === "draft") return;
  const editableMetadata = new Set(["status", "notes", "eligible", "diagnostics", "protocolName", "schemaHash"]);
  const changed = Object.keys(current).filter((key) => !editableMetadata.has(key) && JSON.stringify(current[key as keyof WorkspaceTopicView]) !== JSON.stringify(next[key as keyof WorkspaceTopicView]));
  if (changed.length > 0) {
    throw new Error(`DataContract 进入 review 后内容冻结（变更字段：${changed.join(", ")}）。请回退到 draft；approved/deprecated 契约需要创建新版本并设置 supersedes。`);
  }
}

function gatewayProfileFromInput(
  input: CreateGatewayProfileInput | UpdateGatewayProfileInput,
  id: string,
  network: WorkspaceNetworkMapView
): WorkspaceGatewayProfileView {
  const projectName = cleanRequiredText(input.projectName, "Gateway 工程名称");
  const dllName = cleanRequiredText(input.dllName, "处理 DLL 名称");
  const cppNamespace = cleanRequiredText(input.cppNamespace, "C++ namespace");
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(projectName)) throw new Error("Gateway 工程名称必须是合法的 CMake 标识符。");
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(dllName)) throw new Error("处理 DLL 名称必须是合法的 CMake 标识符。");
  if (!/^[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*$/.test(cppNamespace)) throw new Error("C++ namespace 必须由合法标识符和 :: 组成。");
  const nodeId = cleanOptionalText(input.nodeId);
  if (nodeId && !network.nodes.some((node) => node.id === nodeId)) throw new Error("Gateway Profile 引用的节点不存在。");
  const integrationMode = input.integrationMode ?? "package";
  const gatewayMode = input.gatewayMode ?? "communication-only";
  if (!JOSIM_INTEGRATION_MODES.has(integrationMode)) throw new Error("未知的 JOSim 集成方式。");
  if (!GATEWAY_MODES.has(gatewayMode)) throw new Error("未知的 Gateway 运行模式。");
  const seen = new Set<string>();
  const topicSelections = input.topicSelections.map((selection) => {
    if (!network.topics.some((topic) => topic.id === selection.topicId)) throw new Error("Gateway Profile 引用了不存在的 Topic。");
    if (!GATEWAY_TOPIC_DIRECTIONS.has(selection.direction)) throw new Error("未知的 Topic 方向。");
    if (seen.has(selection.topicId)) throw new Error("同一个 Topic 不能在一个 Profile 中重复选择。");
    seen.add(selection.topicId);
    return { topicId: selection.topicId, direction: selection.direction };
  });
  const workerThreads = normalizePositiveInteger(input.workerThreads ?? 1, 1, "Gateway 工作线程数");
  if (workerThreads > 64) throw new Error("Gateway 工作线程数不能超过 64。");
  return {
    id,
    name: cleanRequiredText(input.name, "Gateway Profile 名称"),
    nodeId,
    projectName,
    dllName,
    cppNamespace,
    outputDirectory: cleanRequiredText(input.outputDirectory, "输出目录").replaceAll("\\", "/"),
    josimRoot: cleanRequiredText(input.josimRoot, "JOSim 根目录"),
    integrationMode,
    gatewayMode,
    subscriberName: cleanRequiredText(input.subscriberName, "订阅者名称"),
    workerThreads,
    topicSelections,
    updatedAt: new Date().toISOString()
  };
}

function clientLibraryProfileFromInput(
  input: CreateClientLibraryProfileInput | UpdateClientLibraryProfileInput,
  id: string,
  network: WorkspaceNetworkMapView
): WorkspaceClientLibraryProfileView {
  const projectName = cleanRequiredText(input.projectName, "C 客户端工程名称");
  const libraryName = cleanRequiredText(input.libraryName, "C 客户端库名称");
  const apiPrefix = cleanRequiredText(input.apiPrefix, "C API 前缀");
  for (const [label, value] of [["工程名称", projectName], ["库名称", libraryName], ["API 前缀", apiPrefix]] as const) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) throw new Error(`${label}必须是合法的 C 标识符。`);
  }
  const nodeId = cleanOptionalText(input.nodeId);
  if (nodeId && !network.nodes.some((node) => node.id === nodeId)) throw new Error("Client Library Profile 引用的节点不存在。");
  const transport = input.transport ?? "zmq";
  if (!CLIENT_TRANSPORT_KINDS.has(transport)) throw new Error("未知的客户端传输适配器。");
  const publishMode = input.publishMode ?? "bind";
  const subscribeMode = input.subscribeMode ?? "connect";
  if (!TRANSPORT_ENDPOINT_MODES.has(publishMode) || !TRANSPORT_ENDPOINT_MODES.has(subscribeMode)) throw new Error("未知的传输端点模式。");
  const seen = new Set<string>();
  const topicSelections = input.topicSelections.map((selection) => {
    const contract = network.topics.find((topic) => topic.id === selection.topicId);
    if (!contract) throw new Error("Client Library Profile 引用了不存在的 DataContract。");
    if (contract.status !== "approved") throw new Error(`DataContract ${contract.name} 尚未 approved，不能进入生成 Profile。`);
    if (!GATEWAY_TOPIC_DIRECTIONS.has(selection.direction)) throw new Error("未知的 DataContract 方向。");
    if (seen.has(selection.topicId)) throw new Error("同一个 DataContract 不能在一个 Profile 中重复选择。");
    seen.add(selection.topicId);
    return { topicId: selection.topicId, direction: selection.direction };
  });
  const ioThreads = normalizePositiveInteger(input.ioThreads ?? 1, 1, "传输 I/O 线程数");
  if (ioThreads > 64) throw new Error("传输 I/O 线程数不能超过 64。");
  return {
    id,
    name: cleanRequiredText(input.name, "Client Library Profile 名称"),
    nodeId,
    projectName,
    libraryName,
    apiPrefix,
    outputDirectory: cleanRequiredText(input.outputDirectory, "输出目录").replaceAll("\\", "/"),
    transport,
    publishEndpoint: cleanRequiredText(input.publishEndpoint, "发布端点"),
    publishMode,
    subscribeEndpoint: cleanRequiredText(input.subscribeEndpoint, "订阅端点"),
    subscribeMode,
    ioThreads,
    topicSelections,
    updatedAt: new Date().toISOString()
  };
}

function networkFlowViewFromInput(input: CreateNetworkFlowViewInput | UpdateNetworkFlowViewInput, id: string): WorkspaceFlowView {
  const source = input.source ?? "manual";
  if (!NETWORK_FLOW_VIEW_SOURCES.has(source)) throw new Error("未知的数据流视图来源。");
  return {
    id,
    name: cleanRequiredText(input.name, "数据流视图名称"),
    description: cleanOptionalText(input.description),
    filter: cleanOptionalText(input.filter),
    source
  };
}

export async function createNetworkNode(input: CreateNetworkNodeInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  network.nodes.push(networkNodeFromInput(input, createNetworkId("node")));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function updateNetworkNode(input: UpdateNetworkNodeInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  const index = network.nodes.findIndex((node) => node.id === input.nodeId);
  if (index < 0) throw new Error("未找到要更新的网络节点。");
  network.nodes[index] = networkNodeFromInput(input, input.nodeId);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function deleteNetworkNode(input: DeleteNetworkNodeInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  if (!network.nodes.some((node) => node.id === input.nodeId)) throw new Error("未找到要删除的网络节点。");
  const removedLinkIds = new Set(network.links.filter((link) => link.fromNodeId === input.nodeId || link.toNodeId === input.nodeId).map((link) => link.id));
  network.nodes = network.nodes.filter((node) => node.id !== input.nodeId);
  network.gatewayProfiles = network.gatewayProfiles.map((profile) => profile.nodeId === input.nodeId ? { ...profile, nodeId: undefined } : profile);
  network.clientLibraryProfiles = network.clientLibraryProfiles.map((profile) => profile.nodeId === input.nodeId ? { ...profile, nodeId: undefined } : profile);
  network.links = network.links.filter((link) => !removedLinkIds.has(link.id));
  network.bindings = network.bindings.filter((binding) => !removedLinkIds.has(binding.linkId));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function createNetworkLink(input: CreateNetworkLinkInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  network.links.push(networkLinkFromInput(input, createNetworkId("link"), network));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function updateNetworkLink(input: UpdateNetworkLinkInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  const index = network.links.findIndex((link) => link.id === input.linkId);
  if (index < 0) throw new Error("未找到要更新的网络链路。");
  network.links[index] = networkLinkFromInput(input, input.linkId, network);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function deleteNetworkLink(input: DeleteNetworkLinkInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  if (!network.links.some((link) => link.id === input.linkId)) throw new Error("未找到要删除的网络链路。");
  network.links = network.links.filter((link) => link.id !== input.linkId);
  network.bindings = network.bindings.filter((binding) => binding.linkId !== input.linkId);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function createProtocolBinding(input: CreateProtocolBindingInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const network = await readNetworkMap(root);
  network.bindings.push(protocolBindingFromInput(input, createNetworkId("binding"), network, workspace));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function updateProtocolBinding(input: UpdateProtocolBindingInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const network = await readNetworkMap(root);
  const index = network.bindings.findIndex((binding) => binding.id === input.bindingId);
  if (index < 0) throw new Error("未找到要更新的协议绑定。");
  network.bindings[index] = protocolBindingFromInput(input, input.bindingId, network, workspace);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function deleteProtocolBinding(input: DeleteProtocolBindingInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  if (!network.bindings.some((binding) => binding.id === input.bindingId)) throw new Error("未找到要删除的协议绑定。");
  network.bindings = network.bindings.filter((binding) => binding.id !== input.bindingId);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function createTopic(input: CreateTopicInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const network = await readNetworkMap(root);
  network.topics.push(topicFromInput(input, createNetworkId("topic"), network, workspace));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function updateTopic(input: UpdateTopicInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const network = await readNetworkMap(root);
  const index = network.topics.findIndex((topic) => topic.id === input.topicId);
  if (index < 0) throw new Error("未找到要更新的 Topic。");
  const next = topicFromInput(input, input.topicId, network, workspace);
  assertDataContractEditAllowed(network.topics[index], next);
  network.topics[index] = next;
  for (const binding of network.bindings) {
    if (binding.topicId === input.topicId && binding.typeId !== input.typeId) binding.topicId = undefined;
  }
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function deleteTopic(input: DeleteTopicInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  if (!network.topics.some((topic) => topic.id === input.topicId)) throw new Error("未找到要删除的 Topic。");
  network.topics = network.topics.filter((topic) => topic.id !== input.topicId);
  network.bindings = network.bindings.map((binding) => binding.topicId === input.topicId ? { ...binding, topicId: undefined } : binding);
  network.gatewayProfiles = network.gatewayProfiles.map((profile) => ({
    ...profile,
    topicSelections: profile.topicSelections.filter((selection) => selection.topicId !== input.topicId)
  }));
  network.clientLibraryProfiles = network.clientLibraryProfiles.map((profile) => ({
    ...profile,
    topicSelections: profile.topicSelections.filter((selection) => selection.topicId !== input.topicId)
  }));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function createGatewayProfile(input: CreateGatewayProfileInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  network.gatewayProfiles.push(gatewayProfileFromInput(input, createNetworkId("gateway-profile"), network));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function updateGatewayProfile(input: UpdateGatewayProfileInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  const index = network.gatewayProfiles.findIndex((profile) => profile.id === input.profileId);
  if (index < 0) throw new Error("未找到要更新的 Gateway Profile。");
  network.gatewayProfiles[index] = gatewayProfileFromInput(input, input.profileId, network);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function deleteGatewayProfile(input: DeleteGatewayProfileInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  if (!network.gatewayProfiles.some((profile) => profile.id === input.profileId)) throw new Error("未找到要删除的 Gateway Profile。");
  network.gatewayProfiles = network.gatewayProfiles.filter((profile) => profile.id !== input.profileId);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function createClientLibraryProfile(input: CreateClientLibraryProfileInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  network.clientLibraryProfiles.push(clientLibraryProfileFromInput(input, createNetworkId("client-library-profile"), network));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function updateClientLibraryProfile(input: UpdateClientLibraryProfileInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  const index = network.clientLibraryProfiles.findIndex((profile) => profile.id === input.profileId);
  if (index < 0) throw new Error("未找到要更新的 Client Library Profile。");
  network.clientLibraryProfiles[index] = clientLibraryProfileFromInput(input, input.profileId, network);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function deleteClientLibraryProfile(input: DeleteClientLibraryProfileInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  if (!network.clientLibraryProfiles.some((profile) => profile.id === input.profileId)) throw new Error("未找到要删除的 Client Library Profile。");
  network.clientLibraryProfiles = network.clientLibraryProfiles.filter((profile) => profile.id !== input.profileId);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function previewClientLibraryProject(input: GenerateClientLibraryProjectInput): Promise<ClientLibraryGenerationPreview> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const profile = workspace.network.clientLibraryProfiles.find((item) => item.id === input.profileId);
  if (!profile) throw new Error("未找到要生成的 Client Library Profile。");
  return createClientLibraryGenerationPreview(workspace, profile);
}

export async function generateClientLibraryProject(input: GenerateClientLibraryProjectInput): Promise<GeneratedClientLibraryProjectReport> {
  return writeJosimGatewayGeneration(await previewClientLibraryProject(input));
}

export async function validateClientLibraryProject(input: GenerateClientLibraryProjectInput): Promise<ClientLibraryMockValidationReport> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const profile = workspace.network.clientLibraryProfiles.find((item) => item.id === input.profileId);
  if (!profile) throw new Error("未找到要验收的 Client Library Profile。");
  return validateGeneratedClientLibraryWithMock(workspace, profile);
}

export async function previewJosimGatewayProject(input: GenerateJosimGatewayProjectInput): Promise<GatewayGenerationPreview> {
  const root = resolve(input.workspaceRoot);
  const workspace = await scanWorkspace(root);
  const profile = workspace.network.gatewayProfiles.find((item) => item.id === input.profileId);
  if (!profile) throw new Error("未找到要生成的 Gateway Profile。");
  return createJosimGatewayGenerationPreview(workspace, profile);
}

export async function generateJosimGatewayProject(input: GenerateJosimGatewayProjectInput): Promise<GeneratedGatewayProjectReport> {
  return writeJosimGatewayGeneration(await previewJosimGatewayProject(input));
}

export async function createNetworkFlowView(input: CreateNetworkFlowViewInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  network.views.push(networkFlowViewFromInput(input, createNetworkId("flow")));
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function updateNetworkFlowView(input: UpdateNetworkFlowViewInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  const index = network.views.findIndex((view) => view.id === input.viewId);
  if (index < 0) throw new Error("未找到要更新的数据流视图。");
  network.views[index] = networkFlowViewFromInput(input, input.viewId);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

export async function deleteNetworkFlowView(input: DeleteNetworkFlowViewInput): Promise<WorkspaceView> {
  const root = resolve(input.workspaceRoot);
  const network = await readNetworkMap(root);
  if (!network.views.some((view) => view.id === input.viewId)) throw new Error("未找到要删除的数据流视图。");
  network.views = network.views.filter((view) => view.id !== input.viewId);
  await writeNetworkMap(root, network);
  return scanWorkspace(root);
}

type NoteSourceTarget = {
  header: string;
  lineIndex: number;
  targetKind: "type" | "field" | "enum-value";
  declarationKind?: WorkspaceTypeView["kind"];
  declarationName?: string;
};

function findNoteTarget(workspace: WorkspaceView, targetId: string): NoteSourceTarget | null {
  for (const type of workspace.types) {
    if (type.id === targetId) {
      return findTypeDeclarationLine(type);
    }
    const field = type.fields.find((item) => item.id === targetId);
    if (field?.location?.line) return { header: type.file, lineIndex: field.location.line - 1, targetKind: "field" };
    const enumValue = type.values.find((item) => item.id === targetId);
    if (enumValue?.location?.line) return { header: type.file, lineIndex: enumValue.location.line - 1, targetKind: "enum-value" };
  }
  return null;
}

function findTypeDeclarationLine(type: WorkspaceTypeView): NoteSourceTarget | null {
  return { header: type.file, lineIndex: -1, targetKind: "type", declarationKind: type.kind, declarationName: type.name };
}

async function syncNoteToSource(root: string, target: NoteSourceTarget, note: string): Promise<void> {
  const header = assertWorkspaceFile(root, target.header);
  const content = await readEditableHeaderContent(header);
  const lines = content.split(/\r?\n/);
  let lineIndex = target.lineIndex;
  if (lineIndex < 0 && target.declarationKind && target.declarationName) {
    lineIndex = findDeclarationLineIndex(lines, target.declarationKind, target.declarationName);
  }
  if (lineIndex < 0) throw new Error("该对象缺少源码位置，暂不能同步注释到 Header。");
  if (lineIndex >= lines.length) throw new Error("注释同步目标行超出 Header 范围。");

  if (target.targetKind === "field") {
    const existingBlock = commentBlockBefore(lines, lineIndex);
    if (existingBlock) {
      lines.splice(existingBlock.start, existingBlock.end - existingBlock.start);
      lineIndex -= existingBlock.end - existingBlock.start;
    }
    const current = lines[lineIndex] ?? "";
    const { code } = splitInlineLineComment(current);
    lines[lineIndex] = note ? `${code} // ${note.replace(/\r?\n/g, " ").trim()}` : code;
    await atomicWriteFile(header, lines.join("\n"));
    return;
  }

  const indent = lines[lineIndex]?.match(/^\s*/)?.[0] ?? "";
  const existingBlock = commentBlockBefore(lines, lineIndex);
  const commentStart = existingBlock?.start ?? lineIndex;
  const commentLines = note
    ? note.split(/\r?\n/).map((line) => `${indent}/// ${BRIEF_COMMENT_TAG} ${line.trimEnd()}`)
    : [];
  lines.splice(commentStart, (existingBlock?.end ?? lineIndex) - commentStart, ...commentLines);
  await atomicWriteFile(header, lines.join("\n"));
}

function findDeclarationLineIndex(lines: string[], kind: WorkspaceTypeView["kind"], name: string): number {
  const escapedName = escapeRegExp(name);
  const pattern = kind === "struct"
    ? new RegExp(`\\bstruct\\s+${escapedName}\\b`)
    : new RegExp(`\\benum\\s+(?:class\\s+)?${escapedName}\\b`);
  return lines.findIndex((line) => pattern.test(line));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
