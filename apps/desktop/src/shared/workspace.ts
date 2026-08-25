export interface WorkspaceFieldView {
  id: string;
  name: string;
  type: string;
  canonicalType?: string;
  bitField?: boolean;
  initializer?: string;
  note?: string;
  location?: { file: string; line: number; column: number };
}

export interface WorkspaceEnumValueView {
  id: string;
  name: string;
  value?: number;
  note?: string;
  location?: { file: string; line: number; column: number };
}

export interface WorkspaceFieldLayoutView {
  fieldId: string;
  name: string;
  type: string;
  offset?: number;
  size?: number;
  alignment?: number;
  paddingBefore: number;
  paddingAfter: number;
  supported: boolean;
  reason?: string;
}

export interface WorkspaceMemoryLayoutView {
  size?: number;
  alignment?: number;
  dataSize: number;
  paddingBytes: number;
  partial: boolean;
  pack?: number;
  source: "estimated";
  fields: WorkspaceFieldLayoutView[];
}

export interface WorkspaceTypeView {
  id: string;
  kind: "struct" | "enum";
  name: string;
  qualifiedName: string;
  file: string;
  note?: string;
  dataFlow?: WorkspaceDataFlowMetadata;
  pack?: number;
  underlyingType?: string;
  location?: { file: string; line: number; column: number };
  layout?: WorkspaceMemoryLayoutView;
  fields: WorkspaceFieldView[];
  values: WorkspaceEnumValueView[];
}

export interface WorkspaceDataFlowMetadata {
  producers: string[];
  consumers: string[];
}

export type NetworkNodeKind =
  | "simulator"
  | "model"
  | "service"
  | "gateway"
  | "storage"
  | "visualization"
  | "hardware"
  | "external"
  | "other";

export type NetworkTransportKind = "udp" | "tcp" | "dds" | "shared-memory" | "file" | "mq" | "custom" | "manual";

export type ProtocolBindingCriticality = "low" | "normal" | "high" | "critical";

export type TopicMatchMode = "exact" | "prefix";
export type TopicWireFormat = "raw-struct" | "protovault-framed-v1";
export type TopicOverflowPolicy = "latest" | "drop-oldest" | "drop-newest" | "reject";
export type DataContractStatus = "draft" | "review" | "approved" | "deprecated";
export type DataContractCompatibility = "exact" | "backward" | "forward" | "full";
export type GatewayTopicDirection = "receive" | "publish" | "both";
export type GatewayMode = "communication-only" | "simulation-federate";
export type JOSimIntegrationMode = "package" | "source";
export type ClientTransportKind = "zmq";
export type TransportEndpointMode = "bind" | "connect";

export interface WorkspaceNetworkNodeView {
  id: string;
  name: string;
  kind: NetworkNodeKind;
  role?: string;
  subsystem?: string;
  host?: string;
  process?: string;
  hardwareProfile?: string;
  softwareProfile?: string;
  notes?: string;
  outgoingLinkCount: number;
  incomingLinkCount: number;
  outgoingBandwidthBps: number;
  incomingBandwidthBps: number;
}

export interface WorkspaceNetworkLinkView {
  id: string;
  name: string;
  fromNodeId: string;
  toNodeId: string;
  fromNodeName?: string;
  toNodeName?: string;
  transport: NetworkTransportKind;
  endpoint?: string;
  latencyBudgetMs?: number;
  bandwidthLimitMbps?: number;
  critical: boolean;
  notes?: string;
  bindingCount: number;
  estimatedBandwidthBps: number;
}

export interface WorkspaceProtocolBindingView {
  id: string;
  name: string;
  linkId: string;
  linkName?: string;
  typeId: string;
  topicId?: string;
  topicName?: string;
  topicPath?: string;
  protocolName?: string;
  dataName?: string;
  frequencyHz: number;
  batchSize: number;
  peakMultiplier: number;
  payloadSize?: number;
  estimatedBandwidthBps: number;
  criticality: ProtocolBindingCriticality;
  notes?: string;
}

export interface WorkspaceTopicView {
  id: string;
  name: string;
  topicPath: string;
  typeId: string;
  semanticName: string;
  contractVersion: string;
  status: DataContractStatus;
  compatibility: DataContractCompatibility;
  owner?: string;
  unitSystem?: string;
  coordinateFrame?: string;
  timeSemantics?: string;
  publicationPeriodMs: number;
  cacheTtlMs: number;
  supersedesContractId?: string;
  protocolName?: string;
  matchMode: TopicMatchMode;
  wireFormat: TopicWireFormat;
  queueDepth: number;
  overflowPolicy: TopicOverflowPolicy;
  schemaHash?: string;
  eligible: boolean;
  diagnostics: string[];
  notes?: string;
}

export interface WorkspaceGatewayTopicSelection {
  topicId: string;
  direction: GatewayTopicDirection;
}

export interface WorkspaceGatewayProfileView {
  id: string;
  name: string;
  nodeId?: string;
  nodeName?: string;
  projectName: string;
  dllName: string;
  cppNamespace: string;
  outputDirectory: string;
  josimRoot: string;
  integrationMode: JOSimIntegrationMode;
  gatewayMode: GatewayMode;
  subscriberName: string;
  workerThreads: number;
  topicSelections: WorkspaceGatewayTopicSelection[];
  updatedAt?: string;
}

export interface WorkspaceClientLibraryProfileView {
  id: string;
  name: string;
  nodeId?: string;
  nodeName?: string;
  projectName: string;
  libraryName: string;
  apiPrefix: string;
  outputDirectory: string;
  transport: ClientTransportKind;
  publishEndpoint: string;
  publishMode: TransportEndpointMode;
  subscribeEndpoint: string;
  subscribeMode: TransportEndpointMode;
  ioThreads: number;
  topicSelections: WorkspaceGatewayTopicSelection[];
  updatedAt?: string;
}

export type ProtocolOntologyObjectKind = "data-structure" | "data-contract" | "network-node" | "network-link" | "gateway-profile" | "client-library-profile" | "transport-adapter";
export type ProtocolOntologyRelationKind = "binds-type" | "carried-by" | "publishes" | "subscribes" | "deployed-to" | "uses-transport" | "supersedes";

export interface WorkspaceProtocolOntologyObjectView {
  id: string;
  kind: ProtocolOntologyObjectKind;
  name: string;
  status?: string;
  version?: string;
}

export interface WorkspaceProtocolOntologyRelationView {
  id: string;
  kind: ProtocolOntologyRelationKind;
  fromId: string;
  toId: string;
}

export interface WorkspaceProtocolOntologyView {
  objects: WorkspaceProtocolOntologyObjectView[];
  relations: WorkspaceProtocolOntologyRelationView[];
}

export type ProjectTopologyParticipantKind = "josim-gateway" | "c-client";

export interface WorkspaceProjectTopologyParticipantView {
  id: string;
  profileId: string;
  kind: ProjectTopologyParticipantKind;
  name: string;
  projectName: string;
  transport: string;
  publishEndpoint?: string;
  subscribeEndpoint?: string;
  publishTopicIds: string[];
  subscribeTopicIds: string[];
}

export interface WorkspaceProjectTopologyFlowView {
  id: string;
  contractId: string;
  contractName: string;
  topicPath: string;
  typeId: string;
  typeName?: string;
  publisherProjectId: string;
  publisherProjectName: string;
  subscriberProjectId: string;
  subscriberProjectName: string;
  transport: string;
  publicationPeriodMs: number;
  payloadSize?: number;
  estimatedBandwidthBps: number;
  requiresBridge: boolean;
}

export interface WorkspaceProjectTopologyIssueView {
  id: string;
  kind: "no-project" | "no-publisher" | "no-subscriber" | "transport-bridge";
  message: string;
  contractId?: string;
  projectIds: string[];
}

export interface WorkspaceProjectTopologyView {
  participants: WorkspaceProjectTopologyParticipantView[];
  flows: WorkspaceProjectTopologyFlowView[];
  issues: WorkspaceProjectTopologyIssueView[];
}

export interface WorkspaceFlowView {
  id: string;
  name: string;
  description?: string;
  filter?: string;
  source: "manual" | "derived" | "ai";
}

export interface WorkspaceNetworkMapView {
  schemaVersion: 2;
  nodes: WorkspaceNetworkNodeView[];
  links: WorkspaceNetworkLinkView[];
  bindings: WorkspaceProtocolBindingView[];
  topics: WorkspaceTopicView[];
  gatewayProfiles: WorkspaceGatewayProfileView[];
  clientLibraryProfiles: WorkspaceClientLibraryProfileView[];
  views: WorkspaceFlowView[];
  projectTopology: WorkspaceProjectTopologyView;
  ontology?: WorkspaceProtocolOntologyView;
  updatedAt?: string;
}

export interface WorkspaceFileView {
  path: string;
  relativePath: string;
  includes: string[];
  content: string;
  contentHash: string;
  encoding: WorkspaceHeaderEncoding;
}

export type WorkspaceHeaderEncoding = "utf8" | "utf8-bom" | "gb18030" | "unknown";

export interface WorkspaceDirectoryView {
  path: string;
  relativePath: string;
}

export interface WorkspaceView {
  name: string;
  rootPath: string;
  metadataPath?: string;
  /**
   * Extra include directories configured for this workspace only. They are
   * passed to Clang as -I paths but are not treated as workspace source files.
   */
  additionalIncludePaths: string[];
  directories: WorkspaceDirectoryView[];
  files: WorkspaceFileView[];
  types: WorkspaceTypeView[];
  network: WorkspaceNetworkMapView;
  diagnostics: WorkspaceDiagnostic[];
  scanner: string;
  index?: {
    engine: "sqlite" | "memory";
    path?: string;
    cacheHits: number;
    parsedHeaders: number;
    cachedHeaderCount: number;
    activeIdentityCount: number;
  };
}

export interface GitStatusEntry {
  path: string;
  indexStatus: string;
  workingTreeStatus: string;
}

export interface GitWorkspaceStatus {
  isRepository: boolean;
  repositoryRoot?: string;
  workspaceRelativePath?: string;
  currentBranch?: string;
  headCommit?: string;
  headShortCommit?: string;
  latestTag?: string;
  isDirty: boolean;
  hasConflicts: boolean;
  entries: GitStatusEntry[];
  message?: string;
}

export interface GitBranchInfo {
  name: string;
  current: boolean;
  commit?: string;
}

export interface GitTagInfo {
  name: string;
  commit?: string;
  subject?: string;
  createdAt?: string;
}

export type GitDiffSide = "working-tree" | "index" | "commit";

export interface GitPathInput {
  workspaceRoot: string;
  path: string;
}

export interface GitDiffInput extends GitPathInput {
  side: GitDiffSide;
  commit?: string;
}

export interface GitWorkspaceInput {
  workspaceRoot: string;
}

export interface GitCommitInput {
  workspaceRoot: string;
  message: string;
}

export interface GitCheckoutBranchInput {
  workspaceRoot: string;
  branchName: string;
}

export interface GitCreateBranchInput {
  workspaceRoot: string;
  branchName: string;
  checkout?: boolean;
}

export interface GitFileDiff {
  path: string;
  side: GitDiffSide;
  commit?: string;
  status: GitStatusEntry;
  oldLabel: string;
  newLabel: string;
  oldContent: string;
  newContent: string;
  binary: boolean;
}

export interface GitCommitFileChange {
  path: string;
  status: string;
  oldPath?: string;
}

export interface GitCommitGraphEntry {
  hash: string;
  shortHash: string;
  subject: string;
  author?: string;
  relativeDate?: string;
  refs: string[];
  current: boolean;
  changeCount: number;
  changes: GitCommitFileChange[];
}

export interface GitOperationResult {
  status: GitWorkspaceStatus;
  branches?: GitBranchInfo[];
  tags?: GitTagInfo[];
  message: string;
}

export interface WorkspaceDiagnostic {
  severity: "error" | "warning";
  message: string;
  file?: string;
  line?: number;
  column?: number;
}

export interface WorkspaceScanProgress {
  phase: "discover" | "read" | "parse" | "metadata" | "done";
  message: string;
  current: number;
  total: number;
  file?: string;
}

export interface WorkspaceExternalChange {
  workspaceRoot: string;
  changedPath?: string;
  relativePath?: string;
  detectedAt: string;
}

export interface CreateHeaderInput {
  workspaceRoot: string;
  relativePath: string;
}

export interface CreateStructInput {
  workspaceRoot: string;
  headerPath: string;
  structName: string;
}

export interface CreateEnumInput {
  workspaceRoot: string;
  headerPath: string;
  enumName: string;
}

export interface RenameHeaderInput {
  workspaceRoot: string;
  headerPath: string;
  newRelativePath: string;
}

export interface DeleteHeaderInput {
  workspaceRoot: string;
  headerPath: string;
}

export interface UpdateHeaderContentInput {
  workspaceRoot: string;
  headerPath: string;
  content: string;
  expectedHash?: string;
}

export interface ConvertWorkspaceHeadersToUtf8Input {
  workspaceRoot: string;
}

export interface WorkspaceEncodingConversionResult {
  workspace: WorkspaceView;
  convertedPaths: string[];
  skippedCount: number;
  failed: Array<{ relativePath: string; message: string }>;
}

export interface UpdateHeaderIncludesInput {
  workspaceRoot: string;
  headerPath: string;
  includeRelativePaths: string[];
}

export interface UpdateWorkspaceIncludePathsInput {
  workspaceRoot: string;
  includePaths: string[];
}

export interface RenameStructInput {
  workspaceRoot: string;
  typeId: string;
  structName: string;
}

export interface DeleteStructInput {
  workspaceRoot: string;
  typeId: string;
}

export interface RenameEnumInput {
  workspaceRoot: string;
  typeId: string;
  enumName: string;
}

export interface DeleteEnumInput {
  workspaceRoot: string;
  typeId: string;
}

export interface AddFieldInput {
  workspaceRoot: string;
  typeId: string;
  fieldType: string;
  fieldName: string;
  initializer?: string;
}

export interface FieldTemplateInput {
  fieldType: string;
  fieldName: string;
  initializer?: string;
  note?: string;
}

export interface PasteFieldsInput {
  workspaceRoot: string;
  typeId: string;
  fields: FieldTemplateInput[];
}

export interface ReorderFieldsInput {
  workspaceRoot: string;
  typeId: string;
  orderedFieldIds: string[];
}

export interface ReorderStructsInput {
  workspaceRoot: string;
  headerPath: string;
  orderedStructIds: string[];
}

export interface UpdateFieldInput {
  workspaceRoot: string;
  typeId: string;
  fieldId: string;
  fieldType: string;
  fieldName: string;
  initializer?: string;
}

export interface DeleteFieldInput {
  workspaceRoot: string;
  typeId: string;
  fieldId: string;
}

export interface AddEnumValueInput {
  workspaceRoot: string;
  typeId: string;
  valueName: string;
  value?: number;
}

export interface UpdateEnumValueInput {
  workspaceRoot: string;
  typeId: string;
  valueId: string;
  valueName: string;
  value?: number;
}

export interface DeleteEnumValueInput {
  workspaceRoot: string;
  typeId: string;
  valueId: string;
}

export interface UpdateNoteInput {
  workspaceRoot: string;
  targetId: string;
  note: string;
}

export interface UpdateDataFlowInput {
  workspaceRoot: string;
  typeId: string;
  producers: string[];
  consumers: string[];
}

export interface CreateNetworkNodeInput {
  workspaceRoot: string;
  name: string;
  kind: NetworkNodeKind;
  role?: string;
  subsystem?: string;
  host?: string;
  process?: string;
  hardwareProfile?: string;
  softwareProfile?: string;
  notes?: string;
}

export interface UpdateNetworkNodeInput extends CreateNetworkNodeInput {
  nodeId: string;
}

export interface DeleteNetworkNodeInput {
  workspaceRoot: string;
  nodeId: string;
}

export interface CreateNetworkLinkInput {
  workspaceRoot: string;
  name: string;
  fromNodeId: string;
  toNodeId: string;
  transport: NetworkTransportKind;
  endpoint?: string;
  latencyBudgetMs?: number;
  bandwidthLimitMbps?: number;
  critical?: boolean;
  notes?: string;
}

export interface UpdateNetworkLinkInput extends CreateNetworkLinkInput {
  linkId: string;
}

export interface DeleteNetworkLinkInput {
  workspaceRoot: string;
  linkId: string;
}

export interface CreateProtocolBindingInput {
  workspaceRoot: string;
  name: string;
  linkId: string;
  typeId: string;
  topicId?: string;
  dataName?: string;
  frequencyHz?: number;
  batchSize?: number;
  peakMultiplier?: number;
  criticality?: ProtocolBindingCriticality;
  notes?: string;
}

export interface UpdateProtocolBindingInput extends CreateProtocolBindingInput {
  bindingId: string;
}

export interface DeleteProtocolBindingInput {
  workspaceRoot: string;
  bindingId: string;
}

export interface CreateTopicInput {
  workspaceRoot: string;
  name: string;
  topicPath: string;
  typeId: string;
  semanticName?: string;
  contractVersion?: string;
  status?: DataContractStatus;
  compatibility?: DataContractCompatibility;
  owner?: string;
  unitSystem?: string;
  coordinateFrame?: string;
  timeSemantics?: string;
  publicationPeriodMs?: number;
  cacheTtlMs?: number;
  supersedesContractId?: string;
  matchMode?: TopicMatchMode;
  wireFormat?: TopicWireFormat;
  queueDepth?: number;
  overflowPolicy?: TopicOverflowPolicy;
  notes?: string;
}

export interface UpdateTopicInput extends CreateTopicInput {
  topicId: string;
}

export interface DeleteTopicInput {
  workspaceRoot: string;
  topicId: string;
}

export interface CreateGatewayProfileInput {
  workspaceRoot: string;
  name: string;
  nodeId?: string;
  projectName: string;
  dllName: string;
  cppNamespace: string;
  outputDirectory: string;
  josimRoot: string;
  integrationMode?: JOSimIntegrationMode;
  gatewayMode?: GatewayMode;
  subscriberName: string;
  workerThreads?: number;
  topicSelections: WorkspaceGatewayTopicSelection[];
}

export interface UpdateGatewayProfileInput extends CreateGatewayProfileInput {
  profileId: string;
}

export interface DeleteGatewayProfileInput {
  workspaceRoot: string;
  profileId: string;
}

export interface GenerateJosimGatewayProjectInput {
  workspaceRoot: string;
  profileId: string;
}

export interface CreateClientLibraryProfileInput {
  workspaceRoot: string;
  name: string;
  nodeId?: string;
  projectName: string;
  libraryName: string;
  apiPrefix: string;
  outputDirectory: string;
  transport?: ClientTransportKind;
  publishEndpoint: string;
  publishMode?: TransportEndpointMode;
  subscribeEndpoint: string;
  subscribeMode?: TransportEndpointMode;
  ioThreads?: number;
  topicSelections: WorkspaceGatewayTopicSelection[];
}

export interface UpdateClientLibraryProfileInput extends CreateClientLibraryProfileInput {
  profileId: string;
}

export interface DeleteClientLibraryProfileInput {
  workspaceRoot: string;
  profileId: string;
}

export interface GenerateClientLibraryProjectInput {
  workspaceRoot: string;
  profileId: string;
}

export interface ClientLibraryMockValidationStep {
  id: "configure" | "build" | "test";
  label: string;
  status: "passed" | "failed" | "skipped";
  durationMs: number;
  command: string;
  output: string;
}

export interface ClientLibraryMockValidationReport {
  profileId: string;
  projectName: string;
  outputPath: string;
  buildPath: string;
  passed: boolean;
  startedAt: string;
  completedAt: string;
  steps: ClientLibraryMockValidationStep[];
  summary: string;
}

export interface GatewayGenerationFile {
  relativePath: string;
  ownership: "generated" | "user";
  content: string;
}

export interface GatewayGenerationPreview {
  profileId: string;
  projectName: string;
  outputPath: string;
  ready: boolean;
  diagnostics: Array<{ severity: "error" | "warning" | "info"; message: string }>;
  files: GatewayGenerationFile[];
  selectedTopicCount: number;
  receiveTopicCount: number;
  publishTopicCount: number;
}

export interface GeneratedGatewayProjectReport extends GatewayGenerationPreview {
  generatedAt: string;
  writtenFiles: string[];
  preservedUserFiles: string[];
}

export type ClientLibraryGenerationPreview = GatewayGenerationPreview;
export type GeneratedClientLibraryProjectReport = GeneratedGatewayProjectReport;

export interface CreateNetworkFlowViewInput {
  workspaceRoot: string;
  name: string;
  description?: string;
  filter?: string;
  source?: WorkspaceFlowView["source"];
}

export interface UpdateNetworkFlowViewInput extends CreateNetworkFlowViewInput {
  viewId: string;
}

export interface DeleteNetworkFlowViewInput {
  workspaceRoot: string;
  viewId: string;
}

export interface WorkspaceLintIssue {
  id: string;
  ruleId: string;
  severity: "error" | "warning" | "suggestion";
  message: string;
  targetId?: string;
  file?: string;
  line?: number;
  column?: number;
}

export interface WorkspaceLintReport {
  generatedAt: string;
  issueCount: number;
  errorCount: number;
  warningCount: number;
  suggestionCount: number;
  issues: WorkspaceLintIssue[];
}

export interface GenerateDocumentInput {
  workspaceRoot: string;
}

export interface GenerateNetworkReportInput {
  workspaceRoot: string;
  flowViewId?: string;
}

export interface GeneratedDocumentReport {
  generatedAt: string;
  path: string;
  relativePath: string;
  content: string;
}

export interface CreateBaselineTagInput {
  workspaceRoot: string;
  tagName: string;
  message?: string;
}

export interface ProtocolBaselineSummary {
  id: string;
  tagName: string;
  branch?: string;
  commit?: string;
  shortCommit?: string;
  createdAt: string;
  path: string;
  relativePath: string;
  typeCount: number;
  fileCount: number;
  networkNodeCount: number;
  networkLinkCount: number;
  protocolBindingCount: number;
}

export type SemanticChangeKind =
  | "type-added"
  | "type-removed"
  | "type-renamed"
  | "field-added"
  | "field-removed"
  | "field-renamed"
  | "field-type-changed"
  | "field-offset-changed"
  | "enum-value-added"
  | "enum-value-removed"
  | "enum-value-renamed"
  | "enum-value-number-changed"
  | "type-size-changed"
  | "network-node-added"
  | "network-node-removed"
  | "network-link-added"
  | "network-link-removed"
  | "network-link-bandwidth-changed"
  | "protocol-binding-added"
  | "protocol-binding-removed"
  | "protocol-binding-bandwidth-changed"
  | "flow-view-added"
  | "flow-view-removed";

export interface SemanticChange {
  id: string;
  kind: SemanticChangeKind;
  severity: "breaking" | "compatible" | "review";
  message: string;
  targetId?: string;
  before?: string | number;
  after?: string | number;
}

export interface GitSemanticDiffInput {
  workspaceRoot: string;
  baseRef?: string;
  baseBaselinePath?: string;
}

export interface SemanticDiffReport {
  generatedAt: string;
  baseBaseline?: ProtocolBaselineSummary;
  currentBaseline: ProtocolBaselineSummary;
  baseRef?: string;
  targetRef: string;
  changeCount: number;
  breakingCount: number;
  compatibleCount: number;
  reviewCount: number;
  changes: SemanticChange[];
}
