import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { AssistantAskInput, AssistantAskResponse, AssistantRuntimeStatus } from "../shared/assistant";
import type {
  AddFieldInput,
  AddEnumValueInput,
  ConvertWorkspaceHeadersToUtf8Input,
  CreateGatewayProfileInput,
  CreateClientLibraryProfileInput,
  CreateBaselineTagInput,
  CreateEnumInput,
  CreateHeaderInput,
  CreateNetworkLinkInput,
  CreateNetworkNodeInput,
  CreateNetworkFlowViewInput,
  CreateProtocolBindingInput,
  CreateTopicInput,
  CreateStructInput,
  DeleteEnumInput,
  DeleteEnumValueInput,
  DeleteGatewayProfileInput,
  DeleteClientLibraryProfileInput,
  DeleteFieldInput,
  DeleteHeaderInput,
  DeleteNetworkLinkInput,
  DeleteNetworkNodeInput,
  DeleteNetworkFlowViewInput,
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
  GitBranchInfo,
  GitCheckoutBranchInput,
  GitCommitInput,
  GitCommitGraphEntry,
  GitCreateBranchInput,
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
  ProtocolBaselineSummary,
  SemanticDiffReport,
  UpdateNetworkLinkInput,
  UpdateGatewayProfileInput,
  UpdateClientLibraryProfileInput,
  UpdateNetworkNodeInput,
  UpdateNetworkFlowViewInput,
  UpdateProtocolBindingInput,
  UpdateTopicInput,
  UpdateDataFlowInput,
  UpdateEnumValueInput,
  UpdateFieldInput,
  UpdateHeaderContentInput,
  UpdateHeaderIncludesInput,
  UpdateNoteInput,
  UpdateWorkspaceIncludePathsInput,
  WorkspaceExternalChange,
  WorkspaceScanProgress,
  WorkspaceLintReport,
  WorkspaceEncodingConversionResult,
  WorkspaceView
} from "../shared/workspace";

export interface ProtoVaultDesktopApi {
  health(): Promise<{ status: string; contractVersion: string }>;
  openSampleWorkspace(): Promise<WorkspaceView>;
  openWorkspace(): Promise<WorkspaceView | null>;
  scanWorkspace(workspaceRoot: string): Promise<WorkspaceView>;
  restoreLastWorkspace(): Promise<WorkspaceView | null>;
  pickIncludePath(workspaceRoot: string): Promise<string | null>;
  updateWorkspaceIncludePaths(input: UpdateWorkspaceIncludePathsInput): Promise<WorkspaceView>;
  convertWorkspaceHeadersToUtf8(input: ConvertWorkspaceHeadersToUtf8Input): Promise<WorkspaceEncodingConversionResult>;
  openFileLocation(input: { workspaceRoot: string; filePath: string }): Promise<boolean>;
  onScanProgress(listener: (progress: WorkspaceScanProgress) => void): () => void;
  onExternalChange(listener: (change: WorkspaceExternalChange) => void): () => void;
  createHeader(input: CreateHeaderInput): Promise<WorkspaceView>;
  createStruct(input: CreateStructInput): Promise<WorkspaceView>;
  createEnum(input: CreateEnumInput): Promise<WorkspaceView>;
  renameHeader(input: RenameHeaderInput): Promise<WorkspaceView>;
  deleteHeader(input: DeleteHeaderInput): Promise<WorkspaceView>;
  updateHeaderContent(input: UpdateHeaderContentInput): Promise<WorkspaceView>;
  updateHeaderIncludes(input: UpdateHeaderIncludesInput): Promise<WorkspaceView>;
  renameStruct(input: RenameStructInput): Promise<WorkspaceView>;
  deleteStruct(input: DeleteStructInput): Promise<WorkspaceView>;
  renameEnum(input: RenameEnumInput): Promise<WorkspaceView>;
  deleteEnum(input: DeleteEnumInput): Promise<WorkspaceView>;
  addField(input: AddFieldInput): Promise<WorkspaceView>;
  pasteFields(input: PasteFieldsInput): Promise<WorkspaceView>;
  reorderFields(input: ReorderFieldsInput): Promise<WorkspaceView>;
  reorderStructs(input: ReorderStructsInput): Promise<WorkspaceView>;
  updateField(input: UpdateFieldInput): Promise<WorkspaceView>;
  deleteField(input: DeleteFieldInput): Promise<WorkspaceView>;
  addEnumValue(input: AddEnumValueInput): Promise<WorkspaceView>;
  updateEnumValue(input: UpdateEnumValueInput): Promise<WorkspaceView>;
  deleteEnumValue(input: DeleteEnumValueInput): Promise<WorkspaceView>;
  updateNote(input: UpdateNoteInput): Promise<WorkspaceView>;
  updateDataFlow(input: UpdateDataFlowInput): Promise<WorkspaceView>;
  createNetworkNode(input: CreateNetworkNodeInput): Promise<WorkspaceView>;
  updateNetworkNode(input: UpdateNetworkNodeInput): Promise<WorkspaceView>;
  deleteNetworkNode(input: DeleteNetworkNodeInput): Promise<WorkspaceView>;
  createNetworkLink(input: CreateNetworkLinkInput): Promise<WorkspaceView>;
  updateNetworkLink(input: UpdateNetworkLinkInput): Promise<WorkspaceView>;
  deleteNetworkLink(input: DeleteNetworkLinkInput): Promise<WorkspaceView>;
  createProtocolBinding(input: CreateProtocolBindingInput): Promise<WorkspaceView>;
  updateProtocolBinding(input: UpdateProtocolBindingInput): Promise<WorkspaceView>;
  deleteProtocolBinding(input: DeleteProtocolBindingInput): Promise<WorkspaceView>;
  createTopic(input: CreateTopicInput): Promise<WorkspaceView>;
  updateTopic(input: UpdateTopicInput): Promise<WorkspaceView>;
  deleteTopic(input: DeleteTopicInput): Promise<WorkspaceView>;
  createGatewayProfile(input: CreateGatewayProfileInput): Promise<WorkspaceView>;
  updateGatewayProfile(input: UpdateGatewayProfileInput): Promise<WorkspaceView>;
  deleteGatewayProfile(input: DeleteGatewayProfileInput): Promise<WorkspaceView>;
  previewJosimGatewayProject(input: GenerateJosimGatewayProjectInput): Promise<GatewayGenerationPreview>;
  generateJosimGatewayProject(input: GenerateJosimGatewayProjectInput): Promise<GeneratedGatewayProjectReport>;
  createClientLibraryProfile(input: CreateClientLibraryProfileInput): Promise<WorkspaceView>;
  updateClientLibraryProfile(input: UpdateClientLibraryProfileInput): Promise<WorkspaceView>;
  deleteClientLibraryProfile(input: DeleteClientLibraryProfileInput): Promise<WorkspaceView>;
  previewClientLibraryProject(input: GenerateClientLibraryProjectInput): Promise<ClientLibraryGenerationPreview>;
  generateClientLibraryProject(input: GenerateClientLibraryProjectInput): Promise<GeneratedClientLibraryProjectReport>;
  validateClientLibraryProject(input: GenerateClientLibraryProjectInput): Promise<ClientLibraryMockValidationReport>;
  createNetworkFlowView(input: CreateNetworkFlowViewInput): Promise<WorkspaceView>;
  updateNetworkFlowView(input: UpdateNetworkFlowViewInput): Promise<WorkspaceView>;
  deleteNetworkFlowView(input: DeleteNetworkFlowViewInput): Promise<WorkspaceView>;
  lint(workspaceRoot: string): Promise<WorkspaceLintReport>;
  generateDocument(input: GenerateDocumentInput): Promise<GeneratedDocumentReport>;
  generateNetworkReport(input: GenerateNetworkReportInput): Promise<GeneratedDocumentReport>;
  gitStatus(workspaceRoot: string): Promise<GitWorkspaceStatus>;
  gitBranches(workspaceRoot: string): Promise<GitBranchInfo[]>;
  gitTags(workspaceRoot: string): Promise<GitTagInfo[]>;
  gitCommitGraph(workspaceRoot: string): Promise<GitCommitGraphEntry[]>;
  gitFileDiff(input: GitDiffInput): Promise<GitFileDiff>;
  stageGitPath(input: GitPathInput): Promise<GitOperationResult>;
  unstageGitPath(input: GitPathInput): Promise<GitOperationResult>;
  stageGitWorkspace(input: GitWorkspaceInput): Promise<GitOperationResult>;
  unstageGitWorkspace(input: GitWorkspaceInput): Promise<GitOperationResult>;
  commitGit(input: GitCommitInput): Promise<GitOperationResult>;
  checkoutGitBranch(input: GitCheckoutBranchInput): Promise<GitOperationResult>;
  createGitBranch(input: GitCreateBranchInput): Promise<GitOperationResult>;
  createBaselineTag(input: CreateBaselineTagInput): Promise<ProtocolBaselineSummary>;
  semanticDiff(input: GitSemanticDiffInput): Promise<SemanticDiffReport>;
  assistantStatus(): Promise<AssistantRuntimeStatus>;
  askAssistant(input: AssistantAskInput): Promise<AssistantAskResponse>;
}

contextBridge.exposeInMainWorld("protoVault", {
  health: () => ipcRenderer.invoke("service:health"),
  openSampleWorkspace: () => ipcRenderer.invoke("workspace:open-sample"),
  openWorkspace: () => ipcRenderer.invoke("workspace:open"),
  scanWorkspace: (workspaceRoot) => ipcRenderer.invoke("workspace:scan", workspaceRoot),
  restoreLastWorkspace: () => ipcRenderer.invoke("workspace:restore-last"),
  pickIncludePath: (workspaceRoot) => ipcRenderer.invoke("workspace:pick-include-path", workspaceRoot),
  updateWorkspaceIncludePaths: (input) => ipcRenderer.invoke("workspace:update-include-paths", input),
  convertWorkspaceHeadersToUtf8: (input) => ipcRenderer.invoke("workspace:convert-headers-utf8", input),
  openFileLocation: (input) => ipcRenderer.invoke("workspace:open-file-location", input),
  onScanProgress: (listener) => {
    const wrapped = (_event: IpcRendererEvent, progress: WorkspaceScanProgress): void => listener(progress);
    ipcRenderer.on("workspace:scan-progress", wrapped);
    return () => ipcRenderer.removeListener("workspace:scan-progress", wrapped);
  },
  onExternalChange: (listener) => {
    const wrapped = (_event: IpcRendererEvent, change: WorkspaceExternalChange): void => listener(change);
    ipcRenderer.on("workspace:external-change", wrapped);
    return () => ipcRenderer.removeListener("workspace:external-change", wrapped);
  },
  createHeader: (input) => ipcRenderer.invoke("protocol:create-header", input),
  createStruct: (input) => ipcRenderer.invoke("protocol:create-struct", input),
  createEnum: (input) => ipcRenderer.invoke("protocol:create-enum", input),
  renameHeader: (input) => ipcRenderer.invoke("protocol:rename-header", input),
  deleteHeader: (input) => ipcRenderer.invoke("protocol:delete-header", input),
  updateHeaderContent: (input) => ipcRenderer.invoke("protocol:update-header-content", input),
  updateHeaderIncludes: (input) => ipcRenderer.invoke("protocol:update-header-includes", input),
  renameStruct: (input) => ipcRenderer.invoke("protocol:rename-struct", input),
  deleteStruct: (input) => ipcRenderer.invoke("protocol:delete-struct", input),
  renameEnum: (input) => ipcRenderer.invoke("protocol:rename-enum", input),
  deleteEnum: (input) => ipcRenderer.invoke("protocol:delete-enum", input),
  addField: (input) => ipcRenderer.invoke("protocol:add-field", input),
  pasteFields: (input) => ipcRenderer.invoke("protocol:paste-fields", input),
  reorderFields: (input) => ipcRenderer.invoke("protocol:reorder-fields", input),
  reorderStructs: (input) => ipcRenderer.invoke("protocol:reorder-structs", input),
  updateField: (input) => ipcRenderer.invoke("protocol:update-field", input),
  deleteField: (input) => ipcRenderer.invoke("protocol:delete-field", input),
  addEnumValue: (input) => ipcRenderer.invoke("protocol:add-enum-value", input),
  updateEnumValue: (input) => ipcRenderer.invoke("protocol:update-enum-value", input),
  deleteEnumValue: (input) => ipcRenderer.invoke("protocol:delete-enum-value", input),
  updateNote: (input) => ipcRenderer.invoke("protocol:update-note", input),
  updateDataFlow: (input) => ipcRenderer.invoke("protocol:update-data-flow", input),
  createNetworkNode: (input) => ipcRenderer.invoke("network:create-node", input),
  updateNetworkNode: (input) => ipcRenderer.invoke("network:update-node", input),
  deleteNetworkNode: (input) => ipcRenderer.invoke("network:delete-node", input),
  createNetworkLink: (input) => ipcRenderer.invoke("network:create-link", input),
  updateNetworkLink: (input) => ipcRenderer.invoke("network:update-link", input),
  deleteNetworkLink: (input) => ipcRenderer.invoke("network:delete-link", input),
  createProtocolBinding: (input) => ipcRenderer.invoke("network:create-binding", input),
  updateProtocolBinding: (input) => ipcRenderer.invoke("network:update-binding", input),
  deleteProtocolBinding: (input) => ipcRenderer.invoke("network:delete-binding", input),
  createTopic: (input) => ipcRenderer.invoke("network:create-topic", input),
  updateTopic: (input) => ipcRenderer.invoke("network:update-topic", input),
  deleteTopic: (input) => ipcRenderer.invoke("network:delete-topic", input),
  createGatewayProfile: (input) => ipcRenderer.invoke("josim:create-profile", input),
  updateGatewayProfile: (input) => ipcRenderer.invoke("josim:update-profile", input),
  deleteGatewayProfile: (input) => ipcRenderer.invoke("josim:delete-profile", input),
  previewJosimGatewayProject: (input) => ipcRenderer.invoke("josim:preview-project", input),
  generateJosimGatewayProject: (input) => ipcRenderer.invoke("josim:generate-project", input),
  createClientLibraryProfile: (input) => ipcRenderer.invoke("client-library:create-profile", input),
  updateClientLibraryProfile: (input) => ipcRenderer.invoke("client-library:update-profile", input),
  deleteClientLibraryProfile: (input) => ipcRenderer.invoke("client-library:delete-profile", input),
  previewClientLibraryProject: (input) => ipcRenderer.invoke("client-library:preview-project", input),
  generateClientLibraryProject: (input) => ipcRenderer.invoke("client-library:generate-project", input),
  validateClientLibraryProject: (input) => ipcRenderer.invoke("client-library:validate-mock", input),
  createNetworkFlowView: (input) => ipcRenderer.invoke("network:create-flow-view", input),
  updateNetworkFlowView: (input) => ipcRenderer.invoke("network:update-flow-view", input),
  deleteNetworkFlowView: (input) => ipcRenderer.invoke("network:delete-flow-view", input),
  lint: (workspaceRoot) => ipcRenderer.invoke("protocol:lint", workspaceRoot),
  generateDocument: (input) => ipcRenderer.invoke("protocol:generate-document", input),
  generateNetworkReport: (input) => ipcRenderer.invoke("network:generate-report", input),
  gitStatus: (workspaceRoot) => ipcRenderer.invoke("git:status", workspaceRoot),
  gitBranches: (workspaceRoot) => ipcRenderer.invoke("git:branches", workspaceRoot),
  gitTags: (workspaceRoot) => ipcRenderer.invoke("git:tags", workspaceRoot),
  gitCommitGraph: (workspaceRoot) => ipcRenderer.invoke("git:commit-graph", workspaceRoot),
  gitFileDiff: (input) => ipcRenderer.invoke("git:diff-file", input),
  stageGitPath: (input) => ipcRenderer.invoke("git:stage-path", input),
  unstageGitPath: (input) => ipcRenderer.invoke("git:unstage-path", input),
  stageGitWorkspace: (input) => ipcRenderer.invoke("git:stage-workspace", input),
  unstageGitWorkspace: (input) => ipcRenderer.invoke("git:unstage-workspace", input),
  commitGit: (input) => ipcRenderer.invoke("git:commit", input),
  checkoutGitBranch: (input) => ipcRenderer.invoke("git:checkout-branch", input),
  createGitBranch: (input) => ipcRenderer.invoke("git:create-branch", input),
  createBaselineTag: (input) => ipcRenderer.invoke("git:create-baseline-tag", input),
  semanticDiff: (input) => ipcRenderer.invoke("git:semantic-diff", input),
  assistantStatus: () => ipcRenderer.invoke("assistant:status"),
  askAssistant: (input) => ipcRenderer.invoke("assistant:ask", input)
} satisfies ProtoVaultDesktopApi);
