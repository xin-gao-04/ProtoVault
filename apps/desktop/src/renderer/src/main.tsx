import React from "react";
import ReactDOM from "react-dom/client";
import type {
  GeneratedDocumentReport,
  ClientLibraryGenerationPreview,
  ClientLibraryMockValidationReport,
  GatewayGenerationPreview,
  GatewayTopicDirection,
  GitBranchInfo,
  GitCommitGraphEntry,
  GitDiffSide,
  GitFileDiff,
  GitOperationResult,
  GitTagInfo,
  GitWorkspaceStatus,
  NetworkNodeKind,
  NetworkTransportKind,
  ProtocolBindingCriticality,
  DataContractStatus,
  DataContractCompatibility,
  ProtocolBaselineSummary,
  TopicMatchMode,
  TopicOverflowPolicy,
  TopicWireFormat,
  SemanticDiffReport,
  WorkspaceNetworkLinkView,
  WorkspaceNetworkNodeView,
  WorkspaceProtocolBindingView,
  WorkspaceTopicView,
  WorkspaceGatewayProfileView,
  WorkspaceClientLibraryProfileView,
  WorkspaceEnumValueView,
  WorkspaceExternalChange,
  WorkspaceFieldView,
  WorkspaceFileView,
  WorkspaceLintReport,
  WorkspaceMemoryLayoutView,
  WorkspaceScanProgress,
  WorkspaceTypeView,
  WorkspaceView
} from "../../shared/workspace";
import { APP_THEMES, graphThemeForAppTheme, type AppThemeId, type GraphThemePreset } from "./themes";
import { protocolGraphMotionPolicy, shouldSettleProtocolGraph } from "./graph-motion";
import { ProblemsPanel } from "./components/ProblemsPanel";
import { responsiveLayoutProfile, type ResponsiveLayoutProfile } from "./responsive-layout";
import "./styles.css";

const AssistantView = React.lazy(() => import("./components/AssistantView"));

type ProtocolTreeNode =
  | { id: string; kind: "folder"; name: string; relativePath: string; children: ProtocolTreeNode[] }
  | { id: string; kind: "file"; name: string; file: WorkspaceFileView; children: ProtocolTreeNode[] }
  | { id: string; kind: "type"; name: string; type: WorkspaceTypeView; children: ProtocolTreeNode[] }
  | { id: string; kind: "field"; name: string; parent: WorkspaceTypeView; field?: WorkspaceFieldView; enumValue?: WorkspaceEnumValueView };

type WorkspaceAction = "create-header" | "create-struct" | "create-enum" | "edit-header" | "edit-struct" | "edit-enum" | "add-field" | "edit-field" | "add-enum-value" | "edit-enum-value";
type WorkspaceTab =
  | { id: string; kind: "file"; title: string; filePath: string }
  | { id: string; kind: "type"; title: string; typeId: string }
  | { id: string; kind: "git-diff"; title: string; path: string; side: GitDiffSide; commit?: string };
type TabContextMenuState = { x: number; y: number; tab: WorkspaceTab; orderedTabs: WorkspaceTab[] };
type FieldTypeOption = { group: "composite" | "base"; value: string; label: string; detail?: string };
type DirtyStructuralEdit =
  | { kind: "field"; typeId: string; fieldId: string; fieldName: string; fieldType: string; fieldInitializer: string; savedFieldName: string; savedFieldType: string; savedFieldInitializer: string }
  | { kind: "enum-value"; typeId: string; valueId: string; valueName: string; valueNumber: string; savedValueName: string; savedValueNumber: string };
type CopiedFieldTemplate = { fieldType: string; fieldName: string; initializer?: string; note?: string };
type CenterViewMode = "workspace" | "graph" | "network" | "josim" | "git" | "manual";
type TopicStudioMode = "contracts" | "codegen" | "library";
type NavigationSnapshot = {
  centerViewMode: CenterViewMode;
  activeTabId: string | null;
  selectedFilePath: string | null;
  selectedTypeId: string | null;
  selectedMemberId: string | null;
  topicStudioMode: TopicStudioMode;
  topicId: string | null;
  gatewayProfileId: string | null;
  clientLibraryProfileId: string | null;
  graphSelectedNodeId: string | null;
};
type WorkspaceReportState =
  | { kind: "lint"; report: WorkspaceLintReport }
  | { kind: "document"; report: GeneratedDocumentReport }
  | { kind: "baseline"; report: ProtocolBaselineSummary }
  | { kind: "diff"; report: SemanticDiffReport };
type ConfirmDialogState = {
  title: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};
type PromptDialogState = ConfirmDialogState & {
  initialValue: string;
  placeholder?: string;
};
type ContextMenuState = {
  x: number;
  y: number;
  target:
    | { kind: "workspace" }
    | { kind: "folder"; relativePath: string }
    | { kind: "file"; file: WorkspaceFileView }
    | { kind: "type"; type: WorkspaceTypeView }
    | { kind: "field"; type: WorkspaceTypeView; field: WorkspaceFieldView }
    | { kind: "enum-value"; type: WorkspaceTypeView; value: WorkspaceEnumValueView };
};
type ProtocolGraphNode =
  | { id: string; kind: "file"; label: string; file: WorkspaceFileView; x: number; y: number; z: number; metrics: GraphNodeMetrics }
  | { id: string; kind: "struct" | "enum"; label: string; type: WorkspaceTypeView; x: number; y: number; z: number; metrics: GraphNodeMetrics }
  | { id: string; kind: "network-node"; label: string; networkNode: WorkspaceNetworkNodeView; x: number; y: number; z: number; metrics: GraphNodeMetrics }
  | { id: string; kind: "protocol-binding"; label: string; binding: WorkspaceProtocolBindingView; x: number; y: number; z: number; metrics: GraphNodeMetrics }
  | { id: string; kind: "producer" | "consumer"; label: string; x: number; y: number; z: number; metrics: GraphNodeMetrics };
type ProtocolGraphEdge = { id: string; from: string; to: string; label: string; kind: "contains" | "references" | "flow" };
type GraphSimNode = ProtocolGraphNode & { vx: number; vy: number; vz: number; radius: number; screenX: number; screenY: number; screenRadius: number };
type GraphSimEdge = ProtocolGraphEdge & { source: GraphSimNode; target: GraphSimNode };
type GraphRiskLevel = "normal" | "warning" | "critical";
type GraphNodeMetrics = {
  inboundReferences: number;
  outboundReferences: number;
  impactScore: number;
  diagnosticCount: number;
  metadataMissingCount: number;
  layoutRisk: GraphRiskLevel;
  layoutRiskLabel: string;
  paddingRatio: number;
};
type WorkspaceLayoutPreferences = {
  navigatorWidth: number;
  inspectorWidth: number;
  navigatorCollapsed: boolean;
  inspectorCollapsed: boolean;
  toolbarCollapsed: boolean;
};
const SUPPORTED_BASE_FIELD_TYPES = [
  "std::int8_t",
  "std::uint8_t",
  "std::int16_t",
  "std::uint16_t",
  "std::int32_t",
  "std::uint32_t",
  "std::int64_t",
  "std::uint64_t",
  "signed char",
  "unsigned char",
  "short",
  "unsigned short",
  "int",
  "unsigned int",
  "long",
  "unsigned long",
  "long long",
  "unsigned long long",
  "float",
  "double",
  "long double",
  "bool",
  "char",
  "char8_t",
  "char16_t",
  "char32_t",
  "wchar_t",
  "std::byte"
];
const MAX_NAVIGATION_HISTORY = 80;
const LAYOUT_STORAGE_KEY = "protovault:workspace-layout";

function useResponsiveLayoutProfile(): ResponsiveLayoutProfile {
  const [profile, setProfile] = React.useState(() => responsiveLayoutProfile(window.innerWidth, window.innerHeight));
  React.useEffect(() => {
    let frame = 0;
    const update = (): void => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const next = responsiveLayoutProfile(window.innerWidth, window.innerHeight);
        setProfile((current) => current.width === next.width && current.height === next.height ? current : next);
      });
    };
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      window.cancelAnimationFrame(frame);
    };
  }, []);
  return profile;
}

function readWorkspaceLayoutPreferences(): WorkspaceLayoutPreferences {
  const fallback: WorkspaceLayoutPreferences = {
    navigatorWidth: 340,
    inspectorWidth: 260,
    navigatorCollapsed: false,
    inspectorCollapsed: false,
    toolbarCollapsed: false
  };
  try {
    const stored = JSON.parse(window.localStorage.getItem(LAYOUT_STORAGE_KEY) ?? "{}") as Partial<WorkspaceLayoutPreferences>;
    return {
      navigatorWidth: typeof stored.navigatorWidth === "number" ? clamp(stored.navigatorWidth, 280, 560) : fallback.navigatorWidth,
      inspectorWidth: typeof stored.inspectorWidth === "number" ? clamp(stored.inspectorWidth, 220, 460) : fallback.inspectorWidth,
      navigatorCollapsed: stored.navigatorCollapsed === true,
      inspectorCollapsed: stored.inspectorCollapsed === true,
      toolbarCollapsed: stored.toolbarCollapsed === true
    };
  } catch {
    return fallback;
  }
}

function isTextEntryTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

function gitStatusLabel(status: GitWorkspaceStatus | null, tags: GitTagInfo[]): string {
  if (!status) return "Git 状态读取中…";
  if (!status.isRepository) return "非 Git 工作区";
  const branch = status.currentBranch ?? "detached";
  const dirty = status.isDirty ? ` · ${status.entries.length} 个改动` : " · clean";
  const tag = status.latestTag ?? tags[0]?.name;
  return `Git ${branch}${tag ? ` · ${tag}` : ""}${dirty}`;
}

function navigationSnapshotEquals(a: NavigationSnapshot | null, b: NavigationSnapshot | null): boolean {
  if (!a || !b) return a === b;
  return a.centerViewMode === b.centerViewMode
    && a.activeTabId === b.activeTabId
    && a.selectedFilePath === b.selectedFilePath
    && a.selectedTypeId === b.selectedTypeId
    && a.selectedMemberId === b.selectedMemberId
    && a.topicStudioMode === b.topicStudioMode
    && a.topicId === b.topicId
    && a.gatewayProfileId === b.gatewayProfileId
    && a.graphSelectedNodeId === b.graphSelectedNodeId;
}

function pushNavigationSnapshot(stack: NavigationSnapshot[], snapshot: NavigationSnapshot): NavigationSnapshot[] {
  const last = stack.at(-1);
  if (navigationSnapshotEquals(last ?? null, snapshot)) return stack;
  return [...stack, snapshot].slice(-MAX_NAVIGATION_HISTORY);
}

function useEventCallback<TArgs extends unknown[], TResult>(callback: (...args: TArgs) => TResult): (...args: TArgs) => TResult {
  const callbackRef = React.useRef(callback);
  React.useLayoutEffect(() => {
    callbackRef.current = callback;
  });
  return React.useCallback((...args: TArgs) => callbackRef.current(...args), []);
}

function App(): React.JSX.Element {
  const initialLayoutPreferences = React.useRef(readWorkspaceLayoutPreferences()).current;
  const responsiveLayout = useResponsiveLayoutProfile();
  const [health, setHealth] = React.useState("正在连接本地协议服务…");
  const [workspace, setWorkspace] = React.useState<WorkspaceView | null>(null);
  const [gitStatus, setGitStatus] = React.useState<GitWorkspaceStatus | null>(null);
  const [gitBranches, setGitBranches] = React.useState<GitBranchInfo[]>([]);
  const [gitTags, setGitTags] = React.useState<GitTagInfo[]>([]);
  const [gitCommitGraph, setGitCommitGraph] = React.useState<GitCommitGraphEntry[]>([]);
  const [gitDiffs, setGitDiffs] = React.useState<Record<string, GitFileDiff>>({});
  const [selectedGitCommitHash, setSelectedGitCommitHash] = React.useState<string | null>(null);
  const [selectedTypeId, setSelectedTypeId] = React.useState<string | null>(null);
  const [selectedFilePath, setSelectedFilePath] = React.useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = React.useState<string | null>(null);
  const [expandedNodeIds, setExpandedNodeIds] = React.useState<Set<string>>(new Set());
  const [treeSearchOpen, setTreeSearchOpen] = React.useState(false);
  const [treeSearchQuery, setTreeSearchQuery] = React.useState("");
  const [navigatorWidth, setNavigatorWidth] = React.useState(initialLayoutPreferences.navigatorWidth);
  const [inspectorWidth, setInspectorWidth] = React.useState(initialLayoutPreferences.inspectorWidth);
  const [navigatorCollapsed, setNavigatorCollapsed] = React.useState(initialLayoutPreferences.navigatorCollapsed);
  const [inspectorCollapsed, setInspectorCollapsed] = React.useState(initialLayoutPreferences.inspectorCollapsed);
  const [toolbarCollapsed, setToolbarCollapsed] = React.useState(initialLayoutPreferences.toolbarCollapsed);
  const [responsivePaneOverride, setResponsivePaneOverride] = React.useState<{ navigator: boolean | null; inspector: boolean | null }>({ navigator: null, inspector: null });
  const [uiNotice, setUiNotice] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [includePathDraft, setIncludePathDraft] = React.useState("");
  const [confirmDialog, setConfirmDialog] = React.useState<ConfirmDialogState | null>(null);
  const [promptDialog, setPromptDialog] = React.useState<PromptDialogState | null>(null);
  const [appThemeId, setAppThemeId] = React.useState<AppThemeId>(() => {
    const stored = window.localStorage.getItem("protovault:app-theme");
    return APP_THEMES.some((theme) => theme.id === stored) ? stored as AppThemeId : "tokyo";
  });
  const [scanProgress, setScanProgress] = React.useState<WorkspaceScanProgress | null>(null);
  const [activeAction, setActiveAction] = React.useState<WorkspaceAction | null>(null);
  const [headerRelativePath, setHeaderRelativePath] = React.useState("");
  const [structName, setStructName] = React.useState("NewProtocol");
  const [structHeaderPath, setStructHeaderPath] = React.useState("");
  const [enumName, setEnumName] = React.useState("NewEnum");
  const [enumHeaderPath, setEnumHeaderPath] = React.useState("");
  const [headerEditRelativePath, setHeaderEditRelativePath] = React.useState("");
  const [headerIncludePaths, setHeaderIncludePaths] = React.useState<string[]>([]);
  const [structEditName, setStructEditName] = React.useState("");
  const [enumEditName, setEnumEditName] = React.useState("");
  const [fieldType, setFieldType] = React.useState("std::uint32_t");
  const [fieldName, setFieldName] = React.useState("value");
  const [fieldInitializer, setFieldInitializer] = React.useState("");
  const [editingFieldId, setEditingFieldId] = React.useState<string | null>(null);
  const [enumValueName, setEnumValueName] = React.useState("Unknown");
  const [enumValueNumber, setEnumValueNumber] = React.useState("0");
  const [editingEnumValueId, setEditingEnumValueId] = React.useState<string | null>(null);
  const [dirtyNotes, setDirtyNotes] = React.useState<Record<string, string>>({});
  const [dirtyStructuralEdits, setDirtyStructuralEdits] = React.useState<Record<string, DirtyStructuralEdit>>({});
  const [fieldClipboard, setFieldClipboard] = React.useState<CopiedFieldTemplate[]>([]);
  const [selectedFieldIds, setSelectedFieldIds] = React.useState<string[]>([]);
  const [sourceDrafts, setSourceDrafts] = React.useState<Record<string, string>>({});
  const [tabs, setTabs] = React.useState<WorkspaceTab[]>([]);
  const [previewTab, setPreviewTab] = React.useState<WorkspaceTab | null>(null);
  const [activeTabId, setActiveTabId] = React.useState<string | null>(null);
  const [tabContextMenu, setTabContextMenu] = React.useState<TabContextMenuState | null>(null);
  const [contextMenu, setContextMenu] = React.useState<ContextMenuState | null>(null);
  const [workspaceReport, setWorkspaceReport] = React.useState<WorkspaceReportState | null>(null);
  const [externalChange, setExternalChange] = React.useState<WorkspaceExternalChange | null>(null);
  const [centerViewMode, setCenterViewMode] = React.useState<CenterViewMode>("workspace");
  const [showGovernanceGuide, setShowGovernanceGuide] = React.useState(false);
  const [assistantSeed, setAssistantSeed] = React.useState("");
  const [topicStudioMode, setTopicStudioMode] = React.useState<TopicStudioMode>("contracts");
  const [selectedTopicId, setSelectedTopicId] = React.useState<string | null>(null);
  const [topicDraftSeed, setTopicDraftSeed] = React.useState<TopicFormState | null>(null);
  const [topicContractDirty, setTopicContractDirty] = React.useState(false);
  const [selectedGatewayProfileId, setSelectedGatewayProfileId] = React.useState<string | null>(null);
  const [gatewayProfileDirty, setGatewayProfileDirty] = React.useState(false);
  const [selectedClientLibraryProfileId, setSelectedClientLibraryProfileId] = React.useState<string | null>(null);
  const [clientLibraryProfileDirty, setClientLibraryProfileDirty] = React.useState(false);
  const [navigationAvailability, setNavigationAvailability] = React.useState({ canGoBack: false, canGoForward: false });
  const navigationBackStackRef = React.useRef<NavigationSnapshot[]>([]);
  const navigationForwardStackRef = React.useRef<NavigationSnapshot[]>([]);
  const lastNavigationSnapshotRef = React.useRef<NavigationSnapshot | null>(null);
  const currentNavigationSnapshotRef = React.useRef<NavigationSnapshot | null>(null);
  const restoringNavigationRef = React.useRef(false);
  const confirmResolverRef = React.useRef<((value: boolean) => void) | null>(null);
  const promptResolverRef = React.useRef<((value: string | null) => void) | null>(null);
  const [graphInspectorState, setGraphInspectorState] = React.useState<{ graph: { nodes: ProtocolGraphNode[]; edges: ProtocolGraphEdge[] }; selectedNodeId: string | null } | null>(null);
  const responsiveCollapseKey = `${responsiveLayout.autoCollapseNavigator}:${responsiveLayout.autoCollapseInspector}`;
  const effectiveNavigatorCollapsed = responsivePaneOverride.navigator ?? (navigatorCollapsed || responsiveLayout.autoCollapseNavigator);
  const effectiveInspectorCollapsed = responsivePaneOverride.inspector ?? (inspectorCollapsed || responsiveLayout.autoCollapseInspector);
  const effectiveNavigatorWidth = Math.min(navigatorWidth, responsiveLayout.navigatorMaxWidth);
  const effectiveInspectorWidth = Math.min(inspectorWidth, responsiveLayout.inspectorMaxWidth);
  const selectedType = workspace?.types.find((type) => type.id === selectedTypeId);
  const isAfsimStyleSample = Boolean(workspace?.types.some((type) => type.qualifiedName.startsWith("afsim_demo::"))
    || workspace?.network.topics.some((topic) => topic.topicPath.startsWith("afsim/")));
  const selectedFile = workspace?.files.find((file) => file.path === selectedFilePath);
  const activeWorkspaceTab = tabs.find((tab) => tab.id === activeTabId) ?? (previewTab?.id === activeTabId ? previewTab : null);
  const activeGitDiff = activeWorkspaceTab?.kind === "git-diff" ? gitDiffs[activeWorkspaceTab.id] ?? null : null;
  const selectedGitCommit = React.useMemo(() => {
    if (!gitCommitGraph.length) return null;
    return gitCommitGraph.find((commit) => commit.hash === selectedGitCommitHash) ?? gitCommitGraph[0] ?? null;
  }, [gitCommitGraph, selectedGitCommitHash]);
  const selectedField = selectedType?.fields.find((field) => field.id === selectedMemberId);
  const selectedEnumValue = selectedType?.values.find((value) => value.id === selectedMemberId);
  const selectedNoteTarget = selectedField
    ? { id: selectedField.id, label: `字段 ${selectedType?.name}.${selectedField.name}`, note: selectedField.note ?? "" }
    : selectedEnumValue
      ? { id: selectedEnumValue.id, label: `枚举项 ${selectedType?.name}.${selectedEnumValue.name}`, note: selectedEnumValue.note ?? "" }
      : selectedType
        ? { id: selectedType.id, label: `${selectedType.kind === "struct" ? "Struct" : "Enum"} ${selectedType.qualifiedName}`, note: selectedType.note ?? "" }
        : null;
  const dirtyTabIds = React.useMemo(
    () => workspace ? buildDirtyTabIds(workspace, dirtyNotes, dirtyStructuralEdits, sourceDrafts) : new Set<string>(),
    [workspace, dirtyNotes, dirtyStructuralEdits, sourceDrafts]
  );
  const selectedFieldTypeOptions = React.useMemo(
    () => workspace && selectedType ? buildFieldTypeOptions(workspace, selectedType) : buildBaseFieldTypeOptions(),
    [workspace, selectedType]
  );
  const selectedLayout = selectedType?.layout ?? null;
  const rawTree = React.useMemo(() => workspace ? buildProtocolTree(workspace) : [], [workspace]);
  const dependencyGraphContext = React.useMemo(() => workspace ? buildProtocolGraph(workspace) : null, [workspace]);
  const graphContext = centerViewMode === "graph" && graphInspectorState ? graphInspectorState.graph : dependencyGraphContext;
  const selectedGraphNode = React.useMemo(() => {
    if (!graphContext) return null;
    if (centerViewMode === "graph" && graphInspectorState?.selectedNodeId) {
      return graphContext.nodes.find((node) => node.id === graphInspectorState.selectedNodeId) ?? null;
    }
    const selectedId = selectedTypeId ? `type:${selectedTypeId}` : selectedFilePath ? `file:${selectedFilePath}` : null;
    return selectedId ? graphContext.nodes.find((node) => node.id === selectedId) ?? null : null;
  }, [centerViewMode, graphContext, graphInspectorState?.selectedNodeId, selectedFilePath, selectedTypeId]);
  const treeSearchResult = React.useMemo(() => filterProtocolTree(rawTree, treeSearchQuery), [rawTree, treeSearchQuery]);
  const tree = treeSearchResult.nodes;
  const effectiveExpandedNodeIds = React.useMemo(() => {
    if (!treeSearchQuery.trim()) return expandedNodeIds;
    return new Set([...expandedNodeIds, ...treeSearchResult.expandedNodeIds]);
  }, [expandedNodeIds, treeSearchQuery, treeSearchResult.expandedNodeIds]);
  const currentNavigationSnapshot = React.useMemo<NavigationSnapshot>(() => ({
    centerViewMode,
    activeTabId,
    selectedFilePath,
    selectedTypeId,
    selectedMemberId,
    topicStudioMode,
    topicId: selectedTopicId,
    gatewayProfileId: selectedGatewayProfileId,
    clientLibraryProfileId: selectedClientLibraryProfileId,
    graphSelectedNodeId: graphInspectorState?.selectedNodeId ?? null
  }), [activeTabId, centerViewMode, graphInspectorState?.selectedNodeId, selectedClientLibraryProfileId, selectedFilePath, selectedGatewayProfileId, selectedMemberId, selectedTopicId, selectedTypeId, topicStudioMode]);

  const applyWorkspaceResult = React.useCallback((result: WorkspaceView, options?: {
    selectFileRelativePath?: string;
    selectTypeName?: string;
    selectFieldName?: string;
    resetNavigationHistory?: boolean;
  }): void => {
    const nextTree = buildProtocolTree(result);
    const nextType = options?.selectTypeName
      ? result.types.find((type) => type.name === options.selectTypeName)
      : result.types[0];
    const nextFile = options?.selectFileRelativePath
      ? result.files.find((file) => file.relativePath === options.selectFileRelativePath)
      : undefined;
    const nextMemberId = options?.selectFieldName && nextType
      ? nextType.fields.find((field) => field.name === options.selectFieldName)?.id ?? null
      : null;

    setWorkspace(result);
    setTopicDraftSeed(null);
    setSelectedTopicId(result.network.topics[0]?.id ?? null);
    setSelectedGatewayProfileId(result.network.gatewayProfiles[0]?.id ?? null);
    setSelectedClientLibraryProfileId(result.network.clientLibraryProfiles[0]?.id ?? null);
    setExternalChange(null);
    setSourceDrafts((current) => {
      const filesByPath = new Map(result.files.map((file) => [file.path, file]));
      return Object.fromEntries(Object.entries(current).filter(([path, draft]) => {
        const file = filesByPath.get(path);
        return file && draft !== file.content;
      }));
    });
    setSelectedTypeId(nextFile ? null : nextType?.id ?? null);
    setSelectedFilePath(nextFile?.path ?? null);
    setSelectedMemberId(nextMemberId);
    setExpandedNodeIds(initialExpandedNodeIds(nextTree, nextType?.id ?? null));
    const nextActiveTab = nextFile ? tabForFile(nextFile) : nextType ? tabForType(nextType) : null;
    setTabs((current) => reconcileTabs(current, result));
    setPreviewTab(nextActiveTab);
    setActiveTabId(nextActiveTab?.id ?? null);
    if (options?.resetNavigationHistory) {
      setCenterViewMode("workspace");
      setShowGovernanceGuide(true);
      setTopicStudioMode("contracts");
      setWorkspaceReport(null);
      setActiveAction(null);
      navigationBackStackRef.current = [];
      navigationForwardStackRef.current = [];
      lastNavigationSnapshotRef.current = null;
      currentNavigationSnapshotRef.current = null;
      refreshNavigationAvailability();
    }
  }, []);

  const replaceWorkspaceResult = React.useCallback((result: WorkspaceView): void => {
    setWorkspace(result);
    setExternalChange(null);
    setTabs((current) => reconcileTabs(current, result));
    setSelectedTopicId((current) => current && result.network.topics.some((topic) => topic.id === current)
      ? current
      : result.network.topics[0]?.id ?? null);
    setSelectedGatewayProfileId((current) => current && result.network.gatewayProfiles.some((profile) => profile.id === current)
      ? current
      : result.network.gatewayProfiles[0]?.id ?? null);
    setSelectedClientLibraryProfileId((current) => current && result.network.clientLibraryProfiles.some((profile) => profile.id === current)
      ? current
      : result.network.clientLibraryProfiles[0]?.id ?? null);
  }, []);

  const handleGraphContextChange = React.useCallback((graph: { nodes: ProtocolGraphNode[]; edges: ProtocolGraphEdge[] }, selectedNodeId: string | null): void => {
    setGraphInspectorState((current) => current?.graph === graph && current.selectedNodeId === selectedNodeId ? current : { graph, selectedNodeId });
  }, []);

  function refreshNavigationAvailability(): void {
    setNavigationAvailability((current) => {
      const next = {
        canGoBack: navigationBackStackRef.current.length > 0,
        canGoForward: navigationForwardStackRef.current.length > 0
      };
      return current.canGoBack === next.canGoBack && current.canGoForward === next.canGoForward ? current : next;
    });
  }

  function applyNavigationSnapshot(snapshot: NavigationSnapshot): void {
    setCenterViewMode(snapshot.centerViewMode);
    setTopicStudioMode(snapshot.topicStudioMode);
    setSelectedTopicId(snapshot.topicId);
    setSelectedGatewayProfileId(snapshot.gatewayProfileId);
    setSelectedClientLibraryProfileId(snapshot.clientLibraryProfileId);
    setActiveTabId(snapshot.activeTabId);
    setSelectedFilePath(snapshot.selectedFilePath);
    setSelectedTypeId(snapshot.selectedTypeId);
    setSelectedMemberId(snapshot.selectedMemberId);
    setActiveAction(null);
    setWorkspaceReport(null);
    if (snapshot.selectedTypeId) {
      setExpandedNodeIds((current) => new Set(current).add(`type:${snapshot.selectedTypeId}`));
    }
    if (snapshot.centerViewMode === "graph") {
      setGraphInspectorState((current) => current ? { ...current, selectedNodeId: snapshot.graphSelectedNodeId } : current);
    }
  }

  async function navigateHistory(direction: "back" | "forward"): Promise<void> {
    const sourceStack = direction === "back" ? navigationBackStackRef.current : navigationForwardStackRef.current;
    const target = sourceStack.at(-1);
    if (!target) {
      setUiNotice(direction === "back" ? "没有更早的操作界面" : "没有更后的操作界面");
      return;
    }
    const leavesTopicDraft = centerViewMode === "josim"
      && topicStudioMode === "contracts"
      && topicContractDirty
      && (target.centerViewMode !== "josim" || target.topicStudioMode !== "contracts" || target.topicId !== selectedTopicId);
    if (leavesTopicDraft) {
      const discard = await requestConfirm({
        title: "Topic 契约尚未保存",
        message: `${direction === "back" ? "后退" : "前进"}会离开当前 Topic 草稿。`,
        detail: "可以取消并按 Ctrl+S 保存，或放弃修改继续导航。",
        confirmLabel: direction === "back" ? "放弃并后退" : "放弃并前进",
        danger: true
      });
      if (!discard) return;
      setTopicContractDirty(false);
    }
    const leavesGatewayDraft = centerViewMode === "josim"
      && topicStudioMode === "codegen"
      && gatewayProfileDirty
      && (target.centerViewMode !== "josim" || target.topicStudioMode !== "codegen" || target.gatewayProfileId !== selectedGatewayProfileId);
    if (leavesGatewayDraft) {
      const discard = await requestConfirm({
        title: "Gateway Profile 尚未保存",
        message: `${direction === "back" ? "后退" : "前进"}会离开当前生成配置草稿。`,
        detail: "可以取消并按 Ctrl+S 保存，或放弃修改继续导航。",
        confirmLabel: direction === "back" ? "放弃并后退" : "放弃并前进",
        danger: true
      });
      if (!discard) return;
      setGatewayProfileDirty(false);
    }
    const leavesClientLibraryDraft = centerViewMode === "josim"
      && topicStudioMode === "library"
      && clientLibraryProfileDirty
      && (target.centerViewMode !== "josim" || target.topicStudioMode !== "library" || target.clientLibraryProfileId !== selectedClientLibraryProfileId);
    if (leavesClientLibraryDraft) {
      const discard = await requestConfirm({ title: "C Client Profile 尚未保存", message: "历史导航会丢弃当前 C 客户端库配置。", confirmLabel: "放弃并导航", danger: true });
      if (!discard) return;
      setClientLibraryProfileDirty(false);
    }
    if (!(await ensureCanNavigateToTab(target.activeTabId ?? "", { skipTopicStudioCheck: leavesTopicDraft || leavesGatewayDraft }))) return;
    const current = currentNavigationSnapshotRef.current ?? currentNavigationSnapshot;
    if (direction === "back") {
      navigationBackStackRef.current = sourceStack.slice(0, -1);
      navigationForwardStackRef.current = pushNavigationSnapshot(navigationForwardStackRef.current, current);
    } else {
      navigationForwardStackRef.current = sourceStack.slice(0, -1);
      navigationBackStackRef.current = pushNavigationSnapshot(navigationBackStackRef.current, current);
    }
    restoringNavigationRef.current = true;
    applyNavigationSnapshot(target);
    refreshNavigationAvailability();
    setUiNotice(direction === "back" ? "已返回上一步界面" : "已前进到下一步界面");
  }

  const handleGlobalClick = useEventCallback((): void => {
    setContextMenu(null);
    setTabContextMenu(null);
  });

  const handleGlobalKeyDown = useEventCallback((event: KeyboardEvent): void => {
    const textEntryActive = isTextEntryTarget(event.target);
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.key === "ArrowLeft") {
      if (textEntryActive) return;
      event.preventDefault();
      void navigateHistory("back");
      return;
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.key === "ArrowRight") {
      if (textEntryActive) return;
      event.preventDefault();
      void navigateHistory("forward");
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void saveActiveChanges();
      return;
    }
    if (!textEntryActive && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c" && selectedType?.kind === "struct") {
      if (window.getSelection()?.toString()) return;
      const fields = selectedType.fields.filter((field) => selectedFieldIds.includes(field.id) || (selectedFieldIds.length === 0 && field.id === selectedMemberId));
      if (fields.length > 0) {
        event.preventDefault();
        copyFieldTemplates(selectedType, fields);
      }
      return;
    }
    if (!textEntryActive && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v" && selectedType?.kind === "struct" && fieldClipboard.length > 0) {
      event.preventDefault();
      void pasteFieldTemplates(selectedType);
      return;
    }
    if (event.key === "F2") {
      if (textEntryActive) return;
      event.preventDefault();
      triggerEditSelected();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      if (promptDialog) resolvePromptDialog(null);
      else if (confirmDialog) resolveConfirmDialog(false);
      else if (settingsOpen) setSettingsOpen(false);
      else handleGlobalClick();
    }
  });

  React.useEffect(() => {
    window.protoVault.health()
      .then((result) => setHealth(`服务就绪 · Contract ${result.contractVersion}`))
      .catch(() => setHealth("本地协议服务不可用"));
  }, []);

  React.useEffect(() => window.protoVault.onScanProgress((progress) => {
    setScanProgress(progress);
  }), []);

  React.useEffect(() => window.protoVault.onExternalChange((change) => {
    setExternalChange(change);
    setUiNotice(`检测到外部修改：${change.relativePath ?? "工作区 Header"}`);
  }), []);

  React.useEffect(() => {
    if (!workspace) {
      setGitStatus(null);
      setGitBranches([]);
      setGitTags([]);
      setGitCommitGraph([]);
      setGitDiffs({});
      setSelectedGitCommitHash(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      window.protoVault.gitStatus(workspace.rootPath),
      window.protoVault.gitBranches(workspace.rootPath),
      window.protoVault.gitTags(workspace.rootPath),
      window.protoVault.gitCommitGraph(workspace.rootPath)
    ])
      .then(([status, branches, tags, graph]) => {
        if (cancelled) return;
        setGitStatus(status);
        setGitBranches(branches);
        setGitTags(tags);
        setGitCommitGraph(graph);
        setSelectedGitCommitHash((current) => graph.some((commit) => commit.hash === current) ? current : graph[0]?.hash ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setGitStatus({
          isRepository: false,
          isDirty: false,
          hasConflicts: false,
          entries: []
        });
        setGitBranches([]);
        setGitTags([]);
        setGitCommitGraph([]);
        setSelectedGitCommitHash(null);
      });
    return () => { cancelled = true; };
  }, [workspace]);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setScanProgress({ phase: "discover", message: "正在尝试恢复上次工作区…", current: 0, total: 1 });
    window.protoVault.restoreLastWorkspace()
      .then((result) => {
        if (cancelled || !result) return;
        applyWorkspaceResult(result, { resetNavigationHistory: true });
        setUiNotice(`已恢复上次工作区：${result.name}`);
      })
      .catch(() => {
        if (!cancelled) setUiNotice("上次工作区不可用，请重新打开目录");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [applyWorkspaceResult]);

  React.useEffect(() => {
    if (!uiNotice) return;
    const timer = window.setTimeout(() => setUiNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [uiNotice]);

  React.useEffect(() => {
    if (loading || scanProgress?.phase !== "done") return;
    const timer = window.setTimeout(() => setScanProgress(null), 1800);
    return () => window.clearTimeout(timer);
  }, [loading, scanProgress?.phase]);

  React.useEffect(() => {
    document.body.dataset.appTheme = appThemeId;
    const lightTheme = appThemeId === "ink" || appThemeId === "obsidian-light";
    document.body.classList.toggle("theme-light", lightTheme);
    document.body.classList.toggle("theme-dark", !lightTheme);
    window.localStorage.setItem("protovault:app-theme", appThemeId);
  }, [appThemeId]);

  React.useEffect(() => {
    const preferences: WorkspaceLayoutPreferences = {
      navigatorWidth,
      inspectorWidth,
      navigatorCollapsed,
      inspectorCollapsed,
      toolbarCollapsed
    };
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(preferences));
  }, [inspectorCollapsed, inspectorWidth, navigatorCollapsed, navigatorWidth, toolbarCollapsed]);

  React.useEffect(() => {
    setResponsivePaneOverride({ navigator: null, inspector: null });
  }, [responsiveCollapseKey]);

  React.useEffect(() => {
    currentNavigationSnapshotRef.current = currentNavigationSnapshot;
    const previous = lastNavigationSnapshotRef.current;
    if (!previous) {
      lastNavigationSnapshotRef.current = currentNavigationSnapshot;
      refreshNavigationAvailability();
      return;
    }
    if (navigationSnapshotEquals(previous, currentNavigationSnapshot)) {
      refreshNavigationAvailability();
      return;
    }
    if (restoringNavigationRef.current) {
      restoringNavigationRef.current = false;
      lastNavigationSnapshotRef.current = currentNavigationSnapshot;
      refreshNavigationAvailability();
      return;
    }
    navigationBackStackRef.current = pushNavigationSnapshot(navigationBackStackRef.current, previous);
    navigationForwardStackRef.current = [];
    lastNavigationSnapshotRef.current = currentNavigationSnapshot;
    refreshNavigationAvailability();
  }, [currentNavigationSnapshot]);

  React.useEffect(() => {
    window.addEventListener("click", handleGlobalClick);
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      window.removeEventListener("click", handleGlobalClick);
      window.removeEventListener("keydown", handleGlobalKeyDown);
    };
  }, [handleGlobalClick, handleGlobalKeyDown]);

  React.useEffect(() => {
    setSelectedFieldIds([]);
  }, [selectedTypeId]);

  async function openWorkspace(sample: boolean): Promise<void> {
    setLoading(true);
    setScanProgress({ phase: "discover", message: sample ? "正在加载示例工作区…" : "正在打开本地工作区…", current: 0, total: 1 });
    try {
      const result = sample ? await window.protoVault.openSampleWorkspace() : await window.protoVault.openWorkspace();
      if (result) {
        applyWorkspaceResult(result, { resetNavigationHistory: true });
        setUiNotice(result.metadataPath ? "目录记录已更新：.protocol/workspace.json" : "工作区已扫描");
      }
    } finally {
      setLoading(false);
    }
  }

  async function rescanCurrentWorkspace(): Promise<void> {
    if (!workspace) return;
    setLoading(true);
    setScanProgress({ phase: "discover", message: "正在重新导入外部修改…", current: 0, total: 1 });
    try {
      const result = await window.protoVault.scanWorkspace(workspace.rootPath);
      applyWorkspaceResult(result);
      setUiNotice("已重新扫描并导入外部修改");
    } finally {
      setLoading(false);
    }
  }

  async function saveAdditionalIncludePaths(includePaths: string[]): Promise<void> {
    if (!workspace) return;
    setLoading(true);
    setScanProgress({ phase: "discover", message: "正在保存补充依赖路径并重新扫描…", current: 0, total: 1 });
    try {
      const result = await window.protoVault.updateWorkspaceIncludePaths({
        workspaceRoot: workspace.rootPath,
        includePaths
      });
      replaceWorkspaceResult(result);
      setIncludePathDraft("");
      setUiNotice(`补充依赖路径已保存，已重新扫描 ${result.files.length} 个 Header`);
    } catch (error) {
      setUiNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }

  function addAdditionalIncludePath(): void {
    if (!workspace) return;
    const value = includePathDraft.trim();
    if (!value) {
      setUiNotice("请输入或选择一个 Header 依赖目录");
      return;
    }
    if (workspace.additionalIncludePaths.some((path) => path.toLowerCase() === value.toLowerCase())) {
      setUiNotice("该补充依赖路径已经配置");
      return;
    }
    void saveAdditionalIncludePaths([...workspace.additionalIncludePaths, value]);
  }

  async function chooseAdditionalIncludePath(): Promise<void> {
    if (!workspace) return;
    const selectedPath = await window.protoVault.pickIncludePath(workspace.rootPath);
    if (selectedPath) setIncludePathDraft(selectedPath);
  }

  async function convertWorkspaceHeaderEncoding(): Promise<void> {
    if (!workspace) return;
    if (dirtyTabIds.size > 0) {
      setUiNotice("存在未保存改动，请先 Ctrl+S 保存后再转换文件编码");
      return;
    }
    const candidates = workspace.files.filter((file) => file.encoding === "gb18030" || file.encoding === "utf8-bom");
    if (candidates.length === 0) {
      setUiNotice("当前工作区没有需要转换的 GBK/GB18030 或 UTF-8 BOM Header");
      return;
    }
    if (!(await requestConfirm({
      title: "批量转换 Header 编码",
      message: `将 ${candidates.length} 个 Header 原子转换为 UTF-8（无 BOM）。`,
      detail: "转换会修改源文件，但不改变文本内容；建议先确认 Git 工作区状态。外部并发修改的文件会自动跳过。",
      confirmLabel: "转换并重新扫描"
    }))) return;
    setLoading(true);
    setScanProgress({ phase: "read", message: "正在转换 Header 编码…", current: 0, total: candidates.length });
    try {
      const result = await window.protoVault.convertWorkspaceHeadersToUtf8({ workspaceRoot: workspace.rootPath });
      applyWorkspaceResult(result.workspace, {
        selectFileRelativePath: selectedFile?.relativePath,
        selectTypeName: selectedFile ? undefined : selectedType?.name
      });
      setUiNotice(result.failed.length > 0
        ? `已转换 ${result.convertedPaths.length} 个 Header，${result.failed.length} 个文件因安全检查被跳过`
        : `已将 ${result.convertedPaths.length} 个 Header 转为 UTF-8 并完成重新扫描`);
    } catch (error) {
      setUiNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }

  async function discardExternalDraftAndRescan(): Promise<void> {
    const changedPath = externalChange?.changedPath;
    if (changedPath) {
      setSourceDrafts((current) => {
        const next = { ...current };
        delete next[changedPath];
        return next;
      });
    }
    await rescanCurrentWorkspace();
    if (changedPath) {
      setSourceDrafts((current) => {
        const next = { ...current };
        delete next[changedPath];
        return next;
      });
    }
    setUiNotice("已舍弃本地草稿并导入磁盘版本");
  }

  async function runWorkspaceAction(action: () => Promise<void>): Promise<boolean> {
    setLoading(true);
    try {
      await action();
      return true;
    } catch (error) {
      setUiNotice(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setLoading(false);
    }
  }

  function requestConfirm(dialog: ConfirmDialogState): Promise<boolean> {
    return new Promise((resolve) => {
      confirmResolverRef.current?.(false);
      confirmResolverRef.current = resolve;
      setConfirmDialog(dialog);
    });
  }

  async function switchTopicStudioMode(nextMode: TopicStudioMode): Promise<void> {
    if (nextMode === topicStudioMode) return;
    if (topicStudioMode === "contracts" && topicContractDirty) {
      const discard = await requestConfirm({
        title: "Topic 契约尚未保存",
        message: "当前 Topic 表单包含未保存的修改。",
        detail: "可以取消切换并按 Ctrl+S 保存，或放弃修改进入项目生成。",
        confirmLabel: "放弃并切换",
        danger: true
      });
      if (!discard) return;
      setTopicContractDirty(false);
    }
    if (topicStudioMode === "codegen" && gatewayProfileDirty) {
      const discard = await requestConfirm({
        title: "Gateway Profile 尚未保存",
        message: "当前项目生成配置包含未保存的修改。",
        detail: "可以取消切换并按 Ctrl+S 保存，或放弃修改进入 Topic 契约。",
        confirmLabel: "放弃并切换",
        danger: true
      });
      if (!discard) return;
      setGatewayProfileDirty(false);
    }
    if (topicStudioMode === "library" && clientLibraryProfileDirty) {
      const discard = await requestConfirm({
        title: "C Client Profile 尚未保存",
        message: "当前 C 客户端库配置包含未保存的修改。",
        detail: "可以取消切换并按 Ctrl+S 保存，或放弃修改切换模块。",
        confirmLabel: "放弃并切换",
        danger: true
      });
      if (!discard) return;
      setClientLibraryProfileDirty(false);
    }
    setTopicStudioMode(nextMode);
  }

  async function selectTopicStudioTopic(topicId: string): Promise<void> {
    if (topicId === selectedTopicId) return;
    if (topicContractDirty) {
      const discard = await requestConfirm({
        title: "Topic 契约尚未保存",
        message: "切换 Topic 会丢弃当前表单修改。",
        detail: "可以取消并按 Ctrl+S 保存当前 Topic。",
        confirmLabel: "放弃并切换",
        danger: true
      });
      if (!discard) return;
    }
    setTopicContractDirty(false);
    setTopicDraftSeed(null);
    setSelectedTopicId(topicId);
    setTopicStudioMode("contracts");
  }

  async function startTopicContractDraft(seed: TopicFormState | null = null): Promise<void> {
    if (topicContractDirty) {
      const discard = await requestConfirm({
        title: "Topic 契约尚未保存",
        message: "新建 Topic 会丢弃当前表单修改。",
        detail: "可以取消并按 Ctrl+S 保存当前 Topic。",
        confirmLabel: "放弃并新建",
        danger: true
      });
      if (!discard) return;
    }
    setTopicContractDirty(false);
    setTopicDraftSeed(seed);
    setSelectedTopicId(`draft:topic:${Date.now()}`);
    setTopicStudioMode("contracts");
    setActiveAction(null);
    setWorkspaceReport(null);
    setCenterViewMode("josim");
    setUiNotice(seed ? "已从数据结构创建 Topic 契约草稿，请确认路径和传输配置。" : "已创建 Topic 契约草稿，请绑定数据结构后保存。");
  }

  async function startTopicContractDraftForType(type: WorkspaceTypeView): Promise<void> {
    if (!workspace) return;
    const existing = workspace.network.topics
      .filter((topic) => topic.typeId === type.id && topic.status !== "deprecated")
      .sort((left, right) => Number(right.status === "approved") - Number(left.status === "approved"))[0];
    if (!existing) {
      await startTopicContractDraft(topicDraftFromType(workspace, type));
      return;
    }
    await selectTopicStudioTopic(existing.id);
    setCenterViewMode("josim");
    setUiNotice(`该数据结构已经绑定 ${existing.name} v${existing.contractVersion}；已打开现有契约。需要演进时请使用“复制为新版本”。`);
  }

  async function selectGatewayProfile(profileId: string): Promise<void> {
    if (profileId === selectedGatewayProfileId) return;
    if (gatewayProfileDirty) {
      const discard = await requestConfirm({
        title: "Gateway Profile 尚未保存",
        message: "切换生成配置会丢弃当前修改。",
        detail: "可以取消并按 Ctrl+S 保存当前 Profile。",
        confirmLabel: "放弃并切换",
        danger: true
      });
      if (!discard) return;
    }
    setGatewayProfileDirty(false);
    setSelectedGatewayProfileId(profileId);
    setTopicStudioMode("codegen");
  }

  async function startGatewayProfileDraft(): Promise<void> {
    if (gatewayProfileDirty) {
      const discard = await requestConfirm({
        title: "Gateway Profile 尚未保存",
        message: "新建生成配置会丢弃当前修改。",
        detail: "可以取消并按 Ctrl+S 保存当前 Profile。",
        confirmLabel: "放弃并新建",
        danger: true
      });
      if (!discard) return;
    }
    setGatewayProfileDirty(false);
    setSelectedGatewayProfileId(`draft:${Date.now()}`);
    setTopicStudioMode("codegen");
    setUiNotice("已切换到新的 Gateway Profile 草稿，请填写配置后保存。");
  }

  async function selectClientLibraryProfile(profileId: string): Promise<void> {
    if (profileId === selectedClientLibraryProfileId) return;
    if (clientLibraryProfileDirty) {
      const discard = await requestConfirm({ title: "C Client Profile 尚未保存", message: "切换生成配置会丢弃当前修改。", detail: "可以取消并按 Ctrl+S 保存当前 Profile。", confirmLabel: "放弃并切换", danger: true });
      if (!discard) return;
    }
    setClientLibraryProfileDirty(false);
    setSelectedClientLibraryProfileId(profileId);
    setTopicStudioMode("library");
  }

  async function startClientLibraryProfileDraft(): Promise<void> {
    if (clientLibraryProfileDirty) {
      const discard = await requestConfirm({ title: "C Client Profile 尚未保存", message: "新建配置会丢弃当前修改。", detail: "可以取消并按 Ctrl+S 保存当前 Profile。", confirmLabel: "放弃并新建", danger: true });
      if (!discard) return;
    }
    setClientLibraryProfileDirty(false);
    setSelectedClientLibraryProfileId(`draft:client:${Date.now()}`);
    setTopicStudioMode("library");
    setUiNotice("已创建 C Client Library Profile 草稿，请配置端点与 DataContract。" );
  }

  async function switchPrimaryView(nextMode: CenterViewMode): Promise<boolean> {
    setShowGovernanceGuide(false);
    if (nextMode === centerViewMode) return true;
    if (centerViewMode === "josim" && topicStudioMode === "contracts" && topicContractDirty) {
      const discard = await requestConfirm({
        title: "Topic 契约尚未保存",
        message: "离开 Topic 工程会丢弃当前表单修改。",
        detail: "可以取消并按 Ctrl+S 保存，或放弃修改后离开。",
        confirmLabel: "放弃并离开",
        danger: true
      });
      if (!discard) return false;
      setTopicContractDirty(false);
    }
    if (centerViewMode === "josim" && topicStudioMode === "codegen" && gatewayProfileDirty) {
      const discard = await requestConfirm({
        title: "Gateway Profile 尚未保存",
        message: "离开 Topic 工程会丢弃当前生成配置修改。",
        detail: "可以取消并按 Ctrl+S 保存，或放弃修改后离开。",
        confirmLabel: "放弃并离开",
        danger: true
      });
      if (!discard) return false;
      setGatewayProfileDirty(false);
    }
    if (centerViewMode === "josim" && topicStudioMode === "library" && clientLibraryProfileDirty) {
      const discard = await requestConfirm({ title: "C Client Profile 尚未保存", message: "离开 Topic 工程会丢弃当前 C 客户端库配置。", confirmLabel: "放弃并离开", danger: true });
      if (!discard) return false;
      setClientLibraryProfileDirty(false);
    }
    setActiveAction(null);
    setWorkspaceReport(null);
    setCenterViewMode(nextMode);
    return true;
  }

  function openAssistantWithQuestion(question: string): void {
    setAssistantSeed(question);
    setShowGovernanceGuide(false);
    setCenterViewMode("manual");
  }

  function resolveConfirmDialog(value: boolean): void {
    confirmResolverRef.current?.(value);
    confirmResolverRef.current = null;
    setConfirmDialog(null);
  }

  function requestPrompt(dialog: PromptDialogState): Promise<string | null> {
    return new Promise((resolve) => {
      promptResolverRef.current?.(null);
      promptResolverRef.current = resolve;
      setPromptDialog(dialog);
    });
  }

  function resolvePromptDialog(value: string | null): void {
    promptResolverRef.current?.(value);
    promptResolverRef.current = null;
    setPromptDialog(null);
  }

  async function refreshGitState(): Promise<void> {
    if (!workspace) return;
    const [status, branches, tags, graph] = await Promise.all([
      window.protoVault.gitStatus(workspace.rootPath),
      window.protoVault.gitBranches(workspace.rootPath),
      window.protoVault.gitTags(workspace.rootPath),
      window.protoVault.gitCommitGraph(workspace.rootPath)
    ]);
    setGitStatus(status);
    setGitBranches(branches);
    setGitTags(tags);
    setGitCommitGraph(graph);
    setSelectedGitCommitHash((current) => graph.some((commit) => commit.hash === current) ? current : graph[0]?.hash ?? null);
  }

  function applyGitOperationResult(result: GitOperationResult): void {
    setGitStatus(result.status);
    if (result.branches) setGitBranches(result.branches);
    if (result.tags) setGitTags(result.tags);
    void refreshGitState();
    setUiNotice(result.message);
  }

  async function runGitAction(action: () => Promise<GitOperationResult | void>): Promise<boolean> {
    return runWorkspaceAction(async () => {
      const result = await action();
      if (result) applyGitOperationResult(result);
      else await refreshGitState();
    });
  }

  function openStructuredAction(action: WorkspaceAction, targetDirectory?: string): void {
    if (!workspace) return;
    if (action === "create-header") {
      const directory = targetDirectory?.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "") || "headers";
      setHeaderRelativePath(`${directory}/new_protocol_${workspace.files.length + 1}.hpp`);
    }
    if (action === "create-struct") {
      setStructName("NewProtocol");
      setStructHeaderPath(selectedFilePath ?? selectedType?.file ?? workspace.files[0]?.path ?? "");
    }
    if (action === "create-enum") {
      setEnumName("NewEnum");
      setEnumHeaderPath(selectedFilePath ?? selectedType?.file ?? workspace.files[0]?.path ?? "");
    }
    if (action === "edit-header") {
      const file = selectedFile ?? workspace.files.find((item) => item.path === selectedType?.file) ?? workspace.files[0];
      if (!file) return;
      setSelectedFilePath(file.path);
      setSelectedTypeId(null);
      setSelectedMemberId(null);
      setHeaderEditRelativePath(file.relativePath);
      setHeaderIncludePaths(internalIncludeRelativePaths(workspace, file));
    }
    if (action === "edit-struct") {
      if (!selectedType || selectedType.kind !== "struct") return;
      setStructEditName(selectedType.name);
    }
    if (action === "edit-enum") {
      if (!selectedType || selectedType.kind !== "enum") return;
      setEnumEditName(selectedType.name);
    }
    if (action === "add-field") {
      setFieldType("std::uint32_t");
      setFieldName("value");
    }
    if (action === "add-enum-value") {
      setEnumValueName("Unknown");
      setEnumValueNumber(selectedType?.kind === "enum" ? nextEnumValueNumber(selectedType) : "0");
      setEditingEnumValueId(null);
    }
    setActiveAction(action);
  }

  function triggerEditSelected(): void {
    if (selectedMemberId && selectedType?.kind === "struct") {
      const field = selectedType.fields.find((item) => item.id === selectedMemberId);
      if (field) {
        openEditFieldAction(selectedType, field);
        return;
      }
    }
    if (selectedMemberId && selectedType?.kind === "enum") {
      const value = selectedType.values.find((item) => item.id === selectedMemberId);
      if (value) {
        openEditEnumValueAction(selectedType, value);
        return;
      }
    }
    if (selectedType?.kind === "struct") {
      openStructuredAction("edit-struct");
      return;
    }
    if (selectedType?.kind === "enum") {
      openStructuredAction("edit-enum");
      return;
    }
    if (selectedFile) {
      openStructuredAction("edit-header");
      return;
    }
    setUiNotice("当前选中项暂不支持 F2 编辑");
  }

  function openContextMenu(event: React.MouseEvent, target: ContextMenuState["target"]): void {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ x: event.clientX, y: event.clientY, target });
  }

  function runContextAction(action: () => void): void {
    setContextMenu(null);
    action();
  }

  function scrollTreeNodeIntoView(nodeId: string): void {
    window.setTimeout(() => {
      const escaped = CSS.escape(nodeId);
      document.querySelector(`[data-tree-node-id="${escaped}"]`)?.scrollIntoView({ block: "center", inline: "nearest" });
    }, 0);
  }

  function locateMemberInTree(type: WorkspaceTypeView, memberId: string): void {
    const path = findTreePath(rawTree, memberId);
    setExpandedNodeIds((current) => new Set([...current, ...path, `type:${type.id}`]));
    setSelectedTypeId(type.id);
    setSelectedFilePath(null);
    setSelectedMemberId(memberId);
    scrollTreeNodeIntoView(memberId);
  }

  function locateFileInTree(file: WorkspaceFileView): void {
    const nodeId = `file:${file.path}`;
    const path = findTreePath(rawTree, nodeId);
    setExpandedNodeIds((current) => new Set([...current, ...path]));
    setSelectedFilePath(file.path);
    setSelectedTypeId(null);
    setSelectedMemberId(null);
    scrollTreeNodeIntoView(nodeId);
  }

  function locateTypeInTree(type: WorkspaceTypeView): void {
    const nodeId = `type:${type.id}`;
    const path = findTreePath(rawTree, nodeId);
    setExpandedNodeIds((current) => new Set([...current, ...path]));
    setSelectedTypeId(type.id);
    setSelectedFilePath(null);
    setSelectedMemberId(null);
    scrollTreeNodeIntoView(nodeId);
  }

  function selectGraphNode(node: ProtocolGraphNode): void {
    if (node.kind === "file") locateFileInTree(node.file);
    else if (node.kind === "struct" || node.kind === "enum") locateTypeInTree(node.type);
    else if (node.kind === "network-node") {
      setUiNotice(`网络节点：${node.networkNode.name}`);
    } else if (node.kind === "protocol-binding") {
      setUiNotice(`协议载荷：${node.binding.name} · ${node.binding.protocolName ?? node.binding.typeId}`);
    }
    else setUiNotice(`${node.kind === "producer" ? "生产节点" : "消费节点"}：${node.label}`);
  }

  async function openGraphNode(node: ProtocolGraphNode): Promise<void> {
    if (node.kind === "file") {
      if (await openFileTab(node.file)) setCenterViewMode("workspace");
    } else if (node.kind === "struct" || node.kind === "enum") {
      if (await openTypeTab(node.type)) setCenterViewMode("workspace");
    } else if (node.kind === "protocol-binding") {
      await openProtocolTypeById(node.binding.typeId);
    } else if (node.kind === "network-node") {
      setCenterViewMode("network");
      setUiNotice(`已切换到网络地图：${node.networkNode.name}`);
    } else {
      setCenterViewMode("graph");
    }
  }

  async function openProtocolTypeById(typeId: string): Promise<void> {
    const type = workspace?.types.find((item) => item.id === typeId);
    if (!type) {
      setUiNotice("协议绑定引用的类型暂未在当前工作区扫描结果中找到");
      return;
    }
    if (await openTypeTab(type)) setCenterViewMode("workspace");
  }

  async function openDiagnosticLocation(diagnostic: WorkspaceView["diagnostics"][number]): Promise<void> {
    if (!workspace || !diagnostic.file) {
      setUiNotice("该问题没有可跳转的源码位置");
      return;
    }
    const diagnosticPath = normalizePath(diagnostic.file);
    const file = workspace.files.find((item) => normalizePath(item.path) === diagnosticPath);
    if (!file) {
      setUiNotice("问题来自工作区外部依赖，当前无法直接打开");
      return;
    }
    if (await openFileTab(file)) {
      setCenterViewMode("workspace");
      setUiNotice(diagnostic.line ? `已定位到 ${file.relativePath}:${diagnostic.line}` : `已打开 ${file.relativePath}`);
    }
  }

  async function deleteFieldWithConfirm(type: WorkspaceTypeView, field: WorkspaceFieldView): Promise<void> {
    if (!await requestConfirm({
      title: "删除字段",
      message: `确认删除字段 ${type.name}.${field.name}？`,
      detail: "删除会直接改写 Header，保存前会执行受控写入和重新扫描。",
      confirmLabel: "删除字段",
      danger: true
    })) return;
    await deleteFieldInline(type, field);
  }

  async function deleteEnumValueWithConfirm(type: WorkspaceTypeView, value: WorkspaceEnumValueView): Promise<void> {
    if (!await requestConfirm({
      title: "删除枚举项",
      message: `确认删除枚举项 ${type.name}.${value.name}？`,
      detail: "删除后会重新扫描 Header 并刷新枚举表。",
      confirmLabel: "删除枚举项",
      danger: true
    })) return;
    await deleteEnumValueInline(type, value);
  }

  function editFile(file: WorkspaceFileView): void {
    openFileTab(file);
    setHeaderEditRelativePath(file.relativePath);
    if (workspace) setHeaderIncludePaths(internalIncludeRelativePaths(workspace, file));
    setActiveAction("edit-header");
  }

  function editType(type: WorkspaceTypeView): void {
    openTypeTab(type);
    if (type.kind === "struct") {
      setStructEditName(type.name);
      setActiveAction("edit-struct");
    } else {
      setEnumEditName(type.name);
      setActiveAction("edit-enum");
    }
  }

  function syncActionForFileSelection(file: WorkspaceFileView): void {
    if (!activeAction) return;
    if (activeAction === "create-header") return;
    if (activeAction === "create-struct") {
      setStructHeaderPath(file.path);
      return;
    }
    if (activeAction === "create-enum") {
      setEnumHeaderPath(file.path);
      return;
    }
    setHeaderEditRelativePath(file.relativePath);
    if (workspace) setHeaderIncludePaths(internalIncludeRelativePaths(workspace, file));
    setEditingFieldId(null);
    setEditingEnumValueId(null);
    setActiveAction("edit-header");
  }

  function syncActionForTypeSelection(type: WorkspaceTypeView, memberId: string | null): void {
    if (!activeAction) return;
    if (activeAction === "create-header") return;
    if (activeAction === "create-struct") {
      setStructHeaderPath(type.file);
      return;
    }
    if (activeAction === "create-enum") {
      setEnumHeaderPath(type.file);
      return;
    }
    if (type.kind === "enum") {
      const value = memberId ? type.values.find((item) => item.id === memberId) : undefined;
      setEditingFieldId(null);
      if (value) {
        setEnumValueName(value.name);
        setEnumValueNumber(value.value === undefined ? "" : String(value.value));
        setEditingEnumValueId(value.id);
        setActiveAction("edit-enum-value");
        return;
      }
      if (activeAction === "add-enum-value") {
        setEnumValueName("Unknown");
        setEnumValueNumber(nextEnumValueNumber(type));
        setEditingEnumValueId(null);
        return;
      }
      setEnumEditName(type.name);
      setEditingEnumValueId(null);
      setActiveAction("edit-enum");
      return;
    }
    const field = memberId ? type.fields.find((item) => item.id === memberId) : undefined;
    if (field) {
      setFieldType(field.type);
      setFieldName(field.name);
      setFieldInitializer(field.initializer ?? "");
      setEditingFieldId(field.id);
      setActiveAction("edit-field");
      return;
    }
    if (activeAction === "add-field") {
      setFieldType("std::uint32_t");
      setFieldName("value");
      setFieldInitializer("");
      setEditingFieldId(null);
      return;
    }
    setStructEditName(type.name);
    setEditingFieldId(null);
    setEditingEnumValueId(null);
    setActiveAction("edit-struct");
  }

  async function createHeaderFromForm(): Promise<void> {
    if (!workspace) return;
    const relativePath = headerRelativePath.trim();
    if (!relativePath) {
      setUiNotice("Header 相对路径不能为空");
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.createHeader({ workspaceRoot: workspace.rootPath, relativePath });
      applyWorkspaceResult(result, { selectFileRelativePath: relativePath.replaceAll("\\", "/").replace(/^\/+/, "") });
      setUiNotice(`已创建 Header：${relativePath}`);
      setActiveAction(null);
    });
  }

  async function createStructFromForm(): Promise<void> {
    if (!workspace) return;
    const headerPath = structHeaderPath || selectedFilePath || selectedType?.file || workspace.files[0]?.path;
    if (!headerPath) {
      setUiNotice("当前工作区还没有 Header，请先新建 Header 文件");
      return;
    }
    const nextStructName = structName.trim();
    if (!nextStructName) {
      setUiNotice("结构体名称不能为空");
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.createStruct({ workspaceRoot: workspace.rootPath, headerPath, structName: nextStructName });
      applyWorkspaceResult(result, { selectTypeName: nextStructName });
      setUiNotice(`已创建数据结构：${nextStructName}`);
      setActiveAction(null);
    });
  }

  async function createEnumFromForm(): Promise<void> {
    if (!workspace) return;
    const headerPath = enumHeaderPath || selectedFilePath || selectedType?.file || workspace.files[0]?.path;
    if (!headerPath) {
      setUiNotice("当前工作区还没有 Header，请先新建 Header 文件");
      return;
    }
    const nextEnumName = enumName.trim();
    if (!nextEnumName) {
      setUiNotice("枚举名称不能为空");
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.createEnum({ workspaceRoot: workspace.rootPath, headerPath, enumName: nextEnumName });
      applyWorkspaceResult(result, { selectTypeName: nextEnumName });
      setUiNotice(`已创建枚举：${nextEnumName}`);
      setActiveAction(null);
    });
  }

  async function renameHeaderFromForm(): Promise<void> {
    if (!workspace || !selectedFile) return;
    const newRelativePath = headerEditRelativePath.trim();
    if (!newRelativePath) {
      setUiNotice("Header 相对路径不能为空");
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.renameHeader({ workspaceRoot: workspace.rootPath, headerPath: selectedFile.path, newRelativePath });
      applyWorkspaceResult(result, { selectFileRelativePath: newRelativePath.replaceAll("\\", "/").replace(/^\/+/, "") });
      setUiNotice(`已重命名 Header：${newRelativePath}`);
      setActiveAction(null);
    });
  }

  async function deleteHeaderFromForm(): Promise<void> {
    if (!workspace || !selectedFile) return;
    if (!await requestConfirm({
      title: "删除 Header",
      message: `确认删除 ${selectedFile.relativePath}？`,
      detail: "该操作会删除源文件。建议先确认 Git Source Control 中没有误选文件。",
      confirmLabel: "删除 Header",
      danger: true
    })) return;
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.deleteHeader({ workspaceRoot: workspace.rootPath, headerPath: selectedFile.path });
      applyWorkspaceResult(result);
      setUiNotice(`已删除 Header：${selectedFile.relativePath}`);
      setActiveAction(null);
    });
  }

  async function updateHeaderIncludesFromForm(): Promise<void> {
    if (!workspace || !selectedFile) return;
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.updateHeaderIncludes({
        workspaceRoot: workspace.rootPath,
        headerPath: selectedFile.path,
        includeRelativePaths: headerIncludePaths
      });
      applyWorkspaceResult(result, { selectFileRelativePath: selectedFile.relativePath });
      const nextFile = result.files.find((file) => file.relativePath === selectedFile.relativePath);
      if (nextFile) setHeaderIncludePaths(internalIncludeRelativePaths(result, nextFile));
      setUiNotice("Header 依赖已更新");
    });
  }

  async function saveHeaderContent(file: WorkspaceFileView, content: string): Promise<boolean> {
    if (!workspace) return false;
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.updateHeaderContent({
        workspaceRoot: workspace.rootPath,
        headerPath: file.path,
        content,
        expectedHash: file.contentHash
      });
      applyWorkspaceResult(result, { selectFileRelativePath: file.relativePath });
      setSourceDrafts((current) => {
        const next = { ...current };
        delete next[file.path];
        return next;
      });
      setUiNotice(result.diagnostics.length > 0
        ? "Header 已保存，但仍存在解析问题；可继续在源码区修复"
        : "Header 源码已保存并重新扫描");
    });
  }

  function updateSourceDraft(file: WorkspaceFileView, content: string): void {
    setSourceDrafts((current) => {
      const next = { ...current };
      if (content === file.content) delete next[file.path];
      else next[file.path] = content;
      return next;
    });
  }

  async function runLintReport(): Promise<void> {
    if (!workspace) return;
    await runWorkspaceAction(async () => {
      const report = await window.protoVault.lint(workspace.rootPath);
      setWorkspaceReport({ kind: "lint", report });
      setUiNotice(`Lint 完成：${report.issueCount} 个问题`);
    });
  }

  async function generateDocumentReport(): Promise<void> {
    if (!workspace) return;
    await runWorkspaceAction(async () => {
      const report = await window.protoVault.generateDocument({ workspaceRoot: workspace.rootPath });
      setWorkspaceReport({ kind: "document", report });
      setUiNotice(`协议文档已生成：${report.relativePath}`);
    });
  }

  async function generateNetworkReport(flowViewId?: string): Promise<void> {
    if (!workspace) return;
    await runWorkspaceAction(async () => {
      const report = await window.protoVault.generateNetworkReport({ workspaceRoot: workspace.rootPath, flowViewId });
      setWorkspaceReport({ kind: "document", report });
      setUiNotice(`网络数据流报告已生成：${report.relativePath}`);
    });
  }

  function defaultBaselineTagName(): string {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    return `protovault/baseline/${stamp}`;
  }

  async function createBaselineReport(): Promise<void> {
    if (!workspace) return;
    await runWorkspaceAction(async () => {
      const latestStatus = await window.protoVault.gitStatus(workspace.rootPath);
      if (!latestStatus.isRepository) {
        setUiNotice("当前工作区不在 Git 仓库中，无法创建基线 Tag");
        return;
      }
      if (latestStatus.isDirty) {
        setUiNotice("当前工作区存在未提交改动，请先提交或清理后再创建基线 Tag");
        return;
      }
      const suggested = defaultBaselineTagName();
      const tagName = (await requestPrompt({
        title: "创建协议基线 Git Tag",
        message: "为当前干净工作区创建一个可追溯协议基线。",
        detail: "建议使用 protovault/baseline/... 命名，后续版本 Diff 会默认使用最近基线。",
        initialValue: suggested,
        placeholder: "protovault/baseline/..."
      }))?.trim();
      if (!tagName) return;
      const report = await window.protoVault.createBaselineTag({
        workspaceRoot: workspace.rootPath,
        tagName,
        message: `ProtoVault protocol baseline ${tagName}`
      });
      setGitStatus(await window.protoVault.gitStatus(workspace.rootPath));
      setGitTags(await window.protoVault.gitTags(workspace.rootPath));
      setWorkspaceReport({ kind: "baseline", report });
      setUiNotice(`协议基线 Tag 已创建：${report.tagName}`);
    });
  }

  async function runSemanticDiffReport(): Promise<void> {
    if (!workspace) return;
    await runWorkspaceAction(async () => {
      const latestStatus = await window.protoVault.gitStatus(workspace.rootPath);
      const report = await window.protoVault.semanticDiff({
        workspaceRoot: workspace.rootPath,
        baseRef: latestStatus.latestTag
      });
      setWorkspaceReport({ kind: "diff", report });
      setGitStatus(latestStatus);
      setGitTags(await window.protoVault.gitTags(workspace.rootPath));
      setUiNotice(report.baseBaseline
        ? `版本 Diff 完成：${report.changeCount} 个变化`
        : "暂无可用协议基线 Tag；已生成当前工作树比较结果");
    });
  }

  async function renameStructFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "struct") return;
    const nextName = structEditName.trim();
    if (!nextName) {
      setUiNotice("结构体名称不能为空");
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.renameStruct({ workspaceRoot: workspace.rootPath, typeId: selectedType.id, structName: nextName });
      applyWorkspaceResult(result, { selectTypeName: nextName });
      setUiNotice(`已重命名数据结构：${nextName}`);
      setActiveAction(null);
    });
  }

  async function deleteStructFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "struct") return;
    if (!await requestConfirm({
      title: "删除 Struct",
      message: `确认删除 ${selectedType.qualifiedName}？`,
      detail: "删除结构体可能影响引用它的字段和协议绑定，请先查看关系图谱和 Git Diff。",
      confirmLabel: "删除 Struct",
      danger: true
    })) return;
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.deleteStruct({ workspaceRoot: workspace.rootPath, typeId: selectedType.id });
      applyWorkspaceResult(result);
      setUiNotice(`已删除数据结构：${selectedType.name}`);
      setActiveAction(null);
    });
  }

  async function renameEnumFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "enum") return;
    const nextName = enumEditName.trim();
    if (!nextName) {
      setUiNotice("枚举名称不能为空");
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.renameEnum({ workspaceRoot: workspace.rootPath, typeId: selectedType.id, enumName: nextName });
      applyWorkspaceResult(result, { selectTypeName: nextName });
      setUiNotice(`已重命名枚举：${nextName}`);
      setActiveAction(null);
    });
  }

  async function deleteEnumFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "enum") return;
    if (!await requestConfirm({
      title: "删除 Enum",
      message: `确认删除 ${selectedType.qualifiedName}？`,
      detail: "删除枚举可能影响引用它的字段，请先查看关系图谱和 Git Diff。",
      confirmLabel: "删除 Enum",
      danger: true
    })) return;
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.deleteEnum({ workspaceRoot: workspace.rootPath, typeId: selectedType.id });
      applyWorkspaceResult(result);
      setUiNotice(`已删除枚举：${selectedType.name}`);
      setActiveAction(null);
    });
  }

  async function deleteTypeWithConfirm(type: WorkspaceTypeView): Promise<void> {
    if (!workspace) return;
    const label = type.kind === "struct" ? "struct" : "enum";
    if (!await requestConfirm({
      title: `删除 ${label}`,
      message: `确认删除 ${type.qualifiedName}？`,
      detail: "删除会改写 Header；如果该类型被其他结构引用，后续扫描会产生诊断。",
      confirmLabel: `删除 ${label}`,
      danger: true
    })) return;
    await runWorkspaceAction(async () => {
      const result = type.kind === "struct"
        ? await window.protoVault.deleteStruct({ workspaceRoot: workspace.rootPath, typeId: type.id })
        : await window.protoVault.deleteEnum({ workspaceRoot: workspace.rootPath, typeId: type.id });
      applyWorkspaceResult(result);
      setUiNotice(type.kind === "struct" ? `已删除数据结构：${type.name}` : `已删除枚举：${type.name}`);
      setActiveAction(null);
    });
  }

  async function addFieldFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "struct") return;
    const nextFieldType = fieldType.trim();
    const nextFieldName = fieldName.trim();
    if (!nextFieldType || !nextFieldName) {
      setUiNotice("字段类型和字段名称不能为空");
      return;
    }
    const typeError = validateFieldTypeValue(nextFieldType, selectedFieldTypeOptions);
    if (typeError) {
      setUiNotice(typeError);
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.addField({ workspaceRoot: workspace.rootPath, typeId: selectedType.id, fieldType: nextFieldType, fieldName: nextFieldName, initializer: fieldInitializer });
      applyWorkspaceResult(result, { selectTypeName: selectedType.name, selectFieldName: nextFieldName });
      setUiNotice(`已添加字段：${nextFieldName}`);
      setActiveAction(null);
    });
  }

  async function addFieldInline(type: WorkspaceTypeView, nextFieldType: string, nextFieldName: string, nextInitializer: string): Promise<boolean> {
    if (!workspace || type.kind !== "struct") return false;
    const trimmedType = nextFieldType.trim();
    const trimmedName = nextFieldName.trim();
    if (!trimmedType || !trimmedName) {
      setUiNotice("字段类型和字段名称不能为空");
      return false;
    }
    const typeError = validateFieldTypeValue(trimmedType, buildFieldTypeOptions(workspace, type));
    if (typeError) {
      setUiNotice(typeError);
      return false;
    }
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.addField({ workspaceRoot: workspace.rootPath, typeId: type.id, fieldType: trimmedType, fieldName: trimmedName, initializer: nextInitializer });
      applyWorkspaceResult(result, { selectTypeName: type.name, selectFieldName: trimmedName });
      setUiNotice(`已添加字段：${trimmedName}`);
    });
  }

  function copyFieldTemplates(type: WorkspaceTypeView, fields: WorkspaceFieldView[]): void {
    const copied = fields.map((field) => {
      const edit = dirtyStructuralEdits[field.id];
      return {
        fieldType: edit?.kind === "field" ? edit.fieldType : field.type,
        fieldName: edit?.kind === "field" ? edit.fieldName : field.name,
        initializer: edit?.kind === "field" ? edit.fieldInitializer : field.initializer,
        note: dirtyNotes[field.id] ?? field.note
      };
    });
    setFieldClipboard(copied);
    setUiNotice(`已复制 ${copied.length} 个字段，可切换到其他 Struct 后粘贴`);
    if (type.id !== selectedTypeId) openTypeTab(type);
  }

  async function pasteFieldTemplates(type: WorkspaceTypeView): Promise<boolean> {
    if (!workspace || type.kind !== "struct" || fieldClipboard.length === 0) return false;
    if (dirtyNotes[type.id] !== undefined || type.fields.some((field) => dirtyStructuralEdits[field.id] !== undefined || dirtyNotes[field.id] !== undefined)) {
      setUiNotice("目标 Struct 存在未保存修改，请先 Ctrl+S 保存后再粘贴");
      return false;
    }
    const options = buildFieldTypeOptions(workspace, type);
    for (const field of fieldClipboard) {
      const typeError = validateFieldTypeValue(field.fieldType, options);
      if (typeError) {
        setUiNotice(`无法粘贴字段 ${field.fieldName}：${typeError}`);
        return false;
      }
    }
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.pasteFields({ workspaceRoot: workspace.rootPath, typeId: type.id, fields: fieldClipboard });
      applyWorkspaceResult(result, { selectTypeName: type.name });
      setSelectedFieldIds([]);
      setUiNotice(`已向 ${type.name} 粘贴 ${fieldClipboard.length} 个字段；重名字段已自动添加 Copy 后缀`);
    });
  }

  async function reorderFieldsInType(type: WorkspaceTypeView, orderedFieldIds: string[]): Promise<boolean> {
    if (!workspace || type.kind !== "struct") return false;
    if (dirtyNotes[type.id] !== undefined || type.fields.some((field) => dirtyStructuralEdits[field.id] !== undefined || dirtyNotes[field.id] !== undefined)) {
      setUiNotice("存在未保存修改，请先 Ctrl+S 保存后再拖动排序");
      return false;
    }
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.reorderFields({ workspaceRoot: workspace.rootPath, typeId: type.id, orderedFieldIds });
      applyWorkspaceResult(result, { selectTypeName: type.name });
      setUiNotice(`已更新 ${type.name} 的字段顺序并同步到 Header`);
    });
  }

  async function reorderStructsInHeader(headerPath: string, orderedStructIds: string[]): Promise<boolean> {
    if (!workspace) return false;
    const headerTypes = workspace.types.filter((type) => normalizePath(type.file) === normalizePath(headerPath));
    const headerMemberIds = new Set(headerTypes.flatMap((type) => [type.id, ...type.fields.map((field) => field.id), ...type.values.map((value) => value.id)]));
    if (Object.keys(dirtyStructuralEdits).some((id) => headerMemberIds.has(id)) || Object.keys(dirtyNotes).some((id) => headerMemberIds.has(id))) {
      setUiNotice("当前 Header 存在未保存改动，请先 Ctrl+S 保存后再调整结构体顺序");
      return false;
    }
    const selectedName = selectedType?.name;
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.reorderStructs({ workspaceRoot: workspace.rootPath, headerPath, orderedStructIds });
      applyWorkspaceResult(result, selectedName ? { selectTypeName: selectedName } : undefined);
      setUiNotice("结构体顺序已同步到 Header；依赖或 ABI 不安全的移动会被自动拒绝");
    });
  }

  async function updateFieldFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "struct" || !editingFieldId) return;
    const nextFieldType = fieldType.trim();
    const nextFieldName = fieldName.trim();
    if (!nextFieldType || !nextFieldName) {
      setUiNotice("字段类型和字段名称不能为空");
      return;
    }
    const typeError = validateFieldTypeValue(nextFieldType, selectedFieldTypeOptions);
    if (typeError) {
      setUiNotice(typeError);
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.updateField({ workspaceRoot: workspace.rootPath, typeId: selectedType.id, fieldId: editingFieldId, fieldType: nextFieldType, fieldName: nextFieldName, initializer: fieldInitializer });
      applyWorkspaceResult(result, { selectTypeName: selectedType.name, selectFieldName: nextFieldName });
      setUiNotice(`已更新字段：${nextFieldName}`);
      setActiveAction(null);
      setEditingFieldId(null);
    });
  }

  async function updateFieldInline(type: WorkspaceTypeView, field: WorkspaceFieldView, nextFieldType: string, nextFieldName: string, nextInitializer: string): Promise<boolean> {
    if (!workspace || type.kind !== "struct") return false;
    const trimmedType = nextFieldType.trim();
    const trimmedName = nextFieldName.trim();
    if (!trimmedType || !trimmedName) {
      setUiNotice("字段类型和字段名称不能为空");
      return false;
    }
    const typeError = validateFieldTypeValue(trimmedType, buildFieldTypeOptions(workspace, type));
    if (typeError) {
      setUiNotice(typeError);
      return false;
    }
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.updateField({ workspaceRoot: workspace.rootPath, typeId: type.id, fieldId: field.id, fieldType: trimmedType, fieldName: trimmedName, initializer: nextInitializer });
      applyWorkspaceResult(result, { selectTypeName: type.name, selectFieldName: trimmedName });
      setUiNotice(`已更新字段：${trimmedName}`);
    });
  }

  function updateFieldDraft(type: WorkspaceTypeView, field: WorkspaceFieldView, nextFieldType: string, nextFieldName: string, nextInitializer: string): void {
    setDirtyStructuralEdits((current) => {
      const next = { ...current };
      const savedInitializer = field.initializer ?? "";
      if (nextFieldType === field.type && nextFieldName === field.name && nextInitializer === savedInitializer) delete next[field.id];
      else next[field.id] = {
        kind: "field",
        typeId: type.id,
        fieldId: field.id,
        fieldName: nextFieldName,
        fieldType: nextFieldType,
        fieldInitializer: nextInitializer,
        savedFieldName: field.name,
        savedFieldType: field.type,
        savedFieldInitializer: savedInitializer
      };
      return next;
    });
  }

  async function deleteFieldFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "struct" || !editingFieldId) return;
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.deleteField({ workspaceRoot: workspace.rootPath, typeId: selectedType.id, fieldId: editingFieldId });
      applyWorkspaceResult(result, { selectTypeName: selectedType.name });
      setUiNotice("字段已删除");
      setActiveAction(null);
      setEditingFieldId(null);
    });
  }

  async function deleteFieldInline(type: WorkspaceTypeView, field: WorkspaceFieldView): Promise<boolean> {
    if (!workspace || type.kind !== "struct") return false;
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.deleteField({ workspaceRoot: workspace.rootPath, typeId: type.id, fieldId: field.id });
      applyWorkspaceResult(result, { selectTypeName: type.name });
      setUiNotice(`已删除字段：${field.name}`);
    });
  }

  function parseOptionalEnumNumber(value: string): number | undefined {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) throw new Error("枚举值必须是整数，或留空使用自动编号");
    return parsed;
  }

  function nextEnumValueNumber(type: WorkspaceTypeView): string {
    const values = type.values
      .map((value) => value.value)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    return String(values.length === 0 ? 0 : Math.max(...values) + 1);
  }

  async function addEnumValueFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "enum") return;
    const nextValueName = enumValueName.trim();
    if (!nextValueName) {
      setUiNotice("枚举项名称不能为空");
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.addEnumValue({
        workspaceRoot: workspace.rootPath,
        typeId: selectedType.id,
        valueName: nextValueName,
        value: parseOptionalEnumNumber(enumValueNumber)
      });
      setWorkspace(result);
      const nextType = result.types.find((type) => type.name === selectedType.name);
      const nextValue = nextType?.values.find((value) => value.name === nextValueName);
      setSelectedTypeId(nextType?.id ?? selectedType.id);
      setSelectedMemberId(nextValue?.id ?? null);
      setUiNotice(`已添加枚举项：${nextValueName}`);
      setActiveAction(null);
    });
  }

  async function addEnumValueInline(type: WorkspaceTypeView, nextValueName: string, nextValueNumber: string): Promise<boolean> {
    if (!workspace || type.kind !== "enum") return false;
    const trimmedName = nextValueName.trim();
    if (!trimmedName) {
      setUiNotice("枚举项名称不能为空");
      return false;
    }
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.addEnumValue({
        workspaceRoot: workspace.rootPath,
        typeId: type.id,
        valueName: trimmedName,
        value: parseOptionalEnumNumber(nextValueNumber)
      });
      setWorkspace(result);
      const nextType = result.types.find((item) => item.name === type.name);
      const nextValue = nextType?.values.find((value) => value.name === trimmedName);
      setSelectedTypeId(nextType?.id ?? type.id);
      setSelectedFilePath(null);
      setSelectedMemberId(nextValue?.id ?? null);
      setUiNotice(`已添加枚举项：${trimmedName}`);
    });
  }

  async function updateEnumValueFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "enum" || !editingEnumValueId) return;
    const nextValueName = enumValueName.trim();
    if (!nextValueName) {
      setUiNotice("枚举项名称不能为空");
      return;
    }
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.updateEnumValue({
        workspaceRoot: workspace.rootPath,
        typeId: selectedType.id,
        valueId: editingEnumValueId,
        valueName: nextValueName,
        value: parseOptionalEnumNumber(enumValueNumber)
      });
      setWorkspace(result);
      const nextType = result.types.find((type) => type.name === selectedType.name);
      const nextValue = nextType?.values.find((value) => value.name === nextValueName);
      setSelectedTypeId(nextType?.id ?? selectedType.id);
      setSelectedMemberId(nextValue?.id ?? null);
      setUiNotice(`已更新枚举项：${nextValueName}`);
      setActiveAction(null);
      setEditingEnumValueId(null);
    });
  }

  async function updateEnumValueInline(type: WorkspaceTypeView, value: WorkspaceEnumValueView, nextValueName: string, nextValueNumber: string): Promise<boolean> {
    if (!workspace || type.kind !== "enum") return false;
    const trimmedName = nextValueName.trim();
    if (!trimmedName) {
      setUiNotice("枚举项名称不能为空");
      return false;
    }
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.updateEnumValue({
        workspaceRoot: workspace.rootPath,
        typeId: type.id,
        valueId: value.id,
        valueName: trimmedName,
        value: parseOptionalEnumNumber(nextValueNumber)
      });
      setWorkspace(result);
      const nextType = result.types.find((item) => item.name === type.name);
      const nextValue = nextType?.values.find((item) => item.name === trimmedName);
      setSelectedTypeId(nextType?.id ?? type.id);
      setSelectedFilePath(null);
      setSelectedMemberId(nextValue?.id ?? null);
      setUiNotice(`已更新枚举项：${trimmedName}`);
    });
  }

  function updateEnumValueDraft(type: WorkspaceTypeView, value: WorkspaceEnumValueView, nextValueName: string, nextValueNumber: string): void {
    const savedNumber = value.value === undefined ? "" : String(value.value);
    setDirtyStructuralEdits((current) => {
      const next = { ...current };
      if (nextValueName === value.name && nextValueNumber === savedNumber) delete next[value.id];
      else next[value.id] = {
        kind: "enum-value",
        typeId: type.id,
        valueId: value.id,
        valueName: nextValueName,
        valueNumber: nextValueNumber,
        savedValueName: value.name,
        savedValueNumber: savedNumber
      };
      return next;
    });
  }

  async function deleteEnumValueFromForm(): Promise<void> {
    if (!workspace || selectedType?.kind !== "enum" || !editingEnumValueId) return;
    await runWorkspaceAction(async () => {
      const result = await window.protoVault.deleteEnumValue({ workspaceRoot: workspace.rootPath, typeId: selectedType.id, valueId: editingEnumValueId });
      applyWorkspaceResult(result, { selectTypeName: selectedType.name });
      setUiNotice("枚举项已删除");
      setActiveAction(null);
      setEditingEnumValueId(null);
    });
  }

  async function deleteEnumValueInline(type: WorkspaceTypeView, value: WorkspaceEnumValueView): Promise<boolean> {
    if (!workspace || type.kind !== "enum") return false;
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.deleteEnumValue({ workspaceRoot: workspace.rootPath, typeId: type.id, valueId: value.id });
      applyWorkspaceResult(result, { selectTypeName: type.name });
      setUiNotice(`已删除枚举项：${value.name}`);
    });
  }

  function updateNoteDraft(targetId: string, value: string, savedValue: string): void {
    setDirtyNotes((current) => {
      const next = { ...current };
      if (value === savedValue) delete next[targetId];
      else next[targetId] = value;
      return next;
    });
  }

  async function saveNoteTarget(targetId: string): Promise<boolean> {
    if (!workspace) return false;
    if (dirtyNotes[targetId] === undefined) {
      setUiNotice("没有需要保存的注释改动");
      return false;
    }
    const noteToSave = dirtyNotes[targetId];
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.updateNote({ workspaceRoot: workspace.rootPath, targetId, note: noteToSave });
      setWorkspace(result);
      setDirtyNotes((current) => {
        const next = { ...current };
        delete next[targetId];
        return next;
      });
      setUiNotice("注释已同步到 Header 和 .protocol/meta/metadata.json");
    });
  }

  async function saveStructuralEdit(targetId: string): Promise<boolean> {
    const edit = dirtyStructuralEdits[targetId];
    if (!workspace || !edit) return false;
    if (edit.kind === "field") {
      const type = workspace.types.find((item) => item.id === edit.typeId);
      const field = type?.fields.find((item) => item.id === edit.fieldId);
      if (!type || !field) return false;
      const trimmedName = edit.fieldName.trim();
      const trimmedType = edit.fieldType.trim();
      if (!trimmedName) {
        setUiNotice("字段名称不能为空");
        return false;
      }
      const typeError = validateFieldTypeValue(trimmedType, buildFieldTypeOptions(workspace, type));
      if (typeError) {
        setUiNotice(typeError);
        return false;
      }
      return runWorkspaceAction(async () => {
        const result = await window.protoVault.updateField({
          workspaceRoot: workspace.rootPath,
          typeId: type.id,
          fieldId: field.id,
          fieldType: trimmedType,
          fieldName: trimmedName,
          initializer: edit.fieldInitializer
        });
        applyWorkspaceResult(result, { selectTypeName: type.name, selectFieldName: trimmedName });
        setDirtyStructuralEdits((current) => {
          const next = { ...current };
          delete next[targetId];
          return next;
        });
        setUiNotice(`已保存字段：${trimmedName}`);
      });
    }

    const type = workspace.types.find((item) => item.id === edit.typeId);
    const value = type?.values.find((item) => item.id === edit.valueId);
    if (!type || !value) return false;
    const trimmedName = edit.valueName.trim();
    if (!trimmedName) {
      setUiNotice("枚举项名称不能为空");
      return false;
    }
    let parsedValue: number | undefined;
    try {
      parsedValue = parseOptionalEnumNumber(edit.valueNumber);
    } catch (error) {
      setUiNotice(error instanceof Error ? error.message : "枚举值无效");
      return false;
    }
    return runWorkspaceAction(async () => {
      const result = await window.protoVault.updateEnumValue({
        workspaceRoot: workspace.rootPath,
        typeId: type.id,
        valueId: value.id,
        valueName: trimmedName,
        value: parsedValue
      });
      setWorkspace(result);
      const nextType = result.types.find((item) => item.name === type.name);
      const nextValue = nextType?.values.find((item) => item.name === trimmedName);
      setSelectedTypeId(nextType?.id ?? type.id);
      setSelectedFilePath(null);
      setSelectedMemberId(nextValue?.id ?? null);
      setDirtyStructuralEdits((current) => {
        const next = { ...current };
        delete next[targetId];
        return next;
      });
      setUiNotice(`已保存枚举项：${trimmedName}`);
    });
  }

  async function saveActiveChanges(): Promise<boolean> {
    if (loading) {
      setUiNotice("当前操作尚未完成，请等待后再保存");
      return false;
    }
    if (selectedFile && sourceDrafts[selectedFile.path] !== undefined) {
      return saveHeaderContent(selectedFile, sourceDrafts[selectedFile.path]);
    }
    if (selectedMemberId && dirtyStructuralEdits[selectedMemberId]) {
      return saveStructuralEdit(selectedMemberId);
    }
    if (selectedNoteTarget && dirtyNotes[selectedNoteTarget.id] !== undefined) {
      return saveNoteTarget(selectedNoteTarget.id);
    }
    if (selectedType) {
      const memberIds = new Set([...selectedType.fields.map((field) => field.id), ...selectedType.values.map((value) => value.id), selectedType.id]);
      const structuralTarget = Object.keys(dirtyStructuralEdits).find((id) => memberIds.has(id));
      if (structuralTarget) {
        return saveStructuralEdit(structuralTarget);
      }
      const noteTarget = Object.keys(dirtyNotes).find((id) => memberIds.has(id));
      if (noteTarget) {
        return saveNoteTarget(noteTarget);
      }
    }
    setUiNotice("没有需要保存的改动");
    return false;
  }

  function activateDocumentTab(tab: WorkspaceTab): void {
    setActiveTabId(tab.id);
    setActiveAction(null);
    if (tab.kind === "file") {
      setCenterViewMode("workspace");
      setSelectedFilePath(tab.filePath);
      setSelectedTypeId(null);
      setSelectedMemberId(null);
    } else if (tab.kind === "type") {
      setCenterViewMode("workspace");
      setSelectedTypeId(tab.typeId);
      setSelectedFilePath(null);
      setSelectedMemberId(null);
    } else {
      setCenterViewMode("git");
      setSelectedTypeId(null);
      setSelectedFilePath(null);
      setSelectedMemberId(null);
    }
  }

  async function ensureCanNavigateToTab(nextTabId: string, options?: { skipTopicStudioCheck?: boolean }): Promise<boolean> {
    if (!options?.skipTopicStudioCheck && centerViewMode === "josim" && topicStudioMode === "contracts" && topicContractDirty) {
      const discard = await requestConfirm({
        title: "Topic 契约尚未保存",
        message: "打开其他标签页会离开当前 Topic 草稿。",
        detail: "可以取消并按 Ctrl+S 保存，或放弃 Topic 修改后打开标签页。",
        confirmLabel: "放弃并打开",
        danger: true
      });
      if (!discard) return false;
      setTopicContractDirty(false);
    }
    if (!options?.skipTopicStudioCheck && centerViewMode === "josim" && topicStudioMode === "codegen" && gatewayProfileDirty) {
      const discard = await requestConfirm({
        title: "Gateway Profile 尚未保存",
        message: "打开其他标签页会离开当前生成配置草稿。",
        detail: "可以取消并按 Ctrl+S 保存，或放弃 Profile 修改后打开标签页。",
        confirmLabel: "放弃并打开",
        danger: true
      });
      if (!discard) return false;
      setGatewayProfileDirty(false);
    }
    if (!options?.skipTopicStudioCheck && centerViewMode === "josim" && topicStudioMode === "library" && clientLibraryProfileDirty) {
      const discard = await requestConfirm({ title: "C Client Profile 尚未保存", message: "打开其他标签页会离开当前 C 客户端库配置。", confirmLabel: "放弃并打开", danger: true });
      if (!discard) return false;
      setClientLibraryProfileDirty(false);
    }
    if (!activeTabHasDirtyChanges(nextTabId)) return true;
    const shouldSave = await requestConfirm({
      title: "保存当前标签页？",
      message: "当前标签页存在未保存改动。",
      detail: "确认后会先保存当前改动再切换；取消会留在当前标签页。",
      confirmLabel: "保存并切换",
      cancelLabel: "留在当前"
    });
    if (!shouldSave) return false;
    return saveActiveChanges();
  }

  async function previewFileTab(file: WorkspaceFileView): Promise<boolean> {
    setShowGovernanceGuide(false);
    const tab = tabForFile(file);
    if (!(await ensureCanNavigateToTab(tab.id))) return false;
    if (tabs.some((item) => item.id === tab.id)) {
      setActiveTabId(tab.id);
      setSelectedFilePath(file.path);
      setSelectedTypeId(null);
      setSelectedMemberId(null);
      syncActionForFileSelection(file);
    } else {
      setPreviewTab(tab);
      setActiveTabId(tab.id);
      setSelectedFilePath(file.path);
      setSelectedTypeId(null);
      setSelectedMemberId(null);
      syncActionForFileSelection(file);
    }
    return true;
  }

  async function previewTypeTab(type: WorkspaceTypeView, memberId: string | null = null): Promise<boolean> {
    setShowGovernanceGuide(false);
    const tab = tabForType(type);
    if (!(await ensureCanNavigateToTab(tab.id))) return false;
    if (tabs.some((item) => item.id === tab.id)) {
      setActiveTabId(tab.id);
      setSelectedTypeId(type.id);
      setSelectedFilePath(null);
      setSelectedMemberId(memberId);
      setExpandedNodeIds((current) => new Set(current).add(`type:${type.id}`));
      syncActionForTypeSelection(type, memberId);
    } else {
      setPreviewTab(tab);
      setActiveTabId(tab.id);
      setSelectedTypeId(type.id);
      setSelectedFilePath(null);
      setSelectedMemberId(memberId);
      setExpandedNodeIds((current) => new Set(current).add(`type:${type.id}`));
      syncActionForTypeSelection(type, memberId);
    }
    return true;
  }

  async function openFileTab(file: WorkspaceFileView): Promise<boolean> {
    setShowGovernanceGuide(false);
    const tab = tabForFile(file);
    if (!(await ensureCanNavigateToTab(tab.id))) return false;
    setTabs((current) => upsertTab(current, tab));
    setPreviewTab((current) => current?.id === tab.id ? null : current);
    setActiveTabId(tab.id);
    setSelectedFilePath(file.path);
    setSelectedTypeId(null);
    setSelectedMemberId(null);
    syncActionForFileSelection(file);
    return true;
  }

  async function openTypeTab(type: WorkspaceTypeView, memberId: string | null = null): Promise<boolean> {
    setShowGovernanceGuide(false);
    const tab = tabForType(type);
    if (!(await ensureCanNavigateToTab(tab.id))) return false;
    setTabs((current) => upsertTab(current, tab));
    setPreviewTab((current) => current?.id === tab.id ? null : current);
    setActiveTabId(tab.id);
    setSelectedTypeId(type.id);
    setSelectedFilePath(null);
    setSelectedMemberId(memberId);
    setExpandedNodeIds((current) => new Set(current).add(`type:${type.id}`));
    syncActionForTypeSelection(type, memberId);
    return true;
  }

  async function openGitDiffTab(path: string, side: GitDiffSide, commit?: string): Promise<boolean> {
    if (!workspace) return false;
    const tab = tabForGitDiff(path, side, commit);
    if (!(await ensureCanNavigateToTab(tab.id))) return false;
    setLoading(true);
    try {
      const diff = await window.protoVault.gitFileDiff({ workspaceRoot: workspace.rootPath, path, side, commit });
      setGitDiffs((current) => ({ ...current, [tab.id]: diff }));
      setTabs((current) => upsertTab(current, tab));
      setPreviewTab((current) => current?.id === tab.id ? null : current);
      setActiveTabId(tab.id);
      setSelectedFilePath(null);
      setSelectedTypeId(null);
      setSelectedMemberId(null);
      setActiveAction(null);
      setCenterViewMode("git");
      setUiNotice(side === "commit" && commit ? `已打开历史提交对比：${commit.slice(0, 7)} · ${path}` : `已打开 Git 对比：${path}`);
      return true;
    } catch (error) {
      setUiNotice(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setLoading(false);
    }
  }

  function activeTabHasDirtyChanges(nextTabId?: string): boolean {
    return !!activeTabId && activeTabId !== nextTabId && dirtyTabIds.has(activeTabId);
  }

  async function activateTab(tab: WorkspaceTab): Promise<void> {
    if (!(await ensureCanNavigateToTab(tab.id))) return;
    activateDocumentTab(tab);
  }

  function visibleDocumentTabs(): WorkspaceTab[] {
    const visiblePreview = previewTab && !tabs.some((tab) => tab.id === previewTab.id) ? previewTab : null;
    return visiblePreview ? [...tabs, visiblePreview] : tabs;
  }

  function clearActiveDocumentSelection(): void {
    setActiveTabId(null);
    setSelectedFilePath(null);
    setSelectedTypeId(null);
    setSelectedMemberId(null);
    setActiveAction(null);
  }

  function fallbackAfterClosing(orderedTabs: WorkspaceTab[], closingIds: Set<string>, closingActiveId: string | null): WorkspaceTab | null {
    if (!closingActiveId) return null;
    const activeIndex = orderedTabs.findIndex((tab) => tab.id === closingActiveId);
    if (activeIndex < 0) return orderedTabs.find((tab) => !closingIds.has(tab.id)) ?? null;
    const left = [...orderedTabs.slice(0, activeIndex)].reverse().find((tab) => !closingIds.has(tab.id));
    const right = orderedTabs.slice(activeIndex + 1).find((tab) => !closingIds.has(tab.id));
    return left ?? right ?? null;
  }

  async function closeTabs(tabIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(tabIds)];
    if (uniqueIds.length === 0) return;
    const closingIds = new Set(uniqueIds);
    const dirtyCount = uniqueIds.filter((id) => dirtyTabIds.has(id)).length;
    if (dirtyCount > 0 && !await requestConfirm({
      title: "关闭未保存标签页？",
      message: `${dirtyCount} 个标签页存在未保存改动。`,
      detail: "关闭会丢弃这些标签页的草稿；如果需要写回源文件，请先 Ctrl+S 保存。",
      confirmLabel: "丢弃并关闭",
      cancelLabel: "取消",
      danger: true
    })) return;
    uniqueIds.forEach(discardDirtyForTab);

    const orderedBefore = visibleDocumentTabs();
    const closingActiveId = activeTabId && closingIds.has(activeTabId) ? activeTabId : null;
    const fallback = fallbackAfterClosing(orderedBefore, closingIds, closingActiveId);
    const nextTabs = tabs.filter((tab) => !closingIds.has(tab.id));
    const nextPreview = previewTab && !closingIds.has(previewTab.id) ? previewTab : null;

    setTabs(nextTabs);
    setPreviewTab(nextPreview);
    if (closingActiveId) {
      if (fallback) activateDocumentTab(fallback);
      else clearActiveDocumentSelection();
    }
  }

  function closeTab(tabId: string): void {
    void closeTabs([tabId]);
  }

  async function openFileLocationForTab(tab: WorkspaceTab): Promise<void> {
    if (!workspace || tab.kind !== "file") return;
    try {
      await window.protoVault.openFileLocation({ workspaceRoot: workspace.rootPath, filePath: tab.filePath });
      setUiNotice("已打开 Header 文件位置");
    } catch (error) {
      setUiNotice(error instanceof Error ? error.message : String(error));
    }
  }

  async function openGitEntryLocation(status: GitWorkspaceStatus | null, entry: GitWorkspaceStatus["entries"][number]): Promise<void> {
    if (!workspace || !status?.repositoryRoot) return;
    try {
      await window.protoVault.openFileLocation({ workspaceRoot: workspace.rootPath, filePath: `${status.repositoryRoot}\\${entry.path}` });
      setUiNotice(`已打开文件位置：${entry.path}`);
    } catch (error) {
      setUiNotice(error instanceof Error ? error.message : String(error));
    }
  }

  function discardDirtyForTab(tabId: string): void {
    if (!workspace) return;
    if (tabId.startsWith("file:")) {
      const filePath = tabId.replace(/^file:/, "");
      setSourceDrafts((current) => {
        const next = { ...current };
        delete next[filePath];
        return next;
      });
      return;
    }
    if (tabId.startsWith("type:")) {
      const typeId = tabId.replace(/^type:/, "");
      const type = workspace.types.find((item) => item.id === typeId);
      if (!type) return;
      const ids = new Set([type.id, ...type.fields.map((field) => field.id), ...type.values.map((value) => value.id)]);
      setDirtyNotes((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.has(id))));
      setDirtyStructuralEdits((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.has(id))));
    }
  }

  async function openEditFieldAction(type: WorkspaceTypeView, field: WorkspaceFieldView): Promise<void> {
    if (!(await openTypeTab(type, field.id))) return;
    setFieldType(field.type);
    setFieldName(field.name);
    setFieldInitializer(field.initializer ?? "");
    setEditingFieldId(field.id);
    setActiveAction("edit-field");
  }

  async function openEditEnumValueAction(type: WorkspaceTypeView, value: WorkspaceEnumValueView): Promise<void> {
    if (!(await openTypeTab(type, value.id))) return;
    setEnumValueName(value.name);
    setEnumValueNumber(value.value === undefined ? "" : String(value.value));
    setEditingEnumValueId(value.id);
    setActiveAction("edit-enum-value");
  }

  function toggleNode(nodeId: string): void {
    setExpandedNodeIds((current) => {
      const next = new Set(current);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }

  function collapseAll(): void {
    setExpandedNodeIds(new Set());
    setUiNotice("协议树已折叠");
  }

  function togglePane(kind: "navigator" | "inspector"): void {
    if (kind === "navigator") {
      if (responsiveLayout.autoCollapseNavigator || responsivePaneOverride.navigator !== null) {
        setResponsivePaneOverride((current) => ({ ...current, navigator: !effectiveNavigatorCollapsed }));
      } else {
        setNavigatorCollapsed((value) => !value);
      }
      return;
    }
    if (responsiveLayout.autoCollapseInspector || responsivePaneOverride.inspector !== null) {
      setResponsivePaneOverride((current) => ({ ...current, inspector: !effectiveInspectorCollapsed }));
    } else {
      setInspectorCollapsed((value) => !value);
    }
  }

  function startResize(kind: "navigator" | "inspector", event: React.PointerEvent<HTMLDivElement>): void {
    event.preventDefault();
    const startX = event.clientX;
    // Start from the width actually rendered in this viewport tier. Persisted
    // widths may be wider than the current tier cap; using them would make the
    // first drag appear unresponsive until the pointer crossed that hidden gap.
    const startNavigatorWidth = effectiveNavigatorWidth;
    const startInspectorWidth = effectiveInspectorWidth;

    function move(pointerEvent: PointerEvent): void {
      if (kind === "navigator") {
        setNavigatorWidth(clamp(startNavigatorWidth + pointerEvent.clientX - startX, 280, responsiveLayout.navigatorMaxWidth));
      } else {
        setInspectorWidth(clamp(startInspectorWidth + startX - pointerEvent.clientX, 220, responsiveLayout.inspectorMaxWidth));
      }
    }

    function stop(): void {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      document.body.classList.remove("resizing");
    }

    document.body.classList.add("resizing");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
  }

  return (
    <main
      className={[
        "shell",
        `layout-${responsiveLayout.tier}`,
        responsiveLayout.short ? "layout-short" : "",
        effectiveNavigatorCollapsed ? "navigator-collapsed" : "",
        effectiveInspectorCollapsed ? "inspector-collapsed" : "",
        toolbarCollapsed ? "toolbar-collapsed" : ""
      ].filter(Boolean).join(" ")}
      data-layout-tier={responsiveLayout.tier}
      data-viewport={`${responsiveLayout.width}x${responsiveLayout.height}`}
      style={{ gridTemplateColumns: `56px ${effectiveNavigatorCollapsed ? 0 : effectiveNavigatorWidth}px ${effectiveNavigatorCollapsed ? 0 : 6}px minmax(0, 1fr) ${effectiveInspectorCollapsed ? 0 : 6}px ${effectiveInspectorCollapsed ? 0 : effectiveInspectorWidth}px` }}
    >
      <button
        className="pane-toggle pane-toggle-left"
        style={{ left: effectiveNavigatorCollapsed ? 56 : 56 + effectiveNavigatorWidth + 6 }}
        aria-label={effectiveNavigatorCollapsed ? "展开左侧树图" : "隐藏左侧树图"}
        title={effectiveNavigatorCollapsed && responsiveLayout.autoCollapseNavigator ? "展开左侧树图（当前窗口已自动收起）" : effectiveNavigatorCollapsed ? "展开左侧树图" : "隐藏左侧树图"}
        onClick={() => togglePane("navigator")}
      >
        {effectiveNavigatorCollapsed ? "›" : "‹"}
      </button>
      <button
        className="pane-toggle pane-toggle-right"
        style={{ right: effectiveInspectorCollapsed ? 0 : effectiveInspectorWidth + 6 }}
        aria-label={effectiveInspectorCollapsed ? "展开右侧属性栏" : "隐藏右侧属性栏"}
        title={effectiveInspectorCollapsed && responsiveLayout.autoCollapseInspector ? "展开右侧属性栏（当前窗口已自动收起）" : effectiveInspectorCollapsed ? "展开右侧属性栏" : "隐藏右侧属性栏"}
        onClick={() => togglePane("inspector")}
      >
        {effectiveInspectorCollapsed ? "‹" : "›"}
      </button>
      <aside className="rail">
        <div className="mark" aria-hidden="true"><span>PV</span></div>
        <button className={centerViewMode === "workspace" ? "active" : ""} aria-label="协议工作区" title="协议工作区" onClick={() => void switchPrimaryView("workspace")}><span className="rail-icon">◇</span><small>协议</small></button>
        <button className={centerViewMode === "graph" ? "active" : ""} aria-label="关系图谱" title="关系图谱" disabled={!workspace} onClick={() => void switchPrimaryView("graph")}><span className="rail-icon">⌬</span><small>关系</small></button>
        <button className={centerViewMode === "josim" ? "active" : ""} aria-label="Topic 工程" title="DataContract 与项目配置" disabled={!workspace} onClick={() => void switchPrimaryView("josim")}><span className="rail-icon">T</span><small>契约</small></button>
        <button className={centerViewMode === "network" ? "active" : ""} aria-label="网络地图" title="项目订阅发布自动拓扑" disabled={!workspace} onClick={() => void switchPrimaryView("network")}><span className="rail-icon">⇄</span><small>拓扑</small></button>
        <button className={centerViewMode === "git" ? "active" : ""} aria-label="源代码管理" title="源代码管理 / Git" disabled={!workspace} onClick={() => void switchPrimaryView("git")}><span className="rail-icon">⑂</span><small>Git</small></button>
        <button className={centerViewMode === "manual" ? "active" : ""} aria-label="AI 使用助手" title="AI 使用助手 / 本地 Ollama" onClick={() => void switchPrimaryView("manual")}><span className="rail-icon">?</span><small>解释</small></button>
        <button aria-label="问题面板 / 运行 Lint" title="问题面板 / 运行 Lint" disabled={!workspace || loading} onClick={() => { void switchPrimaryView("workspace").then((switched) => { if (switched) void runLintReport(); }); }}><span className="rail-icon">!</span><small>问题</small></button>
      </aside>
      <aside className={centerViewMode === "git" ? "navigator source-control-sidebar" : centerViewMode === "josim" ? "navigator josim-codegen-sidebar" : "navigator"}>
        {centerViewMode === "git" && workspace ? <GitSourceControlNavigator
          workspace={workspace}
          status={gitStatus}
          branches={gitBranches}
          tags={gitTags}
          graph={gitCommitGraph}
          loading={loading}
          onRefresh={() => void runGitAction(() => refreshGitState())}
          onStagePath={(path) => void runGitAction(() => window.protoVault.stageGitPath({ workspaceRoot: workspace.rootPath, path }))}
          onUnstagePath={(path) => void runGitAction(() => window.protoVault.unstageGitPath({ workspaceRoot: workspace.rootPath, path }))}
          onStageAll={() => void runGitAction(() => window.protoVault.stageGitWorkspace({ workspaceRoot: workspace.rootPath }))}
          onUnstageAll={() => void runGitAction(() => window.protoVault.unstageGitWorkspace({ workspaceRoot: workspace.rootPath }))}
          onCommit={(message) => void runGitAction(() => window.protoVault.commitGit({ workspaceRoot: workspace.rootPath, message }))}
          onCheckoutBranch={(branchName) => void runGitAction(() => window.protoVault.checkoutGitBranch({ workspaceRoot: workspace.rootPath, branchName }))}
          onCreateBranch={(branchName) => void runGitAction(() => window.protoVault.createGitBranch({ workspaceRoot: workspace.rootPath, branchName, checkout: true }))}
          onOpenDiff={(entry, side) => void openGitDiffTab(entry.path, side)}
          onOpenCommitDiff={(path, commit) => void openGitDiffTab(path, "commit", commit)}
          selectedCommitHash={selectedGitCommit?.hash ?? null}
          onSelectCommit={setSelectedGitCommitHash}
          onOpenFileLocation={(entry) => void openGitEntryLocation(gitStatus, entry)}
          onCreateBaseline={() => void createBaselineReport()}
          onRunDiff={() => void runSemanticDiffReport()}
          onGenerateDocument={() => void generateDocumentReport()}
        /> : centerViewMode === "josim" && workspace ? <TopicStudioNavigator
          workspace={workspace}
          mode={topicStudioMode}
          selectedTopicId={selectedTopicId}
          selectedProfileId={selectedGatewayProfileId}
          selectedClientProfileId={selectedClientLibraryProfileId}
          onModeChange={(mode) => void switchTopicStudioMode(mode)}
          onSelectTopic={(topicId) => void selectTopicStudioTopic(topicId)}
          onSelectProfile={(profileId) => void selectGatewayProfile(profileId)}
          onSelectClientProfile={(profileId) => void selectClientLibraryProfile(profileId)}
          onCreateTopic={() => void startTopicContractDraft()}
          onCreateProfile={() => void startGatewayProfileDraft()}
          onCreateClientProfile={() => void startClientLibraryProfileDraft()}
        /> : <>
          <div className="navigator-title">
            <div>
              <h1>ProtoVault</h1>
              <p className="eyebrow">协议资产库</p>
            </div>
          </div>
          <div className="tree-actions" aria-label="协议树操作">
            <button aria-label="新增数据结构" title="新增数据结构" disabled={!workspace || loading} onClick={() => openStructuredAction("create-struct")}><span className="tree-action-icon">✎</span><span>Struct</span></button>
            <button aria-label="新增枚举" title="新增枚举" disabled={!workspace || loading} onClick={() => openStructuredAction("create-enum")}><span className="tree-action-icon">E＋</span><span>Enum</span></button>
            <button aria-label="新建 Header 文件" title="新建 Header 文件" disabled={!workspace || loading} onClick={() => openStructuredAction("create-header")}><span className="tree-action-icon">▣＋</span><span>Header</span></button>
            <button aria-label="添加字段" title="添加字段" disabled={selectedType?.kind !== "struct" || loading} onClick={() => openStructuredAction("add-field")}><span className="tree-action-icon">＋f</span><span>字段</span></button>
            <button aria-label="添加枚举项" title="添加枚举项" disabled={selectedType?.kind !== "enum" || loading} onClick={() => openStructuredAction("add-enum-value")}><span className="tree-action-icon">＋#</span><span>枚举项</span></button>
            <button aria-label="排序协议树" title="排序协议树" disabled={!workspace} onClick={() => setUiNotice("协议树已按目录、Header、类型排序")}><span className="tree-action-icon">↥</span><span>排序</span></button>
            <button aria-label="搜索协议树" title="搜索协议树" disabled={!workspace} aria-pressed={treeSearchOpen} onClick={() => setTreeSearchOpen((open) => !open)}><span className="tree-action-icon">⌕</span><span>搜索</span></button>
            <button aria-label="折叠全部" title="折叠全部" disabled={!workspace} onClick={collapseAll}><span className="tree-action-icon">⌃⌄</span><span>折叠</span></button>
          </div>
          {workspace && treeSearchOpen && <div className="tree-search" role="search">
            <input
              aria-label="协议树搜索"
              autoFocus
              value={treeSearchQuery}
              placeholder="搜索 Header / Struct / Field / Enum…"
              onChange={(event) => setTreeSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setTreeSearchQuery("");
                  setTreeSearchOpen(false);
                }
              }}
            />
            <span>{treeSearchQuery.trim() ? `${treeSearchResult.matchCount} 项` : "过滤树图"}</span>
            {treeSearchQuery && <button aria-label="清空搜索" onClick={() => setTreeSearchQuery("")}>×</button>}
          </div>}
          {workspace
            ? <nav className="tree" aria-label="协议资产树" onContextMenu={(event) => openContextMenu(event, { kind: "workspace" })}>
                {tree.length > 0 ? <TreeNodes
                  nodes={tree}
                  selectedFilePath={selectedFilePath}
                  selectedTypeId={selectedTypeId}
                  selectedMemberId={selectedMemberId}
                  expandedNodeIds={effectiveExpandedNodeIds}
                  onToggleNode={toggleNode}
                  onSelectFile={(file) => previewFileTab(file)}
                  onPinFile={(file) => openFileTab(file)}
                  onSelectType={(type) => previewTypeTab(type)}
                  onPinType={(type) => openTypeTab(type)}
                  onSelectMember={(parent, memberId) => previewTypeTab(parent, memberId)}
                  onPinMember={(parent, memberId) => openTypeTab(parent, memberId)}
                  onOpenContextMenu={openContextMenu}
                  reorderEnabled={!treeSearchQuery.trim()}
                  onReorderStructs={(headerPath, orderedStructIds) => { void reorderStructsInHeader(headerPath, orderedStructIds); }}
                /> : <p className="tree-no-results">没有匹配的协议节点</p>}
              </nav>
            : <div className="tree-empty"><p>打开工作区后，这里会显示 Header、协议类型与字段。</p></div>}
        </>}
        <div className="workspace-dock" aria-label="工作区管理">
          <div className="workspace-dock-summary">
            <span>{workspace?.name ?? "未打开工作区"}</span>
            <small>{workspace ? `${workspace.files.length} Headers · ${workspace.types.length} Types` : "选择目录或加载示例"}</small>
            {workspace?.index && <small>{workspace.index.engine === "sqlite" ? "SQLite 索引" : "会话索引"} · 命中 {workspace.index.cacheHits} · 新解析 {workspace.index.parsedHeaders}</small>}
            {workspace && <small>{gitStatusLabel(gitStatus, gitTags)}</small>}
          </div>
          <div className="workspace-dock-actions">
            <button aria-label="打开本地目录" title="打开本地目录" disabled={loading} onClick={() => void openWorkspace(false)}>▣</button>
            <button aria-label={workspace ? "重新扫描当前工作区" : "示例快捷入口"} title={workspace ? "重新扫描当前工作区" : "加载示例项目"} disabled={loading} onClick={() => { if (workspace) void rescanCurrentWorkspace(); else void openWorkspace(true); }}>{loading ? "…" : "↻"}</button>
            <button aria-label="工作区设置" title="工作区设置" onClick={() => setSettingsOpen((open) => !open)}>⚙</button>
          </div>
          {settingsOpen && <div className="workspace-settings-popover" role="dialog" aria-label="工作区设置">
            <div className="workspace-settings-title">
              <strong>工作区设置</strong>
              <button aria-label="关闭设置" onClick={() => setSettingsOpen(false)}>×</button>
            </div>
            <section className="workspace-settings-section" aria-label="全局主题">
              <div className="workspace-settings-section-heading">
                <strong>全局主题</strong>
              </div>
              <div className="theme-options">
                {APP_THEMES.map((theme) => <button
                  key={theme.id}
                  className={theme.id === appThemeId ? "active" : ""}
                  onClick={() => {
                    setAppThemeId(theme.id);
                    setUiNotice(`已切换主题：${theme.name}`);
                  }}
                >
                  <span>{theme.name}</span>
                  <small>{theme.description}</small>
                </button>)}
              </div>
            </section>
            {workspace && <section className="workspace-settings-section include-path-settings" aria-label="补充依赖路径">
              <div className="workspace-settings-section-heading">
                <strong>补充依赖路径</strong>
                <small>仅用于解析 Header 的 <code>-I</code>；不会导入或编辑这些目录。</small>
              </div>
              <div className="include-path-list">
                {workspace.additionalIncludePaths.length === 0
                  ? <p className="include-path-empty">未配置。工作区内的 Header 路径会自动识别。</p>
                  : workspace.additionalIncludePaths.map((path) => <div className="include-path-row" key={path.toLowerCase()}>
                    <code title={path}>{path}</code>
                    <button
                      aria-label={`移除补充依赖路径 ${path}`}
                      title="移除路径并重新扫描"
                      disabled={loading}
                      onClick={() => void saveAdditionalIncludePaths(workspace.additionalIncludePaths.filter((item) => item !== path))}
                    >×</button>
                  </div>)}
              </div>
              <div className="include-path-input-row">
                <input
                  aria-label="补充依赖路径"
                  value={includePathDraft}
                  disabled={loading}
                  placeholder={"例如 ..\\shared\\include 或 D:\\SDK\\include"}
                  onChange={(event) => setIncludePathDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addAdditionalIncludePath();
                    }
                  }}
                />
                <button aria-label="选择补充依赖目录" title="选择目录" disabled={loading} onClick={() => void chooseAdditionalIncludePath()}>▣</button>
                <button aria-label="添加补充依赖路径" title="添加并重新扫描" disabled={loading} onClick={addAdditionalIncludePath}>添加</button>
              </div>
              <small className="include-path-hint">相对路径以当前工作区为基准；保存后会重新扫描并校验外部包含文件。</small>
            </section>}
            {workspace && <section className="workspace-settings-section encoding-settings" aria-label="Header 文件编码">
              <div className="workspace-settings-section-heading">
                <strong>Header 文件编码</strong>
                <small>GBK/GB18030 {workspace.files.filter((file) => file.encoding === "gb18030").length} · UTF-8 BOM {workspace.files.filter((file) => file.encoding === "utf8-bom").length} · 未识别 {workspace.files.filter((file) => file.encoding === "unknown").length}</small>
              </div>
              <p className="include-path-empty">非 UTF-8 Header 会按原编码显示；Clang 解析前需要显式转换，系统不会静默改写源文件。</p>
              <button
                className="inline-action"
                disabled={loading || !workspace.files.some((file) => file.encoding === "gb18030" || file.encoding === "utf8-bom")}
                onClick={() => void convertWorkspaceHeaderEncoding()}
              >批量转为 UTF-8</button>
            </section>}
          </div>}
        </div>
      </aside>
      <div
        className={effectiveNavigatorCollapsed ? "resize-handle collapsed" : "resize-handle"}
        role="separator"
        aria-label="调整左侧树栏宽度"
        onPointerDown={(event) => { if (!effectiveNavigatorCollapsed) startResize("navigator", event); }}
      />
      <section className="workspace">
        {toolbarCollapsed && <button
          className="toolbar-restore"
          aria-label="展开顶部工作栏"
          title="展开顶部工作栏"
          onClick={() => setToolbarCollapsed(false)}
        >⌄</button>}
        {!toolbarCollapsed && <header className="workspace-toolbar">
          <div className="workspace-context">
            <span>{activeWorkspaceTab?.kind === "git-diff" ? activeWorkspaceTab.title : selectedFile?.relativePath ?? selectedType?.qualifiedName ?? "欢迎"}</span>
            <small>{workspace ? `${workspace.name} · ${workspace.files.length} Headers · ${workspace.types.length} Types` : "尚未打开协议工作区"}</small>
          </div>
          <div className="toolbar-actions">
            <button className="inline-action icon-only" aria-label="返回上一步界面" title="返回上一步界面 · Alt+←" disabled={!navigationAvailability.canGoBack} onClick={() => void navigateHistory("back")}>←</button>
            <button className="inline-action icon-only" aria-label="前进到下一步界面" title="前进到下一步界面 · Alt+→" disabled={!navigationAvailability.canGoForward} onClick={() => void navigateHistory("forward")}>→</button>
            {workspace && <>
              <button className="inline-action" disabled={loading} onClick={() => void runLintReport()}>Lint</button>
              <button className="inline-action" disabled={loading} onClick={() => void generateDocumentReport()}>文档</button>
              <button className="inline-action" disabled={loading} onClick={() => void createBaselineReport()}>基线 Tag</button>
              <button className="inline-action" disabled={loading} onClick={() => void runSemanticDiffReport()}>版本 Diff</button>
            </>}
            {uiNotice && <small className="notice" role="status">{uiNotice}</small>}
            <small className="health">{health}</small>
            <button className="inline-action icon-only" aria-label="隐藏顶部工作栏" title="隐藏顶部工作栏" onClick={() => setToolbarCollapsed(true)}>⌃</button>
          </div>
        </header>}
        {(loading || scanProgress?.phase === "done") && scanProgress && <ScanProgressBar progress={scanProgress} active={loading} />}
        {workspace && isAfsimStyleSample && <div className="sample-trust-banner" role="note"><b>AFSIM 风格虚构示例</b><span>用于演示实体、武器、地面目标和 Topic 治理，不代表 AFSIM 文件格式、官方模型或二进制兼容。</span></div>}
        {workspace && externalChange && <ExternalChangePanel
          change={externalChange}
          hasLocalDraft={Boolean(externalChange.changedPath && sourceDrafts[externalChange.changedPath] !== undefined)}
          onRescan={() => void rescanCurrentWorkspace()}
          onDiscardDraft={() => void discardExternalDraftAndRescan()}
          onDiff={() => {
            setExternalChange(null);
            void runSemanticDiffReport();
          }}
          onDismiss={() => setExternalChange(null)}
        />}
        {!workspace && <article className="welcome-panel">
          <p className="eyebrow">PROTO VAULT · 协议治理工作台</p>
          <h2>让散落在 Header 中的协议<br />成为可治理、可交付的工程资产。</h2>
          <p className="lede">先维护 DataContract，再配置项目发布与订阅；网络拓扑自动派生，C 客户端以 Mock 回归通过作为交付完成标准。</p>
          <div className="welcome-actions"><button className="primary-action" disabled={loading} onClick={() => void openWorkspace(false)}>打开或创建协议工作区</button><button className="inline-action" disabled={loading} onClick={() => void openWorkspace(true)}>加载示例项目</button></div>
          <div className="flow"><span>Header</span><b>→</b><span>DataContract</span><b>→</b><span>项目收发</span><b>→</b><span>Mock 验收</span><b>→</b><span>拓扑告警</span></div>
        </article>}
        {workspace && <TabStrip
          tabs={tabs}
          previewTab={previewTab}
          activeTabId={activeTabId}
          dirtyTabIds={dirtyTabIds}
          contextMenu={tabContextMenu}
          onActivate={activateTab}
          onClose={closeTab}
          onCloseMany={closeTabs}
          onOpenContextMenu={setTabContextMenu}
          onOpenFileLocation={(tab) => { void openFileLocationForTab(tab); }}
        />}
        {workspace && showGovernanceGuide && centerViewMode === "workspace" && <section className="governance-guide" aria-label="协议治理团队入门">
          <div className="governance-guide-hero">
            <div><p className="eyebrow">PROTOCOL GOVERNANCE START</p><h2>从契约治理开始，而不是先画网络图</h2><p>当前工作区已完成扫描。建议先确认数据结构与 DataContract，再让项目配置派生发布订阅拓扑。</p></div>
            <span>{workspace.network.topics.length} 契约 · {workspace.network.clientLibraryProfiles.length + workspace.network.gatewayProfiles.length} 项目</span>
          </div>
          <div className="governance-steps">
            <button onClick={() => { setShowGovernanceGuide(false); setTopicStudioMode("contracts"); setCenterViewMode("josim"); }}><b>1. 治理 DataContract</b><span>去重、版本、语义、绑定结构和可生成性</span></button>
            <button onClick={() => { setShowGovernanceGuide(false); setTopicStudioMode("library"); setCenterViewMode("josim"); }}><b>2. 配置并验收 C 项目</b><span>选择发布/接收契约，生成后运行 Mock 回归</span></button>
            <button onClick={() => { setShowGovernanceGuide(false); setCenterViewMode("network"); }}><b>3. 复核拓扑告警</b><span>发布订阅关系由项目配置自动生成，告警不阻断交付</span></button>
          </div>
          <div className="governance-guide-actions"><button className="inline-action" onClick={() => setShowGovernanceGuide(false)}>先浏览 Header</button><button className="inline-action" onClick={() => openAssistantWithQuestion("请解释这个工作区的协议治理推荐顺序，以及当前需要优先关注的问题。")}>让 AI 解释当前工作区</button></div>
        </section>}
        {workspace && workspaceReport && <WorkspaceReportPanel report={workspaceReport} workspaceRoot={workspace.rootPath} onClose={() => setWorkspaceReport(null)} />}
        {workspace && centerViewMode === "graph" && <ProtocolGraphView
          workspace={workspace}
          selectedTypeId={selectedTypeId}
          selectedFilePath={selectedFilePath}
          appThemeId={appThemeId}
          onSelectNode={selectGraphNode}
          onOpenNode={openGraphNode}
          onGraphContextChange={handleGraphContextChange}
          onClose={() => setCenterViewMode("workspace")}
        />}
        {workspace && centerViewMode === "network" && <ProjectTopologyMapView
          workspace={workspace}
          onOpenProtocolType={(typeId) => void openProtocolTypeById(typeId)}
          onOpenProjects={() => { setTopicStudioMode("library"); void switchPrimaryView("josim"); }}
          onExplain={openAssistantWithQuestion}
        />}
        {workspace && centerViewMode === "josim" && topicStudioMode === "contracts" && <TopicContractsView
          workspace={workspace}
          selectedTopicId={selectedTopicId}
          initialDraft={topicDraftSeed}
          loading={loading}
          onWorkspaceChange={replaceWorkspaceResult}
          onSelectTopic={setSelectedTopicId}
          onOpenProtocolType={(typeId) => void openProtocolTypeById(typeId)}
          onOpenCodegen={() => setTopicStudioMode("codegen")}
          onCreateVersion={(topic) => void startTopicContractDraft(nextDataContractVersionDraft(workspace, topic))}
          onDirtyChange={setTopicContractDirty}
          onNotice={setUiNotice}
          onRequestConfirm={requestConfirm}
        />}
        {workspace && centerViewMode === "josim" && topicStudioMode === "codegen" && <JOSimCodegenView
          workspace={workspace}
          selectedProfileId={selectedGatewayProfileId}
          loading={loading}
          onWorkspaceChange={replaceWorkspaceResult}
          onSelectProfile={setSelectedGatewayProfileId}
          onDirtyChange={setGatewayProfileDirty}
          onNotice={setUiNotice}
          onRequestConfirm={requestConfirm}
        />}
        {workspace && centerViewMode === "josim" && topicStudioMode === "library" && <ClientLibraryCodegenView
          workspace={workspace}
          selectedProfileId={selectedClientLibraryProfileId}
          loading={loading}
          onWorkspaceChange={replaceWorkspaceResult}
          onSelectProfile={setSelectedClientLibraryProfileId}
          onDirtyChange={setClientLibraryProfileDirty}
          onNotice={setUiNotice}
          onRequestConfirm={requestConfirm}
          onExplain={openAssistantWithQuestion}
        />}
        {workspace && centerViewMode === "git" && <GitDiffWorkspace
          tab={activeWorkspaceTab?.kind === "git-diff" ? activeWorkspaceTab : null}
          diff={activeGitDiff}
          loading={loading}
        />}
        {centerViewMode === "manual" && <React.Suspense fallback={<div className="scan-empty">正在加载 AI 使用助手…</div>}>
          <AssistantView workspace={workspace} initialQuestion={assistantSeed} onBack={() => setCenterViewMode("workspace")} />
        </React.Suspense>}
        {workspace && activeAction && <StructuredActionPanel
          action={activeAction}
          workspace={workspace}
          selectedFile={selectedFile}
          selectedType={selectedType}
          loading={loading}
          headerRelativePath={headerRelativePath}
          headerEditRelativePath={headerEditRelativePath}
          headerIncludePaths={headerIncludePaths}
          structHeaderPath={structHeaderPath}
          structName={structName}
          structEditName={structEditName}
          enumHeaderPath={enumHeaderPath}
          enumName={enumName}
          enumEditName={enumEditName}
          fieldTypeOptions={selectedFieldTypeOptions}
          fieldType={fieldType}
          fieldName={fieldName}
          fieldInitializer={fieldInitializer}
          enumValueName={enumValueName}
          enumValueNumber={enumValueNumber}
          onHeaderRelativePathChange={setHeaderRelativePath}
          onHeaderEditRelativePathChange={setHeaderEditRelativePath}
          onHeaderIncludePathsChange={setHeaderIncludePaths}
          onStructHeaderPathChange={setStructHeaderPath}
          onStructNameChange={setStructName}
          onStructEditNameChange={setStructEditName}
          onEnumHeaderPathChange={setEnumHeaderPath}
          onEnumNameChange={setEnumName}
          onEnumEditNameChange={setEnumEditName}
          onFieldTypeChange={setFieldType}
          onFieldNameChange={setFieldName}
          onFieldInitializerChange={setFieldInitializer}
          onEnumValueNameChange={setEnumValueName}
          onEnumValueNumberChange={setEnumValueNumber}
          onCancel={() => setActiveAction(null)}
          onCreateHeader={() => void createHeaderFromForm()}
          onCreateStruct={() => void createStructFromForm()}
          onCreateEnum={() => void createEnumFromForm()}
          onRenameHeader={() => void renameHeaderFromForm()}
          onDeleteHeader={() => void deleteHeaderFromForm()}
          onUpdateHeaderIncludes={() => void updateHeaderIncludesFromForm()}
          onRenameStruct={() => void renameStructFromForm()}
          onDeleteStruct={() => void deleteStructFromForm()}
          onRenameEnum={() => void renameEnumFromForm()}
          onDeleteEnum={() => void deleteEnumFromForm()}
          onAddField={() => void addFieldFromForm()}
          onUpdateField={() => void updateFieldFromForm()}
          onDeleteField={() => void deleteFieldFromForm()}
          onAddEnumValue={() => void addEnumValueFromForm()}
          onUpdateEnumValue={() => void updateEnumValueFromForm()}
          onDeleteEnumValue={() => void deleteEnumValueFromForm()}
        />}
        {workspace && !showGovernanceGuide && centerViewMode === "workspace" && selectedType && <ProtocolEditor
          type={selectedType}
          workspaceTypes={workspace.types}
          selectedMemberId={selectedMemberId}
          loading={loading}
          fieldTypeOptions={selectedFieldTypeOptions}
          dirtyNotes={dirtyNotes}
          dirtyStructuralEdits={dirtyStructuralEdits}
          selectedFieldIds={selectedFieldIds}
          clipboardCount={fieldClipboard.length}
          onEditType={() => openStructuredAction(selectedType.kind === "struct" ? "edit-struct" : "edit-enum")}
          onAddFieldInline={addFieldInline}
          onAddEnumValueInline={addEnumValueInline}
          onFieldDraftChange={updateFieldDraft}
          onEnumValueDraftChange={updateEnumValueDraft}
          onSaveStructuralEdit={saveStructuralEdit}
          onJumpToType={(target) => openTypeTab(target)}
          onSelectMember={setSelectedMemberId}
          onLocateMemberInTree={locateMemberInTree}
          onNoteChange={updateNoteDraft}
          onFieldSelectionChange={setSelectedFieldIds}
          onCopyFields={(fields) => copyFieldTemplates(selectedType, fields)}
          onPasteFields={() => pasteFieldTemplates(selectedType)}
          onReorderFields={(orderedFieldIds) => reorderFieldsInType(selectedType, orderedFieldIds)}
          onOpenContextMenu={openContextMenu}
          onRequestConfirm={requestConfirm}
        />}
        {workspace && !showGovernanceGuide && centerViewMode === "workspace" && selectedFile && <SourceViewer
          file={selectedFile}
          content={sourceDrafts[selectedFile.path] ?? selectedFile.content}
          diagnostics={workspace.diagnostics.filter((diagnostic) => diagnostic.file && normalizePath(diagnostic.file) === normalizePath(selectedFile.path))}
          loading={loading}
          onContentChange={(content) => updateSourceDraft(selectedFile, content)}
          onSaveContent={saveHeaderContent}
          onEditHeader={() => openStructuredAction("edit-header")}
          onOpenContextMenu={openContextMenu}
        />}
        {workspace && !showGovernanceGuide && centerViewMode === "workspace" && !selectedType && !selectedFile && <div className="scan-empty">已发现 {workspace.files.length} 个 Header，但尚未解析到协议类型。</div>}
        {workspace && contextMenu && <ContextMenu
          menu={contextMenu}
          onClose={() => setContextMenu(null)}
          onCreateHeader={(relativeDirectory) => runContextAction(() => openStructuredAction("create-header", relativeDirectory))}
          onCreateStruct={(file) => runContextAction(() => {
            openFileTab(file);
            setStructName("NewProtocol");
            setStructHeaderPath(file.path);
            setActiveAction("create-struct");
          })}
          onCreateEnum={(file) => runContextAction(() => {
            openFileTab(file);
            setEnumName("NewEnum");
            setEnumHeaderPath(file.path);
            setActiveAction("create-enum");
          })}
          onAddField={(type) => runContextAction(() => {
            openTypeTab(type);
            setFieldType("std::uint32_t");
            setFieldName("value");
            setActiveAction("add-field");
          })}
          onAddEnumValue={(type) => runContextAction(() => {
            openTypeTab(type);
            setEnumValueName("Unknown");
            setEnumValueNumber(nextEnumValueNumber(type));
            setEditingEnumValueId(null);
            setActiveAction("add-enum-value");
          })}
          onCreateTopic={(type) => runContextAction(() => { void startTopicContractDraftForType(type); })}
          onEditFile={(file) => runContextAction(() => editFile(file))}
          onEditType={(type) => runContextAction(() => editType(type))}
          onEditField={(type, field) => runContextAction(() => { void openEditFieldAction(type, field); })}
          onEditEnumValue={(type, value) => runContextAction(() => { void openEditEnumValueAction(type, value); })}
          onDeleteType={(type) => runContextAction(() => { void deleteTypeWithConfirm(type); })}
          onDeleteField={(type, field) => runContextAction(() => { void deleteFieldWithConfirm(type, field); })}
          onDeleteEnumValue={(type, value) => runContextAction(() => { void deleteEnumValueWithConfirm(type, value); })}
          onCopyField={(type, field) => runContextAction(() => copyFieldTemplates(type, [field]))}
          onPasteFields={(type) => runContextAction(() => { void pasteFieldTemplates(type); })}
          clipboardCount={fieldClipboard.length}
        />}
      </section>
      <div
        className={effectiveInspectorCollapsed ? "resize-handle collapsed" : "resize-handle"}
        role="separator"
        aria-label="调整属性栏宽度"
        onPointerDown={(event) => { if (!effectiveInspectorCollapsed) startResize("inspector", event); }}
      />
      <aside className="inspector">
        <div className="inspector-header">
          <h2>{centerViewMode === "graph" ? "图谱上下文" : centerViewMode === "network" ? "网络摘要" : centerViewMode === "josim" ? topicStudioMode === "contracts" ? "DataContract 摘要" : topicStudioMode === "library" ? "C 客户端库" : "生成检查" : centerViewMode === "git" ? "Git 摘要" : "属性"}</h2>
        </div>
        {centerViewMode === "network" && workspace ? <NetworkInspector workspace={workspace} />
          : centerViewMode === "josim" && workspace ? topicStudioMode === "contracts"
            ? <TopicContractInspector workspace={workspace} selectedTopicId={selectedTopicId} />
            : topicStudioMode === "library"
              ? <ClientLibraryInspector workspace={workspace} selectedProfileId={selectedClientLibraryProfileId} />
              : <JOSimCodegenInspector workspace={workspace} selectedProfileId={selectedGatewayProfileId} />
          : centerViewMode === "git" && workspace ? <GitInspector
          status={gitStatus}
          branches={gitBranches}
          tags={gitTags}
          selectedCommit={selectedGitCommit}
          onOpenCommitDiff={(path, commit) => void openGitDiffTab(path, "commit", commit)}
        />
          : centerViewMode === "graph" && workspace && graphContext ? <GraphInspector
          workspace={workspace}
          graph={graphContext}
          selectedNode={selectedGraphNode}
          onOpenNode={openGraphNode}
          onSelectNode={selectGraphNode}
        />
          : selectedType ? <ProtocolInspector
              type={selectedType}
              layout={selectedLayout}
              selectedField={selectedField}
              selectedEnumValue={selectedEnumValue}
            />
          : selectedFile ? <dl><dt>文件</dt><dd>{selectedFile.relativePath}</dd><dt>Include</dt><dd>{selectedFile.includes.length}</dd><dt>路径</dt><dd className="break">{selectedFile.path}</dd></dl>
            : <dl><dt>阶段</dt><dd>P19</dd><dt>平台</dt><dd>Windows</dd><dt>解析器</dt><dd>{workspace?.scanner ?? "Clang AST"}</dd>{workspace?.index && <><dt>索引</dt><dd>{workspace.index.engine === "sqlite" ? "持久 SQLite" : "内存"}</dd><dt>缓存</dt><dd>{workspace.index.cachedHeaderCount} Headers</dd><dt>身份</dt><dd>{workspace.index.activeIdentityCount} Objects</dd></>}</dl>}
        {workspace && <ProblemsPanel
          diagnostics={workspace.diagnostics}
          topologyIssues={workspace.network.projectTopology.issues}
          contracts={workspace.network.topics}
          workspaceRoot={workspace.rootPath}
          onOpenDiagnostic={(diagnostic) => { void openDiagnosticLocation(diagnostic); }}
          onOpenTopology={() => { setCenterViewMode("network"); }}
          onOpenContract={(topicId) => { setSelectedTopicId(topicId); setTopicStudioMode("contracts"); setCenterViewMode("josim"); }}
        />}
      </aside>
      {confirmDialog && <ConfirmDialog
        dialog={confirmDialog}
        onCancel={() => resolveConfirmDialog(false)}
        onConfirm={() => resolveConfirmDialog(true)}
      />}
      {promptDialog && <PromptDialog
        dialog={promptDialog}
        onCancel={() => resolvePromptDialog(null)}
        onConfirm={(value) => resolvePromptDialog(value)}
      />}
    </main>
  );
}

function buildProtocolTree(workspace: WorkspaceView): ProtocolTreeNode[] {
  const root: ProtocolTreeNode[] = [];
  const typesByFile = new Map<string, WorkspaceTypeView[]>();
  for (const type of workspace.types) {
    const fileKey = relativePath(workspace, type.file);
    typesByFile.set(fileKey, [...(typesByFile.get(fileKey) ?? []), type]);
  }

  for (const directory of workspace.directories) {
    ensureFolder(root, directory.relativePath.split("/").filter(Boolean));
  }

  for (const file of workspace.files) {
    const segments = file.relativePath.split("/");
    const fileName = segments.at(-1);
    if (!fileName) continue;
    const cursor = ensureFolder(root, segments.slice(0, -1));
    const existingFile = cursor.find((node): node is Extract<ProtocolTreeNode, { kind: "file" }> => node.kind === "file" && node.file.path === file.path);
    if (!existingFile) {
      cursor.push({
        id: `file:${file.path}`,
        kind: "file",
        name: fileName,
        file,
        children: (typesByFile.get(file.relativePath) ?? []).map(typeNode)
      });
    }
  }
  return sortTree(root);
}

function ensureFolder(root: ProtocolTreeNode[], segments: string[]): ProtocolTreeNode[] {
  let cursor = root;
  for (const [index, segment] of segments.entries()) {
    const id = `folder:${segments.slice(0, index + 1).join("/")}`;
    let folder = cursor.find((node): node is Extract<ProtocolTreeNode, { kind: "folder" }> => node.id === id && node.kind === "folder");
    if (!folder) {
      folder = { id, kind: "folder", name: segment, relativePath: segments.slice(0, index + 1).join("/"), children: [] };
      cursor.push(folder);
    }
    cursor = folder.children;
  }
  return cursor;
}

function typeNode(type: WorkspaceTypeView): ProtocolTreeNode {
  return {
    id: `type:${type.id}`,
    kind: "type",
    name: type.name,
    type,
    children: type.kind === "struct"
      ? type.fields.map((field) => ({ id: field.id, kind: "field" as const, name: field.name, parent: type, field }))
      : type.values.map((value) => ({ id: value.id, kind: "field" as const, name: value.name, parent: type, enumValue: value }))
  };
}

function relativePath(workspace: WorkspaceView, absolutePath: string): string {
  return absolutePath.replace(workspace.rootPath, "").replace(/^[/\\]/, "").replaceAll("\\", "/");
}

function sortTree(nodes: ProtocolTreeNode[]): ProtocolTreeNode[] {
  const order: Record<ProtocolTreeNode["kind"], number> = { folder: 0, file: 1, type: 2, field: 3 };
  return nodes
    .map((node) => {
      if (!("children" in node)) return node;
      if (node.kind === "type") return node;
      return { ...node, children: sortTree(node.children) };
    })
    .sort((a, b) => {
      if (a.kind === "type" && b.kind === "type") return (a.type.location?.line ?? 0) - (b.type.location?.line ?? 0);
      return order[a.kind] - order[b.kind] || a.name.localeCompare(b.name);
    });
}

function moveIdToTarget(ids: string[], sourceId: string, targetId: string): string[] {
  const sourceIndex = ids.indexOf(sourceId);
  const targetIndex = ids.indexOf(targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return ids;
  const next = ids.filter((id) => id !== sourceId);
  next.splice(targetIndex, 0, sourceId);
  return next;
}

function findTreePath(nodes: ProtocolTreeNode[], targetId: string): string[] {
  for (const node of nodes) {
    if (node.id === targetId) return [node.id];
    if ("children" in node) {
      const childPath = findTreePath(node.children, targetId);
      if (childPath.length > 0) return [node.id, ...childPath];
    }
  }
  return [];
}

function filterProtocolTree(nodes: ProtocolTreeNode[], query: string): { nodes: ProtocolTreeNode[]; expandedNodeIds: Set<string>; matchCount: number } {
  const normalizedQuery = query.trim().toLowerCase();
  const expandedNodeIds = new Set<string>();
  if (!normalizedQuery) return { nodes, expandedNodeIds, matchCount: countTreeNodes(nodes) };

  let matchCount = 0;

  function visit(node: ProtocolTreeNode): ProtocolTreeNode | null {
    const selfMatches = nodeSearchText(node).includes(normalizedQuery);
    if (selfMatches) matchCount += 1;
    if (!("children" in node)) return selfMatches ? node : null;

    const children = node.children.flatMap((child) => {
      const filtered = visit(child);
      return filtered ? [filtered] : [];
    });
    if (!selfMatches && children.length === 0) return null;
    if (children.length > 0) expandedNodeIds.add(node.id);
    return { ...node, children } as ProtocolTreeNode;
  }

  return {
    nodes: nodes.flatMap((node) => {
      const filtered = visit(node);
      return filtered ? [filtered] : [];
    }),
    expandedNodeIds,
    matchCount
  };
}

function countTreeNodes(nodes: ProtocolTreeNode[]): number {
  return nodes.reduce((count, node) => count + 1 + ("children" in node ? countTreeNodes(node.children) : 0), 0);
}

function nodeSearchText(node: ProtocolTreeNode): string {
  if (node.kind === "folder") return node.name.toLowerCase();
  if (node.kind === "file") return [
    node.name,
    node.file.relativePath,
    node.file.includes.join(" ")
  ].join(" ").toLowerCase();
  if (node.kind === "type") return [
    node.name,
    node.type.qualifiedName,
    node.type.kind,
    node.type.note ?? ""
  ].join(" ").toLowerCase();
  return [
    node.name,
    node.field?.type ?? "",
    node.field?.note ?? "",
    node.enumValue?.value?.toString() ?? "",
    node.enumValue?.note ?? "",
    node.parent.name,
    node.parent.qualifiedName
  ].join(" ").toLowerCase();
}

function buildBaseFieldTypeOptions(): FieldTypeOption[] {
  return SUPPORTED_BASE_FIELD_TYPES.map((type) => ({ group: "base", value: type, label: type, detail: "基础类型" }));
}

function buildFieldTypeOptions(workspace: WorkspaceView, currentType: WorkspaceTypeView): FieldTypeOption[] {
  const options = new Map<string, FieldTypeOption>();
  const visibleFiles = visibleHeaderPathsForType(workspace, currentType);
  for (const type of workspace.types) {
    if (type.id === currentType.id) continue;
    if (!visibleFiles.has(type.file)) continue;
    const detail = `${type.kind} · ${type.qualifiedName}`;
    options.set(type.qualifiedName, { group: "composite", value: type.qualifiedName, label: type.qualifiedName, detail });
    if (!options.has(type.name)) options.set(type.name, { group: "composite", value: type.name, label: type.name, detail });
  }
  return [
    ...[...options.values()].sort((a, b) => a.value.localeCompare(b.value)),
    ...buildBaseFieldTypeOptions()
  ];
}

function internalIncludeRelativePaths(workspace: WorkspaceView, file: WorkspaceFileView): string[] {
  const filesByRelativePath = new Map(workspace.files.map((item) => [item.relativePath, item]));
  return file.includes.flatMap((includePath) => {
    const resolved = resolveIncludeFile(workspace, file, includePath);
    return resolved && filesByRelativePath.has(resolved.relativePath) ? [resolved.relativePath] : [];
  }).filter((value, index, values) => values.indexOf(value) === index).sort((a, b) => a.localeCompare(b));
}

function visibleHeaderPathsForType(workspace: WorkspaceView, currentType: WorkspaceTypeView): Set<string> {
  const currentFile = workspace.files.find((file) => file.path === currentType.file);
  const visible = new Set<string>([currentType.file]);
  if (!currentFile) return visible;
  const stack = [...internalIncludeRelativePaths(workspace, currentFile)];
  const byRelativePath = new Map(workspace.files.map((file) => [file.relativePath, file]));
  while (stack.length > 0) {
    const relativePath = stack.pop()!;
    const file = byRelativePath.get(relativePath);
    if (!file || visible.has(file.path)) continue;
    visible.add(file.path);
    stack.push(...internalIncludeRelativePaths(workspace, file));
  }
  return visible;
}

function resolveIncludeFile(workspace: WorkspaceView, sourceFile: WorkspaceFileView, includePath: string): WorkspaceFileView | null {
  const normalized = includePath.replaceAll("\\", "/").replace(/^\/+/, "");
  const byRelativePath = new Map(workspace.files.map((file) => [file.relativePath, file]));
  const direct = byRelativePath.get(normalized);
  if (direct) return direct;
  const sourceDir = sourceFile.relativePath.includes("/") ? sourceFile.relativePath.slice(0, sourceFile.relativePath.lastIndexOf("/")) : "";
  const sibling = normalizeRelativeSegments(`${sourceDir}/${normalized}`);
  return byRelativePath.get(sibling) ?? null;
}

function normalizeRelativeSegments(path: string): string {
  const parts: string[] = [];
  for (const segment of path.replaceAll("\\", "/").split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") parts.pop();
    else parts.push(segment);
  }
  return parts.join("/");
}

function normalizeFieldTypeValue(value: string): { coreType: string; arraySuffix: string } | null {
  const match = value.trim().match(/^(.*?)(\s*\[[1-9][0-9]*\])?$/);
  if (!match) return null;
  const coreType = match[1].trim();
  if (!coreType) return null;
  return { coreType, arraySuffix: match[2]?.replace(/\s+/g, "") ?? "" };
}

function validateFieldTypeValue(value: string, options: FieldTypeOption[]): string | null {
  const normalized = normalizeFieldTypeValue(value);
  if (!normalized) return "字段类型格式无效；定长数组请使用 Type[N]。";
  const allowedTypes = new Set(options.map((option) => option.value));
  if (!allowedTypes.has(normalized.coreType)) {
    return "字段类型不在支持范围内；请从类型索引选择，或输入索引中的类型/定长数组。";
  }
  return null;
}

function initialExpandedNodeIds(nodes: ProtocolTreeNode[], selectedTypeId: string | null): Set<string> {
  const expanded = new Set<string>();
  function visit(node: ProtocolTreeNode): boolean {
    if (!("children" in node)) return false;
    let childContainsSelection = false;
    for (const child of node.children) {
      if (visit(child)) childContainsSelection = true;
    }
    const shouldExpand = node.kind === "folder" || node.kind === "file" || node.id === `type:${selectedTypeId}` || childContainsSelection;
    if (shouldExpand) expanded.add(node.id);
    return node.id === `type:${selectedTypeId}` || childContainsSelection;
  }
  nodes.forEach(visit);
  return expanded;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function tabForFile(file: WorkspaceFileView): WorkspaceTab {
  return { id: `file:${file.path}`, kind: "file", title: file.relativePath.split("/").at(-1) ?? file.relativePath, filePath: file.path };
}

function tabForType(type: WorkspaceTypeView): WorkspaceTab {
  return { id: `type:${type.id}`, kind: "type", title: type.name, typeId: type.id };
}

function gitDiffTabId(path: string, side: GitDiffSide, commit?: string): string {
  return `git-diff:${side}:${commit ?? "current"}:${path}`;
}

function tabForGitDiff(path: string, side: GitDiffSide, commit?: string): WorkspaceTab {
  const suffix = side === "index" ? "Index" : side === "commit" ? `Commit ${commit?.slice(0, 7) ?? ""}` : "Working Tree";
  return { id: gitDiffTabId(path, side, commit), kind: "git-diff", title: `${path.split("/").at(-1) ?? path} (${suffix})`, path, side, commit };
}

function buildDirtyTabIds(
  workspace: WorkspaceView,
  dirtyNotes: Record<string, string>,
  dirtyStructuralEdits: Record<string, DirtyStructuralEdit>,
  sourceDrafts: Record<string, string>
): Set<string> {
  const dirtyIds = new Set([...Object.keys(dirtyNotes), ...Object.keys(dirtyStructuralEdits)]);
  const tabIds = new Set<string>();
  for (const file of workspace.files) {
    if (sourceDrafts[file.path] !== undefined && sourceDrafts[file.path] !== file.content) {
      tabIds.add(tabForFile(file).id);
    }
  }
  for (const type of workspace.types) {
    if (
      dirtyIds.has(type.id)
      || type.fields.some((field) => dirtyIds.has(field.id))
      || type.values.some((value) => dirtyIds.has(value.id))
    ) {
      tabIds.add(tabForType(type).id);
    }
  }
  return tabIds;
}

function resolveWorkspaceTypeReference(types: WorkspaceTypeView[], rawType: string, currentTypeId?: string): WorkspaceTypeView | null {
  const normalized = normalizeFieldTypeValue(rawType);
  const coreType = normalized?.coreType ?? rawType.trim();
  if (!coreType) return null;
  return types.find((type) => type.id !== currentTypeId && (type.qualifiedName === coreType || type.name === coreType)) ?? null;
}

function upsertTab(tabs: WorkspaceTab[], tab: WorkspaceTab): WorkspaceTab[] {
  return tabs.some((item) => item.id === tab.id) ? tabs : [...tabs, tab];
}

function reconcileTabs(tabs: WorkspaceTab[], workspace: WorkspaceView): WorkspaceTab[] {
  const files = new Map(workspace.files.map((file) => [file.path, file]));
  const types = new Map(workspace.types.map((type) => [type.id, type]));
  return tabs.flatMap((tab): WorkspaceTab[] => {
    if (tab.kind === "file") {
      const file = files.get(tab.filePath);
      return file ? [tabForFile(file)] : [];
    }
    if (tab.kind === "git-diff") return [tab];
    const type = types.get(tab.typeId);
    return type ? [tabForType(type)] : [];
  });
}

function ScanProgressBar({ progress, active }: { progress: WorkspaceScanProgress; active: boolean }): React.JSX.Element {
  const percent = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;
  const boundedPercent = Math.min(percent, 100);
  return <div className={active ? "scan-progress active" : "scan-progress"} role="status" aria-label="扫描进度">
    <div className="scan-progress-copy">
      <span>{progress.message}</span>
      <small>{progress.phase === "done" ? "完成" : `${boundedPercent}% · ${progress.current}/${progress.total}`}</small>
    </div>
    {progress.file && <small className="scan-progress-file">{progress.file}</small>}
    <div className="scan-progress-track" aria-hidden="true">
      <div style={{ width: `${boundedPercent}%` }} />
    </div>
  </div>;
}

function ExternalChangePanel({ change, hasLocalDraft, onRescan, onDiscardDraft, onDiff, onDismiss }: {
  change: WorkspaceExternalChange;
  hasLocalDraft: boolean;
  onRescan(): void;
  onDiscardDraft(): void;
  onDiff(): void;
  onDismiss(): void;
}): React.JSX.Element {
  return <section className="external-change-panel" aria-label="外部修改冲突">
    <div>
      <strong>检测到外部 Header 修改</strong>
      <p>{change.relativePath ?? "当前工作区"} 已在 ProtoVault 外部变化。{hasLocalDraft ? "当前 tab 还有未保存草稿，导入磁盘时会继续保留草稿供人工合并。" : "请导入磁盘版本或检查版本影响。"}</p>
    </div>
    <div className="external-change-actions">
      <button className="inline-action" onClick={onRescan}>{hasLocalDraft ? "导入磁盘并保留草稿" : "导入磁盘版本"}</button>
      {hasLocalDraft && <button className="inline-action danger" onClick={onDiscardDraft}>舍弃草稿并导入</button>}
      <button className="inline-action" onClick={onDiff}>查看版本影响</button>
      <button className="inline-action ghost" onClick={onDismiss}>暂不处理</button>
    </div>
  </section>;
}

function ConfirmDialog({ dialog, onCancel, onConfirm }: {
  dialog: ConfirmDialogState;
  onCancel(): void;
  onConfirm(): void;
}): React.JSX.Element {
  return <div className="app-modal-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onCancel();
  }}>
    <section className={dialog.danger ? "app-modal danger" : "app-modal"} role="dialog" aria-modal="true" aria-label={dialog.title} onMouseDown={(event) => event.stopPropagation()}>
      <div className="app-modal-icon" aria-hidden="true">{dialog.danger ? "!" : "✓"}</div>
      <div className="app-modal-body">
        <p className="eyebrow">ProtoVault</p>
        <h2>{dialog.title}</h2>
        <p>{dialog.message}</p>
        {dialog.detail && <small>{dialog.detail}</small>}
      </div>
      <div className="app-modal-actions">
        <button className="inline-action ghost" onClick={onCancel}>{dialog.cancelLabel ?? "取消"}</button>
        <button className={dialog.danger ? "inline-action danger" : "inline-action primary"} autoFocus onClick={onConfirm}>{dialog.confirmLabel ?? "确认"}</button>
      </div>
    </section>
  </div>;
}

function PromptDialog({ dialog, onCancel, onConfirm }: {
  dialog: PromptDialogState;
  onCancel(): void;
  onConfirm(value: string): void;
}): React.JSX.Element {
  const [value, setValue] = React.useState(dialog.initialValue);
  React.useEffect(() => setValue(dialog.initialValue), [dialog.initialValue]);
  return <div className="app-modal-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onCancel();
  }}>
    <section className="app-modal prompt" role="dialog" aria-modal="true" aria-label={dialog.title} onMouseDown={(event) => event.stopPropagation()}>
      <div className="app-modal-icon" aria-hidden="true">#</div>
      <form className="app-modal-body" onSubmit={(event) => {
        event.preventDefault();
        onConfirm(value);
      }}>
        <p className="eyebrow">ProtoVault</p>
        <h2>{dialog.title}</h2>
        <p>{dialog.message}</p>
        {dialog.detail && <small>{dialog.detail}</small>}
        <input autoFocus value={value} placeholder={dialog.placeholder} onChange={(event) => setValue(event.target.value)} />
        <div className="app-modal-actions">
          <button type="button" className="inline-action ghost" onClick={onCancel}>{dialog.cancelLabel ?? "取消"}</button>
          <button className="inline-action primary" disabled={!value.trim()}>{dialog.confirmLabel ?? "确认"}</button>
        </div>
      </form>
    </section>
  </div>;
}

function TabStrip({ tabs, previewTab, activeTabId, dirtyTabIds, contextMenu, onActivate, onClose, onCloseMany, onOpenContextMenu, onOpenFileLocation }: {
  tabs: WorkspaceTab[];
  previewTab: WorkspaceTab | null;
  activeTabId: string | null;
  dirtyTabIds: Set<string>;
  contextMenu: TabContextMenuState | null;
  onActivate(tab: WorkspaceTab): void | Promise<void>;
  onClose(tabId: string): void;
  onCloseMany(tabIds: string[]): void;
  onOpenContextMenu(menu: TabContextMenuState | null): void;
  onOpenFileLocation(tab: WorkspaceTab): void;
}): React.JSX.Element | null {
  const visiblePreview = previewTab && !tabs.some((tab) => tab.id === previewTab.id) ? previewTab : null;
  if (tabs.length === 0 && !visiblePreview) return null;
  const orderedTabs = visiblePreview ? [...tabs, visiblePreview] : tabs;
  function openTabMenu(event: React.MouseEvent, tab: WorkspaceTab): void {
    event.preventDefault();
    event.stopPropagation();
    onOpenContextMenu({ x: event.clientX, y: event.clientY, tab, orderedTabs });
  }

  return <nav className="tab-strip" aria-label="工作区标签页">
    {tabs.map((tab) => {
      const dirty = dirtyTabIds.has(tab.id);
      const tabKindLabel = tab.kind === "file" ? "H" : tab.kind === "type" ? "S" : "G";
      return <div className={`${tab.id === activeTabId ? "workspace-tab active" : "workspace-tab"}${dirty ? " dirty" : ""}`} key={tab.id} onContextMenu={(event) => openTabMenu(event, tab)}>
      <button className="workspace-tab-main" aria-label={`切换到 ${tab.title}${dirty ? " 未保存" : ""}`} onClick={() => { void onActivate(tab); }}>
        <span className={tab.kind === "file" ? "tab-kind file" : tab.kind === "type" ? "tab-kind type" : "tab-kind git"}>{tabKindLabel}</span>
        <span>{tab.title}</span>
        {dirty && <small>●</small>}
      </button>
      <button className="workspace-tab-close" aria-label={`关闭 ${tab.title}`} onClick={() => onClose(tab.id)}>×</button>
    </div>;
    })}
    {visiblePreview && (() => {
      const dirty = dirtyTabIds.has(visiblePreview.id);
      const tabKindLabel = visiblePreview.kind === "file" ? "H" : visiblePreview.kind === "type" ? "S" : "G";
      return <div className={`${visiblePreview.id === activeTabId ? "workspace-tab preview active" : "workspace-tab preview"}${dirty ? " dirty" : ""}`} key={`preview:${visiblePreview.id}`} onContextMenu={(event) => openTabMenu(event, visiblePreview)}>
      <button className="workspace-tab-main" aria-label={`预览 ${visiblePreview.title}${dirty ? " 未保存" : ""}`} onClick={() => { void onActivate(visiblePreview); }}>
        <span className={visiblePreview.kind === "file" ? "tab-kind file" : visiblePreview.kind === "type" ? "tab-kind type" : "tab-kind git"}>{tabKindLabel}</span>
        <span>{visiblePreview.title}</span>
        <small>{dirty ? "●" : "Preview"}</small>
      </button>
      <button className="workspace-tab-close" aria-label={`关闭预览 ${visiblePreview.title}`} onClick={() => onClose(visiblePreview.id)}>×</button>
    </div>;
    })()}
    {contextMenu && <TabContextMenu
      menu={contextMenu}
      onClose={() => onOpenContextMenu(null)}
      onOpenFileLocation={onOpenFileLocation}
      onCloseTab={(tab) => onClose(tab.id)}
      onCloseMany={onCloseMany}
    />}
  </nav>;
}

function TabContextMenu({ menu, onClose, onOpenFileLocation, onCloseTab, onCloseMany }: {
  menu: TabContextMenuState;
  onClose(): void;
  onOpenFileLocation(tab: WorkspaceTab): void;
  onCloseTab(tab: WorkspaceTab): void;
  onCloseMany(tabIds: string[]): void;
}): React.JSX.Element {
  const index = menu.orderedTabs.findIndex((tab) => tab.id === menu.tab.id);
  const leftTabs = index > 0 ? menu.orderedTabs.slice(0, index) : [];
  const rightTabs = index >= 0 ? menu.orderedTabs.slice(index + 1) : [];
  const otherTabs = menu.orderedTabs.filter((tab) => tab.id !== menu.tab.id);

  function run(action: () => void): void {
    action();
    onClose();
  }

  return <div
    className="context-menu tab-context-menu"
    role="menu"
    aria-label="标签页菜单"
    style={{ left: menu.x, top: menu.y }}
    onClick={(event) => event.stopPropagation()}
    onContextMenu={(event) => event.preventDefault()}
  >
    <button role="menuitem" disabled={menu.tab.kind !== "file"} onClick={() => run(() => onOpenFileLocation(menu.tab))}>打开文件位置</button>
    <hr />
    <button role="menuitem" onClick={() => run(() => onCloseTab(menu.tab))}>关闭</button>
    <button role="menuitem" disabled={otherTabs.length === 0} onClick={() => run(() => onCloseMany(otherTabs.map((tab) => tab.id)))}>关闭其他标签</button>
    <button role="menuitem" disabled={leftTabs.length === 0} onClick={() => run(() => onCloseMany(leftTabs.map((tab) => tab.id)))}>关闭左侧标签</button>
    <button role="menuitem" disabled={rightTabs.length === 0} onClick={() => run(() => onCloseMany(rightTabs.map((tab) => tab.id)))}>关闭右侧标签</button>
  </div>;
}

function TreeNodes({
  nodes,
  selectedFilePath,
  selectedTypeId,
  selectedMemberId,
  expandedNodeIds,
  onToggleNode,
  onSelectFile,
  onPinFile,
  onSelectType,
  onPinType,
  onSelectMember,
  onPinMember,
  onOpenContextMenu,
  reorderEnabled,
  onReorderStructs,
  level = 0
}: {
  nodes: ProtocolTreeNode[];
  selectedFilePath: string | null;
  selectedTypeId: string | null;
  selectedMemberId: string | null;
  expandedNodeIds: Set<string>;
  onToggleNode(nodeId: string): void;
  onSelectFile(file: WorkspaceFileView): void;
  onPinFile(file: WorkspaceFileView): void;
  onSelectType(type: WorkspaceTypeView): void;
  onPinType(type: WorkspaceTypeView): void;
  onSelectMember(parent: WorkspaceTypeView, memberId: string): void;
  onPinMember(parent: WorkspaceTypeView, memberId: string): void;
  onOpenContextMenu(event: React.MouseEvent, target: ContextMenuState["target"]): void;
  reorderEnabled: boolean;
  onReorderStructs(headerPath: string, orderedStructIds: string[]): void;
  level?: number;
}): React.JSX.Element {
  return <div className="tree-level" style={{ "--level": level } as React.CSSProperties}>
    {nodes.map((node) => {
      if (node.kind === "folder") {
        const expanded = expandedNodeIds.has(node.id);
        return <div className="tree-branch" key={node.id}>
          <div className="tree-row folder" data-tree-node-id={node.id} onContextMenu={(event) => onOpenContextMenu(event, { kind: "folder", relativePath: node.relativePath })}>
            <button className="disclosure" aria-label={`${expanded ? "折叠" : "展开"}目录 ${node.name}`} aria-expanded={expanded} onClick={() => onToggleNode(node.id)}>{expanded ? "▾" : "▸"}</button>
            <button className="node-label folder-label" aria-label={`目录 ${node.name}`} onClick={() => onToggleNode(node.id)}><span className="icon folder-icon">■</span><span>{node.name}</span></button>
          </div>
          {expanded && <TreeNodes nodes={node.children} selectedFilePath={selectedFilePath} selectedTypeId={selectedTypeId} selectedMemberId={selectedMemberId} expandedNodeIds={expandedNodeIds} onToggleNode={onToggleNode} onSelectFile={onSelectFile} onPinFile={onPinFile} onSelectType={onSelectType} onPinType={onPinType} onSelectMember={onSelectMember} onPinMember={onPinMember} onOpenContextMenu={onOpenContextMenu} reorderEnabled={reorderEnabled} onReorderStructs={onReorderStructs} level={level + 1} />}
        </div>;
      }
      if (node.kind === "file") {
        const expanded = expandedNodeIds.has(node.id);
        return <div className="tree-branch" key={node.id}>
          <div className={node.file.path === selectedFilePath ? "tree-row active" : "tree-row"} data-tree-node-id={node.id} onContextMenu={(event) => onOpenContextMenu(event, { kind: "file", file: node.file })}>
            <button className="disclosure" aria-label={`${expanded ? "折叠" : "展开"} Header ${node.file.relativePath}`} aria-expanded={expanded} onClick={() => onToggleNode(node.id)}>{expanded ? "▾" : "▸"}</button>
            <button className="node-label" aria-label={`打开 Header ${node.file.relativePath}`} onClick={() => onSelectFile(node.file)} onDoubleClick={() => onPinFile(node.file)}><span className="icon file-icon">H</span><span>{node.name}</span>{node.file.encoding !== "utf8" && <small>{headerEncodingLabel(node.file.encoding)}</small>}</button>
          </div>
          {expanded && <TreeNodes nodes={node.children} selectedFilePath={selectedFilePath} selectedTypeId={selectedTypeId} selectedMemberId={selectedMemberId} expandedNodeIds={expandedNodeIds} onToggleNode={onToggleNode} onSelectFile={onSelectFile} onPinFile={onPinFile} onSelectType={onSelectType} onPinType={onPinType} onSelectMember={onSelectMember} onPinMember={onPinMember} onOpenContextMenu={onOpenContextMenu} reorderEnabled={reorderEnabled} onReorderStructs={onReorderStructs} level={level + 1} />}
        </div>;
      }
      if (node.kind === "type") {
        const expanded = expandedNodeIds.has(node.id);
        const siblingStructIds = nodes.filter((item): item is Extract<ProtocolTreeNode, { kind: "type" }> => item.kind === "type" && item.type.kind === "struct").map((item) => item.type.id);
        return <div className="tree-branch" key={node.id}>
          <div
            className={`${node.type.id === selectedTypeId && !selectedMemberId ? "tree-row active" : "tree-row"}${node.type.kind === "struct" ? " type-reorderable" : ""}`}
            data-tree-node-id={node.id}
            onContextMenu={(event) => onOpenContextMenu(event, { kind: "type", type: node.type })}
            onDragOver={(event) => { if (reorderEnabled && node.type.kind === "struct") event.preventDefault(); }}
            onDrop={(event) => {
              if (!reorderEnabled || node.type.kind !== "struct") return;
              event.preventDefault();
              const sourceId = event.dataTransfer.getData("application/x-protovault-struct");
              if (!sourceId || sourceId === node.type.id || !siblingStructIds.includes(sourceId)) return;
              onReorderStructs(node.type.file, moveIdToTarget(siblingStructIds, sourceId, node.type.id));
            }}
          >
            <button className="disclosure" aria-label={`${expanded ? "折叠" : "展开"}类型 ${node.type.qualifiedName}`} aria-expanded={expanded} onClick={() => onToggleNode(node.id)}>{expanded ? "▾" : "▸"}</button>
            {node.type.kind === "struct" && <button
              className="tree-drag-handle"
              aria-label={`拖动结构体 ${node.type.qualifiedName}`}
              title={reorderEnabled ? "拖动调整当前 Header 内的结构体顺序" : "清空树图搜索后可调整结构体顺序"}
              draggable={reorderEnabled}
              disabled={!reorderEnabled}
              onClick={(event) => event.stopPropagation()}
              onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-protovault-struct", node.type.id);
              }}
            >⋮</button>}
            <button className="node-label" aria-label={node.type.qualifiedName} onClick={() => onSelectType(node.type)} onDoubleClick={() => onPinType(node.type)}><span className="icon type-icon">{node.type.kind === "struct" ? "S" : "E"}</span><span>{node.name}</span></button>
          </div>
          {expanded && <TreeNodes nodes={node.children} selectedFilePath={selectedFilePath} selectedTypeId={selectedTypeId} selectedMemberId={selectedMemberId} expandedNodeIds={expandedNodeIds} onToggleNode={onToggleNode} onSelectFile={onSelectFile} onPinFile={onPinFile} onSelectType={onSelectType} onPinType={onPinType} onSelectMember={onSelectMember} onPinMember={onPinMember} onOpenContextMenu={onOpenContextMenu} reorderEnabled={reorderEnabled} onReorderStructs={onReorderStructs} level={level + 1} />}
        </div>;
      }
      return <button className={node.id === selectedMemberId ? "tree-row member active" : "tree-row member"} data-tree-node-id={node.id} key={node.id} aria-label={`${node.parent.name} ${node.name}`} onClick={() => onSelectMember(node.parent, node.id)} onDoubleClick={() => onPinMember(node.parent, node.id)} onContextMenu={(event) => node.field ? onOpenContextMenu(event, { kind: "field", type: node.parent, field: node.field }) : node.enumValue ? onOpenContextMenu(event, { kind: "enum-value", type: node.parent, value: node.enumValue }) : undefined}>
        <span className="disclosure-spacer" /><span className="icon field-icon">{node.field ? "f" : "#"}</span><span>{node.name}</span>
        {node.field && <small>{node.field.type}</small>}
        {node.enumValue && <small>{node.enumValue.value ?? "auto"}</small>}
      </button>;
    })}
  </div>;
}

function StructuredActionPanel({
  action,
  workspace,
  selectedFile,
  selectedType,
  loading,
  headerRelativePath,
  headerEditRelativePath,
  headerIncludePaths,
  structHeaderPath,
  structName,
  structEditName,
  enumHeaderPath,
  enumName,
  enumEditName,
  fieldTypeOptions,
  fieldType,
  fieldName,
  fieldInitializer,
  enumValueName,
  enumValueNumber,
  onHeaderRelativePathChange,
  onHeaderEditRelativePathChange,
  onHeaderIncludePathsChange,
  onStructHeaderPathChange,
  onStructNameChange,
  onStructEditNameChange,
  onEnumHeaderPathChange,
  onEnumNameChange,
  onEnumEditNameChange,
  onFieldTypeChange,
  onFieldNameChange,
  onFieldInitializerChange,
  onEnumValueNameChange,
  onEnumValueNumberChange,
  onCancel,
  onCreateHeader,
  onCreateStruct,
  onCreateEnum,
  onRenameHeader,
  onDeleteHeader,
  onUpdateHeaderIncludes,
  onRenameStruct,
  onDeleteStruct,
  onRenameEnum,
  onDeleteEnum,
  onAddField,
  onUpdateField,
  onDeleteField,
  onAddEnumValue,
  onUpdateEnumValue,
  onDeleteEnumValue
}: {
  action: WorkspaceAction;
  workspace: WorkspaceView;
  selectedFile?: WorkspaceFileView;
  selectedType?: WorkspaceTypeView;
  loading: boolean;
  headerRelativePath: string;
  headerEditRelativePath: string;
  headerIncludePaths: string[];
  structHeaderPath: string;
  structName: string;
  structEditName: string;
  enumHeaderPath: string;
  enumName: string;
  enumEditName: string;
  fieldTypeOptions: FieldTypeOption[];
  fieldType: string;
  fieldName: string;
  fieldInitializer: string;
  enumValueName: string;
  enumValueNumber: string;
  onHeaderRelativePathChange(value: string): void;
  onHeaderEditRelativePathChange(value: string): void;
  onHeaderIncludePathsChange(value: string[]): void;
  onStructHeaderPathChange(value: string): void;
  onStructNameChange(value: string): void;
  onStructEditNameChange(value: string): void;
  onEnumHeaderPathChange(value: string): void;
  onEnumNameChange(value: string): void;
  onEnumEditNameChange(value: string): void;
  onFieldTypeChange(value: string): void;
  onFieldNameChange(value: string): void;
  onFieldInitializerChange(value: string): void;
  onEnumValueNameChange(value: string): void;
  onEnumValueNumberChange(value: string): void;
  onCancel(): void;
  onCreateHeader(relativeDirectory?: string): void;
  onCreateStruct(): void;
  onCreateEnum(): void;
  onRenameHeader(): void;
  onDeleteHeader(): void;
  onUpdateHeaderIncludes(): void;
  onRenameStruct(): void;
  onDeleteStruct(): void;
  onRenameEnum(): void;
  onDeleteEnum(): void;
  onAddField(): void;
  onUpdateField(): void;
  onDeleteField(): void;
  onAddEnumValue(): void;
  onUpdateEnumValue(): void;
  onDeleteEnumValue(): void;
}): React.JSX.Element {
  const title = action === "create-header" ? "新建 Header"
    : action === "create-struct" ? "新增数据结构"
      : action === "create-enum" ? "新增枚举"
      : action === "edit-header" ? "编辑 Header"
        : action === "edit-struct" ? "编辑数据结构"
          : action === "edit-enum" ? "编辑枚举"
            : action === "add-field" ? "添加字段"
              : action === "add-enum-value" ? "添加枚举项"
                : action === "edit-enum-value" ? "编辑枚举项"
                  : "编辑字段";
  const description = action === "create-header"
    ? "在当前工作区内创建一个受控 Header 文件。"
    : action === "create-struct"
      ? "选择目标 Header，并插入一个最小 struct。"
      : action === "create-enum"
        ? "选择目标 Header，并插入一个 enum class。"
      : action === "edit-header"
        ? "重命名或删除当前 Header 文件。"
        : action === "edit-struct"
          ? `重命名或删除当前 struct ${selectedType?.name ?? ""}。`
          : action === "edit-enum"
            ? `重命名或删除当前 enum ${selectedType?.name ?? ""}。`
            : action === "add-field"
              ? `向当前 struct ${selectedType?.name ?? ""} 追加字段。`
              : action === "add-enum-value"
                ? `向当前 enum ${selectedType?.name ?? ""} 追加枚举项。`
                : action === "edit-enum-value"
                  ? `修改或删除当前 enum ${selectedType?.name ?? ""} 中的枚举项。`
                  : `修改或删除当前 struct ${selectedType?.name ?? ""} 中的字段。`;
  const includeCandidates = selectedFile
    ? workspace.files.filter((file) => file.path !== selectedFile.path).sort((a, b) => a.relativePath.localeCompare(b.relativePath))
    : [];
  const selectedIncludeSet = new Set(headerIncludePaths);

  function toggleHeaderInclude(relativePath: string): void {
    if (selectedIncludeSet.has(relativePath)) {
      onHeaderIncludePathsChange(headerIncludePaths.filter((item) => item !== relativePath));
    } else {
      onHeaderIncludePathsChange([...headerIncludePaths, relativePath].sort((a, b) => a.localeCompare(b)));
    }
  }

  return <section className="action-panel" aria-label="结构化编辑">
    <div className="action-panel-title">
      <div><p className="eyebrow">STRUCTURED EDIT</p><h2>{title}</h2><p>{description}</p></div>
      <button type="button" onClick={onCancel} disabled={loading}>关闭</button>
    </div>

    {action === "create-header" && <form className="action-form" onSubmit={(event) => { event.preventDefault(); onCreateHeader(); }}>
      <label>
        <span>Header 相对路径</span>
        <input value={headerRelativePath} onChange={(event) => onHeaderRelativePathChange(event.target.value)} placeholder="headers/protocol.hpp" autoFocus />
      </label>
      <small>路径必须位于当前 workspace 内，后缀支持 .h/.hh/.hpp/.hxx。</small>
      <button type="submit" disabled={loading}>创建 Header</button>
    </form>}

    {action === "create-struct" && <form className="action-form" onSubmit={(event) => { event.preventDefault(); onCreateStruct(); }}>
      <label>
        <span>目标 Header</span>
        <select value={structHeaderPath} onChange={(event) => onStructHeaderPathChange(event.target.value)}>
          {workspace.files.map((file) => <option key={file.path} value={file.path}>{file.relativePath}</option>)}
        </select>
      </label>
      <label>
        <span>Struct 名称</span>
        <input value={structName} onChange={(event) => onStructNameChange(event.target.value)} placeholder="PacketHeader" autoFocus />
      </label>
      <button type="submit" disabled={loading || workspace.files.length === 0}>创建 Struct</button>
    </form>}

    {action === "create-enum" && <form className="action-form" onSubmit={(event) => { event.preventDefault(); onCreateEnum(); }}>
      <label>
        <span>目标 Header</span>
        <select value={enumHeaderPath} onChange={(event) => onEnumHeaderPathChange(event.target.value)}>
          {workspace.files.map((file) => <option key={file.path} value={file.path}>{file.relativePath}</option>)}
        </select>
      </label>
      <label>
        <span>Enum 名称</span>
        <input value={enumName} onChange={(event) => onEnumNameChange(event.target.value)} placeholder="PacketKind" autoFocus />
      </label>
      <button type="submit" disabled={loading || workspace.files.length === 0}>创建 Enum</button>
    </form>}

    {action === "edit-header" && <form className="action-form action-form-grid" onSubmit={(event) => { event.preventDefault(); onRenameHeader(); }}>
      <label>
        <span>Header 相对路径</span>
        <input value={headerEditRelativePath} onChange={(event) => onHeaderEditRelativePathChange(event.target.value)} placeholder="headers/protocol.hpp" autoFocus />
      </label>
      <small>重命名不会自动更新其他 Header 的 include 路径。</small>
      <div className="header-include-editor">
        <div className="header-include-title">
          <span>依赖 Header</span>
          <button type="button" className="inline-action" disabled={loading || !selectedFile} onClick={onUpdateHeaderIncludes}>保存依赖</button>
        </div>
        <p>只管理工作区内的双引号 include；保存时会检查循环引用。</p>
        <div className="header-include-list">
          {includeCandidates.length === 0
            ? <small>当前没有可选 Header。</small>
            : includeCandidates.map((file) => <label key={file.path} className="header-include-option">
                <input
                  type="checkbox"
                  checked={selectedIncludeSet.has(file.relativePath)}
                  onChange={() => toggleHeaderInclude(file.relativePath)}
                />
                <span>{file.relativePath}</span>
              </label>)}
        </div>
      </div>
      <div className="form-actions">
        <button type="submit" disabled={loading}>保存修改</button>
        <button type="button" className="danger" disabled={loading} onClick={onDeleteHeader}>删除 Header</button>
      </div>
    </form>}

    {action === "edit-struct" && <form className="action-form action-form-grid" onSubmit={(event) => { event.preventDefault(); onRenameStruct(); }}>
      <label>
        <span>Struct 名称</span>
        <input value={structEditName} onChange={(event) => onStructEditNameChange(event.target.value)} placeholder="PacketHeader" autoFocus />
      </label>
      <small>重命名当前只修改 struct 声明，不自动改引用类型。</small>
      <div className="form-actions">
        <button type="submit" disabled={loading || selectedType?.kind !== "struct"}>保存修改</button>
        <button type="button" className="danger" disabled={loading || selectedType?.kind !== "struct"} onClick={onDeleteStruct}>删除 Struct</button>
      </div>
    </form>}

    {action === "edit-enum" && <form className="action-form action-form-grid" onSubmit={(event) => { event.preventDefault(); onRenameEnum(); }}>
      <label>
        <span>Enum 名称</span>
        <input value={enumEditName} onChange={(event) => onEnumEditNameChange(event.target.value)} placeholder="PacketKind" autoFocus />
      </label>
      <small>重命名当前只修改 enum 声明，不自动改引用类型。</small>
      <div className="form-actions">
        <button type="submit" disabled={loading || selectedType?.kind !== "enum"}>保存修改</button>
        <button type="button" className="danger" disabled={loading || selectedType?.kind !== "enum"} onClick={onDeleteEnum}>删除 Enum</button>
      </div>
    </form>}

    {action === "add-field" && <form className="action-form action-form-grid" onSubmit={(event) => { event.preventDefault(); onAddField(); }}>
      <FieldTypeInput label="字段类型" value={fieldType} options={fieldTypeOptions} onChange={onFieldTypeChange} autoFocus />
      <label>
        <span>字段名称</span>
        <input value={fieldName} onChange={(event) => onFieldNameChange(event.target.value)} placeholder="value" />
      </label>
      <label>
        <span>初始值</span>
        <input value={fieldInitializer} onChange={(event) => onFieldInitializerChange(event.target.value)} placeholder="可空，例如 0 / false / {}" />
      </label>
      <small>当前目标：{selectedType?.qualifiedName ?? "未选择 struct"}</small>
      <button type="submit" disabled={loading || selectedType?.kind !== "struct"}>添加字段</button>
    </form>}

    {action === "edit-field" && <form className="action-form action-form-grid" onSubmit={(event) => { event.preventDefault(); onUpdateField(); }}>
      <FieldTypeInput label="字段类型" value={fieldType} options={fieldTypeOptions} onChange={onFieldTypeChange} autoFocus />
      <label>
        <span>字段名称</span>
        <input value={fieldName} onChange={(event) => onFieldNameChange(event.target.value)} placeholder="value" />
      </label>
      <label>
        <span>初始值</span>
        <input value={fieldInitializer} onChange={(event) => onFieldInitializerChange(event.target.value)} placeholder="可空，例如 0 / false / {}" />
      </label>
      <div className="form-actions">
        <button type="submit" disabled={loading || selectedType?.kind !== "struct"}>保存修改</button>
        <button type="button" className="danger" disabled={loading || selectedType?.kind !== "struct"} onClick={onDeleteField}>删除字段</button>
      </div>
    </form>}

    {action === "add-enum-value" && <form className="action-form action-form-grid" onSubmit={(event) => { event.preventDefault(); onAddEnumValue(); }}>
      <label>
        <span>枚举项名称</span>
        <input value={enumValueName} onChange={(event) => onEnumValueNameChange(event.target.value)} placeholder="Unknown" autoFocus />
      </label>
      <label>
        <span>枚举值</span>
        <input value={enumValueNumber} onChange={(event) => onEnumValueNumberChange(event.target.value)} placeholder="留空自动编号" />
      </label>
      <small>当前目标：{selectedType?.qualifiedName ?? "未选择 enum"}</small>
      <button type="submit" disabled={loading || selectedType?.kind !== "enum"}>添加枚举项</button>
    </form>}

    {action === "edit-enum-value" && <form className="action-form action-form-grid" onSubmit={(event) => { event.preventDefault(); onUpdateEnumValue(); }}>
      <label>
        <span>枚举项名称</span>
        <input value={enumValueName} onChange={(event) => onEnumValueNameChange(event.target.value)} placeholder="Unknown" autoFocus />
      </label>
      <label>
        <span>枚举值</span>
        <input value={enumValueNumber} onChange={(event) => onEnumValueNumberChange(event.target.value)} placeholder="留空自动编号" />
      </label>
      <div className="form-actions">
        <button type="submit" disabled={loading || selectedType?.kind !== "enum"}>保存修改</button>
        <button type="button" className="danger" disabled={loading || selectedType?.kind !== "enum"} onClick={onDeleteEnumValue}>删除枚举项</button>
      </div>
    </form>}
  </section>;
}

function FieldTypeInput({ label, value, options, onChange, autoFocus = false, compact = false }: {
  label: string;
  value: string;
  options: FieldTypeOption[];
  onChange(value: string): void;
  autoFocus?: boolean;
  compact?: boolean;
}): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const [activeGroup, setActiveGroup] = React.useState<"base" | "composite" | null>(null);
  const rootRef = React.useRef<HTMLLabelElement>(null);
  const query = value.trim().toLowerCase();
  const visibleOptions = React.useMemo(() => {
    if (showAll || !query) return options;
    return options.filter((option) => `${option.value} ${option.label} ${option.detail ?? ""}`.toLowerCase().includes(query));
  }, [options, query, showAll]);
  const compositeOptions = visibleOptions.filter((option) => option.group === "composite");
  const baseOptions = visibleOptions.filter((option) => option.group === "base");

  React.useEffect(() => {
    function closeOnOutside(event: MouseEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", closeOnOutside);
    return () => window.removeEventListener("mousedown", closeOnOutside);
  }, []);

  function selectOption(option: FieldTypeOption): void {
    onChange(option.value);
    setOpen(false);
    setShowAll(false);
    setActiveGroup(null);
  }

  return <label className={compact ? "field-type-input compact" : "field-type-input"} ref={rootRef}>
    <span>{label}</span>
    <div className="field-type-box">
      <input
        className="table-input mono"
        aria-label={label}
        value={value}
        onFocus={() => {
          setOpen(true);
          setShowAll(true);
          setActiveGroup(null);
        }}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setShowAll(false);
          setActiveGroup(null);
        }}
        placeholder="std::uint32_t"
        autoFocus={autoFocus}
      />
      <button type="button" className="field-type-index-button" aria-label={`${label} 类型索引`} onClick={() => {
        setOpen((current) => current && showAll ? false : true);
        setShowAll(true);
        setActiveGroup(null);
      }}>⌄</button>
      {open && <div className="field-type-menu" role="listbox" aria-label={`${label} 候选类型`}>
        {!activeGroup && <div className="field-type-levels">
          <button type="button" onClick={() => setActiveGroup("base")}>
            <span>基础类型</span>
            <small>{baseOptions.length} 个可选类型</small>
          </button>
          <button type="button" onClick={() => setActiveGroup("composite")}>
            <span>组合类型</span>
            <small>{compositeOptions.length} 个当前 Header 可见类型</small>
          </button>
        </div>}
        {activeGroup === "base" && <>
          <button type="button" className="field-type-back" onClick={() => setActiveGroup(null)}>← 类型分类</button>
          <FieldTypeGroup title="基础支持类型" emptyText="没有匹配的基础类型" options={baseOptions} onSelect={selectOption} />
        </>}
        {activeGroup === "composite" && <>
          <button type="button" className="field-type-back" onClick={() => setActiveGroup(null)}>← 类型分类</button>
          <FieldTypeGroup title="组合类型" emptyText="当前 Header 依赖范围内没有匹配的组合类型" options={compositeOptions} onSelect={selectOption} />
        </>}
      </div>}
    </div>
  </label>;
}

function FieldTypeGroup({ title, emptyText, options, onSelect }: {
  title: string;
  emptyText: string;
  options: FieldTypeOption[];
  onSelect(option: FieldTypeOption): void;
}): React.JSX.Element {
  return <section className="field-type-group">
    <h3>{title}</h3>
    {options.length === 0
      ? <p>{emptyText}</p>
      : options.map((option) => <button
          type="button"
          role="option"
          key={`${option.group}:${option.value}`}
          onClick={() => onSelect(option)}
        >
          <span>{option.label}</span>
          {option.detail && <small>{option.detail}</small>}
        </button>)}
  </section>;
}

function ProtocolEditor({
  type,
  workspaceTypes,
  selectedMemberId,
  loading,
  fieldTypeOptions,
  dirtyNotes,
  dirtyStructuralEdits,
  selectedFieldIds,
  clipboardCount,
  onEditType,
  onAddFieldInline,
  onAddEnumValueInline,
  onFieldDraftChange,
  onEnumValueDraftChange,
  onSaveStructuralEdit,
  onJumpToType,
  onSelectMember,
  onLocateMemberInTree,
  onNoteChange,
  onFieldSelectionChange,
  onCopyFields,
  onPasteFields,
  onReorderFields,
  onOpenContextMenu,
  onRequestConfirm
}: {
  type: WorkspaceTypeView;
  workspaceTypes: WorkspaceTypeView[];
  selectedMemberId: string | null;
  loading: boolean;
  fieldTypeOptions: FieldTypeOption[];
  dirtyNotes: Record<string, string>;
  dirtyStructuralEdits: Record<string, DirtyStructuralEdit>;
  selectedFieldIds: string[];
  clipboardCount: number;
  onEditType(): void;
  onAddFieldInline(type: WorkspaceTypeView, fieldType: string, fieldName: string, initializer: string): Promise<boolean>;
  onAddEnumValueInline(type: WorkspaceTypeView, valueName: string, valueNumber: string): Promise<boolean>;
  onFieldDraftChange(type: WorkspaceTypeView, field: WorkspaceFieldView, fieldType: string, fieldName: string, initializer: string): void;
  onEnumValueDraftChange(type: WorkspaceTypeView, value: WorkspaceEnumValueView, valueName: string, valueNumber: string): void;
  onSaveStructuralEdit(targetId: string): Promise<boolean>;
  onJumpToType(type: WorkspaceTypeView): void;
  onSelectMember(memberId: string): void;
  onLocateMemberInTree(type: WorkspaceTypeView, memberId: string): void;
  onNoteChange(targetId: string, value: string, savedValue: string): void;
  onFieldSelectionChange(fieldIds: string[]): void;
  onCopyFields(fields: WorkspaceFieldView[]): void;
  onPasteFields(): Promise<boolean>;
  onReorderFields(orderedFieldIds: string[]): Promise<boolean>;
  onOpenContextMenu(event: React.MouseEvent, target: ContextMenuState["target"]): void;
  onRequestConfirm(dialog: ConfirmDialogState): Promise<boolean>;
}): React.JSX.Element {
  const [addingField, setAddingField] = React.useState(false);
  const [editingFieldId, setEditingFieldId] = React.useState<string | null>(null);
  const [draftFieldType, setDraftFieldType] = React.useState("std::uint32_t");
  const [draftFieldName, setDraftFieldName] = React.useState("value");
  const [draftFieldInitializer, setDraftFieldInitializer] = React.useState("");
  const [addingEnumValue, setAddingEnumValue] = React.useState(false);
  const [editingEnumValueId, setEditingEnumValueId] = React.useState<string | null>(null);
  const [draftEnumValueName, setDraftEnumValueName] = React.useState("NewValue");
  const [draftEnumValueNumber, setDraftEnumValueNumber] = React.useState("");
  const fieldSelectionAnchorRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    setAddingField(false);
    setEditingFieldId(null);
    setDraftFieldType("std::uint32_t");
    setDraftFieldName("value");
    setDraftFieldInitializer("");
    setAddingEnumValue(false);
    setEditingEnumValueId(null);
    setDraftEnumValueName("NewValue");
    setDraftEnumValueNumber("");
    fieldSelectionAnchorRef.current = null;
  }, [type.id]);

  function beginAddField(): void {
    setAddingField(true);
    setEditingFieldId(null);
    setDraftFieldType("std::uint32_t");
    setDraftFieldName(`field${type.fields.length + 1}`);
    setDraftFieldInitializer("");
  }

  function beginEditField(field: WorkspaceFieldView): void {
    const edit = dirtyStructuralEdits[field.id];
    setAddingField(false);
    setEditingFieldId(field.id);
    setDraftFieldType(edit?.kind === "field" ? edit.fieldType : field.type);
    setDraftFieldName(edit?.kind === "field" ? edit.fieldName : field.name);
    setDraftFieldInitializer(edit?.kind === "field" ? edit.fieldInitializer : field.initializer ?? "");
    onSelectMember(field.id);
  }

  function beginAddEnumValue(): void {
    setAddingEnumValue(true);
    setEditingEnumValueId(null);
    setDraftEnumValueName(`Value${type.values.length + 1}`);
    setDraftEnumValueNumber(nextInlineEnumValueNumber(type));
  }

  function nextInlineEnumValueNumber(enumType: WorkspaceTypeView): string {
    const values = enumType.values
      .map((value) => value.value)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    return String(values.length === 0 ? 0 : Math.max(...values) + 1);
  }

  function beginEditEnumValue(value: WorkspaceEnumValueView): void {
    const edit = dirtyStructuralEdits[value.id];
    setAddingEnumValue(false);
    setEditingEnumValueId(value.id);
    setDraftEnumValueName(edit?.kind === "enum-value" ? edit.valueName : value.name);
    setDraftEnumValueNumber(edit?.kind === "enum-value" ? edit.valueNumber : value.value === undefined ? "" : String(value.value));
    onSelectMember(value.id);
  }

  async function saveAddedField(): Promise<void> {
    const ok = await onAddFieldInline(type, draftFieldType, draftFieldName, draftFieldInitializer);
    if (ok) setAddingField(false);
  }

  async function saveAddedEnumValue(): Promise<void> {
    const ok = await onAddEnumValueInline(type, draftEnumValueName, draftEnumValueNumber);
    if (ok) setAddingEnumValue(false);
  }

  function noteValue(target: { id: string; note?: string }): string {
    return dirtyNotes[target.id] ?? target.note ?? "";
  }

  function noteDirty(target: { id: string }): boolean {
    return dirtyNotes[target.id] !== undefined;
  }

  function noteEditor(target: { id: string; note?: string }, label: string, compact = false): React.JSX.Element {
    const dirty = noteDirty(target);
    return <div className={compact ? "inline-note-editor compact" : "inline-note-editor"}>
      <textarea
        aria-label={label}
        value={noteValue(target)}
        placeholder="记录语义说明、单位、范围、兼容性约束…"
        onChange={(event) => onNoteChange(target.id, event.target.value, target.note ?? "")}
      />
      <small className={dirty ? "dirty-hint" : "saved-hint"}>{dirty ? "未保存 · Ctrl+S" : "已同步"}</small>
    </div>;
  }

  function changeFieldDraft(field: WorkspaceFieldView, nextFieldType: string, nextFieldName: string, nextInitializer: string): void {
    setDraftFieldType(nextFieldType);
    setDraftFieldName(nextFieldName);
    setDraftFieldInitializer(nextInitializer);
    onFieldDraftChange(type, field, nextFieldType, nextFieldName, nextInitializer);
  }

  function changeEnumValueDraft(value: WorkspaceEnumValueView, nextValueName: string, nextValueNumber: string): void {
    setDraftEnumValueName(nextValueName);
    setDraftEnumValueNumber(nextValueNumber);
    onEnumValueDraftChange(type, value, nextValueName, nextValueNumber);
  }

  function fieldTypeDisplay(field: WorkspaceFieldView): React.JSX.Element {
    const edit = dirtyStructuralEdits[field.id];
    const fieldType = edit?.kind === "field" ? edit.fieldType : field.type;
    const referencedType = resolveWorkspaceTypeReference(workspaceTypes, fieldType, type.id);
    if (!referencedType) return <code>{fieldType}</code>;
    return <span
      className="type-link"
      title={`Ctrl+点击跳转到 ${referencedType.qualifiedName}`}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey) {
          event.stopPropagation();
          onJumpToType(referencedType);
        }
      }}
    >
      {fieldType}
    </span>;
  }

  function selectMemberFromTable(event: React.MouseEvent, memberId: string): void {
    if (event.ctrlKey || event.metaKey) {
      onLocateMemberInTree(type, memberId);
      return;
    }
    if (type.kind === "struct") {
      if (event.shiftKey) selectFieldRange(memberId);
      else fieldSelectionAnchorRef.current = memberId;
    }
    onSelectMember(memberId);
  }

  const typeDirty = dirtyNotes[type.id] !== undefined
    || type.fields.some((field) => dirtyNotes[field.id] !== undefined || dirtyStructuralEdits[field.id] !== undefined)
    || type.values.some((value) => dirtyNotes[value.id] !== undefined || dirtyStructuralEdits[value.id] !== undefined);

  const selectedFields = type.fields.filter((field) => selectedFieldIds.includes(field.id));
  const allFieldsSelected = type.fields.length > 0 && selectedFields.length === type.fields.length;

  function toggleAllFields(): void {
    onFieldSelectionChange(allFieldsSelected ? [] : type.fields.map((field) => field.id));
    fieldSelectionAnchorRef.current = allFieldsSelected ? null : type.fields[0]?.id ?? null;
  }

  function selectFieldRange(fieldId: string): void {
    const anchorId = fieldSelectionAnchorRef.current;
    const anchorIndex = anchorId ? type.fields.findIndex((field) => field.id === anchorId) : -1;
    const targetIndex = type.fields.findIndex((field) => field.id === fieldId);
    if (anchorIndex < 0 || targetIndex < 0) {
      onFieldSelectionChange([...new Set([...selectedFieldIds, fieldId])]);
      fieldSelectionAnchorRef.current = fieldId;
      return;
    }
    const start = Math.min(anchorIndex, targetIndex);
    const end = Math.max(anchorIndex, targetIndex);
    const rangeIds = type.fields.slice(start, end + 1).map((field) => field.id);
    onFieldSelectionChange([...new Set([...selectedFieldIds, ...rangeIds])]);
  }

  function toggleField(fieldId: string, shiftKey = false): void {
    if (shiftKey) {
      selectFieldRange(fieldId);
      return;
    }
    onFieldSelectionChange(selectedFieldIds.includes(fieldId)
      ? selectedFieldIds.filter((id) => id !== fieldId)
      : [...selectedFieldIds, fieldId]);
    fieldSelectionAnchorRef.current = fieldId;
  }

  async function dropField(event: React.DragEvent, targetFieldId: string): Promise<void> {
    event.preventDefault();
    if (typeDirty || loading) return;
    const sourceId = event.dataTransfer.getData("application/x-protovault-field");
    if (!sourceId || sourceId === targetFieldId || !type.fields.some((field) => field.id === sourceId)) return;
    await onReorderFields(moveIdToTarget(type.fields.map((field) => field.id), sourceId, targetFieldId));
  }

  async function finishRowEditFromBlankClick(event: React.MouseEvent<HTMLDivElement>): Promise<void> {
    const target = event.target as HTMLElement;
    if (target.closest("table, button, input, textarea, .field-type-menu, .editor-title, .editor-note-card")) return;
    const editingId = editingFieldId ?? editingEnumValueId;
    if (!editingId) return;
    const dirty = dirtyStructuralEdits[editingId] !== undefined;
    if (dirty) {
      const shouldSave = await onRequestConfirm({
        title: "保存当前行？",
        message: "当前行存在未保存的结构化更改。",
        detail: "确认后会保存字段或枚举项修改；取消会继续保留编辑状态。",
        confirmLabel: "保存当前行",
        cancelLabel: "继续编辑"
      });
      if (!shouldSave) return;
      const ok = await onSaveStructuralEdit(editingId);
      if (!ok) return;
    }
    setEditingFieldId(null);
    setEditingEnumValueId(null);
  }

  return <div className="editor" onMouseDown={(event) => { void finishRowEditFromBlankClick(event); }} onContextMenu={(event) => onOpenContextMenu(event, { kind: "type", type })}>
    <div className="editor-title">
      <div><p className="eyebrow">{type.kind}</p><h2>{type.name}</h2><p>{type.qualifiedName}</p></div>
      <div className="editor-actions">
        <span className={typeDirty ? "status dirty" : "status"}>{typeDirty ? "未保存 · Ctrl+S" : "AST 已同步"}</span>
        {type.kind === "struct" && <button className="inline-action" disabled={selectedFields.length === 0} onClick={() => onCopyFields(selectedFields)}>复制字段 ({selectedFields.length})</button>}
        {type.kind === "struct" && <button className="inline-action" disabled={clipboardCount === 0 || typeDirty || loading} onClick={() => void onPasteFields()}>粘贴字段 ({clipboardCount})</button>}
        {type.kind === "struct" && <button className="inline-action" disabled={loading} onClick={beginAddField}>添加字段</button>}
        {type.kind === "enum" && <button className="inline-action" disabled={loading} onClick={beginAddEnumValue}>添加枚举项</button>}
        <button className="inline-action" onClick={onEditType}>{type.kind === "struct" ? "编辑 Struct" : "编辑 Enum"}</button>
      </div>
    </div>
    <section className="editor-note-card" aria-label={`${type.name} 注释编辑`}>
      <div>
        <h3>类型注释</h3>
        <p>类型注释同步到 Header 上方的 <code>/// @brief</code>；字段注释同步到字段声明同行的 <code>// 注释</code>。</p>
      </div>
      {noteEditor(type, `${type.name} 类型注释`)}
    </section>
    <div className="table-scroll">
    {type.kind === "struct" ? <table><thead><tr><th className="field-row-tools" aria-label="批量选择字段"><input type="checkbox" aria-label={`选择 ${type.name} 全部字段`} checked={allFieldsSelected} onChange={toggleAllFields} /></th><th>字段</th><th>类型</th><th>初始值</th><th>注释</th></tr></thead><tbody>
      {type.fields.map((field) => {
        const editing = editingFieldId === field.id;
        const edit = dirtyStructuralEdits[field.id];
        const displayName = edit?.kind === "field" ? edit.fieldName : field.name;
        const displayType = edit?.kind === "field" ? edit.fieldType : field.type;
        const displayInitializer = edit?.kind === "field" ? edit.fieldInitializer : field.initializer ?? "";
        const dirty = edit !== undefined || dirtyNotes[field.id] !== undefined;
        return <tr
          className={`${field.id === selectedMemberId ? "selected-row" : ""}${dirty ? " dirty-row" : ""}`.trim() || undefined}
          key={field.id}
          aria-label={`${displayName} ${displayType}${displayInitializer ? ` ${displayInitializer}` : ""}${noteValue(field) ? ` ${noteValue(field)}` : ""}`}
          onClick={(event) => selectMemberFromTable(event, field.id)}
          onDoubleClick={() => beginEditField(field)}
          onContextMenu={(event) => onOpenContextMenu(event, { kind: "field", type, field })}
          onDragOver={(event) => { if (!typeDirty && !loading) event.preventDefault(); }}
          onDrop={(event) => { void dropField(event, field.id); }}
        >
          <td className="field-row-tools" aria-label="字段选择与排序" onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
            <input
              type="checkbox"
              aria-label={`选择字段 ${field.name}`}
              checked={selectedFieldIds.includes(field.id)}
              onChange={(event) => toggleField(field.id, "shiftKey" in event.nativeEvent && Boolean(event.nativeEvent.shiftKey))}
            />
            <button
              type="button"
              className="field-drag-handle"
              aria-label={`拖动字段 ${field.name}`}
              title={typeDirty ? "请先保存当前修改，再调整字段顺序" : "拖动调整字段顺序"}
              draggable={!typeDirty && !loading}
              disabled={typeDirty || loading}
              onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-protovault-field", field.id);
              }}
            >⋮⋮</button>
          </td>
          {editing
            ? <>
                <td><input className="table-input" aria-label="字段名称" value={draftFieldName} onChange={(event) => changeFieldDraft(field, draftFieldType, event.target.value, draftFieldInitializer)} onKeyDown={(event) => { if (event.key === "Escape") setEditingFieldId(null); }} autoFocus /></td>
                <td><FieldTypeInput compact label="字段类型" value={draftFieldType} options={fieldTypeOptions} onChange={(value) => changeFieldDraft(field, value, draftFieldName, draftFieldInitializer)} /></td>
                <td><input className="table-input mono" aria-label="字段初始值" value={draftFieldInitializer} onChange={(event) => changeFieldDraft(field, draftFieldType, draftFieldName, event.target.value)} placeholder="可空" /></td>
                <td>{noteEditor(field, `${field.name} 字段注释`, true)}</td>
              </>
            : <>
                <td>{displayName}</td>
                <td>{fieldTypeDisplay(field)}</td>
                <td>{displayInitializer ? <code>{displayInitializer}</code> : "—"}</td>
                <td>{noteEditor(field, `${field.name} 字段注释`, true)}</td>
              </>}
        </tr>;
      })}
      {addingField && <tr className="draft-row">
        <td className="field-row-tools" />
        <td><input className="table-input" aria-label="新增字段名称" value={draftFieldName} onChange={(event) => setDraftFieldName(event.target.value)} autoFocus /></td>
        <td><FieldTypeInput compact label="新增字段类型" value={draftFieldType} options={fieldTypeOptions} onChange={setDraftFieldType} /></td>
        <td><input className="table-input mono" aria-label="新增字段初始值" value={draftFieldInitializer} onChange={(event) => setDraftFieldInitializer(event.target.value)} placeholder="可空" /></td>
        <td><div className="row-actions"><span>新增</span><button className="inline-action" disabled={loading} onClick={() => void saveAddedField()}>保存</button><button className="inline-action" disabled={loading} onClick={() => setAddingField(false)}>取消</button></div></td>
      </tr>}
    </tbody></table> : <table><thead><tr><th>枚举项</th><th>值</th><th>注释</th></tr></thead><tbody>
      {type.values.map((value) => {
        const editing = editingEnumValueId === value.id;
        const edit = dirtyStructuralEdits[value.id];
        const displayName = edit?.kind === "enum-value" ? edit.valueName : value.name;
        const displayValue = edit?.kind === "enum-value" ? edit.valueNumber || "自动" : value.value ?? "自动";
        const dirty = edit !== undefined || dirtyNotes[value.id] !== undefined;
        return <tr
          className={`${value.id === selectedMemberId ? "selected-row" : ""}${dirty ? " dirty-row" : ""}`.trim() || undefined}
          key={value.id}
          onClick={(event) => selectMemberFromTable(event, value.id)}
          onDoubleClick={() => beginEditEnumValue(value)}
          onContextMenu={(event) => onOpenContextMenu(event, { kind: "enum-value", type, value })}
        >
          {editing
            ? <>
                <td><input className="table-input" aria-label="枚举项名称" value={draftEnumValueName} onChange={(event) => changeEnumValueDraft(value, event.target.value, draftEnumValueNumber)} onKeyDown={(event) => { if (event.key === "Escape") setEditingEnumValueId(null); }} autoFocus /></td>
                <td><input className="table-input mono" aria-label="枚举值" value={draftEnumValueNumber} onChange={(event) => changeEnumValueDraft(value, draftEnumValueName, event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setEditingEnumValueId(null); }} placeholder="自动" /></td>
                <td>{noteEditor(value, `${value.name} 枚举项注释`, true)}</td>
              </>
            : <>
                <td>{displayName}</td>
                <td>{displayValue}</td>
                <td>{noteEditor(value, `${value.name} 枚举项注释`, true)}</td>
              </>}
        </tr>;
      })}
      {addingEnumValue && <tr className="draft-row">
        <td><input className="table-input" aria-label="新增枚举项名称" value={draftEnumValueName} onChange={(event) => setDraftEnumValueName(event.target.value)} autoFocus /></td>
        <td><input className="table-input mono" aria-label="新增枚举值" value={draftEnumValueNumber} onChange={(event) => setDraftEnumValueNumber(event.target.value)} placeholder="自动" /></td>
        <td><div className="row-actions"><span>新增</span><button className="inline-action" disabled={loading} onClick={() => void saveAddedEnumValue()}>保存</button><button className="inline-action" disabled={loading} onClick={() => setAddingEnumValue(false)}>取消</button></div></td>
      </tr>}
    </tbody></table>}
    </div>
  </div>;
}

function WorkspaceReportPanel({ report, workspaceRoot, onClose }: {
  report: WorkspaceReportState;
  workspaceRoot: string;
  onClose(): void;
}): React.JSX.Element {
  const documentTitle = report.kind === "document" && report.report.relativePath.includes("network-flow-") ? "网络数据流报告" : "协议文档";
  return <section className="report-panel" aria-label="协议报告">
    <div className="report-panel-title">
      <div>
        <p className="eyebrow">REPORT</p>
        <h2>{report.kind === "lint" ? "协议 Lint"
          : report.kind === "document" ? documentTitle
            : report.kind === "baseline" ? "协议基线 Tag"
              : "版本 Diff"}</h2>
      </div>
      <button className="inline-action" onClick={onClose}>关闭报告</button>
    </div>

    {report.kind === "lint" && <>
      <div className="report-summary">
        <span>总计 {report.report.issueCount}</span>
        <span>错误 {report.report.errorCount}</span>
        <span>警告 {report.report.warningCount}</span>
        <span>建议 {report.report.suggestionCount}</span>
      </div>
      {report.report.issues.length === 0
        ? <p className="report-empty">没有发现 Lint 问题。</p>
        : <div className="report-list">
            {report.report.issues.slice(0, 80).map((issue) => <article className={`report-item ${issue.severity}`} key={issue.id}>
              <strong>{issue.severity.toUpperCase()} · {issue.ruleId}</strong>
              <p>{issue.message}</p>
              {issue.file && <small>{relativeDisplayPath(workspaceRoot, issue.file)}{issue.line ? `:${issue.line}` : ""}</small>}
            </article>)}
          </div>}
    </>}

    {report.kind === "document" && <>
      <p>Markdown {documentTitle}已生成：</p>
      <code>{report.report.relativePath}</code>
      <pre className="report-preview">{report.report.content.slice(0, 4000)}</pre>
    </>}

    {report.kind === "baseline" && <>
      <div className="report-summary">
        <span>{report.report.typeCount} Types</span>
        <span>{report.report.fileCount} Headers</span>
        <span>{report.report.protocolBindingCount} Bindings</span>
      </div>
      <p>基线已写入，并创建 Git Tag：</p>
      <code>{report.report.tagName}</code>
      <code>{report.report.relativePath}</code>
      {report.report.shortCommit && <p>Commit：{report.report.shortCommit}</p>}
    </>}

    {report.kind === "diff" && <>
      <div className="report-summary">
        <span>变化 {report.report.changeCount}</span>
        <span>Breaking {report.report.breakingCount}</span>
        <span>Compatible {report.report.compatibleCount}</span>
        <span>Review {report.report.reviewCount}</span>
      </div>
      <p>{report.report.baseBaseline
        ? `基线：${report.report.baseBaseline.tagName} · ${report.report.baseBaseline.relativePath}`
        : "暂无历史基线；当前仅生成 working-tree 结果。"}</p>
      <p>目标：{report.report.targetRef}</p>
      {report.report.changes.length === 0
        ? <p className="report-empty">没有语义变化。</p>
        : <div className="report-list">
            {report.report.changes.map((change) => <article className={`report-item ${change.severity}`} key={change.id}>
              <strong>{change.severity.toUpperCase()} · {change.kind}</strong>
              <p>{change.message}</p>
            </article>)}
          </div>}
    </>}
  </section>;
}

const NETWORK_NODE_KIND_OPTIONS: Array<{ value: NetworkNodeKind; label: string }> = [
  { value: "simulator", label: "仿真主控" },
  { value: "model", label: "模型节点" },
  { value: "service", label: "算法服务" },
  { value: "gateway", label: "网关" },
  { value: "storage", label: "记录/存储" },
  { value: "visualization", label: "可视化" },
  { value: "hardware", label: "硬件设备" },
  { value: "external", label: "外部系统" },
  { value: "other", label: "其他" }
];

const NETWORK_TRANSPORT_OPTIONS: Array<{ value: NetworkTransportKind; label: string }> = [
  { value: "udp", label: "UDP" },
  { value: "tcp", label: "TCP" },
  { value: "dds", label: "DDS" },
  { value: "shared-memory", label: "共享内存" },
  { value: "file", label: "文件" },
  { value: "mq", label: "MQ" },
  { value: "custom", label: "自定义总线" },
  { value: "manual", label: "抽象链路" }
];

const PROTOCOL_BINDING_CRITICALITY_OPTIONS: Array<{ value: ProtocolBindingCriticality; label: string }> = [
  { value: "low", label: "低" },
  { value: "normal", label: "普通" },
  { value: "high", label: "高" },
  { value: "critical", label: "关键" }
];

type TopicFormState = {
  name: string;
  semanticName: string;
  contractVersion: string;
  status: DataContractStatus;
  compatibility: DataContractCompatibility;
  owner: string;
  unitSystem: string;
  coordinateFrame: string;
  timeSemantics: string;
  publicationPeriodMs: string;
  cacheTtlMs: string;
  supersedesContractId: string;
  topicPath: string;
  typeId: string;
  matchMode: TopicMatchMode;
  wireFormat: TopicWireFormat;
  queueDepth: string;
  overflowPolicy: TopicOverflowPolicy;
  notes: string;
};
function emptyTopicForm(workspace: WorkspaceView): TopicFormState {
  return {
    name: "",
    semanticName: "",
    contractVersion: "0.1.0",
    status: "draft",
    compatibility: "exact",
    owner: "",
    unitSystem: "SI",
    coordinateFrame: "",
    timeSemantics: "simulation-time",
    publicationPeriodMs: "1000",
    cacheTtlMs: "0",
    supersedesContractId: "",
    topicPath: "",
    typeId: workspace.types.find((type) => type.kind === "struct")?.id ?? "",
    matchMode: "exact",
    wireFormat: "protovault-framed-v1",
    queueDepth: "1",
    overflowPolicy: "latest",
    notes: ""
  };
}

function topicDraftFromType(workspace: WorkspaceView, type: WorkspaceTypeView): TopicFormState {
  const pathBase = type.qualifiedName
    .split("::")
    .map((segment) => segment
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
      .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
      .replace(/[_\s]+/g, "-")
      .replace(/[^A-Za-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLocaleLowerCase())
    .filter(Boolean)
    .join(".") || "topic";
  const existingPaths = new Set(workspace.network.topics.map((topic) => topic.topicPath.toLocaleLowerCase()));
  let topicPath = pathBase;
  for (let suffix = 2; existingPaths.has(topicPath.toLocaleLowerCase()); suffix += 1) {
    topicPath = `${pathBase}-${suffix}`;
  }
  return {
    ...emptyTopicForm(workspace),
    name: type.name,
    semanticName: type.name,
    topicPath,
    typeId: type.id,
    notes: type.note?.trim() ?? ""
  };
}

function ProjectTopologyMapView({ workspace, onOpenProtocolType, onOpenProjects, onExplain }: {
  workspace: WorkspaceView;
  onOpenProtocolType(typeId: string): void;
  onOpenProjects(): void;
  onExplain(question: string): void;
}): React.JSX.Element {
  const topology = workspace.network.projectTopology;
  const contractById = new Map(workspace.network.topics.map((contract) => [contract.id, contract]));
  const usedContracts = new Set(topology.participants.flatMap((participant) => [...participant.publishTopicIds, ...participant.subscribeTopicIds]));
  const totalBandwidth = topology.flows.reduce((sum, flow) => sum + flow.estimatedBandwidthBps, 0);
  const [query, setQuery] = React.useState("");
  const [publisher, setPublisher] = React.useState("all");
  const [subscriber, setSubscriber] = React.useState("all");
  const [stage, setStage] = React.useState("all");
  const stageForPath = (topicPath: string): string => {
    const normalized = topicPath.toLocaleLowerCase();
    if (normalized.includes("config") || normalized.includes("scenario")) return "配置/场景";
    if (normalized.includes("command") || normalized.includes("control")) return "指令/控制";
    if (normalized.includes("sensor")) return "传感";
    if (normalized.includes("track")) return "航迹";
    if (normalized.includes("state") || normalized.includes("status")) return "状态";
    if (normalized.includes("event")) return "事件";
    if (normalized.includes("assessment") || normalized.includes("result")) return "评估/结果";
    return "其他";
  };
  const publishers = [...new Set(topology.flows.map((flow) => flow.publisherProjectName))].sort();
  const subscribers = [...new Set(topology.flows.map((flow) => flow.subscriberProjectName))].sort();
  const stages = [...new Set(topology.flows.map((flow) => stageForPath(flow.topicPath)))].sort();
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleFlows = topology.flows.filter((flow) => {
    if (publisher !== "all" && flow.publisherProjectName !== publisher) return false;
    if (subscriber !== "all" && flow.subscriberProjectName !== subscriber) return false;
    if (stage !== "all" && stageForPath(flow.topicPath) !== stage) return false;
    if (!normalizedQuery) return true;
    return [flow.publisherProjectName, flow.subscriberProjectName, flow.contractName, flow.topicPath, flow.transport]
      .some((value) => value.toLocaleLowerCase().includes(normalizedQuery));
  });
  const visibleProjectNames = new Set(visibleFlows.flatMap((flow) => [flow.publisherProjectName, flow.subscriberProjectName]));
  const visibleParticipants = query || publisher !== "all" || subscriber !== "all" || stage !== "all"
    ? topology.participants.filter((participant) => visibleProjectNames.has(participant.name))
    : topology.participants;

  return <section className="network-map-view project-topology-view" aria-label="协议网络地图">
    <div className="network-hero">
      <div>
        <p className="eyebrow">PROJECT-DERIVED TOPOLOGY</p>
        <h2>项目订阅发布拓扑</h2>
        <p>这里不再维护节点、链路和协议绑定。每个项目自动成为运行节点，项目选择的发布/订阅 DataContract 自动形成网络流向。</p>
      </div>
      <div className="network-kpis">
        <span><b>{topology.participants.length}</b><small>项目</small></span>
        <span><b>{usedContracts.size}</b><small>使用中契约</small></span>
        <span><b>{topology.flows.length}</b><small>自动流向</small></span>
        <span><b>{formatBandwidth(totalBandwidth)}</b><small>估算总量</small></span>
      </div>
    </div>

    <div className="project-topology-notice">
      <div><b>只读派生视图</b><span>修改拓扑请回到项目配置，调整 DataContract 的 publish / receive 方向。</span></div>
      <button onClick={onOpenProjects}>打开项目配置</button>
    </div>

    <div className="topology-filter-bar" role="search">
      <input aria-label="搜索拓扑数据流" value={query} placeholder="搜索项目、契约或 Topic…" onChange={(event) => setQuery(event.target.value)} />
      <select aria-label="发布项目筛选" value={publisher} onChange={(event) => setPublisher(event.target.value)}><option value="all">全部发布项目</option>{publishers.map((name) => <option key={name} value={name}>{name}</option>)}</select>
      <select aria-label="订阅项目筛选" value={subscriber} onChange={(event) => setSubscriber(event.target.value)}><option value="all">全部订阅项目</option>{subscribers.map((name) => <option key={name} value={name}>{name}</option>)}</select>
      <select aria-label="数据阶段筛选" value={stage} onChange={(event) => setStage(event.target.value)}><option value="all">全部数据阶段</option>{stages.map((name) => <option key={name} value={name}>{name}</option>)}</select>
      <small>显示 {visibleFlows.length} / {topology.flows.length} 条流</small>
    </div>

    <div className="network-grid project-topology-grid">
      <section className="project-topology-card project-flow-card">
        <header><h3>自动生成的数据流</h3><small>发布项目 → DataContract → 订阅项目</small></header>
        {topology.flows.length === 0 ? <div className="project-topology-empty"><b>尚未形成端到端流向</b><p>至少需要一个项目发布、另一个项目订阅同一个 DataContract。</p></div> : visibleFlows.length === 0 ? <div className="project-topology-empty"><b>当前筛选没有匹配数据流</b><p>清空搜索或放宽项目、阶段筛选。</p></div> : <div className="project-flow-list">
          {visibleFlows.map((flow) => <article className={flow.requiresBridge ? "bridge" : ""} key={flow.id}>
            <div className="project-flow-route"><b>{flow.publisherProjectName}</b><span>→</span><b>{flow.subscriberProjectName}</b></div>
            <button className="link-button" onClick={() => onOpenProtocolType(flow.typeId)}>{flow.contractName} · {flow.topicPath}</button>
            <div className="project-flow-meta"><span>{stageForPath(flow.topicPath)}</span><span>{flow.transport.toUpperCase()}</span><span>{flow.publicationPeriodMs} ms</span><span>{flow.payloadSize === undefined ? "大小未知" : formatBytes(flow.payloadSize)}</span><span>{formatBandwidth(flow.estimatedBandwidthBps)}</span></div>
          </article>)}
        </div>}
      </section>

      <section className="project-topology-card">
        <header><h3>项目参与者</h3><small>一个生成 Profile 对应一个运行节点</small></header>
        <div className="project-participant-list">
          {visibleParticipants.length === 0 && <p className="scan-empty">没有匹配的项目参与者。</p>}
          {visibleParticipants.map((participant) => <article key={participant.id}>
            <div><b>{participant.name}</b><span>{participant.kind === "c-client" ? "C 客户端" : "JOSim Gateway"} · {participant.transport.toUpperCase()}</span></div>
            <code>{participant.projectName}</code>
            <dl><dt>发布</dt><dd>{participant.publishTopicIds.length || "—"}</dd><dt>订阅</dt><dd>{participant.subscribeTopicIds.length || "—"}</dd></dl>
            {participant.publishEndpoint && <small>PUB {participant.publishEndpoint}</small>}
            {participant.subscribeEndpoint && <small>SUB {participant.subscribeEndpoint}</small>}
            <div className="project-contract-chips">
              {participant.publishTopicIds.map((id) => <span className="publish" key={`pub:${id}`}>↑ {contractById.get(id)?.semanticName ?? id}</span>)}
              {participant.subscribeTopicIds.map((id) => <span className="subscribe" key={`sub:${id}`}>↓ {contractById.get(id)?.semanticName ?? id}</span>)}
            </div>
          </article>)}
        </div>
      </section>
    </div>

    <section className="project-topology-card topology-diagnostics">
      <header><div><h3>拓扑完整性告警</h3><small>孤立发布、孤立订阅和跨传输桥接均为非阻断提示</small></div>{topology.issues.length > 0 && <button className="inline-action" onClick={() => onExplain(`请解释当前项目拓扑的 ${topology.issues.length} 条完整性告警，按影响排序并给出人工处理建议。告警如下：${topology.issues.map((issue) => issue.message).join("；")}`)}>AI 解释告警</button>}</header>
      {topology.issues.length === 0 ? <p className="status-ok">所有项目订阅都能找到发布来源，且传输类型一致。</p> : <ul>{topology.issues.map((issue) => <li className="warning" key={issue.id}><b>非阻断</b>{issue.message}</li>)}</ul>}
    </section>
  </section>;
}

type GatewayProfileFormState = {
  name: string;
  nodeId: string;
  projectName: string;
  dllName: string;
  cppNamespace: string;
  outputDirectory: string;
  josimRoot: string;
  integrationMode: "package" | "source";
  gatewayMode: "communication-only" | "simulation-federate";
  subscriberName: string;
  workerThreads: string;
  topicSelections: Array<{ topicId: string; direction: GatewayTopicDirection }>;
};

function emptyGatewayProfileForm(): GatewayProfileFormState {
  return {
    name: "JOSim Topic Gateway",
    nodeId: "",
    projectName: "protovault_josim_gateway",
    dllName: "protovault_topic_processor",
    cppNamespace: "protovault::josim",
    outputDirectory: "generated/protovault/josim-gateway",
    josimRoot: "D:\\code\\josim",
    integrationMode: "package",
    gatewayMode: "communication-only",
    subscriberName: "protovault-gateway",
    workerThreads: "1",
    topicSelections: []
  };
}

function formFromGatewayProfile(profile: WorkspaceGatewayProfileView): GatewayProfileFormState {
  return {
    name: profile.name,
    nodeId: profile.nodeId ?? "",
    projectName: profile.projectName,
    dllName: profile.dllName,
    cppNamespace: profile.cppNamespace,
    outputDirectory: profile.outputDirectory,
    josimRoot: profile.josimRoot,
    integrationMode: profile.integrationMode,
    gatewayMode: profile.gatewayMode,
    subscriberName: profile.subscriberName,
    workerThreads: String(profile.workerThreads),
    topicSelections: profile.topicSelections
  };
}

type ClientLibraryProfileFormState = {
  name: string;
  nodeId: string;
  projectName: string;
  libraryName: string;
  apiPrefix: string;
  outputDirectory: string;
  transport: "zmq";
  publishEndpoint: string;
  publishMode: "bind" | "connect";
  subscribeEndpoint: string;
  subscribeMode: "bind" | "connect";
  ioThreads: string;
  topicSelections: Array<{ topicId: string; direction: GatewayTopicDirection }>;
};

function emptyClientLibraryProfileForm(): ClientLibraryProfileFormState {
  return {
    name: "ZMQ C Client Library",
    nodeId: "",
    projectName: "protovault_client_project",
    libraryName: "protovault_client",
    apiPrefix: "pv",
    outputDirectory: "generated/protovault/c-client",
    transport: "zmq",
    publishEndpoint: "tcp://*:5556",
    publishMode: "bind",
    subscribeEndpoint: "tcp://127.0.0.1:5556",
    subscribeMode: "connect",
    ioThreads: "1",
    topicSelections: []
  };
}

function formFromClientLibraryProfile(profile: WorkspaceClientLibraryProfileView): ClientLibraryProfileFormState {
  return {
    name: profile.name,
    nodeId: profile.nodeId ?? "",
    projectName: profile.projectName,
    libraryName: profile.libraryName,
    apiPrefix: profile.apiPrefix,
    outputDirectory: profile.outputDirectory,
    transport: profile.transport,
    publishEndpoint: profile.publishEndpoint,
    publishMode: profile.publishMode,
    subscribeEndpoint: profile.subscribeEndpoint,
    subscribeMode: profile.subscribeMode,
    ioThreads: String(profile.ioThreads),
    topicSelections: profile.topicSelections
  };
}

function TopicStudioNavigator({ workspace, mode, selectedTopicId, selectedProfileId, selectedClientProfileId, onModeChange, onSelectTopic, onSelectProfile, onSelectClientProfile, onCreateTopic, onCreateProfile, onCreateClientProfile }: {
  workspace: WorkspaceView;
  mode: TopicStudioMode;
  selectedTopicId: string | null;
  selectedProfileId: string | null;
  selectedClientProfileId: string | null;
  onModeChange(mode: TopicStudioMode): void;
  onSelectTopic(topicId: string): void;
  onSelectProfile(profileId: string): void;
  onSelectClientProfile(profileId: string): void;
  onCreateTopic(): void;
  onCreateProfile(): void;
  onCreateClientProfile(): void;
}): React.JSX.Element {
  const topicDraftSelected = Boolean(selectedTopicId?.startsWith("draft:topic:"));
  const profileDraftSelected = Boolean((mode === "library" ? selectedClientProfileId : selectedProfileId)?.startsWith("draft:"));
  return <>
    <div className="navigator-title codegen-title">
      <div><h1>Topic 工程</h1><p className="eyebrow">CONTRACTS & CODEGEN</p></div>
      <button className="inline-action icon-only" title={mode === "contracts" ? "新建 DataContract" : mode === "codegen" ? "新建 Gateway Profile" : "新建 C Client Profile"} aria-label={mode === "contracts" ? "新建 DataContract" : mode === "codegen" ? "新建 Gateway Profile" : "新建 C Client Profile"} onClick={mode === "contracts" ? onCreateTopic : mode === "codegen" ? onCreateProfile : onCreateClientProfile}>＋</button>
    </div>
    <div className="topic-studio-nav-tabs" role="tablist" aria-label="Topic 工程模块">
      <button role="tab" aria-selected={mode === "contracts"} className={mode === "contracts" ? "active" : ""} onClick={() => onModeChange("contracts")}>DataContract</button>
      <button role="tab" aria-selected={mode === "codegen"} className={mode === "codegen" ? "active" : ""} onClick={() => onModeChange("codegen")}>项目生成</button>
      <button role="tab" aria-selected={mode === "library"} className={mode === "library" ? "active" : ""} onClick={() => onModeChange("library")}>C 客户端库</button>
    </div>
    <div className="codegen-profile-list">
      {mode === "contracts" ? <>
        {workspace.network.topics.length === 0 && !topicDraftSelected && <p className="include-path-empty">还没有 Topic 契约。点击右上角＋创建。</p>}
        {topicDraftSelected && <button className="active draft" aria-current="page">
          <span className="codegen-profile-icon">＋</span>
          <span><b>新 Topic 契约</b><small>未保存草稿</small></span>
        </button>}
        {workspace.network.topics.map((topic) => <button
          key={topic.id}
          className={topic.id === selectedTopicId ? "active" : ""}
          onClick={() => onSelectTopic(topic.id)}
        >
          <span className="codegen-profile-icon">T</span>
          <span><b>{topic.name}</b><small>{topic.semanticName} · v{topic.contractVersion} · {topic.status} · {topic.topicPath}</small></span>
          <i className={topic.eligible && topic.status === "approved" ? "status-dot ok" : "status-dot error"} title={topic.status === "approved" ? topic.eligible ? "已批准且可生成" : topic.diagnostics.join("\n") : `当前状态：${topic.status}`} />
        </button>)}
      </> : mode === "codegen" ? <>
        {workspace.network.gatewayProfiles.length === 0 && !profileDraftSelected && <p className="include-path-empty">还没有生成配置。点击右上角＋创建。</p>}
        {profileDraftSelected && <button className="active draft" aria-current="page">
          <span className="codegen-profile-icon">＋</span>
          <span><b>新 Gateway Profile</b><small>未保存草稿</small></span>
        </button>}
        {workspace.network.gatewayProfiles.map((profile) => <button
          key={profile.id}
          className={profile.id === selectedProfileId ? "active" : ""}
          onClick={() => onSelectProfile(profile.id)}
        >
          <span className="codegen-profile-icon">G</span>
          <span><b>{profile.name}</b><small>{profile.projectName} · {profile.topicSelections.length} Topics</small></span>
        </button>)}
      </> : <>
        {workspace.network.clientLibraryProfiles.length === 0 && !profileDraftSelected && <p className="include-path-empty">还没有 C 客户端库配置。点击右上角＋创建。</p>}
        {profileDraftSelected && <button className="active draft" aria-current="page"><span className="codegen-profile-icon">＋</span><span><b>新 C Client Profile</b><small>未保存草稿</small></span></button>}
        {workspace.network.clientLibraryProfiles.map((profile) => <button
          key={profile.id}
          className={profile.id === selectedClientProfileId ? "active" : ""}
          onClick={() => onSelectClientProfile(profile.id)}
        >
          <span className="codegen-profile-icon">C</span>
          <span><b>{profile.name}</b><small>{profile.transport.toUpperCase()} · {profile.topicSelections.length} DataContracts</small></span>
        </button>)}
      </>}
    </div>
    <div className="codegen-sidebar-summary">
      <span>{workspace.network.topics.length} Contracts</span>
      <span>{workspace.network.gatewayProfiles.length + workspace.network.clientLibraryProfiles.length} Profiles</span>
    </div>
  </>;
}

function topicFormFromTopic(topic: WorkspaceTopicView): TopicFormState {
  return {
    name: topic.name,
    semanticName: topic.semanticName,
    contractVersion: topic.contractVersion,
    status: topic.status,
    compatibility: topic.compatibility,
    owner: topic.owner ?? "",
    unitSystem: topic.unitSystem ?? "",
    coordinateFrame: topic.coordinateFrame ?? "",
    timeSemantics: topic.timeSemantics ?? "",
    publicationPeriodMs: String(topic.publicationPeriodMs),
    cacheTtlMs: String(topic.cacheTtlMs),
    supersedesContractId: topic.supersedesContractId ?? "",
    topicPath: topic.topicPath,
    typeId: topic.typeId,
    matchMode: topic.matchMode,
    wireFormat: topic.wireFormat,
    queueDepth: String(topic.queueDepth),
    overflowPolicy: topic.overflowPolicy,
    notes: topic.notes ?? ""
  };
}

function topicDraftDiagnostics(type: WorkspaceTypeView | undefined): string[] {
  if (!type) return ["请选择一个数据结构。"];
  const diagnostics: string[] = [];
  if (type.kind !== "struct") diagnostics.push("Topic 只能绑定 Struct。");
  if (!type.layout || type.layout.size === undefined) diagnostics.push("数据结构缺少确定的 sizeof 布局。");
  if (type.layout?.partial) diagnostics.push("数据结构布局不完整。");
  if (type.fields.length === 0) diagnostics.push("数据结构没有可传输字段。");
  for (const field of type.fields) {
    const fieldType = field.canonicalType ?? field.type;
    if (field.bitField) diagnostics.push(`字段 ${field.name} 是位域。`);
    if (/(?:\*|&&?|\bstd\s*::\s*(?:string|wstring|vector|map|unordered_map|list|deque|set|function|unique_ptr|shared_ptr)\b)/.test(fieldType)) {
      diagnostics.push(`字段 ${field.name} 使用不安全的运行期类型：${fieldType}。`);
    }
  }
  return [...new Set(diagnostics)];
}

function semanticIdentifier(value: string): string {
  return value
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLocaleLowerCase();
}

function nextDataContractVersionDraft(workspace: WorkspaceView, topic: WorkspaceTopicView): TopicFormState {
  const [major = 1, minor = 0] = topic.contractVersion.split(".").map((part) => Number(part) || 0);
  const nextVersion = `${major}.${minor + 1}.0`;
  const basePath = `${topic.topicPath}.v${major}_${minor + 1}`;
  const usedPaths = new Set(workspace.network.topics.map((item) => item.topicPath.toLocaleLowerCase()));
  let topicPath = basePath;
  for (let suffix = 2; usedPaths.has(topicPath.toLocaleLowerCase()); suffix += 1) topicPath = `${basePath}_${suffix}`;
  return {
    ...topicFormFromTopic(topic),
    contractVersion: nextVersion,
    status: "draft",
    topicPath,
    supersedesContractId: topic.id
  };
}

function TopicContractsView({ workspace, selectedTopicId, initialDraft, loading, onWorkspaceChange, onSelectTopic, onOpenProtocolType, onOpenCodegen, onCreateVersion, onDirtyChange, onNotice, onRequestConfirm }: {
  workspace: WorkspaceView;
  selectedTopicId: string | null;
  initialDraft: TopicFormState | null;
  loading: boolean;
  onWorkspaceChange(workspace: WorkspaceView): void;
  onSelectTopic(topicId: string | null): void;
  onOpenProtocolType(typeId: string): void;
  onOpenCodegen(): void;
  onCreateVersion(topic: WorkspaceTopicView): void;
  onDirtyChange(dirty: boolean): void;
  onNotice(message: string): void;
  onRequestConfirm(dialog: ConfirmDialogState): Promise<boolean>;
}): React.JSX.Element {
  const selectedTopic = workspace.network.topics.find((topic) => topic.id === selectedTopicId) ?? null;
  const isDraft = Boolean(selectedTopicId?.startsWith("draft:topic:"));
  const baseline = React.useMemo(() => selectedTopic ? topicFormFromTopic(selectedTopic) : initialDraft ?? emptyTopicForm(workspace), [initialDraft, selectedTopic, selectedTopicId, workspace.types]);
  const [form, setForm] = React.useState<TopicFormState>(baseline);
  const [typeSearch, setTypeSearch] = React.useState("");
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    setForm(baseline);
    setTypeSearch("");
  }, [baseline, selectedTopicId]);

  const dirty = isDraft || JSON.stringify(form) !== JSON.stringify(baseline);
  React.useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const selectedType = workspace.types.find((type) => type.id === form.typeId);
  const existingTypeContracts = workspace.network.topics.filter((topic) => !selectedTopic
    && topic.status !== "deprecated"
    && topic.typeId === form.typeId);
  const draftDiagnostics = topicDraftDiagnostics(selectedType);
  const eligible = draftDiagnostics.length === 0;
  const normalizedSearch = typeSearch.trim().toLocaleLowerCase();
  const structOptions = workspace.types.filter((type) => type.kind === "struct" && (
    !normalizedSearch || type.id === form.typeId || `${type.qualifiedName} ${type.file}`.toLocaleLowerCase().includes(normalizedSearch)
  ));

  async function saveTopic(nextStatus: DataContractStatus = form.status): Promise<WorkspaceTopicView | null> {
    if (pending || loading) return null;
    if (!form.name.trim()) { onNotice("请输入 Topic 名称。"); return null; }
    if (!form.semanticName.trim()) { onNotice("请输入 DataContract 语义名称。"); return null; }
    if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(form.contractVersion.trim())) { onNotice("DataContract 版本必须使用 SemVer，例如 1.0.0。"); return null; }
    if ((nextStatus === "review" || nextStatus === "approved") && !form.owner.trim()) { onNotice("提交评审前请填写负责人。"); return null; }
    if (!form.topicPath.trim()) { onNotice("请输入 Topic 路径。"); return null; }
    if (!form.typeId) { onNotice("请选择 Topic 承载的数据结构。"); return null; }
    const queueDepth = Number(form.queueDepth);
    if (!Number.isInteger(queueDepth) || queueDepth <= 0 || queueDepth > 1_000_000) {
      onNotice("队列深度必须是 1 到 1000000 之间的整数。");
      return null;
    }
    const publicationPeriodMs = Number(form.publicationPeriodMs);
    const cacheTtlMs = Number(form.cacheTtlMs);
    if (!Number.isInteger(publicationPeriodMs) || publicationPeriodMs <= 0) { onNotice("定时发布周期必须是大于 0 的整数毫秒。"); return null; }
    if (!Number.isInteger(cacheTtlMs) || cacheTtlMs < 0) { onNotice("缓存有效期必须是非负整数毫秒，0 表示永不过期。"); return null; }
    setPending(true);
    try {
      const payload = {
        workspaceRoot: workspace.rootPath,
        ...form,
        status: nextStatus,
        queueDepth,
        publicationPeriodMs,
        cacheTtlMs,
        owner: form.owner || undefined,
        unitSystem: form.unitSystem || undefined,
        coordinateFrame: form.coordinateFrame || undefined,
        timeSemantics: form.timeSemantics || undefined,
        supersedesContractId: form.supersedesContractId || undefined
      };
      const beforeIds = new Set(workspace.network.topics.map((topic) => topic.id));
      const result = selectedTopic
        ? await window.protoVault.updateTopic({ ...payload, topicId: selectedTopic.id })
        : await window.protoVault.createTopic(payload);
      onWorkspaceChange(result);
      const saved = selectedTopic
        ? result.network.topics.find((topic) => topic.id === selectedTopic.id) ?? null
        : result.network.topics.find((topic) => !beforeIds.has(topic.id)) ?? null;
      if (saved) onSelectTopic(saved.id);
      onDirtyChange(false);
      onNotice(nextStatus === "review" ? "DataContract 已提交评审。" : nextStatus === "approved" ? "DataContract 已批准，可进入项目配置。" : nextStatus === "deprecated" ? "DataContract 已废止。" : `已保存 DataContract：${form.topicPath}`);
      return saved;
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
      return null;
    } finally {
      setPending(false);
    }
  }

  const saveTopicEvent = useEventCallback(saveTopic);
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveTopicEvent();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveTopicEvent]);

  async function deleteTopic(): Promise<void> {
    if (!selectedTopic || !await onRequestConfirm({
      title: "删除 Topic 契约",
      message: `确认删除 ${selectedTopic.topicPath}？`,
      detail: "协议绑定会解除 Topic 引用，项目生成配置中的选择也会被移除。",
      confirmLabel: "删除 Topic",
      danger: true
    })) return;
    setPending(true);
    try {
      const result = await window.protoVault.deleteTopic({ workspaceRoot: workspace.rootPath, topicId: selectedTopic.id });
      onWorkspaceChange(result);
      onSelectTopic(result.network.topics[0]?.id ?? null);
      onDirtyChange(false);
      onNotice(`已删除 Topic 契约：${selectedTopic.topicPath}`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  }

  const busy = pending || loading;
  const contentLocked = Boolean(selectedTopic && selectedTopic.status !== "draft");
  return <section className="josim-codegen-view topic-contracts-view" aria-label="Topic 契约工作台">
    <div className="codegen-hero">
      <div><p className="eyebrow">DATACONTRACT FIRST</p><h2 aria-label={selectedTopic ? "编辑 Topic 契约" : "创建 Topic 契约"}>{selectedTopic ? "编辑 DataContract" : "创建 DataContract"}</h2><p>先定义“传什么数据”，再由项目选择“谁发布、谁订阅”。网络地图会自动生成，不需要在这里配置节点和链路。</p></div>
      <div className="network-kpis"><span><b>{workspace.network.topics.length}</b><small>DataContracts</small></span><span><b>{workspace.network.topics.filter((topic) => topic.status === "approved").length}</b><small>已批准</small></span><span><b>{workspace.network.clientLibraryProfiles.length}</b><small>C 库配置</small></span></div>
    </div>

    <div className="codegen-step-grid topic-contract-grid">
      <section className="codegen-card topic-identity-card">
        <header><span>1</span><div><h3>名称与数据结构</h3><small>日常只需要确认名称、Topic 和 Struct；代码名称会用于生成 set/get API。</small></div></header>
        {existingTypeContracts.length > 0 && <div className="contract-duplicate-warning" role="alert">
          <div><b>该 Struct 已有 DataContract</b><span>优先复用或创建新版本，避免同一数据结构产生无意的语义分叉。</span></div>
          <div className="network-form-actions"><button onClick={() => onSelectTopic(existingTypeContracts[0].id)}>打开现有契约</button><button onClick={() => onCreateVersion(existingTypeContracts[0])}>基于现有创建新版本</button></div>
        </div>}
        <div className="contract-status-strip"><span className={`contract-status ${form.status}`}>{form.status}</span><b>{form.contractVersion}</b>{form.supersedesContractId && <small>新版本草稿 · 自动关联旧契约</small>}</div>
        <div className="codegen-form-grid">
          <label>契约名称<input aria-label="Topic 名称" disabled={contentLocked} value={form.name} onChange={(event) => { const name = event.target.value; const previousAuto = semanticIdentifier(form.name); setForm({ ...form, name, semanticName: !form.semanticName || form.semanticName === previousAuto ? semanticIdentifier(name) : form.semanticName }); }} placeholder="平台运动状态" /></label>
          <label>代码名称<input disabled={contentLocked} value={form.semanticName} onChange={(event) => setForm({ ...form, semanticName: semanticIdentifier(event.target.value) })} placeholder="platform_state" /><small>生成 set_{form.semanticName || "contract"} / get_{form.semanticName || "contract"} 形式的类型化 API</small></label>
          <label>Topic 路径<input disabled={contentLocked} value={form.topicPath} onChange={(event) => setForm({ ...form, topicPath: event.target.value })} placeholder="$RTRun 或 radar.track.state" /></label>
          <label>负责人<input disabled={contentLocked} value={form.owner} onChange={(event) => setForm({ ...form, owner: event.target.value })} placeholder="model-integration-team" /><small>提交评审时必填</small></label>
          <label>版本<input disabled={contentLocked} value={form.contractVersion} onChange={(event) => setForm({ ...form, contractVersion: event.target.value })} placeholder="1.0.0" /></label>
          <label className="topic-type-search">搜索数据结构<input aria-label="搜索 Topic 数据结构" value={typeSearch} onChange={(event) => setTypeSearch(event.target.value)} placeholder="输入 Struct 名称或 Header 路径" /></label>
          <label className="topic-type-select">绑定 Struct<select disabled={contentLocked} aria-label="Topic 数据结构" value={form.typeId} onChange={(event) => setForm({ ...form, typeId: event.target.value })}><option value="">选择数据结构</option>{structOptions.map((type) => <option key={type.id} value={type.id}>{type.qualifiedName} · {type.layout?.size === undefined ? "未知大小" : `${type.layout.size} B`}</option>)}</select></label>
        </div>
        {selectedType ? <div className="topic-struct-preview">
          <div><span className={eligible ? "status-ok" : "status-error"}>{eligible ? "布局可生成" : `${draftDiagnostics.length} 个阻断问题`}</span><b>{selectedType.qualifiedName}</b><small>{selectedType.file}</small></div>
          <dl><dt>大小</dt><dd>{selectedType.layout?.size === undefined ? "未知" : `${selectedType.layout.size} B`}</dd><dt>对齐</dt><dd>{selectedType.layout?.alignment ?? "未知"}</dd><dt>字段</dt><dd>{selectedType.fields.length}</dd><dt>Pack</dt><dd>{selectedType.pack ?? "默认"}</dd></dl>
          <button className="inline-action" onClick={() => onOpenProtocolType(selectedType.id)}>打开数据结构</button>
        </div> : <p className="include-path-empty">先选择一个 Struct，系统会检查布局和运行期类型。</p>}
      </section>

      <section className="codegen-card topic-delivery-card">
        <header><span>2</span><div><h3>运行时约定</h3><small>只保留真正影响生成客户端行为的三个参数。</small></div></header>
        <div className="codegen-form-grid">
          <label>发布周期（ms）<input disabled={contentLocked} value={form.publicationPeriodMs} onChange={(event) => setForm({ ...form, publicationPeriodMs: event.target.value })} inputMode="numeric" /><small>项目选择“发布”后，后台线程按此周期发送最新值</small></label>
          <label>缓存有效期（ms）<input disabled={contentLocked} value={form.cacheTtlMs} onChange={(event) => setForm({ ...form, cacheTtlMs: event.target.value })} inputMode="numeric" /><small>0 表示缓存不过期</small></label>
          <label>数据保护<select disabled={contentLocked} value={form.wireFormat} onChange={(event) => setForm({ ...form, wireFormat: event.target.value as TopicWireFormat })}><option value="protovault-framed-v1">校验帧（推荐）</option><option value="raw-struct">原始 Struct（同 ABI）</option></select><small>校验帧会检查 Topic ID、长度和 Schema Hash</small></label>
          <label className="topic-notes-field">备注<textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="业务含义、兼容边界、发布约束……" /></label>
        </div>
      </section>

      <section className="codegen-card codegen-preview-card topic-validation-card">
        <header><span>3</span><div><h3>下一步</h3><small>用明确按钮推进生命周期，不再手动选择状态。</small></div></header>
        <p className="approval-scope-note">本轮暂不扩展多人审批流；状态仅作为本地治理与生成门禁。approved 内容保持冻结，变更请复制为新版本。</p>
        <div className={eligible && form.status === "approved" ? "codegen-ready" : "codegen-blocked"}><b>{!eligible ? "DataContract 尚不可生成" : form.status === "approved" ? "DataContract 已批准" : `当前状态：${form.status}`}</b><span>{selectedType?.qualifiedName ?? "未绑定数据结构"}</span>{selectedTopic?.schemaHash && <code>Schema {selectedTopic.schemaHash.slice(0, 16)}…</code>}</div>
        {draftDiagnostics.length > 0 && <ul className="codegen-diagnostics">{draftDiagnostics.map((message) => <li className="error" key={message}>{message}</li>)}</ul>}
        {selectedType && selectedType.fields.length > 0 && <div className="topic-field-preview"><h4>载荷字段</h4>{selectedType.fields.slice(0, 8).map((field) => <div key={field.id}><code>{field.type}</code><b>{field.name}</b><span>{field.note || "—"}</span></div>)}{selectedType.fields.length > 8 && <small>另有 {selectedType.fields.length - 8} 个字段</small>}</div>}
        <div className="network-form-actions topic-primary-actions">
          {form.status === "draft" && <button aria-label={selectedTopic ? "保存 Topic" : "创建 Topic"} disabled={busy || !form.name.trim() || !form.semanticName.trim() || !form.topicPath.trim() || !form.typeId} onClick={() => void saveTopic("draft")}>{selectedTopic ? "保存草稿" : "创建 DataContract"}</button>}
          {form.status === "draft" && <button disabled={busy || !eligible || !form.owner.trim()} onClick={() => void saveTopic("review")}>提交评审</button>}
          {form.status === "review" && <button disabled={busy || !eligible} onClick={() => void saveTopic("approved")}>批准并开放给项目</button>}
          {form.status === "review" && <button disabled={busy} onClick={() => void saveTopic("draft")}>退回修改</button>}
          {form.status === "approved" && <button onClick={onOpenCodegen}>进入项目配置 →</button>}
          {selectedTopic && (form.status === "approved" || form.status === "deprecated") && <button onClick={() => onCreateVersion(selectedTopic)}>复制为新版本</button>}
          {form.status === "approved" && <button className="danger" disabled={busy} onClick={() => void saveTopic("deprecated")}>废止</button>}
          {selectedTopic && form.status === "draft" && <button className="danger" disabled={busy} onClick={() => void deleteTopic()}>删除草稿</button>}
        </div>
      </section>
    </div>
  </section>;
}

function TopicContractInspector({ workspace, selectedTopicId }: { workspace: WorkspaceView; selectedTopicId: string | null }): React.JSX.Element {
  const topic = workspace.network.topics.find((item) => item.id === selectedTopicId);
  const type = topic ? workspace.types.find((item) => item.id === topic.typeId) : undefined;
  const bindingCount = topic ? workspace.network.bindings.filter((binding) => binding.topicId === topic.id).length : 0;
  const profileCount = topic ? workspace.network.gatewayProfiles.filter((profile) => profile.topicSelections.some((selection) => selection.topicId === topic.id)).length + workspace.network.clientLibraryProfiles.filter((profile) => profile.topicSelections.some((selection) => selection.topicId === topic.id)).length : 0;
  return <>
    <dl>
      <dt>DataContract</dt><dd>{topic ? `${topic.semanticName} v${topic.contractVersion}` : "未保存草稿"}</dd>
      <dt>状态</dt><dd>{topic?.status ?? "draft"}</dd>
      <dt>Owner</dt><dd>{topic?.owner ?? "尚未指定"}</dd>
      <dt>Topic</dt><dd>{topic?.topicPath ?? "未保存草稿"}</dd>
      <dt>协议</dt><dd>{topic?.protocolName ?? type?.qualifiedName ?? "尚未绑定"}</dd>
      <dt>大小</dt><dd>{type?.layout?.size === undefined ? "—" : `${type.layout.size} B`}</dd>
      <dt>Wire</dt><dd>{topic?.wireFormat ?? "尚未保存"}</dd>
      <dt>队列</dt><dd>{topic ? `${topic.queueDepth} · ${topic.overflowPolicy}` : "尚未保存"}</dd>
      <dt>发布/缓存</dt><dd>{topic ? `${topic.publicationPeriodMs} / ${topic.cacheTtlMs} ms` : "尚未保存"}</dd>
      <dt>链路绑定</dt><dd>{bindingCount}</dd>
      <dt>生成配置</dt><dd>{profileCount}</dd>
    </dl>
    {topic && <section className="inspector-section"><h3>生成资格</h3><p className={topic.eligible ? "status-ok" : "status-error"}>{topic.eligible ? "通过" : topic.diagnostics[0] ?? "不可生成"}</p></section>}
  </>;
}

function JOSimCodegenView({ workspace, selectedProfileId, loading, onWorkspaceChange, onSelectProfile, onDirtyChange, onNotice, onRequestConfirm }: {
  workspace: WorkspaceView;
  selectedProfileId: string | null;
  loading: boolean;
  onWorkspaceChange(workspace: WorkspaceView): void;
  onSelectProfile(profileId: string | null): void;
  onDirtyChange(dirty: boolean): void;
  onNotice(message: string): void;
  onRequestConfirm(dialog: ConfirmDialogState): Promise<boolean>;
}): React.JSX.Element {
  const selectedProfile = workspace.network.gatewayProfiles.find((profile) => profile.id === selectedProfileId) ?? null;
  const baseline = React.useMemo(() => selectedProfile ? formFromGatewayProfile(selectedProfile) : emptyGatewayProfileForm(), [selectedProfile, selectedProfileId]);
  const [form, setForm] = React.useState<GatewayProfileFormState>(baseline);
  const [pending, setPending] = React.useState(false);
  const [preview, setPreview] = React.useState<GatewayGenerationPreview | null>(null);

  React.useEffect(() => {
    setForm(baseline);
    setPreview(null);
  }, [baseline, selectedProfileId]);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  React.useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const selectionByTopic = React.useMemo(() => new Map(form.topicSelections.map((selection) => [selection.topicId, selection])), [form.topicSelections]);
  const selectedTopics = workspace.network.topics.filter((topic) => selectionByTopic.has(topic.id));
  const readySelectedTopics = selectedTopics.filter((topic) => topic.eligible);

  function updateTopicSelection(topicId: string, selected: boolean): void {
    setForm((current) => ({
      ...current,
      topicSelections: selected
        ? [...current.topicSelections.filter((item) => item.topicId !== topicId), { topicId, direction: "receive" }]
        : current.topicSelections.filter((item) => item.topicId !== topicId)
    }));
    setPreview(null);
  }

  function updateTopicDirection(topicId: string, direction: GatewayTopicDirection): void {
    setForm((current) => ({
      ...current,
      topicSelections: current.topicSelections.map((selection) => selection.topicId === topicId ? { ...selection, direction } : selection)
    }));
    setPreview(null);
  }

  async function saveProfile(): Promise<WorkspaceGatewayProfileView | null> {
    if (pending || loading) return null;
    setPending(true);
    try {
      const payload = {
        workspaceRoot: workspace.rootPath,
        ...form,
        nodeId: form.nodeId || undefined,
        workerThreads: Number(form.workerThreads)
      };
      const result = selectedProfile
        ? await window.protoVault.updateGatewayProfile({ ...payload, profileId: selectedProfile.id })
        : await window.protoVault.createGatewayProfile(payload);
      onWorkspaceChange(result);
      const nextProfile = selectedProfile
        ? result.network.gatewayProfiles.find((profile) => profile.id === selectedProfile.id) ?? null
        : result.network.gatewayProfiles.find((profile) => !workspace.network.gatewayProfiles.some((before) => before.id === profile.id)) ?? null;
      if (nextProfile) onSelectProfile(nextProfile.id);
      onDirtyChange(false);
      onNotice(`已保存 Gateway Profile：${form.name}`);
      return nextProfile;
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
      return null;
    } finally {
      setPending(false);
    }
  }

  const saveProfileEvent = useEventCallback(saveProfile);
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveProfileEvent();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveProfileEvent]);

  async function previewProject(): Promise<void> {
    const profile = await saveProfile();
    if (!profile) return;
    setPending(true);
    try {
      const result = await window.protoVault.previewJosimGatewayProject({ workspaceRoot: workspace.rootPath, profileId: profile.id });
      setPreview(result);
      onNotice(result.ready ? "Gateway 工程预检查通过。" : "预检查发现阻断问题，请查看生成诊断。");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  }

  async function generateProject(): Promise<void> {
    const profile = await saveProfile();
    if (!profile) return;
    setPending(true);
    try {
      const result = await window.protoVault.generateJosimGatewayProject({ workspaceRoot: workspace.rootPath, profileId: profile.id });
      setPreview(result);
      onNotice(`已生成 ${result.writtenFiles.length} 个文件；保留 ${result.preservedUserFiles.length} 个用户文件。`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  }

  async function deleteProfile(): Promise<void> {
    if (!selectedProfile || !await onRequestConfirm({ title: "删除 Gateway Profile", message: `确认删除 ${selectedProfile.name}？`, detail: "只删除生成配置，不会删除已经输出的工程。", confirmLabel: "删除", danger: true })) return;
    setPending(true);
    try {
      const result = await window.protoVault.deleteGatewayProfile({ workspaceRoot: workspace.rootPath, profileId: selectedProfile.id });
      onWorkspaceChange(result);
      onSelectProfile(result.network.gatewayProfiles[0]?.id ?? null);
      onDirtyChange(false);
      onNotice(`已删除 Gateway Profile：${selectedProfile.name}`);
    } finally {
      setPending(false);
    }
  }

  const busy = pending || loading;
  return <section className="josim-codegen-view" aria-label="JOSim Gateway 生成工作台">
    <div className="codegen-hero">
      <div><p className="eyebrow">JOSIM GATEWAY CODEGEN</p><h2>{selectedProfile ? "编辑生成配置" : "创建 Gateway 工程"}</h2><p>选择一组强类型 Topic，生成链接 JOSimGateway 的 Host、稳定 C ABI 处理 DLL 和可重复构建的 CMake 项目。</p></div>
      <div className="network-kpis"><span><b>{form.topicSelections.length}</b><small>已选 Topic</small></span><span><b>{readySelectedTopics.length}</b><small>可生成</small></span><span><b>{form.workerThreads}</b><small>工作线程</small></span></div>
    </div>

    <div className="codegen-step-grid">
      <section className="codegen-card codegen-config-card">
        <header><span>1</span><div><h3>工程与运行目标</h3><small>Ctrl+S 保存 Profile，不会直接覆盖输出工程。</small></div></header>
        <div className="codegen-form-grid">
          <label>Profile 名称<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>工程名称<input value={form.projectName} onChange={(event) => setForm({ ...form, projectName: event.target.value })} /></label>
          <label>处理 DLL<input value={form.dllName} onChange={(event) => setForm({ ...form, dllName: event.target.value })} /></label>
          <label>C++ Namespace<input value={form.cppNamespace} onChange={(event) => setForm({ ...form, cppNamespace: event.target.value })} /></label>
          <label>订阅者名称<input value={form.subscriberName} onChange={(event) => setForm({ ...form, subscriberName: event.target.value })} /></label>
          <label>输出目录<input value={form.outputDirectory} onChange={(event) => setForm({ ...form, outputDirectory: event.target.value })} /></label>
          <label>JOSim 根目录<input value={form.josimRoot} onChange={(event) => setForm({ ...form, josimRoot: event.target.value })} /></label>
          <label>集成方式<select value={form.integrationMode} onChange={(event) => setForm({ ...form, integrationMode: event.target.value as GatewayProfileFormState["integrationMode"] })}><option value="package">本地 SDK / FindJOSim</option><option value="source">源码 add_subdirectory</option></select></label>
          <label>Gateway 模式<select value={form.gatewayMode} onChange={(event) => setForm({ ...form, gatewayMode: event.target.value as GatewayProfileFormState["gatewayMode"] })}><option value="communication-only">Communication Only</option><option value="simulation-federate">Simulation Federate（待 IFed）</option></select></label>
          <label>处理线程<input value={form.workerThreads} onChange={(event) => setForm({ ...form, workerThreads: event.target.value })} inputMode="numeric" /></label>
        </div>
        <div className="network-form-actions">
          <button disabled={busy} onClick={() => void saveProfile()}>{selectedProfile ? "保存配置" : "创建配置"}</button>
          {selectedProfile && <button className="danger" disabled={busy} onClick={() => void deleteProfile()}>删除配置</button>}
        </div>
      </section>

      <section className="codegen-card codegen-topic-card">
        <header><span>2</span><div><h3>批量选择 Topic</h3><small>一个 Topic 固定绑定一种协议结构，可独立选择接收、发布或双向。</small></div></header>
        {workspace.network.topics.length === 0 ? <p className="include-path-empty">尚未定义 Topic。请先切换到“Topic 契约”创建通信契约。</p> : <div className="codegen-topic-table">
          <table><thead><tr><th>选择</th><th>Topic / 类型</th><th>方向</th><th>Wire</th><th>检查</th></tr></thead><tbody>
            {workspace.network.topics.map((topic) => {
              const selection = selectionByTopic.get(topic.id);
              return <tr key={topic.id} className={!topic.eligible ? "invalid" : ""}>
                <td><input type="checkbox" checked={Boolean(selection)} disabled={!topic.eligible} onChange={(event) => updateTopicSelection(topic.id, event.target.checked)} /></td>
                <td><b>{topic.topicPath}</b><small>{topic.protocolName ?? topic.typeId}</small></td>
                <td>{selection ? <select value={selection.direction} onChange={(event) => updateTopicDirection(topic.id, event.target.value as GatewayTopicDirection)}><option value="receive">接收</option><option value="publish">发布</option><option value="both">双向</option></select> : "—"}</td>
                <td>{topic.wireFormat}<small>{topic.queueDepth} / {topic.overflowPolicy}</small></td>
                <td><span className={topic.eligible ? "status-ok" : "status-error"} title={topic.diagnostics.join("\n")}>{topic.eligible ? "通过" : topic.diagnostics[0] ?? "不可生成"}</span></td>
              </tr>;
            })}
          </tbody></table>
        </div>}
        <div className="network-form-actions">
          <button disabled={busy} onClick={() => setForm({ ...form, topicSelections: workspace.network.topics.filter((topic) => topic.eligible).map((topic) => ({ topicId: topic.id, direction: "receive" })) })}>选择全部可生成项</button>
          <button disabled={busy} onClick={() => setForm({ ...form, topicSelections: [] })}>清空</button>
        </div>
      </section>

      <section className="codegen-card codegen-preview-card">
        <header><span>3</span><div><h3>预检查与生成</h3><small>先建立完整内存计划，通过后再原子替换生成目录；用户处理文件始终保留。</small></div></header>
        <div className="network-form-actions"><button disabled={busy} onClick={() => void previewProject()}>预检查</button><button disabled={busy || form.topicSelections.length === 0} onClick={() => void generateProject()}>生成 CMake 工程</button>{preview?.outputPath && <button onClick={() => void window.protoVault.openFileLocation({ workspaceRoot: workspace.rootPath, filePath: preview.outputPath })}>打开目录</button>}</div>
        {!preview ? <p className="include-path-empty">保存配置后执行预检查，查看生成文件和阻断诊断。</p> : <>
          <div className={preview.ready ? "codegen-ready" : "codegen-blocked"}><b>{preview.ready ? "可以生成" : "存在阻断问题"}</b><span>{preview.selectedTopicCount} Topics · 接收 {preview.receiveTopicCount} · 发布 {preview.publishTopicCount}</span><code>{preview.outputPath}</code></div>
          {preview.diagnostics.length > 0 && <ul className="codegen-diagnostics">{preview.diagnostics.map((diagnostic, index) => <li key={`${diagnostic.message}:${index}`} className={diagnostic.severity}>{diagnostic.message}</li>)}</ul>}
          <div className="codegen-file-list">{preview.files.map((file) => <div key={file.relativePath}><span className={file.ownership}>{file.ownership === "user" ? "USER" : "GEN"}</span><code>{file.relativePath}</code><small>{file.content.length} chars</small></div>)}</div>
        </>}
      </section>
    </div>
  </section>;
}

function JOSimCodegenInspector({ workspace, selectedProfileId }: { workspace: WorkspaceView; selectedProfileId: string | null }): React.JSX.Element {
  const profile = workspace.network.gatewayProfiles.find((item) => item.id === selectedProfileId);
  const selected = new Set(profile?.topicSelections.map((item) => item.topicId) ?? []);
  const topics = workspace.network.topics.filter((topic) => selected.has(topic.id));
  return <>
    <dl>
      <dt>Profile</dt><dd>{profile?.name ?? "新建配置"}</dd>
      <dt>目标节点</dt><dd>{profile?.nodeName ?? "手动集合"}</dd>
      <dt>Topic</dt><dd>{topics.length}</dd>
      <dt>可生成</dt><dd>{topics.filter((topic) => topic.eligible).length} / {topics.length}</dd>
      <dt>输出</dt><dd className="break">{profile?.outputDirectory ?? "尚未保存"}</dd>
      <dt>JOSim</dt><dd className="break">{profile?.josimRoot ?? "尚未配置"}</dd>
    </dl>
    {topics.some((topic) => !topic.eligible) && <section className="inspector-section"><h3>阻断问题</h3>{topics.filter((topic) => !topic.eligible).map((topic) => <p key={topic.id}><b>{topic.topicPath}</b><br />{topic.diagnostics[0]}</p>)}</section>}
  </>;
}

function ClientLibraryCodegenView({ workspace, selectedProfileId, loading, onWorkspaceChange, onSelectProfile, onDirtyChange, onNotice, onRequestConfirm, onExplain }: {
  workspace: WorkspaceView;
  selectedProfileId: string | null;
  loading: boolean;
  onWorkspaceChange(workspace: WorkspaceView): void;
  onSelectProfile(profileId: string | null): void;
  onDirtyChange(dirty: boolean): void;
  onNotice(message: string): void;
  onRequestConfirm(dialog: ConfirmDialogState): Promise<boolean>;
  onExplain(question: string): void;
}): React.JSX.Element {
  const selectedProfile = workspace.network.clientLibraryProfiles.find((profile) => profile.id === selectedProfileId) ?? null;
  const baseline = React.useMemo(() => selectedProfile ? formFromClientLibraryProfile(selectedProfile) : emptyClientLibraryProfileForm(), [selectedProfile, selectedProfileId]);
  const [form, setForm] = React.useState<ClientLibraryProfileFormState>(baseline);
  const [pending, setPending] = React.useState(false);
  const [preview, setPreview] = React.useState<ClientLibraryGenerationPreview | null>(null);
  const [validation, setValidation] = React.useState<ClientLibraryMockValidationReport | null>(null);
  const [contractSearch, setContractSearch] = React.useState("");
  const [contractDomain, setContractDomain] = React.useState("all");
  const [selectedOnly, setSelectedOnly] = React.useState(Boolean(selectedProfile));
  const [activeStep, setActiveStep] = React.useState<1 | 2 | 3>(1);

  React.useEffect(() => {
    setForm(baseline);
    setPreview(null);
    setValidation(null);
    setSelectedOnly(Boolean(selectedProfile));
    setActiveStep(1);
  }, [baseline, selectedProfile, selectedProfileId]);
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  React.useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  React.useEffect(() => {
    if (dirty) {
      setPreview(null);
      setValidation(null);
    }
  }, [dirty]);

  const selectionByTopic = React.useMemo(() => new Map(form.topicSelections.map((selection) => [selection.topicId, selection])), [form.topicSelections]);
  const approvedContracts = workspace.network.topics.filter((topic) => topic.status === "approved" && topic.eligible);
  const contractDomains = React.useMemo(() => [...new Set(workspace.network.topics.map((topic) => topic.topicPath.split("/").slice(0, 2).join("/") || "其他"))].sort(), [workspace.network.topics]);
  const visibleContracts = React.useMemo(() => {
    const query = contractSearch.trim().toLocaleLowerCase();
    return workspace.network.topics.filter((topic) => {
      const selected = selectionByTopic.has(topic.id);
      const domain = topic.topicPath.split("/").slice(0, 2).join("/") || "其他";
      return (!selectedOnly || selected)
        && (contractDomain === "all" || domain === contractDomain)
        && (!query || `${topic.name} ${topic.semanticName} ${topic.topicPath} ${topic.protocolName ?? topic.typeId}`.toLocaleLowerCase().includes(query));
    });
  }, [contractDomain, contractSearch, selectedOnly, selectionByTopic, workspace.network.topics]);
  const selectionSummary = React.useMemo(() => ({
    receive: form.topicSelections.filter((item) => item.direction === "receive").length,
    publish: form.topicSelections.filter((item) => item.direction === "publish").length,
    both: form.topicSelections.filter((item) => item.direction === "both").length
  }), [form.topicSelections]);

  function updateSelection(topicId: string, selected: boolean): void {
    setForm((current) => ({ ...current, topicSelections: selected ? [...current.topicSelections.filter((item) => item.topicId !== topicId), { topicId, direction: "receive" }] : current.topicSelections.filter((item) => item.topicId !== topicId) }));
    setPreview(null);
    setValidation(null);
  }

  function updateDirection(topicId: string, direction: GatewayTopicDirection): void {
    setForm((current) => ({ ...current, topicSelections: current.topicSelections.map((selection) => selection.topicId === topicId ? { ...selection, direction } : selection) }));
    setPreview(null);
    setValidation(null);
  }

  function applyVisibleDirection(direction: GatewayTopicDirection): void {
    const ids = new Set(visibleContracts.filter((topic) => topic.status === "approved" && topic.eligible).map((topic) => topic.id));
    setForm((current) => ({
      ...current,
      topicSelections: [
        ...current.topicSelections.filter((selection) => !ids.has(selection.topicId)),
        ...[...ids].map((topicId) => ({ topicId, direction }))
      ]
    }));
    setPreview(null);
    setValidation(null);
  }

  async function saveProfile(): Promise<WorkspaceClientLibraryProfileView | null> {
    if (pending || loading) return null;
    const ioThreads = Number(form.ioThreads);
    if (!Number.isInteger(ioThreads) || ioThreads <= 0 || ioThreads > 64) { onNotice("I/O 线程数必须是 1 到 64 的整数。"); return null; }
    setPending(true);
    try {
      const payload = { workspaceRoot: workspace.rootPath, ...form, nodeId: form.nodeId || undefined, ioThreads };
      const result = selectedProfile
        ? await window.protoVault.updateClientLibraryProfile({ ...payload, profileId: selectedProfile.id })
        : await window.protoVault.createClientLibraryProfile(payload);
      onWorkspaceChange(result);
      const next = selectedProfile
        ? result.network.clientLibraryProfiles.find((profile) => profile.id === selectedProfile.id) ?? null
        : result.network.clientLibraryProfiles.find((profile) => !workspace.network.clientLibraryProfiles.some((before) => before.id === profile.id)) ?? null;
      if (next) onSelectProfile(next.id);
      onDirtyChange(false);
      onNotice(`已保存 C Client Library Profile：${form.name}`);
      return next;
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
      return null;
    } finally { setPending(false); }
  }

  const saveProfileEvent = useEventCallback(saveProfile);
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void saveProfileEvent(); } };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveProfileEvent]);

  async function previewProject(): Promise<void> {
    const profile = await saveProfile();
    if (!profile) return;
    setPending(true);
    try {
      const result = await window.protoVault.previewClientLibraryProject({ workspaceRoot: workspace.rootPath, profileId: profile.id });
      setPreview(result);
      onNotice(result.ready ? "C 客户端库预检查通过。" : "预检查发现阻断问题。");
    } catch (error) { onNotice(error instanceof Error ? error.message : String(error)); } finally { setPending(false); }
  }

  async function generateAndValidateProject(): Promise<void> {
    const profile = await saveProfile();
    if (!profile) return;
    setPending(true);
    try {
      const result = await window.protoVault.generateClientLibraryProject({ workspaceRoot: workspace.rootPath, profileId: profile.id });
      setPreview(result);
      onNotice(`已生成 ${result.writtenFiles.length} 个文件，正在运行 Mock 回归…`);
      const validationResult = await window.protoVault.validateClientLibraryProject({ workspaceRoot: workspace.rootPath, profileId: profile.id });
      setValidation(validationResult);
      onNotice(validationResult.passed
        ? `交付验收通过：${result.writtenFiles.length} 个文件，Mock 回归通过。`
        : "生成完成，但 Mock 回归未通过；请展开失败步骤处理后再交付。");
    } catch (error) { onNotice(error instanceof Error ? error.message : String(error)); } finally { setPending(false); }
  }

  async function deleteProfile(): Promise<void> {
    if (!selectedProfile || !await onRequestConfirm({ title: "删除 C Client Profile", message: `确认删除 ${selectedProfile.name}？`, detail: "只删除生成配置，不删除已经输出的库工程。", confirmLabel: "删除", danger: true })) return;
    setPending(true);
    try {
      const result = await window.protoVault.deleteClientLibraryProfile({ workspaceRoot: workspace.rootPath, profileId: selectedProfile.id });
      onWorkspaceChange(result);
      onSelectProfile(result.network.clientLibraryProfiles[0]?.id ?? null);
      onDirtyChange(false);
      onNotice(`已删除 C Client Profile：${selectedProfile.name}`);
    } finally { setPending(false); }
  }

  const busy = pending || loading;
  return <section className="josim-codegen-view" aria-label="C 客户端库生成工作台">
    <div className="codegen-hero">
      <div><p className="eyebrow">TYPED C CLIENT CODEGEN</p><h2>{selectedProfile ? "编辑 C 客户端库" : "创建 C 客户端库"}</h2><p>从 approved DataContract 生成稳定 C ABI：业务层只写发布结构体、读最新缓存；后台线程负责定时发布、ZMQ 订阅、Wire 校验与缓存时效。</p></div>
      <div className="network-kpis"><span><b>{form.topicSelections.length}</b><small>DataContracts</small></span><span><b>{form.transport.toUpperCase()}</b><small>传输适配器</small></span><span><b>{form.ioThreads}</b><small>I/O 线程</small></span></div>
    </div>
    <div className="codegen-mobile-stepper" aria-label="C 客户端配置步骤">
      <button className={activeStep === 1 ? "active" : ""} onClick={() => setActiveStep(1)}>1 基础配置</button>
      <button className={activeStep === 2 ? "active" : ""} onClick={() => setActiveStep(2)}>2 收发契约</button>
      <button className={activeStep === 3 ? "active" : ""} onClick={() => setActiveStep(3)}>3 Mock 验收</button>
    </div>
    <div className="codegen-step-grid">
      <section className={`codegen-card codegen-config-card codegen-step-1 ${activeStep !== 1 ? "compact-step-hidden" : ""}`}>
        <header><span>1</span><div><h3>库身份与传输适配器</h3><small>公开 API 与 ZMQ 实现解耦，后续可增加 DDS、共享内存等适配器。</small></div></header>
        <div className="codegen-form-grid">
          <label>Profile 名称<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>CMake 工程<input value={form.projectName} onChange={(event) => setForm({ ...form, projectName: event.target.value })} /></label>
          <label>输出目录<input value={form.outputDirectory} onChange={(event) => setForm({ ...form, outputDirectory: event.target.value })} /></label>
          <label>底层传输<select value={form.transport} onChange={(event) => setForm({ ...form, transport: event.target.value as "zmq" })}><option value="zmq">ZeroMQ</option></select></label>
        </div>
        <details className="codegen-advanced">
          <summary>高级设置 · API 名称、线程和 ZMQ 端点</summary>
          <div className="codegen-form-grid">
            <label>库名称<input value={form.libraryName} onChange={(event) => setForm({ ...form, libraryName: event.target.value })} /></label>
            <label>C API 前缀<input value={form.apiPrefix} onChange={(event) => setForm({ ...form, apiPrefix: event.target.value })} /></label>
            <label>I/O 线程<input value={form.ioThreads} onChange={(event) => setForm({ ...form, ioThreads: event.target.value })} inputMode="numeric" /></label>
            <label>发布端点<input value={form.publishEndpoint} onChange={(event) => setForm({ ...form, publishEndpoint: event.target.value })} /></label>
            <label>发布端模式<select value={form.publishMode} onChange={(event) => setForm({ ...form, publishMode: event.target.value as "bind" | "connect" })}><option value="bind">Bind</option><option value="connect">Connect</option></select></label>
            <label>订阅端点<input value={form.subscribeEndpoint} onChange={(event) => setForm({ ...form, subscribeEndpoint: event.target.value })} /></label>
            <label>订阅端模式<select value={form.subscribeMode} onChange={(event) => setForm({ ...form, subscribeMode: event.target.value as "bind" | "connect" })}><option value="connect">Connect</option><option value="bind">Bind</option></select></label>
          </div>
        </details>
        <div className="network-form-actions"><button disabled={busy} onClick={() => void saveProfile()}>{selectedProfile ? "保存配置" : "创建配置"}</button>{selectedProfile && <button className="danger" disabled={busy} onClick={() => void deleteProfile()}>删除配置</button>}</div>
      </section>

      <section className={`codegen-card codegen-topic-card codegen-step-2 ${activeStep !== 2 ? "compact-step-hidden" : ""}`}>
        <header><span>2</span><div><h3>选择 approved DataContract</h3><small>方向决定生成 set、get 或双向 API；周期和缓存 TTL 来自 DataContract。</small></div></header>
        <div className="contract-selection-summary"><b>{form.topicSelections.length} 个已选</b><span>仅接收 {selectionSummary.receive}</span><span>仅发布 {selectionSummary.publish}</span><span>双向 {selectionSummary.both}</span></div>
        <div className="contract-selection-toolbar">
          <input aria-label="筛选 DataContract" value={contractSearch} placeholder="搜索名称、Topic、Struct…" onChange={(event) => setContractSearch(event.target.value)} />
          <select aria-label="DataContract 领域" value={contractDomain} onChange={(event) => setContractDomain(event.target.value)}><option value="all">全部领域</option>{contractDomains.map((domain) => <option key={domain} value={domain}>{domain}</option>)}</select>
          <label><input type="checkbox" checked={selectedOnly} onChange={(event) => setSelectedOnly(event.target.checked)} />只看已选</label>
        </div>
        {workspace.network.topics.length === 0 ? <p className="include-path-empty">尚未定义 DataContract。</p> : visibleContracts.length === 0 ? <p className="include-path-empty">当前筛选条件没有匹配契约。</p> : <div className="codegen-topic-table"><table><thead><tr><th>选择</th><th>DataContract / Struct</th><th>方向</th><th>周期 / TTL</th><th>状态</th></tr></thead><tbody>{visibleContracts.map((topic) => {
          const selection = selectionByTopic.get(topic.id);
          const ready = topic.status === "approved" && topic.eligible;
          return <tr key={topic.id} className={!ready ? "invalid" : ""}><td><input type="checkbox" checked={Boolean(selection)} disabled={!ready} onChange={(event) => updateSelection(topic.id, event.target.checked)} /></td><td><b>{topic.semanticName} v{topic.contractVersion}</b><small>{topic.protocolName ?? topic.typeId} · {topic.topicPath}</small></td><td>{selection ? <select value={selection.direction} onChange={(event) => updateDirection(topic.id, event.target.value as GatewayTopicDirection)}><option value="receive">接收缓存</option><option value="publish">定时发布</option><option value="both">双向</option></select> : "—"}</td><td>{topic.publicationPeriodMs} / {topic.cacheTtlMs} ms</td><td><span className={ready ? "status-ok" : "status-error"}>{topic.status}</span></td></tr>;
        })}</tbody></table></div>}
        <div className="network-form-actions"><button disabled={busy} onClick={() => applyVisibleDirection("receive")}>筛选结果设为接收</button><button disabled={busy} onClick={() => applyVisibleDirection("publish")}>设为发布</button><button disabled={busy} onClick={() => applyVisibleDirection("both")}>设为双向</button><button disabled={busy} onClick={() => setForm({ ...form, topicSelections: approvedContracts.map((topic) => ({ topicId: topic.id, direction: "receive" })) })}>全部 approved 设为接收</button><button disabled={busy} onClick={() => setForm({ ...form, topicSelections: [] })}>清空</button></div>
      </section>

      <section className={`codegen-card codegen-preview-card codegen-step-3 ${activeStep !== 3 ? "compact-step-hidden" : ""}`}>
        <header><span>3</span><div><h3>预检查、生成与 Mock 验收</h3><small>交付完成标准：生成 C90 库后，使用 Mock 传输完成配置、编译和缓存回归。</small></div></header>
        <div className="network-form-actions"><button disabled={busy} onClick={() => void previewProject()}>预检查</button><button className="primary-action" disabled={busy || form.topicSelections.length === 0} onClick={() => void generateAndValidateProject()}>{busy ? "正在处理…" : "生成并运行 Mock 回归"}</button>{preview?.outputPath && <button onClick={() => void window.protoVault.openFileLocation({ workspaceRoot: workspace.rootPath, filePath: preview.outputPath })}>打开目录</button>}</div>
        {!preview ? <p className="include-path-empty">保存 Profile 后执行预检查。</p> : <><div className={preview.ready ? "codegen-ready" : "codegen-blocked"}><b>{preview.ready ? "可以生成" : "存在阻断问题"}</b><span>接收 {preview.receiveTopicCount} · 发布 {preview.publishTopicCount}</span><code>{preview.outputPath}</code></div>{preview.diagnostics.length > 0 && <ul className="codegen-diagnostics">{preview.diagnostics.map((diagnostic, index) => <li key={`${diagnostic.message}:${index}`} className={diagnostic.severity}>{diagnostic.message}</li>)}</ul>}<div className="codegen-file-list">{preview.files.map((file) => <div key={file.relativePath}><span className={file.ownership}>{file.ownership === "user" ? "USER" : "GEN"}</span><code>{file.relativePath}</code><small>{file.content.length} chars</small></div>)}</div></>}
        {validation && <section className={validation.passed ? "mock-validation passed" : "mock-validation failed"} aria-label="Mock 回归结果">
          <header><div><b>{validation.passed ? "交付验收通过" : "交付验收未通过"}</b><span>{validation.summary}</span></div><code>{validation.buildPath}</code><button className="inline-action" onClick={() => onExplain(`请解释这次 C 客户端 Mock 回归结果，指出失败原因或通过后仍需人工复核的交付项。结果：${validation.summary}。步骤：${validation.steps.map((step) => `${step.label}=${step.status}`).join("，")}`)}>AI 解释结果</button></header>
          <div className="mock-validation-steps">{validation.steps.map((step) => <details key={step.id} open={step.status === "failed"}><summary><span className={step.status}>{step.status === "passed" ? "通过" : step.status === "failed" ? "失败" : "跳过"}</span><b>{step.label}</b><small>{step.durationMs} ms</small></summary><code>{step.command}</code><pre>{step.output}</pre></details>)}</div>
        </section>}
      </section>
    </div>
  </section>;
}

function ClientLibraryInspector({ workspace, selectedProfileId }: { workspace: WorkspaceView; selectedProfileId: string | null }): React.JSX.Element {
  const profile = workspace.network.clientLibraryProfiles.find((item) => item.id === selectedProfileId);
  const selected = new Set(profile?.topicSelections.map((item) => item.topicId) ?? []);
  const topics = workspace.network.topics.filter((topic) => selected.has(topic.id));
  return <dl><dt>Profile</dt><dd>{profile?.name ?? "新建配置"}</dd><dt>目标节点</dt><dd>{profile?.nodeName ?? "手动集合"}</dd><dt>传输</dt><dd>{profile?.transport.toUpperCase() ?? "ZMQ"}</dd><dt>DataContracts</dt><dd>{topics.length}</dd><dt>发布端</dt><dd className="break">{profile?.publishEndpoint ?? "尚未配置"}</dd><dt>订阅端</dt><dd className="break">{profile?.subscribeEndpoint ?? "尚未配置"}</dd><dt>输出</dt><dd className="break">{profile?.outputDirectory ?? "尚未保存"}</dd></dl>;
}

function networkNodeBottleneckHints(node: WorkspaceNetworkNodeView): string[] {
  const hints: string[] = [];
  const total = node.incomingBandwidthBps + node.outgoingBandwidthBps;
  if (total >= 1024 * 1024) hints.push(`高吞吐节点：${node.name} ${formatBandwidth(total)}`);
  if (total >= 1024 * 1024 && !node.hardwareProfile?.trim()) hints.push(`建议补充硬件画像：${node.name}`);
  if (total >= 1024 * 1024 && !node.softwareProfile?.trim()) hints.push(`建议补充软件画像：${node.name}`);
  if (node.outgoingLinkCount + node.incomingLinkCount >= 4) hints.push(`高连接度节点：${node.name} 出 ${node.outgoingLinkCount} / 入 ${node.incomingLinkCount}`);
  if (node.kind === "gateway" && total >= 512 * 1024) hints.push(`网关汇聚压力：${node.name}，建议检查队列、背压和转发策略`);
  if (node.kind === "storage" && node.incomingBandwidthBps >= 512 * 1024) hints.push(`存储写入压力：${node.name}，建议检查落盘频率和 IO 上限`);
  return hints;
}

function protocolBindingBottleneckHints(binding: WorkspaceProtocolBindingView, link?: WorkspaceNetworkLinkView): string[] {
  const hints: string[] = [];
  if (binding.payloadSize === undefined) hints.push(`未知载荷大小：${binding.name}`);
  if (binding.peakMultiplier > 2) hints.push(`高峰值系数：${binding.name} x${binding.peakMultiplier}`);
  if (binding.estimatedBandwidthBps >= 1024 * 1024) hints.push(`高吞吐协议：${binding.name} ${formatBandwidth(binding.estimatedBandwidthBps)}`);
  if (link && isLinkOverBandwidthLimit(link)) hints.push(`可能参与链路超限：${binding.name} → ${link.name}`);
  return hints;
}

function isLinkOverBandwidthLimit(link: WorkspaceNetworkLinkView): boolean {
  if (!link.bandwidthLimitMbps || link.bandwidthLimitMbps <= 0) return false;
  return link.estimatedBandwidthBps > link.bandwidthLimitMbps * 125_000;
}

function GitInspector({ status, branches, tags, selectedCommit, onOpenCommitDiff }: {
  status: GitWorkspaceStatus | null;
  branches: GitBranchInfo[];
  tags: GitTagInfo[];
  selectedCommit: GitCommitGraphEntry | null;
  onOpenCommitDiff(path: string, commit: string): void;
}): React.JSX.Element {
  if (!status) return <p className="empty">正在读取 Git 状态…</p>;
  if (!status.isRepository) return <p className="empty">{status.message ?? "当前工作区不是 Git 仓库。"}</p>;
  const stagedCount = status.entries.filter(isGitEntryStaged).length;
  const unstagedCount = status.entries.filter(isGitEntryUnstaged).length;
  return <div>
    <dl>
      <dt>分支</dt><dd>{status.currentBranch ?? "detached"}</dd>
      <dt>HEAD</dt><dd>{status.headShortCommit ?? "—"}</dd>
      <dt>最近 Tag</dt><dd>{status.latestTag ?? tags[0]?.name ?? "—"}</dd>
      <dt>暂存</dt><dd>{stagedCount}</dd>
      <dt>未暂存</dt><dd>{unstagedCount}</dd>
      <dt>本地分支</dt><dd>{branches.length}</dd>
      <dt>状态</dt><dd>{status.hasConflicts ? "存在冲突" : status.isDirty ? "有改动" : "clean"}</dd>
    </dl>
    <div className="inspector-card">
      <h3>操作习惯</h3>
      <p>在左侧 Git 工作栏中暂存文件、填写提交信息并提交；协议基线 Tag 建议在提交后创建。</p>
    </div>
    <div className="inspector-card git-inspector-commit">
      <h3>选中提交</h3>
      {selectedCommit ? <>
        <p><strong>{selectedCommit.subject}</strong></p>
        <dl>
          <dt>Commit</dt><dd>{selectedCommit.shortHash}</dd>
          <dt>作者</dt><dd>{selectedCommit.author ?? "—"}</dd>
          <dt>时间</dt><dd>{selectedCommit.relativeDate ?? "—"}</dd>
          <dt>文件</dt><dd>{selectedCommit.changeCount}</dd>
        </dl>
        {selectedCommit.refs.length > 0 && <div className="git-ref-row">{selectedCommit.refs.slice(0, 5).map((ref) => <b key={ref}>{ref.replace(/^HEAD -> /, "")}</b>)}</div>}
        <ul className="git-inspector-files" aria-label="选中提交文件">
          {selectedCommit.changes.slice(0, 12).map((change) => <li key={`${selectedCommit.hash}:${change.oldPath ?? ""}:${change.path}`}>
            <button onClick={() => onOpenCommitDiff(change.path, selectedCommit.hash)} title={`${selectedCommit.shortHash} · ${change.path}`}>
              <b className={`git-badge git-badge-${change.status}`}>{gitCommitChangeStatusLabel(change.status)}</b>
              <span>{change.path.split("/").at(-1) ?? change.path}</span>
            </button>
          </li>)}
        </ul>
        {selectedCommit.changes.length > 12 && <p className="git-hint">还有 {selectedCommit.changes.length - 12} 个文件，可在左侧 Graph 展开查看。</p>}
      </> : <p className="empty">在左侧 Graph 选择一个提交查看历史文件。</p>}
    </div>
  </div>;
}

function NetworkInspector({ workspace }: { workspace: WorkspaceView }): React.JSX.Element {
  const topology = workspace.network.projectTopology;
  const totalBandwidth = topology.flows.reduce((sum, flow) => sum + flow.estimatedBandwidthBps, 0);
  const busiestFlow = [...topology.flows].sort((a, b) => b.estimatedBandwidthBps - a.estimatedBandwidthBps)[0];
  return <div>
    <dl>
      <dt>项目节点</dt><dd>{topology.participants.length}</dd>
      <dt>自动流向</dt><dd>{topology.flows.length}</dd>
      <dt>完整性问题</dt><dd>{topology.issues.length}</dd>
      <dt>估算总量</dt><dd>{formatBandwidth(totalBandwidth)}</dd>
    </dl>
    <section className="property-card">
      <h3>当前建模原则</h3>
      <p>DataContract 定义数据，项目定义发布和订阅，网络地图只负责自动解释结果。</p>
    </section>
    <section className="property-card">
      <h3>最高流量</h3>
      {busiestFlow ? <p>{busiestFlow.publisherProjectName} → {busiestFlow.subscriberProjectName}<br /><small>{busiestFlow.contractName} · {formatBandwidth(busiestFlow.estimatedBandwidthBps)}</small></p> : <p className="ok">暂无端到端流向</p>}
    </section>
    <section className="property-card">
      <h3>拓扑来源</h3>
      <p>C Client / JOSim Gateway Profiles<br /><small>无需手工维护节点、链路或绑定</small></p>
    </section>
  </div>;
}

function isGitEntryStaged(entry: GitWorkspaceStatus["entries"][number]): boolean {
  return entry.indexStatus.trim() !== "" && entry.indexStatus !== "?";
}

function isGitEntryUnstaged(entry: GitWorkspaceStatus["entries"][number]): boolean {
  return entry.indexStatus === "?" || entry.workingTreeStatus.trim() !== "";
}

function gitStatusBadge(entry: GitWorkspaceStatus["entries"][number], area: "staged" | "unstaged"): string {
  const value = area === "staged" ? entry.indexStatus : entry.workingTreeStatus;
  if (entry.indexStatus === "?" && entry.workingTreeStatus === "?") return "U";
  if (value === "M") return "M";
  if (value === "A") return "A";
  if (value === "D") return "D";
  if (value === "R") return "R";
  if (value === "C") return "C";
  if (value === "U") return "conflict";
  return value.trim() || "•";
}

function gitStatusBadgeLabel(badge: string): string {
  return badge === "conflict" ? "!" : badge;
}

function GitChangeList({
  title,
  entries,
  area,
  loading,
  onStagePath,
  onUnstagePath,
  onOpenDiff,
  onOpenFileLocation
}: {
  title: string;
  entries: GitWorkspaceStatus["entries"];
  area: "staged" | "unstaged";
  loading: boolean;
  onStagePath(path: string): void;
  onUnstagePath(path: string): void;
  onOpenDiff(entry: GitWorkspaceStatus["entries"][number], side: GitDiffSide): void;
  onOpenFileLocation(entry: GitWorkspaceStatus["entries"][number]): void;
}): React.JSX.Element {
  const side: GitDiffSide = area === "staged" ? "index" : "working-tree";
  return <section className="git-change-section">
    <header>
      <h3>▾ {title}</h3>
      <span>{entries.length}</span>
    </header>
    {entries.length === 0
      ? <p className="git-empty">没有文件</p>
      : <ul className="git-change-list">
        {entries.map((entry) => <li key={`${area}:${entry.path}`}>
          {(() => {
            const badge = gitStatusBadge(entry, area);
            return <>
              <button className="git-file" onClick={() => onOpenDiff(entry, side)} title={`${entry.path} · 打开对比`}>
                <b className={`git-badge git-badge-${badge}`}>{gitStatusBadgeLabel(badge)}</b>
                <span>{entry.path.split("/").at(-1) ?? entry.path}</span>
                <small>{entry.path}</small>
              </button>
              <button className="git-row-action" disabled={loading} aria-label={`打开文件位置 ${entry.path}`} title="打开文件位置" onClick={() => onOpenFileLocation(entry)}>⌕</button>
              {area === "unstaged"
                ? <button className="git-row-action" disabled={loading} aria-label={`暂存 ${entry.path}`} title="暂存" onClick={() => onStagePath(entry.path)}>＋</button>
                : <button className="git-row-action" disabled={loading} aria-label={`取消暂存 ${entry.path}`} title="取消暂存" onClick={() => onUnstagePath(entry.path)}>−</button>}
            </>;
          })()}
        </li>)}
      </ul>}
  </section>;
}

function gitCommitChangeStatusLabel(status: string): string {
  if (status === "A") return "A";
  if (status === "D") return "D";
  if (status === "R") return "R";
  if (status === "C") return "C";
  if (status === "M") return "M";
  return status || "•";
}

function GitCommitGraphPanel({ graph, currentBranch, selectedCommitHash, onSelectCommit, onOpenCommitDiff }: {
  graph: GitCommitGraphEntry[];
  currentBranch: string;
  selectedCommitHash: string | null;
  onSelectCommit(hash: string): void;
  onOpenCommitDiff(path: string, commit: string): void;
}): React.JSX.Element {
  const [expandedCommits, setExpandedCommits] = React.useState<Set<string>>(() => new Set(graph[0]?.hash ? [graph[0].hash] : []));
  const [query, setQuery] = React.useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const filteredGraph = React.useMemo(() => {
    if (!normalizedQuery) return graph;
    return graph.filter((commit) => [
      commit.hash,
      commit.shortHash,
      commit.subject,
      commit.author ?? "",
      commit.relativeDate ?? "",
      ...commit.refs,
      ...commit.changes.flatMap((change) => [change.path, change.oldPath ?? "", change.status])
    ].some((value) => value.toLowerCase().includes(normalizedQuery)));
  }, [graph, normalizedQuery]);

  React.useEffect(() => {
    setExpandedCommits((current) => {
      const knownHashes = new Set(graph.map((commit) => commit.hash));
      const next = new Set([...current].filter((hash) => knownHashes.has(hash)));
      if (next.size === 0 && graph[0]?.hash) next.add(graph[0].hash);
      return next;
    });
  }, [graph]);

  React.useEffect(() => {
    if (!normalizedQuery) return;
    setExpandedCommits((current) => {
      const next = new Set(current);
      filteredGraph.forEach((commit) => next.add(commit.hash));
      return next;
    });
  }, [filteredGraph, normalizedQuery]);

  function toggleCommit(hash: string): void {
    setExpandedCommits((current) => {
      const next = new Set(current);
      if (next.has(hash)) next.delete(hash);
      else next.add(hash);
      return next;
    });
  }

  return <section className="git-graph-panel" aria-label="Git 版本流程图">
    <header>
      <div>
        <h3>▾ GRAPH</h3>
        <span>{currentBranch} · {filteredGraph.length}/{graph.length}</span>
      </div>
      <div className="git-graph-tools">
        <input aria-label="搜索 Git 历史" value={query} placeholder="搜索历史 / 文件…" onChange={(event) => setQuery(event.target.value)} />
        <button aria-label="展开全部 Git 提交" title="展开全部" onClick={() => setExpandedCommits(new Set(filteredGraph.map((commit) => commit.hash)))}>＋</button>
        <button aria-label="收起全部 Git 提交" title="收起全部" onClick={() => setExpandedCommits(new Set())}>−</button>
      </div>
    </header>
    {graph.length === 0 ? <p className="git-empty">暂无提交历史</p> : filteredGraph.length === 0 ? <p className="git-empty">没有匹配的历史提交</p> : <ol>
      {filteredGraph.map((commit) => {
        const expanded = expandedCommits.has(commit.hash);
        const selected = selectedCommitHash === commit.hash;
        return <li className={`${commit.current ? "current" : ""}${selected ? " selected" : ""}`} key={commit.hash}>
        <span className="git-graph-line" aria-hidden="true" />
        <span className="git-graph-dot" aria-hidden="true" />
        <div className="git-graph-entry">
          <button className="git-graph-commit" aria-expanded={expanded} aria-label={`${expanded ? "折叠" : "展开"}提交 ${commit.shortHash} ${commit.subject}`} onClick={() => {
            onSelectCommit(commit.hash);
            toggleCommit(commit.hash);
          }}>
            <span className="git-graph-caret">{expanded ? "▾" : "▸"}</span>
            <span className="git-graph-message">{commit.subject}</span>
            <small>{commit.shortHash} · {commit.relativeDate ?? "—"} · {commit.changeCount} files</small>
          </button>
          {commit.refs.length > 0 && <span className="git-ref-row">{commit.refs.slice(0, 3).map((ref) => <b key={ref}>{ref.replace(/^HEAD -> /, "")}</b>)}</span>}
          {expanded && <ul className="git-graph-changes" aria-label={`${commit.shortHash} 文件修改记录`}>
            {commit.changes.length === 0 ? <li className="git-graph-empty-file">当前工作区范围内无文件变化</li> : commit.changes.map((change) => <li key={`${commit.hash}:${change.oldPath ?? ""}:${change.path}`}>
              <button className="git-graph-file" aria-label={`打开历史对比 ${change.path} ${commit.shortHash}`} title={`${commit.shortHash} · ${change.oldPath ? `${change.oldPath} → ` : ""}${change.path}`} onClick={() => onOpenCommitDiff(change.path, commit.hash)}>
                <b className={`git-badge git-badge-${change.status}`}>{gitCommitChangeStatusLabel(change.status)}</b>
                <span>{change.path.split("/").at(-1) ?? change.path}</span>
                <small>{change.oldPath ? `${change.oldPath} → ${change.path}` : change.path}</small>
              </button>
            </li>)}
          </ul>}
        </div>
      </li>;
      })}
    </ol>}
  </section>;
}

function formatGitTagDate(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(date);
}

function GitVersionAssetPanel({
  workspace,
  status,
  branches,
  tags,
  currentBranch,
  loading,
  newBranchName,
  onNewBranchNameChange,
  onCheckoutBranch,
  onCreateBranch,
  onCreateBaseline,
  onRunDiff,
  onGenerateDocument
}: {
  workspace: WorkspaceView;
  status: GitWorkspaceStatus;
  branches: GitBranchInfo[];
  tags: GitTagInfo[];
  currentBranch: string;
  loading: boolean;
  newBranchName: string;
  onNewBranchNameChange(value: string): void;
  onCheckoutBranch(branchName: string): void;
  onCreateBranch(branchName: string): void;
  onCreateBaseline(): void;
  onRunDiff(): void;
  onGenerateDocument(): void;
}): React.JSX.Element {
  const currentCommit = status.headShortCommit ?? status.headCommit?.slice(0, 8) ?? "no HEAD";
  const latestTag = status.latestTag ?? tags[0]?.name ?? "暂无基线";
  const protocolPackageLabel = `${workspace.files.length} Headers · ${workspace.types.length} Types`;
  const changedCount = status.entries.length;
  const branchPreview = branches.slice(0, 6);
  const tagPreview = tags.slice(0, 5);

  return <section className="git-version-vault" aria-label="协议版本资产">
    <header>
      <div>
        <p className="eyebrow">VERSION VAULT</p>
        <h3>协议版本资产</h3>
      </div>
      <span className={status.isDirty ? "version-state dirty" : "version-state clean"}>{status.isDirty ? `${changedCount} changes` : "clean"}</span>
    </header>

    <div className="version-snapshot-grid" aria-label="当前版本快照">
      <span><small>当前线</small><b>{currentBranch}</b></span>
      <span><small>提交点</small><b>{currentCommit}</b></span>
      <span><small>最近基线</small><b>{latestTag}</b></span>
      <span><small>协议包</small><b>{protocolPackageLabel}</b></span>
    </div>

    <div className="version-primary-actions" aria-label="版本快捷操作">
      <button disabled={loading} onClick={onCreateBaseline} title="将当前干净提交固定为协议基线 Tag">🏷 创建基线 Tag</button>
      <button disabled={loading} onClick={onRunDiff} title="比较当前协议 IR 与历史基线">△ 版本 Diff</button>
      <button disabled={loading} onClick={onGenerateDocument} title="导出当前工作区协议文档">⇩ 导出文档</button>
    </div>

    <details className="version-branch-card" open>
      <summary>分支：实验线 / 发布线</summary>
      <label className="git-select-label">
        <span>切换分支</span>
        <select aria-label="Git 分支" value={currentBranch} disabled={loading} onChange={(event) => onCheckoutBranch(event.target.value)}>
          {branches.length > 0 ? branches.map((branch) => <option key={branch.name} value={branch.name}>{branch.current ? "● " : ""}{branch.name}</option>) : <option value={currentBranch}>{currentBranch}</option>}
        </select>
      </label>
      <div className="version-ref-list" aria-label="分支列表">
        {branchPreview.map((branch) => <button key={branch.name} disabled={loading || branch.current} className={branch.current ? "active" : ""} onClick={() => onCheckoutBranch(branch.name)} title={branch.commit ? `${branch.name} · ${branch.commit.slice(0, 8)}` : branch.name}>
          <b>{branch.current ? "●" : "⑂"}</b><span>{branch.name}</span>
        </button>)}
        {branches.length > branchPreview.length && <em>+{branches.length - branchPreview.length}</em>}
      </div>
      <div className="git-branch-create">
        <input aria-label="新建 Git 分支名称" value={newBranchName} placeholder="feature/radar-protocol-v2" onChange={(event) => onNewBranchNameChange(event.target.value)} />
        <button className="inline-action" disabled={loading || !newBranchName.trim()} onClick={() => {
          onCreateBranch(newBranchName.trim());
          onNewBranchNameChange("");
        }}>新建并切换</button>
      </div>
      <p className="git-hint">建议：分支用于协议实验、客户版本、仿真场景；合入前用版本 Diff 检查字段、布局和兼容性变化。</p>
    </details>

    <details className="version-branch-card">
      <summary>Tag：可交付协议基线</summary>
      {tagPreview.length === 0 ? <p className="git-empty">暂无 Tag。创建基线后，Tag 会成为可回溯的协议版本点。</p> : <ul className="version-tag-list">
        {tagPreview.map((tag) => <li key={tag.name}>
          <b>🏷 {tag.name}</b>
          <small>{tag.commit?.slice(0, 8) ?? "—"} · {formatGitTagDate(tag.createdAt)}{tag.subject ? ` · ${tag.subject}` : ""}</small>
        </li>)}
      </ul>}
    </details>

    <details className="version-merge-card">
      <summary>多文件夹合并 / 导出设计</summary>
      <ol>
        <li>挂载多个协议文件夹为独立“协议包”，保留各自分支、Tag、Header 范围。</li>
        <li>按稳定 ID / namespace / 文件来源合成 IR，冲突进入合并报告，不直接覆盖源文件。</li>
        <li>导出为文档、语义 Diff 报告、协议包快照；后续再接入生成 Header 包和 Git archive。</li>
      </ol>
      <div className="version-package-row">
        <span><b>{workspace.name}</b><small>{workspace.rootPath}</small></span>
        <em>{protocolPackageLabel}</em>
      </div>
      <div className="version-primary-actions">
        <button disabled title="下一阶段接入多工作区挂载">＋ 挂载文件夹</button>
        <button disabled title="下一阶段接入协议包合并引擎">合并预览</button>
        <button disabled title="下一阶段接入版本包导出">导出版本包</button>
      </div>
      <p className="version-coming-soon">设计态入口：当前不会执行真实合并或写盘；下一阶段会接入多协议包挂载、冲突报告和版本包导出。</p>
    </details>
  </section>;
}

function GitSourceControlNavigator({
  workspace,
  status,
  branches,
  tags,
  graph,
  loading,
  onRefresh,
  onStagePath,
  onUnstagePath,
  onStageAll,
  onUnstageAll,
  onCommit,
  onCheckoutBranch,
  onCreateBranch,
  onOpenDiff,
  onOpenCommitDiff,
  selectedCommitHash,
  onSelectCommit,
  onOpenFileLocation,
  onCreateBaseline,
  onRunDiff,
  onGenerateDocument
}: {
  workspace: WorkspaceView;
  status: GitWorkspaceStatus | null;
  branches: GitBranchInfo[];
  tags: GitTagInfo[];
  graph: GitCommitGraphEntry[];
  loading: boolean;
  onRefresh(): void;
  onStagePath(path: string): void;
  onUnstagePath(path: string): void;
  onStageAll(): void;
  onUnstageAll(): void;
  onCommit(message: string): void;
  onCheckoutBranch(branchName: string): void;
  onCreateBranch(branchName: string): void;
  onOpenDiff(entry: GitWorkspaceStatus["entries"][number], side: GitDiffSide): void;
  onOpenCommitDiff(path: string, commit: string): void;
  selectedCommitHash: string | null;
  onSelectCommit(hash: string): void;
  onOpenFileLocation(entry: GitWorkspaceStatus["entries"][number]): void;
  onCreateBaseline(): void;
  onRunDiff(): void;
  onGenerateDocument(): void;
}): React.JSX.Element {
  const [commitMessage, setCommitMessage] = React.useState("");
  const [newBranchName, setNewBranchName] = React.useState("");
  const stagedEntries = React.useMemo(() => status?.entries.filter(isGitEntryStaged) ?? [], [status]);
  const unstagedEntries = React.useMemo(() => status?.entries.filter(isGitEntryUnstaged) ?? [], [status]);
  const currentBranch = status?.currentBranch ?? branches.find((branch) => branch.current)?.name ?? "detached";
  const canCommit = Boolean(status?.isRepository) && stagedEntries.length > 0 && commitMessage.trim().length > 0 && !loading;

  if (!status) {
    return <section className="source-control-panel" aria-label="源代码管理">
      <div className="source-control-title"><p className="eyebrow">SOURCE CONTROL</p><h2>源代码管理</h2></div>
      <p className="git-empty">Git 状态读取中…</p>
    </section>;
  }

  if (!status.isRepository) {
    return <section className="source-control-panel" aria-label="源代码管理">
      <div className="source-control-title"><p className="eyebrow">SOURCE CONTROL</p><h2>源代码管理</h2></div>
      <p className="git-empty">{status.message ?? "请先在外部执行 git init，或打开已有 Git 仓库目录。"}</p>
    </section>;
  }

  return <section className="source-control-panel" aria-label="源代码管理">
    <div className="source-control-title">
      <div>
        <p className="eyebrow">SOURCE CONTROL</p>
        <h2>源代码管理</h2>
      </div>
      <button aria-label="刷新 Git 状态" title="刷新" disabled={loading} onClick={onRefresh}>↻</button>
    </div>
    <div className="source-control-summary">
      <span>{workspace.name}</span>
      <small>{currentBranch} · {status.headShortCommit ?? "no HEAD"} · {status.isDirty ? `${status.entries.length} changes` : "clean"}</small>
    </div>

    <section className="source-control-actions" aria-label="Git 操作">
      <div className="source-control-toolbar">
        <button disabled={loading || unstagedEntries.length === 0} onClick={onStageAll} title="全部暂存">＋</button>
        <button disabled={loading || stagedEntries.length === 0} onClick={onUnstageAll} title="全部取消暂存">−</button>
      </div>
      <div className="source-control-commit">
        <textarea
          aria-label="Git 提交信息"
          value={commitMessage}
          placeholder="Message (Ctrl+Enter to commit)"
          onChange={(event) => setCommitMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.ctrlKey && event.key === "Enter" && canCommit) {
              const message = commitMessage.trim();
              onCommit(message);
              setCommitMessage("");
            }
          }}
        />
        <button
          className="primary-action"
          disabled={!canCommit}
          onClick={() => {
            const message = commitMessage.trim();
            onCommit(message);
            setCommitMessage("");
          }}
        >提交暂存更改</button>
        {status.hasConflicts && <p className="git-warning">检测到冲突，请先解决冲突再提交。</p>}
      </div>
      <GitVersionAssetPanel
        workspace={workspace}
        status={status}
        branches={branches}
        tags={tags}
        currentBranch={currentBranch}
        loading={loading}
        newBranchName={newBranchName}
        onNewBranchNameChange={setNewBranchName}
        onCheckoutBranch={onCheckoutBranch}
        onCreateBranch={onCreateBranch}
        onCreateBaseline={onCreateBaseline}
        onRunDiff={onRunDiff}
        onGenerateDocument={onGenerateDocument}
      />
    </section>

    <nav className="source-control-changes" aria-label="Git 文件变化">
      <GitChangeList title="Staged Changes" entries={stagedEntries} area="staged" loading={loading} onStagePath={onStagePath} onUnstagePath={onUnstagePath} onOpenDiff={onOpenDiff} onOpenFileLocation={onOpenFileLocation} />
      <GitChangeList title="Changes" entries={unstagedEntries} area="unstaged" loading={loading} onStagePath={onStagePath} onUnstagePath={onUnstagePath} onOpenDiff={onOpenDiff} onOpenFileLocation={onOpenFileLocation} />
    </nav>

    <GitCommitGraphPanel graph={graph} currentBranch={currentBranch} selectedCommitHash={selectedCommitHash} onSelectCommit={onSelectCommit} onOpenCommitDiff={onOpenCommitDiff} />
  </section>;
}

type DiffLine =
  | { kind: "same"; oldLine: number; newLine: number; oldText: string; newText: string }
  | { kind: "remove"; oldLine: number; newLine: null; oldText: string; newText: "" }
  | { kind: "add"; oldLine: null; newLine: number; oldText: ""; newText: string };

function splitDiffLines(content: string): string[] {
  const normalized = content.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines;
}

function buildLineDiff(oldContent: string, newContent: string): DiffLine[] {
  const oldLines = splitDiffLines(oldContent);
  const newLines = splitDiffLines(newContent);
  const dp: number[][] = Array.from({ length: oldLines.length + 1 }, () => Array<number>(newLines.length + 1).fill(0));
  for (let i = oldLines.length - 1; i >= 0; i -= 1) {
    for (let j = newLines.length - 1; j >= 0; j -= 1) {
      dp[i][j] = oldLines[i] === newLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      rows.push({ kind: "same", oldLine: i + 1, newLine: j + 1, oldText: oldLines[i], newText: newLines[j] });
      i += 1;
      j += 1;
    } else if (j < newLines.length && (i >= oldLines.length || dp[i][j + 1] >= dp[i + 1][j])) {
      rows.push({ kind: "add", oldLine: null, newLine: j + 1, oldText: "", newText: newLines[j] });
      j += 1;
    } else if (i < oldLines.length) {
      rows.push({ kind: "remove", oldLine: i + 1, newLine: null, oldText: oldLines[i], newText: "" });
      i += 1;
    }
  }
  return rows;
}

function GitDiffWorkspace({ tab, diff, loading }: { tab: Extract<WorkspaceTab, { kind: "git-diff" }> | null; diff: GitFileDiff | null; loading: boolean }): React.JSX.Element {
  if (!tab) {
    return <section className="git-diff-empty" aria-label="Git 对比">
      <p className="eyebrow">VERSION WORKSPACE</p>
      <h2>从左侧管理分支、Tag、协议包和文件 Diff</h2>
      <p>分支用于协议实验线或发布线，Tag 用于固定可交付基线；单击 Changes 文件打开 Working Tree / Index 对比，展开 GRAPH 的提交节点后可查看历史 Commit 对比。</p>
    </section>;
  }
  if (!diff) {
    return <section className="git-diff-empty" aria-label="Git 对比">
      <p className="eyebrow">DIFF EDITOR</p>
      <h2>{loading ? "正在加载对比…" : "尚未加载对比"}</h2>
      <p>{tab.path}</p>
    </section>;
  }
  return <GitDiffViewer diff={diff} />;
}

function GitDiffViewer({ diff }: { diff: GitFileDiff }): React.JSX.Element {
  const rows = React.useMemo(() => buildLineDiff(diff.oldContent, diff.newContent), [diff.oldContent, diff.newContent]);
  const diffLabel = diff.side === "index" ? "INDEX DIFF" : diff.side === "commit" ? "COMMIT DIFF" : "WORKING TREE DIFF";
  return <section className="git-diff-view" aria-label="Git 文件对比">
    <header>
      <div>
        <p className="eyebrow">{diffLabel}</p>
        <h2>{diff.path}</h2>
      </div>
      <span className="git-diff-status">{gitStatusBadgeLabel(gitStatusBadge(diff.status, diff.side === "working-tree" ? "unstaged" : "staged"))}</span>
    </header>
    <div className="git-diff-columns" role="table" aria-label={`对比 ${diff.path}`}>
      <div className="git-diff-column-title">{diff.oldLabel}</div>
      <div className="git-diff-column-title">{diff.newLabel}</div>
      {rows.map((row, index) => <React.Fragment key={`${row.kind}:${index}:${row.oldLine ?? ""}:${row.newLine ?? ""}`}>
        <div className={`git-diff-line old ${row.kind}`}>
          <span className="line-number">{row.oldLine ?? ""}</span>
          <code>{row.oldText || " "}</code>
        </div>
        <div className={`git-diff-line new ${row.kind}`}>
          <span className="line-number">{row.newLine ?? ""}</span>
          <code>{row.newText || " "}</code>
        </div>
      </React.Fragment>)}
    </div>
  </section>;
}

function formatBandwidth(value: number): string {
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB/s`;
  if (value >= 1024) return `${(value / 1024).toFixed(2)} KB/s`;
  return `${Math.round(value)} B/s`;
}

function ProtocolGraphView({ workspace, selectedTypeId, selectedFilePath, appThemeId, onSelectNode, onOpenNode, onGraphContextChange, onClose }: {
  workspace: WorkspaceView;
  selectedTypeId: string | null;
  selectedFilePath: string | null;
  appThemeId: AppThemeId;
  onSelectNode(node: ProtocolGraphNode): void;
  onOpenNode(node: ProtocolGraphNode): void;
  onGraphContextChange(graph: { nodes: ProtocolGraphNode[]; edges: ProtocolGraphEdge[] }, selectedNodeId: string | null): void;
  onClose(): void;
}): React.JSX.Element {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const renderOptionsRef = React.useRef({
    selectedTypeId: null as string | null,
    selectedFilePath: null as string | null,
    focusNodeId: null as string | null,
    relationDepth: new Map<string, number>(),
    searchQuery: "",
    searchMatches: new Set<string>(),
    theme: graphThemeForAppTheme("obsidian")
  });
  const simulationRef = React.useRef<{
    nodes: GraphSimNode[];
    edges: GraphSimEdge[];
    hovered: GraphSimNode | null;
    draggingNode: GraphSimNode | null;
    panning: boolean;
    lastX: number;
    lastY: number;
    moved: boolean;
    panX: number;
    panY: number;
    zoom: number;
    targetPanX: number;
    targetPanY: number;
    targetZoom: number;
    settled: boolean;
    needsRender: boolean;
    simulationFrames: number;
    stableFrames: number;
  } | null>(null);
  const graphFrameRequestRef = React.useRef<() => void>(() => undefined);
  const [hoveredLabel, setHoveredLabel] = React.useState<string | null>(null);
  const [graphSearchQuery, setGraphSearchQuery] = React.useState("");
  const [selectedGraphNodeId, setSelectedGraphNodeId] = React.useState<string | null>(null);
  const graphTheme = graphThemeForAppTheme(appThemeId);
  const graph = React.useMemo(() => buildProtocolGraph(workspace), [workspace]);
  const motionPolicy = React.useMemo(() => protocolGraphMotionPolicy(graph.nodes.length), [graph.nodes.length]);
  const focusedNodeId = selectedGraphNodeId ?? (selectedTypeId ? `type:${selectedTypeId}` : selectedFilePath ? `file:${selectedFilePath}` : null);
  const relationDepth = React.useMemo(() => buildGraphRelationDepth(graph.edges, focusedNodeId), [graph.edges, focusedNodeId]);
  const normalizedGraphSearch = graphSearchQuery.trim().toLowerCase();
  const graphSearchMatches = React.useMemo(() => normalizedGraphSearch
    ? new Set(graph.nodes.filter((node) => graphNodeSearchText(node).includes(normalizedGraphSearch)).map((node) => node.id))
    : new Set<string>(), [graph.nodes, normalizedGraphSearch]);
  React.useEffect(() => {
    if (selectedGraphNodeId && !graph.nodes.some((node) => node.id === selectedGraphNodeId)) {
      setSelectedGraphNodeId(null);
      return;
    }
    onGraphContextChange(graph, selectedGraphNodeId);
  }, [graph, onGraphContextChange, selectedGraphNodeId]);
  React.useEffect(() => {
    renderOptionsRef.current = {
      selectedTypeId,
      selectedFilePath,
      focusNodeId: focusedNodeId,
      relationDepth,
      searchQuery: normalizedGraphSearch,
      searchMatches: graphSearchMatches,
      theme: graphTheme
    };
    const sim = simulationRef.current;
    if (sim) sim.needsRender = true;
    graphFrameRequestRef.current();
  }, [focusedNodeId, graphSearchMatches, graphTheme, normalizedGraphSearch, relationDepth, selectedFilePath, selectedTypeId]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const nodes: GraphSimNode[] = graph.nodes.map((node) => ({
      ...node,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: graphNodeRadius(node),
      screenX: 0,
      screenY: 0,
      screenRadius: 0
    }));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const edges: GraphSimEdge[] = graph.edges.flatMap((edge) => {
      const source = byId.get(edge.from);
      const target = byId.get(edge.to);
      return source && target ? [{ ...edge, source, target }] : [];
    });
    simulationRef.current = {
      nodes,
      edges,
      hovered: null,
      draggingNode: null,
      panning: false,
      lastX: 0,
      lastY: 0,
      moved: false,
      panX: 0,
      panY: 0,
      zoom: 1,
      targetPanX: 0,
      targetPanY: 0,
      targetZoom: 1,
      settled: false,
      needsRender: true,
      simulationFrames: 0,
      stableFrames: 0
    };
    let animationId = 0;
    let lastTime = performance.now();
    let disposed = false;

    function requestFrame(): void {
      if (disposed || animationId !== 0) return;
      animationId = requestAnimationFrame(frame);
    }

    function frame(now: number): void {
      animationId = 0;
      const sim = simulationRef.current;
      if (!sim || !canvas) return;
      const delta = Math.min(32, now - lastTime);
      lastTime = now;
      const resized = resizeCanvas(canvas);
      if (resized) sim.needsRender = true;
      const smoothing = 1 - Math.pow(0.001, delta / 180);
      sim.zoom += (sim.targetZoom - sim.zoom) * smoothing;
      sim.panX += (sim.targetPanX - sim.panX) * smoothing;
      sim.panY += (sim.targetPanY - sim.panY) * smoothing;
      const cameraMoving = Math.abs(sim.targetZoom - sim.zoom) > 0.0005
        || Math.abs(sim.targetPanX - sim.panX) > 0.05
        || Math.abs(sim.targetPanY - sim.panY) > 0.05;
      if (!sim.settled) {
        const velocity = tickGraph(sim.nodes, sim.edges, delta / 16.67);
        sim.simulationFrames += 1;
        sim.stableFrames = velocity <= motionPolicy.settleVelocity ? sim.stableFrames + 1 : 0;
        if (shouldSettleProtocolGraph(motionPolicy, sim.simulationFrames, sim.stableFrames)) {
          sim.settled = true;
          for (const node of sim.nodes) node.vx = node.vy = node.vz = 0;
        }
      }
      const renderOptions = renderOptionsRef.current;
      if (sim.needsRender || !sim.settled || motionPolicy.continuousProjection || cameraMoving || sim.draggingNode || sim.panning) {
        drawGraph(canvas, sim.nodes, sim.edges, {
          panX: sim.panX,
          panY: sim.panY,
          zoom: sim.zoom,
          selectedTypeId: renderOptions.selectedTypeId,
          selectedFilePath: renderOptions.selectedFilePath,
          focusNodeId: renderOptions.focusNodeId,
          relationDepth: renderOptions.relationDepth,
          searchQuery: renderOptions.searchQuery,
          searchMatches: renderOptions.searchMatches,
          theme: renderOptions.theme,
          hoveredId: sim.hovered?.id ?? null,
          time: motionPolicy.continuousProjection ? now : 0,
          motionEnabled: motionPolicy.continuousProjection
        });
        sim.needsRender = false;
      }
      if (motionPolicy.continuousProjection || !sim.settled || cameraMoving || sim.draggingNode || sim.panning) requestFrame();
    }

    graphFrameRequestRef.current = requestFrame;
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      const sim = simulationRef.current;
      if (sim) sim.needsRender = true;
      requestFrame();
    });
    resizeObserver?.observe(canvas);
    requestFrame();
    return () => {
      disposed = true;
      graphFrameRequestRef.current = () => undefined;
      resizeObserver?.disconnect();
      if (animationId !== 0) cancelAnimationFrame(animationId);
    };
  }, [graph, motionPolicy]);

  function hitTest(clientX: number, clientY: number): GraphSimNode | null {
    const canvas = canvasRef.current;
    const sim = simulationRef.current;
    if (!canvas || !sim) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    return [...sim.nodes]
      .sort((a, b) => b.z - a.z)
      .find((node) => {
        const radius = Math.max(12, node.screenRadius + 7);
        return distance(x, y, node.screenX, node.screenY) <= radius;
      }) ?? null;
  }

  function setHover(node: GraphSimNode | null): void {
    const sim = simulationRef.current;
    if (sim) {
      sim.hovered = node;
      sim.needsRender = true;
      graphFrameRequestRef.current();
    }
    const next = node ? `${graphNodeKindLabel(node)} · ${node.label}` : null;
    setHoveredLabel((current) => current === next ? current : next);
  }

  function inverseProject(clientX: number, clientY: number, node: GraphSimNode): { x: number; y: number } {
    const canvas = canvasRef.current;
    const sim = simulationRef.current;
    if (!canvas || !sim) return { x: node.x, y: node.y };
    const rect = canvas.getBoundingClientRect();
    const scale = perspectiveScale(node.z);
    return {
      x: (clientX - rect.left - rect.width / 2 - sim.panX) / (sim.zoom * scale),
      y: (clientY - rect.top - rect.height / 2 - sim.panY) / (sim.zoom * scale)
    };
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    const sim = simulationRef.current;
    if (!canvas || !sim) return;
    const node = hitTest(event.clientX, event.clientY);
    sim.draggingNode = node;
    sim.panning = !node;
    sim.lastX = event.clientX;
    sim.lastY = event.clientY;
    sim.moved = false;
    if (node) setHover(node);
    canvas.setPointerCapture(event.pointerId);
    sim.needsRender = true;
    graphFrameRequestRef.current();
  }

  function selectNode(node: ProtocolGraphNode): void {
    setSelectedGraphNodeId(node.id);
    onSelectNode(node);
  }

  function openNode(node: ProtocolGraphNode): void {
    setSelectedGraphNodeId(node.id);
    onOpenNode(node);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>): void {
    const sim = simulationRef.current;
    if (!sim) return;
    const dx = event.clientX - sim.lastX;
    const dy = event.clientY - sim.lastY;
    if (Math.abs(dx) + Math.abs(dy) > 2) sim.moved = true;
    if (sim.draggingNode) {
      const next = inverseProject(event.clientX, event.clientY, sim.draggingNode);
      sim.draggingNode.x = next.x;
      sim.draggingNode.y = next.y;
      sim.draggingNode.vx = 0;
      sim.draggingNode.vy = 0;
    } else if (sim.panning) {
      sim.targetPanX += dx;
      sim.targetPanY += dy;
      sim.panX = sim.targetPanX;
      sim.panY = sim.targetPanY;
    } else {
      setHover(hitTest(event.clientX, event.clientY));
    }
    sim.lastX = event.clientX;
    sim.lastY = event.clientY;
    sim.needsRender = true;
    graphFrameRequestRef.current();
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    const sim = simulationRef.current;
    if (!canvas || !sim) return;
    const draggedNode = sim.draggingNode;
    const node = draggedNode ?? (!sim.moved ? hitTest(event.clientX, event.clientY) : null);
    sim.draggingNode = null;
    sim.panning = false;
    canvas.releasePointerCapture(event.pointerId);
    if (node && !sim.moved) selectNode(node);
    if (draggedNode && sim.moved) {
      sim.settled = false;
      sim.simulationFrames = 0;
      sim.stableFrames = 0;
    }
    sim.needsRender = true;
    graphFrameRequestRef.current();
  }

  function handleDoubleClick(event: React.MouseEvent<HTMLCanvasElement>): void {
    const node = hitTest(event.clientX, event.clientY);
    if (node) openNode(node);
  }

  function handleWheel(event: React.WheelEvent<HTMLCanvasElement>): void {
    event.preventDefault();
    const sim = simulationRef.current;
    const canvas = canvasRef.current;
    if (!sim || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pointerX = event.clientX - rect.left - rect.width / 2;
    const pointerY = event.clientY - rect.top - rect.height / 2;
    const beforeX = (pointerX - sim.targetPanX) / sim.targetZoom;
    const beforeY = (pointerY - sim.targetPanY) / sim.targetZoom;
    const factor = Math.exp(-event.deltaY * 0.0014);
    const nextZoom = clamp(sim.targetZoom * factor, 0.38, 3.2);
    sim.targetZoom = nextZoom;
    sim.targetPanX = pointerX - beforeX * nextZoom;
    sim.targetPanY = pointerY - beforeY * nextZoom;
    sim.needsRender = true;
    graphFrameRequestRef.current();
  }

  return <section className={`graph-view graph-theme-${appThemeId}`} aria-label="协议关系图谱">
    <div className="graph-title">
      <div>
        <p className="eyebrow">GRAPH VIEW</p>
        <h2>协议关系图谱</h2>
        <p>专注展示 Header、Struct、Enum 的包含与字段引用关系；{motionPolicy.continuousProjection ? "当前启用轻量 3D 动效。" : `当前 ${graph.nodes.length} 个节点，布局稳定后自动进入静态模式。`}</p>
      </div>
      <div className="graph-title-actions">
        <input
          aria-label="图谱搜索"
          value={graphSearchQuery}
          placeholder="搜索类型 / Header / 字段引用…"
          onChange={(event) => setGraphSearchQuery(event.target.value)}
        />
        <button className="inline-action" onClick={onClose}>返回工作台</button>
      </div>
    </div>
    <div className="graph-canvas">
      <canvas
        ref={canvasRef}
        aria-label="协议关系图谱画布"
        onDoubleClick={handleDoubleClick}
        onPointerDown={handlePointerDown}
        onPointerLeave={() => setHover(null)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      />
      <div className="graph-floating-tools" aria-hidden="true">
        <span>滚轮缩放</span>
        <span>拖拽节点</span>
        <span>双击打开</span>
      </div>
      {hoveredLabel && <div className="graph-hover-card" role="status">{hoveredLabel}</div>}
    </div>
    <div className="graph-legend">
      <span><i className="file-dot" /> Header</span>
      <span><i className="struct-dot" /> Struct</span>
      <span><i className="enum-dot" /> Enum</span>
      <span><i className="risk-dot warning" /> 布局/质量关注</span>
      <span><i className="risk-dot critical" /> 高风险</span>
      <span><i className="edge-dot outgoing" /> 选中节点向外引用/包含</span>
      <span><i className="edge-dot incoming" /> 其他节点指向当前节点</span>
    </div>
    <div className="graph-node-shortcuts" aria-label="图谱节点索引">
      {graph.nodes
        .filter((node) => !normalizedGraphSearch || graphSearchMatches.has(node.id))
        .sort((a, b) => b.metrics.impactScore - a.metrics.impactScore)
        .map((node) => <button
        key={node.id}
        aria-label={`图谱节点 ${node.kind} ${node.label}`}
        onClick={() => selectNode(node)}
        onDoubleClick={() => openNode(node)}
      >{graphNodeShortKind(node)} · {node.label} · {node.metrics.impactScore}</button>)}
    </div>
  </section>;
}

function graphNodeShortKind(node: ProtocolGraphNode): string {
  if (node.kind === "file") return "H";
  if (node.kind === "struct") return "S";
  if (node.kind === "enum") return "E";
  if (node.kind === "network-node") return "N";
  if (node.kind === "protocol-binding") return "B";
  return node.kind === "producer" ? "P" : "C";
}

function graphNodeKindLabel(node: ProtocolGraphNode): string {
  if (node.kind === "file") return "Header";
  if (node.kind === "struct") return "Struct";
  if (node.kind === "enum") return "Enum";
  if (node.kind === "network-node") return "网络节点";
  if (node.kind === "protocol-binding") return "协议载荷";
  return node.kind === "producer" ? "生产节点" : "消费节点";
}

function buildProtocolGraph(workspace: WorkspaceView): { nodes: ProtocolGraphNode[]; edges: ProtocolGraphEdge[] } {
  const files = workspace.files;
  const types = workspace.types;
  const fileRadius = 330;
  const typeRadius = Math.max(115, Math.min(240, 105 + types.length * 4));
  const emptyMetrics: GraphNodeMetrics = {
    inboundReferences: 0,
    outboundReferences: 0,
    impactScore: 1,
    diagnosticCount: 0,
    metadataMissingCount: 0,
    layoutRisk: "normal",
    layoutRiskLabel: "无明显风险",
    paddingRatio: 0
  };
  const nodes: ProtocolGraphNode[] = [
    ...files.map((file, index) => {
      const point = radialPoint(index, Math.max(files.length, 1), fileRadius, 0, 0, -Math.PI / 2);
      return { id: `file:${file.path}`, kind: "file" as const, label: file.relativePath.split("/").at(-1) ?? file.relativePath, file, ...point, z: Math.sin(index * 1.9) * 90, metrics: { ...emptyMetrics } };
    }),
    ...types.map((type, index) => {
      const point = radialPoint(index, Math.max(types.length, 1), typeRadius, 0, 0, -Math.PI / 2 + Math.PI / Math.max(types.length, 2));
      return { id: `type:${type.id}`, kind: type.kind, label: type.name, type, ...point, z: Math.cos(index * 1.35) * 70, metrics: { ...emptyMetrics } };
    })
  ];
  const edges: ProtocolGraphEdge[] = [];
  for (const type of types) {
    const sourceTypeId = `type:${type.id}`;
    const ownerFile = files.find((file) => file.path === type.file);
    if (ownerFile) {
      edges.push({ id: `contains:${ownerFile.path}:${type.id}`, from: `file:${ownerFile.path}`, to: sourceTypeId, label: "contains", kind: "contains" });
    }
    if (type.kind !== "struct") continue;
    for (const field of type.fields) {
      const normalized = normalizeFieldTypeValue(field.type);
      const target = normalized ? resolveWorkspaceTypeReference(types, normalized.coreType, type.id) : null;
      if (!target) continue;
      edges.push({ id: `ref:${field.id}:${target.id}`, from: sourceTypeId, to: `type:${target.id}`, label: field.name, kind: "references" });
    }
  }
  const inbound = new Map<string, number>();
  const outbound = new Map<string, number>();
  for (const edge of edges) {
    if (edge.kind === "contains") continue;
    inbound.set(edge.to, (inbound.get(edge.to) ?? 0) + 1);
    outbound.set(edge.from, (outbound.get(edge.from) ?? 0) + 1);
  }
  for (const node of nodes) {
    if (node.kind === "file") {
      const containedTypes = types.filter((type) => type.file === node.file.path);
      const diagnosticCount = diagnosticsForFile(workspace, node.file.path).length;
      const childImpact = containedTypes.reduce((sum, type) => sum + (inbound.get(`type:${type.id}`) ?? 0) * 3 + (outbound.get(`type:${type.id}`) ?? 0), 0);
      node.metrics = {
        inboundReferences: 0,
        outboundReferences: containedTypes.length,
        impactScore: Math.max(1, childImpact + containedTypes.length + diagnosticCount * 2),
        diagnosticCount,
        metadataMissingCount: containedTypes.reduce((sum, type) => sum + countMissingMetadata(type), 0),
        layoutRisk: diagnosticCount > 0 ? "warning" : "normal",
        layoutRiskLabel: diagnosticCount > 0 ? `${diagnosticCount} 个扫描诊断` : "Header 分组",
        paddingRatio: 0
      };
      continue;
    }
    if (node.kind === "producer" || node.kind === "consumer") {
      const inboundReferences = inbound.get(node.id) ?? 0;
      const outboundReferences = outbound.get(node.id) ?? 0;
      node.metrics = {
        inboundReferences,
        outboundReferences,
        impactScore: Math.max(2, inboundReferences * 2 + outboundReferences * 2),
        diagnosticCount: 0,
        metadataMissingCount: 0,
        layoutRisk: "normal",
        layoutRiskLabel: node.kind === "producer" ? "生产节点" : "消费节点",
        paddingRatio: 0
      };
      continue;
    }
    if (node.kind === "network-node" || node.kind === "protocol-binding") {
      node.metrics = {
        ...node.metrics,
        inboundReferences: inbound.get(node.id) ?? node.metrics.inboundReferences,
        outboundReferences: outbound.get(node.id) ?? node.metrics.outboundReferences
      };
      continue;
    }
    if (!isProtocolTypeNode(node)) continue;
    const diagnosticCount = diagnosticsForFile(workspace, node.type.file).length;
    const layoutRisk = riskForType(node.type, diagnosticCount);
    const inboundReferences = inbound.get(node.id) ?? 0;
    const outboundReferences = outbound.get(node.id) ?? 0;
    const riskWeight = layoutRisk.level === "critical" ? 5 : layoutRisk.level === "warning" ? 2 : 0;
    const metadataMissingCount = countMissingMetadata(node.type);
    node.metrics = {
      inboundReferences,
      outboundReferences,
      impactScore: Math.max(1, inboundReferences * 3 + outboundReferences + diagnosticCount * 2 + riskWeight + Math.min(metadataMissingCount, 4)),
      diagnosticCount,
      metadataMissingCount,
      layoutRisk: layoutRisk.level,
      layoutRiskLabel: layoutRisk.label,
      paddingRatio: layoutRisk.paddingRatio
    };
  }
  return { nodes, edges };
}

function diagnosticsForFile(workspace: WorkspaceView, filePath: string): WorkspaceView["diagnostics"] {
  const normalized = filePath.replaceAll("\\", "/");
  return workspace.diagnostics.filter((diagnostic) => diagnostic.file?.replaceAll("\\", "/") === normalized);
}

function countMissingMetadata(type: WorkspaceTypeView): number {
  const own = type.note?.trim() ? 0 : 1;
  if (type.kind === "struct") return own + type.fields.filter((field) => !field.note?.trim()).length;
  return own + type.values.filter((value) => !value.note?.trim()).length;
}

function riskForType(type: WorkspaceTypeView, diagnosticCount: number): { level: GraphRiskLevel; label: string; paddingRatio: number } {
  if (diagnosticCount > 0) return { level: "critical", label: `${diagnosticCount} 个扫描诊断`, paddingRatio: 0 };
  const layout = type.layout;
  if (!layout) return { level: "normal", label: "无布局数据", paddingRatio: 0 };
  if (layout.partial) return { level: "warning", label: "布局部分解析", paddingRatio: layout.size ? layout.paddingBytes / layout.size : 0 };
  const paddingRatio = layout.size ? layout.paddingBytes / layout.size : 0;
  if (paddingRatio >= 0.35) return { level: "critical", label: `Padding ${Math.round(paddingRatio * 100)}%`, paddingRatio };
  if (paddingRatio >= 0.2 || layout.paddingBytes >= 16) return { level: "warning", label: `Padding ${formatBytes(layout.paddingBytes)}`, paddingRatio };
  return { level: "normal", label: "布局稳定", paddingRatio };
}

function graphNodeRadius(node: ProtocolGraphNode): number {
  const base = node.kind === "file" ? 4.8 : node.kind === "struct" ? 6.8 : node.kind === "enum" ? 6 : node.kind === "network-node" ? 7.2 : node.kind === "protocol-binding" ? 5.8 : 6.4;
  return clamp(base + Math.sqrt(node.metrics.impactScore) * 1.7, base, node.kind === "file" ? 13 : 19);
}

function graphNodeSearchText(node: ProtocolGraphNode): string {
  if (node.kind === "file") return `${node.label} ${node.file.relativePath}`.toLowerCase();
  if (node.kind === "network-node") return `${node.label} ${node.networkNode.kind} ${node.networkNode.role ?? ""} ${node.networkNode.subsystem ?? ""} ${node.networkNode.host ?? ""} ${node.networkNode.process ?? ""} 网络节点 entity node`.toLowerCase();
  if (node.kind === "protocol-binding") return `${node.label} ${node.binding.protocolName ?? ""} ${node.binding.dataName ?? ""} ${node.binding.linkName ?? ""} ${node.binding.criticality} 协议载荷 binding payload`.toLowerCase();
  if (node.kind === "producer" || node.kind === "consumer") return `${node.label} ${node.kind === "producer" ? "生产节点 producer" : "消费节点 consumer"}`.toLowerCase();
  if (!isProtocolTypeNode(node)) return node.label.toLowerCase();
  const memberText = node.type.kind === "struct"
    ? node.type.fields.map((field) => `${field.name} ${field.type}`).join(" ")
    : node.type.values.map((value) => value.name).join(" ");
  return `${node.label} ${node.type.name} ${node.type.qualifiedName} ${node.type.file} ${memberText}`.toLowerCase();
}

function isProtocolTypeNode(node: ProtocolGraphNode): node is Extract<ProtocolGraphNode, { kind: "struct" | "enum" }> {
  return node.kind === "struct" || node.kind === "enum";
}

function buildGraphRelationDepth(edges: ProtocolGraphEdge[], focusNodeId: string | null): Map<string, number> {
  const depth = new Map<string, number>();
  if (!focusNodeId) return depth;
  const neighbors = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.kind === "contains") continue;
    if (!neighbors.has(edge.from)) neighbors.set(edge.from, new Set());
    if (!neighbors.has(edge.to)) neighbors.set(edge.to, new Set());
    neighbors.get(edge.from)?.add(edge.to);
    neighbors.get(edge.to)?.add(edge.from);
  }
  depth.set(focusNodeId, 0);
  const queue = [focusNodeId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    const currentDepth = depth.get(current) ?? 0;
    if (currentDepth >= 2) continue;
    for (const neighbor of neighbors.get(current) ?? []) {
      if (depth.has(neighbor)) continue;
      depth.set(neighbor, currentDepth + 1);
      queue.push(neighbor);
    }
  }
  return depth;
}

function radialPoint(index: number, total: number, radius: number, centerX: number, centerY: number, offset = 0): { x: number; y: number } {
  const angle = offset + (Math.PI * 2 * index) / total;
  return {
    x: Math.round(centerX + Math.cos(angle) * radius),
    y: Math.round(centerY + Math.sin(angle) * radius)
  };
}

function resizeCanvas(canvas: HTMLCanvasElement): boolean {
  const rect = canvas.getBoundingClientRect();
  const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
  const width = Math.max(1, Math.floor(rect.width * ratio));
  const height = Math.max(1, Math.floor(rect.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    return true;
  }
  return false;
}

function tickGraph(nodes: GraphSimNode[], edges: GraphSimEdge[], intensity: number): number {
  const repulsion = 4200;
  for (const node of nodes) {
    node.vx += -node.x * 0.0012 * intensity;
    node.vy += -node.y * 0.0012 * intensity;
    node.vz += -node.z * 0.0008 * intensity;
  }
  for (let index = 0; index < nodes.length; index += 1) {
    for (let otherIndex = index + 1; otherIndex < nodes.length; otherIndex += 1) {
      const a = nodes[index];
      const b = nodes[otherIndex];
      const dx = a.x - b.x || 0.01;
      const dy = a.y - b.y || 0.01;
      const dz = (a.z - b.z) * 0.35;
      const squared = Math.max(70, dx * dx + dy * dy + dz * dz);
      const force = (repulsion / squared) * intensity;
      const distanceValue = Math.sqrt(squared);
      const fx = (dx / distanceValue) * force;
      const fy = (dy / distanceValue) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }
  }
  for (const edge of edges) {
    const source = edge.source;
    const target = edge.target;
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const dz = target.z - source.z;
    const distanceValue = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz * 0.25));
    const desired = edge.kind === "contains" ? 145 : 118;
    const strength = edge.kind === "contains" ? 0.004 : 0.012;
    const force = (distanceValue - desired) * strength * intensity;
    const fx = (dx / distanceValue) * force;
    const fy = (dy / distanceValue) * force;
    const fz = (dz / distanceValue) * force * 0.5;
    source.vx += fx;
    source.vy += fy;
    source.vz += fz;
    target.vx -= fx;
    target.vy -= fy;
    target.vz -= fz;
  }
  let velocityTotal = 0;
  for (const node of nodes) {
    node.vx *= 0.88;
    node.vy *= 0.88;
    node.vz *= 0.9;
    const velocity = Math.hypot(node.vx, node.vy, node.vz);
    if (velocity > 18) {
      const scale = 18 / velocity;
      node.vx *= scale;
      node.vy *= scale;
      node.vz *= scale;
    }
    node.x += node.vx * intensity;
    node.y += node.vy * intensity;
    node.z = clamp(node.z + node.vz * intensity, -240, 240);
    velocityTotal += Math.hypot(node.vx, node.vy, node.vz);
  }
  return nodes.length > 0 ? velocityTotal / nodes.length : 0;
}

function drawGraph(canvas: HTMLCanvasElement, nodes: GraphSimNode[], edges: GraphSimEdge[], options: {
  panX: number;
  panY: number;
  zoom: number;
  selectedTypeId: string | null;
  selectedFilePath: string | null;
  focusNodeId: string | null;
  relationDepth: Map<string, number>;
  searchQuery: string;
  searchMatches: Set<string>;
  theme: GraphThemePreset;
  hoveredId: string | null;
  time: number;
  motionEnabled: boolean;
}): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
  const width = canvas.width / ratio;
  const height = canvas.height / ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  const gradient = context.createRadialGradient(width * 0.5, height * 0.38, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.7);
  gradient.addColorStop(0, options.theme.background[0]);
  gradient.addColorStop(0.55, options.theme.background[1]);
  gradient.addColorStop(1, options.theme.background[2]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  drawGraphBackdrop(context, width, height, options.time, options.theme);
  context.lineCap = "round";
  context.lineJoin = "round";

  const projected = nodes
    .map((node) => ({ node, ...projectNode(node, width, height, options.panX, options.panY, options.zoom, options.time, options.motionEnabled) }))
    .sort((a, b) => a.depth - b.depth);
  for (const item of projected) {
    item.node.screenX = item.x;
    item.node.screenY = item.y;
    item.node.screenRadius = item.radius;
  }

  for (const edge of edges) {
    const source = edge.source;
    const target = edge.target;
    const sourceRelevance = graphNodeRelevance(source, options);
    const targetRelevance = graphNodeRelevance(target, options);
    const edgeRelevance = Math.min(sourceRelevance, targetRelevance);
    const edgeFocus = graphEdgeFocus(edge, options.focusNodeId);
    const alpha = edgeFocus === "none"
      ? edge.kind === "flow" ? 0.66 : edge.kind === "references" ? 0.5 : 0.18
      : 0.96;
    const stroke = graphEdgeStroke(edge, edgeFocus, alpha * edgeRelevance, options.theme);
    const widthScale = edgeFocus === "none" ? 1 : 1.85;
    context.beginPath();
    context.moveTo(source.screenX, source.screenY);
    context.lineTo(target.screenX, target.screenY);
    context.strokeStyle = stroke;
    context.lineWidth = (edge.kind === "flow" ? 1.55 : edge.kind === "references" ? 1.1 : 0.7) * (edgeRelevance > 0.9 ? 1.25 : 1) * widthScale;
    context.stroke();
    if (edge.kind !== "contains" || edgeFocus !== "none") {
      drawGraphArrow(context, source.screenX, source.screenY, target.screenX, target.screenY, target.screenRadius + 3, stroke, 7 + context.lineWidth);
    }
  }

  for (const item of projected) {
    const node = item.node;
    const selected = node.kind === "file"
      ? node.file.path === options.selectedFilePath
      : isProtocolTypeNode(node) && node.type.id === options.selectedTypeId;
    const hovered = node.id === options.hoveredId;
    const relevance = graphNodeRelevance(node, options);
    context.globalAlpha = relevance;
    const focused = options.focusNodeId === node.id || selected || hovered;
    context.beginPath();
    context.arc(item.x, item.y, item.radius + (selected ? 4 : hovered ? 2 : 0), 0, Math.PI * 2);
    context.fillStyle = selected ? options.theme.selected.replace(/,\s*0\.\d+\)$/, ", 0.16)") : hovered ? options.theme.hovered.replace(/,\s*0\.\d+\)$/, ", 0.12)") : "rgba(0, 0, 0, 0.22)";
    context.fill();
    if (node.metrics.layoutRisk !== "normal") {
      context.beginPath();
      context.arc(item.x, item.y, item.radius + 5, 0, Math.PI * 2);
      context.strokeStyle = node.metrics.layoutRisk === "critical" ? "rgba(230, 82, 75, 0.92)" : "rgba(229, 173, 85, 0.86)";
      context.lineWidth = selected ? 2.4 : 1.6;
      context.stroke();
    }
    context.beginPath();
    context.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
    context.fillStyle = graphNodeFill(node, options.theme);
    context.shadowColor = selected ? options.theme.selected : "transparent";
    context.shadowBlur = selected ? 10 : 0;
    context.fill();
    context.shadowBlur = 0;
    context.lineWidth = selected ? 2.1 : hovered ? 1.5 : 1;
    context.strokeStyle = selected ? options.theme.selected : hovered ? options.theme.hovered : "rgba(7, 10, 15, 0.92)";
    context.stroke();
    if (focused) {
      context.beginPath();
      context.arc(item.x, item.y, item.radius + 4.5, 0, Math.PI * 2);
      context.strokeStyle = selected ? options.theme.selected : options.theme.hovered;
      context.lineWidth = 1.2;
      context.stroke();
    }
    if (node.metrics.diagnosticCount > 0 || node.metrics.layoutRisk === "critical") {
      const badgeText = node.metrics.diagnosticCount > 0 ? String(node.metrics.diagnosticCount) : "!";
      context.beginPath();
      context.arc(item.x + item.radius * 0.72, item.y - item.radius * 0.72, Math.max(4, item.radius * 0.42), 0, Math.PI * 2);
      context.fillStyle = node.metrics.diagnosticCount > 0 ? "#e6524b" : "#d46a58";
      context.fill();
      context.fillStyle = "#071016";
      context.font = `${Math.max(7, item.radius * 0.55)}px Segoe UI, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(badgeText, item.x + item.radius * 0.72, item.y - item.radius * 0.72);
    }
    const labelVisible = hovered || selected || item.scale > 0.94 || (node.kind !== "file" && relevance > 0.85);
    if (labelVisible) {
      context.font = `${Math.max(10, Math.min(13, 10.5 * item.scale))}px Segoe UI, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "top";
      const lightGraph = options.theme.id === "ink" || options.theme.id === "obsidian-light";
      context.lineWidth = lightGraph ? 1.1 : 2.25;
      context.strokeStyle = lightGraph ? "rgba(255, 255, 255, 0.82)" : "rgba(5, 8, 12, 0.96)";
      context.fillStyle = hovered || selected ? options.theme.labelActive : options.theme.labelText;
      const label = node.label.length > 24 ? `${node.label.slice(0, 23)}…` : node.label;
      context.strokeText(label, item.x, item.y + item.radius + 6);
      context.fillText(label, item.x, item.y + item.radius + 6);
    }
    context.globalAlpha = 1;
  }
}

function graphNodeRelevance(node: GraphSimNode, options: {
  focusNodeId: string | null;
  relationDepth: Map<string, number>;
  searchQuery: string;
  searchMatches: Set<string>;
}): number {
  if (options.searchQuery && !options.searchMatches.has(node.id)) return 0.16;
  if (!options.focusNodeId) return 1;
  const depth = options.relationDepth.get(node.id);
  if (node.id === options.focusNodeId) return 1;
  if (depth === 1) return 0.95;
  if (depth === 2) return 0.45;
  return 0.12;
}

function graphEdgeFocus(edge: GraphSimEdge, focusNodeId: string | null): "outgoing" | "incoming" | "none" {
  if (!focusNodeId) return "none";
  if (edge.from === focusNodeId) return "outgoing";
  if (edge.to === focusNodeId) return "incoming";
  return "none";
}

function graphEdgeStroke(edge: GraphSimEdge, focus: "outgoing" | "incoming" | "none", alpha: number, theme: GraphThemePreset): string {
  if (focus === "outgoing") return `rgba(${theme.outgoing}, ${alpha})`;
  if (focus === "incoming") return `rgba(${theme.incoming}, ${alpha})`;
  if (edge.kind === "flow") return `rgba(${theme.flow}, ${alpha})`;
  if (edge.kind === "references") return `rgba(${theme.reference}, ${alpha})`;
  return `rgba(${theme.contains}, ${alpha})`;
}

function graphNodeFill(node: GraphSimNode, theme: GraphThemePreset): string {
  if (node.kind === "file") return theme.file;
  if (node.kind === "struct") return theme.struct;
  if (node.kind === "enum") return theme.enum;
  if (node.kind === "network-node") return theme.producer;
  if (node.kind === "protocol-binding") return theme.consumer;
  if (node.kind === "producer") return theme.producer;
  return theme.consumer;
}

function drawGraphArrow(
  context: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  targetInset: number,
  color: string,
  size: number
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const tipX = toX - Math.cos(angle) * targetInset;
  const tipY = toY - Math.sin(angle) * targetInset;
  context.save();
  context.beginPath();
  context.moveTo(tipX, tipY);
  context.lineTo(tipX - Math.cos(angle - Math.PI / 6) * size, tipY - Math.sin(angle - Math.PI / 6) * size);
  context.lineTo(tipX - Math.cos(angle + Math.PI / 6) * size, tipY - Math.sin(angle + Math.PI / 6) * size);
  context.closePath();
  context.fillStyle = color;
  context.fill();
  context.restore();
}

function drawGraphBackdrop(context: CanvasRenderingContext2D, width: number, height: number, time: number, theme: GraphThemePreset): void {
  context.save();
  for (let index = 0; index < 48; index += 1) {
    const x = ((index * 97) % Math.max(1, width)) + Math.sin(time / 1800 + index) * 1.5;
    const y = ((index * 53) % Math.max(1, height)) + Math.cos(time / 2200 + index * 0.7) * 1.5;
    context.beginPath();
    context.arc(x, y, index % 9 === 0 ? 1 : 0.5, 0, Math.PI * 2);
    context.fillStyle = index % 9 === 0 ? theme.starBright : theme.star;
    context.fill();
  }
  context.restore();
}

function projectNode(node: GraphSimNode, width: number, height: number, panX: number, panY: number, zoom: number, time: number, motionEnabled: boolean): {
  x: number;
  y: number;
  radius: number;
  scale: number;
  depth: number;
} {
  const wave = motionEnabled ? Math.sin(time / 1300 + node.x * 0.006 + node.y * 0.004) * 12 : 0;
  const scale = perspectiveScale(node.z + wave);
  return {
    x: width / 2 + node.x * scale * zoom + panX,
    y: height / 2 + node.y * scale * zoom + panY,
    radius: Math.max(3.5, node.radius * scale * zoom),
    scale,
    depth: node.z + wave
  };
}

function perspectiveScale(z: number): number {
  return clamp(720 / (720 + z), 0.58, 1.52);
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function relativeDisplayPath(root: string, file: string): string {
  const normalizedRoot = root.replaceAll("\\", "/").replace(/\/+$/, "");
  const normalizedFile = file.replaceAll("\\", "/");
  return normalizedFile.startsWith(`${normalizedRoot}/`) ? normalizedFile.slice(normalizedRoot.length + 1) : normalizedFile;
}

function headerEncodingLabel(encoding: WorkspaceFileView["encoding"]): string {
  if (encoding === "utf8") return "UTF-8";
  if (encoding === "utf8-bom") return "UTF-8 BOM";
  if (encoding === "gb18030") return "GBK/GB18030";
  return "编码未识别";
}

function normalizePath(path: string): string {
  return path.replaceAll("\\", "/");
}

function SourceViewer({ file, content, diagnostics, loading, onContentChange, onSaveContent, onEditHeader, onOpenContextMenu }: {
  file: WorkspaceView["files"][number];
  content: string;
  diagnostics: WorkspaceView["diagnostics"];
  loading: boolean;
  onContentChange(content: string): void;
  onSaveContent(file: WorkspaceFileView, content: string): Promise<boolean>;
  onEditHeader(): void;
  onOpenContextMenu(event: React.MouseEvent, target: ContextMenuState["target"]): void;
}): React.JSX.Element {
  const dirty = content !== file.content;
  const encodingLocked = file.encoding !== "utf8";

  async function save(): Promise<void> {
    await onSaveContent(file, content);
  }

  return <div className="source-viewer" onContextMenu={(event) => onOpenContextMenu(event, { kind: "file", file })}>
    <div className="editor-title"><div><p className="eyebrow">Header Source</p><h2>{file.relativePath.split("/").at(-1)}</h2><p>{file.includes.length} 个 include 依赖 · {diagnostics.length} 个源码问题 · {headerEncodingLabel(file.encoding)}</p></div><div className="editor-actions"><span className={encodingLocked ? "status error" : dirty ? "status dirty" : diagnostics.length > 0 ? "status error" : "status"}>{encodingLocked ? "需先转换编码" : dirty ? "源码未保存" : diagnostics.length > 0 ? "源码需修复" : "源码已同步"}</span><button className="inline-action" disabled={loading || encodingLocked || !dirty} onClick={() => void save()}>保存源码</button><button className="inline-action" onClick={onEditHeader}>Header 操作</button></div></div>
    <CppSourceEditor value={content} diagnostics={diagnostics} readOnly={encodingLocked} onChange={onContentChange} />
    {diagnostics.length > 0 && <div className="source-diagnostics" role="region" aria-label="源码诊断">
      {diagnostics.map((diagnostic, index) => <button key={index} type="button">
        <strong>{diagnostic.severity.toUpperCase()}</strong>
        <span>{diagnostic.line ? `${diagnostic.line}:${diagnostic.column ?? 1}` : "—"}</span>
        <small>{diagnostic.message.split(/\r?\n/).find((line) => /(?:error|warning):/.test(line)) ?? diagnostic.message}</small>
      </button>)}
    </div>}
  </div>;
}

function CppSourceEditor({ value, diagnostics, readOnly = false, onChange }: {
  value: string;
  diagnostics: WorkspaceView["diagnostics"];
  readOnly?: boolean;
  onChange(value: string): void;
}): React.JSX.Element {
  const highlightRef = React.useRef<HTMLPreElement>(null);
  const diagnosticLines = React.useMemo(() => new Set(diagnostics.map((diagnostic) => diagnostic.line).filter((line): line is number => typeof line === "number")), [diagnostics]);

  function syncScroll(event: React.UIEvent<HTMLTextAreaElement>): void {
    const target = event.currentTarget;
    if (!highlightRef.current) return;
    highlightRef.current.scrollTop = target.scrollTop;
    highlightRef.current.scrollLeft = target.scrollLeft;
  }

  return <div className="source-editor-shell">
    <pre className="source-highlight" aria-hidden="true" ref={highlightRef}><code>{highlightCppLines(value, diagnosticLines)}</code></pre>
    <textarea
      className="source-editor source-editor-input"
      aria-label="Header 源码"
      value={value}
      readOnly={readOnly}
      title={readOnly ? "请先在工作区设置中将 Header 批量转换为 UTF-8" : undefined}
      spellCheck={false}
      onScroll={syncScroll}
      onChange={(event) => onChange(event.target.value)}
    />
  </div>;
}

const CPP_KEYWORDS = new Set([
  "alignas", "alignof", "auto", "break", "case", "class", "const", "constexpr", "continue", "default",
  "delete", "do", "else", "enum", "explicit", "export", "extern", "false", "for", "friend", "if",
  "inline", "mutable", "namespace", "new", "noexcept", "nullptr", "operator", "private", "protected",
  "public", "return", "sizeof", "static", "struct", "switch", "template", "this", "throw", "true",
  "try", "typedef", "typename", "using", "virtual", "volatile", "while"
]);
const CPP_TYPES = new Set([
  "bool", "char", "char16_t", "char32_t", "double", "float", "int", "long", "short", "signed", "unsigned",
  "void", "wchar_t", "std", "int8_t", "uint8_t", "int16_t", "uint16_t", "int32_t", "uint32_t",
  "int64_t", "uint64_t"
]);

function highlightCpp(source: string): React.ReactNode[] {
  const tokenPattern = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^\s*#\s*[A-Za-z_][A-Za-z0-9_]*|[A-Za-z_][A-Za-z0-9_]*|\b\d+(?:\.\d+)?(?:[uUlLfF]+)?\b/gm;
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let index = 0;
  for (const match of source.matchAll(tokenPattern)) {
    const token = match[0];
    const start = match.index ?? 0;
    if (start > cursor) nodes.push(source.slice(cursor, start));
    const className = cppTokenClass(token);
    nodes.push(className ? <span className={className} key={`tok-${index}`}>{token}</span> : token);
    cursor = start + token.length;
    index += 1;
  }
  if (cursor < source.length) nodes.push(source.slice(cursor));
  return nodes;
}

function highlightCppLines(source: string, diagnosticLines: Set<number>): React.ReactNode[] {
  const lines = source.split("\n");
  return lines.map((line, index) => {
    const lineNumber = index + 1;
    const className = diagnosticLines.has(lineNumber) ? "source-line source-line-error" : "source-line";
    return <span className={className} data-line={lineNumber} key={lineNumber}>
      {line ? highlightCpp(line) : "\u200B"}
    </span>;
  });
}

function cppTokenClass(token: string): string | null {
  if (token.startsWith("//") || token.startsWith("/*")) return "cpp-comment";
  if (token.startsWith("\"") || token.startsWith("'")) return "cpp-string";
  if (/^\s*#/.test(token)) return "cpp-preprocessor";
  if (/^\d/.test(token)) return "cpp-number";
  if (CPP_KEYWORDS.has(token)) return "cpp-keyword";
  if (CPP_TYPES.has(token) || token.endsWith("_t")) return "cpp-type";
  return null;
}

function ContextMenu({
  menu,
  onClose,
  onCreateHeader,
  onCreateStruct,
  onCreateEnum,
  onAddField,
  onAddEnumValue,
  onCreateTopic,
  onEditFile,
  onEditType,
  onEditField,
  onEditEnumValue,
  onCopyField,
  onPasteFields,
  clipboardCount,
  onDeleteType,
  onDeleteField,
  onDeleteEnumValue
}: {
  menu: ContextMenuState;
  onClose(): void;
  onCreateHeader(relativeDirectory?: string): void;
  onCreateStruct(file: WorkspaceFileView): void;
  onCreateEnum(file: WorkspaceFileView): void;
  onAddField(type: WorkspaceTypeView): void;
  onAddEnumValue(type: WorkspaceTypeView): void;
  onCreateTopic(type: WorkspaceTypeView): void;
  onEditFile(file: WorkspaceFileView): void;
  onEditType(type: WorkspaceTypeView): void;
  onEditField(type: WorkspaceTypeView, field: WorkspaceFieldView): void;
  onEditEnumValue(type: WorkspaceTypeView, value: WorkspaceEnumValueView): void;
  onCopyField(type: WorkspaceTypeView, field: WorkspaceFieldView): void;
  onPasteFields(type: WorkspaceTypeView): void;
  clipboardCount: number;
  onDeleteType(type: WorkspaceTypeView): void;
  onDeleteField(type: WorkspaceTypeView, field: WorkspaceFieldView): void;
  onDeleteEnumValue(type: WorkspaceTypeView, value: WorkspaceEnumValueView): void;
}): React.JSX.Element {
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = React.useState({ x: menu.x, y: menu.y });
  const items: Array<{ label: string; action(): void; disabled?: boolean }> = [];
  if (menu.target.kind === "workspace") {
    items.push({ label: "新建 Header", action: () => onCreateHeader() });
  }
  if (menu.target.kind === "folder") {
    const { relativePath } = menu.target;
    items.push({ label: "在此目录新建 Header", action: () => onCreateHeader(relativePath) });
  }
  if (menu.target.kind === "file") {
    const { file } = menu.target;
    items.push(
      { label: "编辑 Header", action: () => onEditFile(file) },
      { label: "新增 Struct", action: () => onCreateStruct(file) },
      { label: "新增 Enum", action: () => onCreateEnum(file) }
    );
  }
  if (menu.target.kind === "type") {
    const { type } = menu.target;
    items.push(
      { label: type.kind === "struct" ? "编辑 Struct" : "编辑 Enum", action: () => onEditType(type) },
      { label: "添加字段", action: () => onAddField(type), disabled: type.kind !== "struct" },
      { label: `粘贴字段 (${clipboardCount})`, action: () => onPasteFields(type), disabled: type.kind !== "struct" || clipboardCount === 0 },
      { label: "添加枚举项", action: () => onAddEnumValue(type), disabled: type.kind !== "enum" },
      { label: "创建 Topic 契约…", action: () => onCreateTopic(type), disabled: type.kind !== "struct" },
      { label: type.kind === "struct" ? "删除 Struct" : "删除 Enum", action: () => onDeleteType(type) }
    );
  }
  if (menu.target.kind === "field") {
    const { type, field } = menu.target;
    items.push(
      { label: "编辑字段", action: () => onEditField(type, field) },
      { label: "复制字段", action: () => onCopyField(type, field) },
      { label: `粘贴字段 (${clipboardCount})`, action: () => onPasteFields(type), disabled: clipboardCount === 0 },
      { label: "添加字段", action: () => onAddField(type) },
      { label: "删除字段", action: () => onDeleteField(type, field) }
    );
  }
  if (menu.target.kind === "enum-value") {
    const { type, value } = menu.target;
    items.push(
      { label: "编辑枚举项", action: () => onEditEnumValue(type, value) },
      { label: "添加枚举项", action: () => onAddEnumValue(type) },
      { label: "删除枚举项", action: () => onDeleteEnumValue(type, value) }
    );
  }

  React.useLayoutEffect(() => {
    const element = menuRef.current;
    if (!element) return;
    const margin = 8;
    const bounds = element.getBoundingClientRect();
    setPosition({
      x: Math.max(margin, Math.min(menu.x, window.innerWidth - bounds.width - margin)),
      y: Math.max(margin, Math.min(menu.y, window.innerHeight - bounds.height - margin))
    });
  }, [items.length, menu.target.kind, menu.x, menu.y]);

  return <div ref={menuRef} className="context-menu" role="menu" aria-label="上下文菜单" style={{ left: position.x, top: position.y }} onClick={(event) => event.stopPropagation()} onContextMenu={(event) => event.preventDefault()}>
    {items.map((item) => <button key={item.label} role="menuitem" disabled={item.disabled} onClick={() => { item.action(); onClose(); }}>{item.label}</button>)}
  </div>;
}

function optionLabel<T extends string>(options: Array<{ value: T; label: string }>, value: T): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

function networkNodeKindLabel(kind: NetworkNodeKind): string {
  return optionLabel(NETWORK_NODE_KIND_OPTIONS, kind);
}

function networkTransportLabel(transport: NetworkTransportKind): string {
  return optionLabel(NETWORK_TRANSPORT_OPTIONS, transport);
}

function protocolBindingCriticalityLabel(criticality: ProtocolBindingCriticality): string {
  return optionLabel(PROTOCOL_BINDING_CRITICALITY_OPTIONS, criticality);
}

function GraphInspector({ workspace, graph, selectedNode, onOpenNode, onSelectNode }: {
  workspace: WorkspaceView;
  graph: { nodes: ProtocolGraphNode[]; edges: ProtocolGraphEdge[] };
  selectedNode: ProtocolGraphNode | null;
  onOpenNode(node: ProtocolGraphNode): void;
  onSelectNode(node: ProtocolGraphNode): void;
}): React.JSX.Element {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const referenceEdges = graph.edges.filter((edge) => edge.kind === "references");
  const riskNodes = graph.nodes.filter((node) => node.metrics.layoutRisk !== "normal");
  const diagnosticNodes = graph.nodes.filter((node) => node.metrics.diagnosticCount > 0);
  const topImpactNodes = [...graph.nodes]
    .filter((node) => isProtocolTypeNode(node))
    .sort((a, b) => b.metrics.impactScore - a.metrics.impactScore)
    .slice(0, 5);

  if (!selectedNode) {
    return <div className="inspector-stack">
      <dl>
        <dt>Types</dt><dd>{workspace.types.length}</dd>
        <dt>引用边</dt><dd>{referenceEdges.length}</dd>
        <dt>风险节点</dt><dd>{riskNodes.length}</dd>
        <dt>诊断节点</dt><dd>{diagnosticNodes.length}</dd>
      </dl>
      <section className="property-card">
        <h3>影响力 Top 5</h3>
        <div className="graph-inspector-list">
          {topImpactNodes.map((node) => <button key={node.id} onClick={() => onSelectNode(node)} onDoubleClick={() => onOpenNode(node)}>
            <span>{node.label}</span>
            <small>impact {node.metrics.impactScore} · in {node.metrics.inboundReferences} / out {node.metrics.outboundReferences}</small>
          </button>)}
        </div>
      </section>
      <section className="property-card">
        <h3>使用建议</h3>
        <p className="readonly-note">单击节点查看一跳/二跳影响范围；双击节点打开 tab。优先检查大节点和带黄/红外环的节点。</p>
      </section>
    </div>;
  }

  const outgoing = referenceEdges.filter((edge) => edge.from === selectedNode.id).map((edge) => nodeById.get(edge.to)).filter(Boolean) as ProtocolGraphNode[];
  const incoming = referenceEdges.filter((edge) => edge.to === selectedNode.id).map((edge) => nodeById.get(edge.from)).filter(Boolean) as ProtocolGraphNode[];
  const selectedTypeForLayout = isProtocolTypeNode(selectedNode) ? selectedNode.type : null;
  const layout = selectedTypeForLayout?.layout;
  const declaredTypes = selectedNode.kind === "file"
    ? graph.nodes.filter((node) => isProtocolTypeNode(node) && node.type.file === selectedNode.file.path)
    : [];
  const selectedNodeName = selectedNode.kind === "file"
    ? selectedNode.file.relativePath
    : isProtocolTypeNode(selectedNode) ? selectedNode.type.qualifiedName : selectedNode.label;

  if (selectedNode.kind === "network-node") {
    const node = selectedNode.networkNode;
    const relatedLinks = workspace.network.links.filter((link) => link.fromNodeId === node.id || link.toNodeId === node.id);
    const relatedBindings = workspace.network.bindings.filter((binding) => relatedLinks.some((link) => link.id === binding.linkId));
    const outgoingFlowNodes = graph.edges
      .filter((edge) => edge.kind === "flow" && edge.from === selectedNode.id)
      .map((edge) => nodeById.get(edge.to))
      .filter(Boolean) as ProtocolGraphNode[];
    const incomingFlowNodes = graph.edges
      .filter((edge) => edge.kind === "flow" && edge.to === selectedNode.id)
      .map((edge) => nodeById.get(edge.from))
      .filter(Boolean) as ProtocolGraphNode[];
    const hints = networkNodeBottleneckHints(node);
    return <div className="inspector-stack">
      <dl>
        <dt>名称</dt><dd>{node.name}</dd>
        <dt>类型</dt><dd>{networkNodeKindLabel(node.kind)}</dd>
        <dt>角色</dt><dd>{node.role || "—"}</dd>
        <dt>分系统</dt><dd>{node.subsystem || "—"}</dd>
        <dt>主机</dt><dd>{node.host || "—"}</dd>
        <dt>进程</dt><dd>{node.process || "—"}</dd>
        <dt>出/入链路</dt><dd>{node.outgoingLinkCount} / {node.incomingLinkCount}</dd>
        <dt>出/入带宽</dt><dd>{formatBandwidth(node.outgoingBandwidthBps)} / {formatBandwidth(node.incomingBandwidthBps)}</dd>
      </dl>
      <section className="property-card">
        <h3>节点画像</h3>
        <p className="graph-inspector-caption">硬件</p>
        <p className="readonly-note">{node.hardwareProfile || "尚未记录硬件画像。"}</p>
        <p className="graph-inspector-caption">软件</p>
        <p className="readonly-note">{node.softwareProfile || "尚未记录软件画像。"}</p>
        {node.notes && <p className="readonly-note">{node.notes}</p>}
      </section>
      <section className="property-card flow-warnings">
        <h3>瓶颈提示</h3>
        {hints.length === 0 ? <p className="ok">暂无明显瓶颈线索。</p> : <ul>{hints.map((hint) => <li key={hint}>{hint}</li>)}</ul>}
      </section>
      <section className="property-card">
        <h3>链路与协议</h3>
        {relatedLinks.length === 0 ? <p className="readonly-note">暂无关联链路。</p> : <div className="graph-inspector-list">
          {relatedLinks.map((link) => <button key={link.id}>
            <span>{link.fromNodeName ?? link.fromNodeId} → {link.toNodeName ?? link.toNodeId}</span>
            <small>{link.name} · {networkTransportLabel(link.transport)} · {formatBandwidth(link.estimatedBandwidthBps)}</small>
          </button>)}
        </div>}
        {relatedBindings.length > 0 && <div className="tag-list">{relatedBindings.map((binding) => <span key={binding.id}>{binding.name}</span>)}</div>}
      </section>
      <section className="property-card">
        <h3>图谱方向</h3>
        <p className="graph-inspector-caption">我流向的</p>
        <GraphNodeList nodes={outgoingFlowNodes} emptyText="暂无向外数据流" onSelectNode={onSelectNode} onOpenNode={onOpenNode} />
        <p className="graph-inspector-caption">流向我的</p>
        <GraphNodeList nodes={incomingFlowNodes} emptyText="暂无输入数据流" onSelectNode={onSelectNode} onOpenNode={onOpenNode} />
      </section>
      <section className="property-card">
        <h3>快捷操作</h3>
        <div className="graph-inspector-actions">
          <button className="inline-action" onClick={() => onOpenNode(selectedNode)}>打开网络地图</button>
          <button className="inline-action" onClick={() => onSelectNode(selectedNode)}>保持选中</button>
        </div>
      </section>
    </div>;
  }

  if (selectedNode.kind === "protocol-binding") {
    const binding = selectedNode.binding;
    const link = workspace.network.links.find((item) => item.id === binding.linkId);
    const sourceNode = link ? workspace.network.nodes.find((node) => node.id === link.fromNodeId) : undefined;
    const targetNode = link ? workspace.network.nodes.find((node) => node.id === link.toNodeId) : undefined;
    const typeNode = graph.nodes.find((node) => isProtocolTypeNode(node) && node.type.id === binding.typeId);
    const hints = protocolBindingBottleneckHints(binding, link);
    return <div className="inspector-stack">
      <dl>
        <dt>名称</dt><dd>{binding.name}</dd>
        <dt>协议</dt><dd>{binding.protocolName ?? binding.typeId}</dd>
        <dt>业务数据</dt><dd>{binding.dataName || "—"}</dd>
        <dt>链路</dt><dd>{link?.name ?? binding.linkName ?? binding.linkId}</dd>
        <dt>方向</dt><dd>{sourceNode?.name ?? link?.fromNodeName ?? "—"} → {targetNode?.name ?? link?.toNodeName ?? "—"}</dd>
        <dt>频率</dt><dd>{binding.frequencyHz} Hz</dd>
        <dt>批量/峰值</dt><dd>x{binding.batchSize} / x{binding.peakMultiplier}</dd>
        <dt>载荷</dt><dd>{binding.payloadSize === undefined ? "未知" : formatBytes(binding.payloadSize)}</dd>
        <dt>估算带宽</dt><dd>{formatBandwidth(binding.estimatedBandwidthBps)}</dd>
        <dt>关键等级</dt><dd>{protocolBindingCriticalityLabel(binding.criticality)}</dd>
      </dl>
      <section className="property-card">
        <h3>链路约束</h3>
        {link ? <dl>
          <dt>传输</dt><dd>{networkTransportLabel(link.transport)}</dd>
          <dt>Endpoint</dt><dd>{link.endpoint || "—"}</dd>
          <dt>延迟预算</dt><dd>{link.latencyBudgetMs === undefined ? "—" : `${link.latencyBudgetMs} ms`}</dd>
          <dt>带宽上限</dt><dd>{link.bandwidthLimitMbps === undefined ? "—" : `${link.bandwidthLimitMbps} Mbps`}</dd>
          <dt>状态</dt><dd>{isLinkOverBandwidthLimit(link) ? "超过上限" : "未超限"}</dd>
        </dl> : <p className="readonly-note">没有找到关联链路。</p>}
      </section>
      <section className="property-card flow-warnings">
        <h3>瓶颈提示</h3>
        {hints.length === 0 ? <p className="ok">暂无明显瓶颈线索。</p> : <ul>{hints.map((hint) => <li key={hint}>{hint}</li>)}</ul>}
      </section>
      <section className="property-card">
        <h3>备注</h3>
        <p className="readonly-note">{binding.notes || "暂无备注。"}</p>
      </section>
      {typeNode && <section className="property-card">
        <h3>协议类型</h3>
        <GraphNodeList nodes={[typeNode]} emptyText="没有关联协议节点" onSelectNode={onSelectNode} onOpenNode={onOpenNode} />
      </section>}
      <section className="property-card">
        <h3>快捷操作</h3>
        <div className="graph-inspector-actions">
          <button className="inline-action" onClick={() => onOpenNode(selectedNode)}>打开协议 tab</button>
          <button className="inline-action" onClick={() => onSelectNode(selectedNode)}>保持选中</button>
        </div>
      </section>
    </div>;
  }

  return <div className="inspector-stack">
    <dl>
      <dt>名称</dt><dd>{selectedNodeName}</dd>
      <dt>类型</dt><dd>{selectedNode.kind === "file" ? "Header" : selectedNode.kind}</dd>
      <dt>影响力</dt><dd>{selectedNode.metrics.impactScore}</dd>
      <dt>被引用</dt><dd>{selectedNode.metrics.inboundReferences}</dd>
      <dt>引用</dt><dd>{selectedNode.metrics.outboundReferences}</dd>
      <dt>风险</dt><dd>{selectedNode.metrics.layoutRiskLabel}</dd>
      <dt>元数据</dt><dd>{selectedNode.metrics.metadataMissingCount === 0 ? "完整" : `缺 ${selectedNode.metrics.metadataMissingCount} 项`}</dd>
    </dl>
    {layout && <section className="property-card">
      <h3>布局摘要</h3>
      <dl>
        <dt>Size</dt><dd>{layout.size === undefined ? "未完全解析" : formatBytes(layout.size)}</dd>
        <dt>Align</dt><dd>{layout.alignment === undefined ? "—" : `${layout.alignment} B`}</dd>
        <dt>Padding</dt><dd>{formatBytes(layout.paddingBytes)}{layout.size ? ` · ${Math.round(layout.paddingBytes / layout.size * 100)}%` : ""}</dd>
        <dt>状态</dt><dd>{layout.partial ? "部分解析" : "已完成"}</dd>
      </dl>
    </section>}
    <section className="property-card">
      <h3>{selectedNode.kind === "file" ? "声明类型" : "影响范围"}</h3>
      {selectedNode.kind === "file"
        ? <GraphNodeList nodes={declaredTypes} emptyText="该 Header 暂无协议类型" onSelectNode={onSelectNode} onOpenNode={onOpenNode} />
        : <>
            <p className="graph-inspector-caption">依赖我的</p>
            <GraphNodeList nodes={incoming} emptyText="暂无反向引用" onSelectNode={onSelectNode} onOpenNode={onOpenNode} />
            <p className="graph-inspector-caption">我依赖的</p>
            <GraphNodeList nodes={outgoing} emptyText="暂无外部类型引用" onSelectNode={onSelectNode} onOpenNode={onOpenNode} />
          </>}
    </section>
    <section className="property-card">
      <h3>快捷操作</h3>
      <div className="graph-inspector-actions">
        <button className="inline-action" onClick={() => onOpenNode(selectedNode)}>打开 tab</button>
        <button className="inline-action" onClick={() => onSelectNode(selectedNode)}>定位树图</button>
      </div>
    </section>
  </div>;
}

function GraphNodeList({ nodes, emptyText, onSelectNode, onOpenNode }: {
  nodes: ProtocolGraphNode[];
  emptyText: string;
  onSelectNode(node: ProtocolGraphNode): void;
  onOpenNode(node: ProtocolGraphNode): void;
}): React.JSX.Element {
  if (nodes.length === 0) return <p className="readonly-note">{emptyText}</p>;
  return <div className="graph-inspector-list">
    {nodes.slice(0, 12).map((node) => <button key={node.id} onClick={() => onSelectNode(node)} onDoubleClick={() => onOpenNode(node)}>
      <span>{node.label}</span>
      <small>{node.kind} · impact {node.metrics.impactScore}</small>
    </button>)}
  </div>;
}

function ProtocolInspector({ type, layout, selectedField, selectedEnumValue }: {
  type: WorkspaceTypeView;
  layout: WorkspaceMemoryLayoutView | null;
  selectedField?: WorkspaceFieldView;
  selectedEnumValue?: WorkspaceEnumValueView;
}): React.JSX.Element {
  const selectedFieldLayout = selectedField && type.kind === "struct" && layout
    ? layout.fields.find((field) => field.fieldId === selectedField.id)
    : undefined;
  const readonlyNote = selectedField?.note ?? selectedEnumValue?.note ?? type.note;
  const readonlyNoteLabel = selectedField
    ? "当前字段注释"
    : selectedEnumValue
      ? "当前枚举项注释"
      : "类型注释";

  return <div className="inspector-stack">
    <dl>
      <dt>对象</dt><dd>{type.kind === "struct" ? "Struct" : "Enum"}</dd>
      <dt>名称</dt><dd>{type.name}</dd>
      <dt>限定名</dt><dd className="break">{type.qualifiedName}</dd>
    </dl>

    <section className="property-card">
      <h3>{readonlyNoteLabel}</h3>
      <p className="readonly-note">{readonlyNote || "暂无注释；请在中间 Editor 中编辑。"}</p>
    </section>

    {layout && <section className="property-card">
      <h3>内存布局</h3>
      {type.kind === "struct"
        ? <dl>
            <dt>大小</dt><dd>{layout.size === undefined ? "未完全解析" : formatBytes(layout.size)}</dd>
            <dt>对齐</dt><dd>{layout.alignment === undefined ? "—" : `${layout.alignment} B`}</dd>
            <dt>数据</dt><dd>{formatBytes(layout.dataSize)}</dd>
            <dt>Padding</dt><dd>{formatBytes(layout.paddingBytes)}</dd>
            <dt>Pack</dt><dd>{layout.pack ? `#pragma pack(${layout.pack})` : "默认 ABI"}</dd>
            <dt>状态</dt><dd>{layout.partial ? "部分类型未支持" : "已完成"}</dd>
          </dl>
        : <dl>
            <dt>大小</dt><dd>{layout.size === undefined ? "未完全解析" : formatBytes(layout.size)}</dd>
            <dt>对齐</dt><dd>{layout.alignment === undefined ? "—" : `${layout.alignment} B`}</dd>
            <dt>底层类型</dt><dd><code>{type.underlyingType ?? "int32_t"}</code></dd>
            <dt>状态</dt><dd>{layout.partial ? "部分类型未支持" : "已完成"}</dd>
          </dl>}
      <small>当前为本地协议 IR 的布局分析结果；P4 测试使用编译器 sizeof/offsetof 做交叉验证。</small>
    </section>}

    {selectedField && <section className="property-card">
      <h3>当前字段</h3>
      <dl>
        <dt>名称</dt><dd>{selectedField.name}</dd>
        <dt>类型</dt><dd><code>{selectedField.type}</code></dd>
        <dt>Offset</dt><dd>{selectedFieldLayout?.offset === undefined ? "—" : `${selectedFieldLayout.offset} B`}</dd>
        <dt>大小</dt><dd>{selectedFieldLayout?.size === undefined ? "未解析" : formatBytes(selectedFieldLayout.size)}</dd>
        <dt>对齐</dt><dd>{selectedFieldLayout?.alignment === undefined ? "—" : `${selectedFieldLayout.alignment} B`}</dd>
        <dt>前置空隙</dt><dd>{formatBytes(selectedFieldLayout?.paddingBefore ?? 0)}</dd>
        <dt>后置空隙</dt><dd>{formatBytes(selectedFieldLayout?.paddingAfter ?? 0)}</dd>
      </dl>
      {selectedFieldLayout && !selectedFieldLayout.supported && <p className="property-warning">{selectedFieldLayout.reason}</p>}
    </section>}

    {selectedEnumValue && <section className="property-card">
      <h3>当前枚举项</h3>
      <dl>
        <dt>名称</dt><dd>{selectedEnumValue.name}</dd>
        <dt>值</dt><dd>{selectedEnumValue.value ?? "自动"}</dd>
      </dl>
    </section>}

    {type.kind === "struct" && layout && layout.fields.length > 0 && <section className="property-card">
      <h3>字段布局</h3>
      <div className="field-layout-list">
        {layout.fields.map((field) => <div className={field.fieldId === selectedField?.id ? "field-layout-row active" : "field-layout-row"} key={field.fieldId}>
          <span>{field.name}</span>
          <small>{field.offset === undefined ? "?" : `${field.offset} B`} · {field.size === undefined ? "?" : `${field.size} B`}</small>
        </div>)}
      </div>
    </section>}
  </div>;
}

function formatBytes(value: number): string {
  return `${value} B`;
}

ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
