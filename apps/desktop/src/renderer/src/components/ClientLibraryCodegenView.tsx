import React from "react";
import type {
  ClientLibraryGenerationPreview,
  ClientLibraryMockValidationReport,
  GatewayTopicDirection,
  WorkspaceClientLibraryProfileView,
  WorkspaceView
} from "../../../shared/workspace";
import { useEventCallback } from "../hooks/useEventCallback";

export type ClientLibraryConfirmDialog = {
  title: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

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

export default function ClientLibraryCodegenView({ workspace, selectedProfileId, loading, onWorkspaceChange, onSelectProfile, onDirtyChange, onNotice, onRequestConfirm, onExplain }: {
  workspace: WorkspaceView;
  selectedProfileId: string | null;
  loading: boolean;
  onWorkspaceChange(workspace: WorkspaceView): void;
  onSelectProfile(profileId: string | null): void;
  onDirtyChange(dirty: boolean): void;
  onNotice(message: string): void;
  onRequestConfirm(dialog: ClientLibraryConfirmDialog): Promise<boolean>;
  onExplain(question: string): void;
}): React.JSX.Element {
  const selectedProfile = workspace.network.clientLibraryProfiles.find((profile) => profile.id === selectedProfileId) ?? null;
  const baseline = React.useMemo(() => selectedProfile ? formFromClientLibraryProfile(selectedProfile) : emptyClientLibraryProfileForm(), [selectedProfile]);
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
  }, [baseline, selectedProfile]);
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  React.useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  React.useEffect(() => {
    if (dirty) {
      setPreview(null);
      setValidation(null);
    }
  }, [dirty]);

  const selectionByTopic = React.useMemo(() => new Map(form.topicSelections.map((selection) => [selection.topicId, selection])), [form.topicSelections]);
  const approvedContracts = React.useMemo(() => workspace.network.topics.filter((topic) => topic.status === "approved" && topic.eligible), [workspace.network.topics]);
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

  function clearGeneratedResults(): void {
    setPreview(null);
    setValidation(null);
  }

  function updateSelection(topicId: string, selected: boolean): void {
    setForm((current) => ({
      ...current,
      topicSelections: selected
        ? [...current.topicSelections.filter((item) => item.topicId !== topicId), { topicId, direction: "receive" }]
        : current.topicSelections.filter((item) => item.topicId !== topicId)
    }));
    clearGeneratedResults();
  }

  function updateDirection(topicId: string, direction: GatewayTopicDirection): void {
    setForm((current) => ({
      ...current,
      topicSelections: current.topicSelections.map((selection) => selection.topicId === topicId ? { ...selection, direction } : selection)
    }));
    clearGeneratedResults();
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
    clearGeneratedResults();
  }

  async function saveProfile(): Promise<WorkspaceClientLibraryProfileView | null> {
    if (pending || loading) return null;
    const ioThreads = Number(form.ioThreads);
    if (!Number.isInteger(ioThreads) || ioThreads <= 0 || ioThreads > 64) {
      onNotice("I/O 线程数必须是 1 到 64 的整数。");
      return null;
    }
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
      const result = await window.protoVault.previewClientLibraryProject({ workspaceRoot: workspace.rootPath, profileId: profile.id });
      setPreview(result);
      onNotice(result.ready ? "C 客户端库预检查通过。" : "预检查发现阻断问题。");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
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
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  }

  async function deleteProfile(): Promise<void> {
    if (!selectedProfile || !await onRequestConfirm({
      title: "删除 C Client Profile",
      message: `确认删除 ${selectedProfile.name}？`,
      detail: "只删除生成配置，不删除已经输出的库工程。",
      confirmLabel: "删除",
      danger: true
    })) return;
    setPending(true);
    try {
      const result = await window.protoVault.deleteClientLibraryProfile({ workspaceRoot: workspace.rootPath, profileId: selectedProfile.id });
      onWorkspaceChange(result);
      onSelectProfile(result.network.clientLibraryProfiles[0]?.id ?? null);
      onDirtyChange(false);
      onNotice(`已删除 C Client Profile：${selectedProfile.name}`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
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
