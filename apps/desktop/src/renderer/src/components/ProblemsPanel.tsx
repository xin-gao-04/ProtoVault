import React from "react";
import type { WorkspaceDiagnostic, WorkspaceProjectTopologyIssueView, WorkspaceTopicView } from "../../../shared/workspace";

const INITIAL_VISIBLE_PROBLEMS = 20;

type GroupedDiagnostic = {
  diagnostic: WorkspaceDiagnostic;
  count: number;
  key: string;
};

function conciseMessage(message: string): string {
  const lines = message.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const useful = lines.find((line) => /(?:fatal\s+)?(?:error|warning):/i.test(line))
    ?? lines.find((line) => !line.startsWith("Command failed:"))
    ?? lines[0]
    ?? "未知扫描问题";
  return useful.length > 240 ? `${useful.slice(0, 237)}…` : useful;
}

function groupDiagnostics(diagnostics: WorkspaceDiagnostic[]): GroupedDiagnostic[] {
  const grouped = new Map<string, GroupedDiagnostic>();
  for (const diagnostic of diagnostics) {
    const summary = conciseMessage(diagnostic.message);
    const key = [diagnostic.severity, diagnostic.file ?? "", diagnostic.line ?? "", diagnostic.column ?? "", summary].join("|");
    const existing = grouped.get(key);
    if (existing) existing.count += 1;
    else grouped.set(key, { diagnostic: { ...diagnostic, message: summary }, count: 1, key });
  }
  return [...grouped.values()].sort((left, right) => {
    if (left.diagnostic.severity !== right.diagnostic.severity) return left.diagnostic.severity === "error" ? -1 : 1;
    return (left.diagnostic.file ?? "").localeCompare(right.diagnostic.file ?? "")
      || (left.diagnostic.line ?? 0) - (right.diagnostic.line ?? 0);
  });
}

function displayLocation(diagnostic: WorkspaceDiagnostic, workspaceRoot: string): string {
  if (!diagnostic.file) return "工作区";
  const normalizedRoot = workspaceRoot.replaceAll("\\", "/").replace(/\/$/, "");
  const normalizedFile = diagnostic.file.replaceAll("\\", "/");
  const path = normalizedFile.toLowerCase().startsWith(`${normalizedRoot.toLowerCase()}/`)
    ? normalizedFile.slice(normalizedRoot.length + 1)
    : normalizedFile;
  return `${path}${diagnostic.line ? `:${diagnostic.line}${diagnostic.column ? `:${diagnostic.column}` : ""}` : ""}`;
}

export function ProblemsPanel({ diagnostics, topologyIssues, contracts, workspaceRoot, onOpenDiagnostic, onOpenTopology, onOpenContract }: {
  diagnostics: WorkspaceDiagnostic[];
  topologyIssues: WorkspaceProjectTopologyIssueView[];
  contracts: WorkspaceTopicView[];
  workspaceRoot: string;
  onOpenDiagnostic: (diagnostic: WorkspaceDiagnostic) => void;
  onOpenTopology: () => void;
  onOpenContract: (topicId: string) => void;
}): React.JSX.Element {
  const [showAll, setShowAll] = React.useState(false);
  const grouped = React.useMemo(() => groupDiagnostics(diagnostics), [diagnostics]);
  const contractIssues = React.useMemo(() => contracts.flatMap((contract) => contract.eligible
    ? []
    : (contract.diagnostics.length > 0 ? contract.diagnostics : ["契约当前不可用于代码生成。"]).map((message) => ({ contract, message }))), [contracts]);
  const total = diagnostics.length + topologyIssues.length + contractIssues.length;
  const entries = [
    ...grouped.map((item) => ({ kind: "scanner" as const, key: item.key, item })),
    ...contractIssues.map((item, index) => ({ kind: "contract" as const, key: `contract:${item.contract.id}:${index}`, item })),
    ...topologyIssues.map((item) => ({ kind: "topology" as const, key: `topology:${item.id}`, item }))
  ];
  const visible = showAll ? entries : entries.slice(0, INITIAL_VISIBLE_PROBLEMS);
  const hiddenCount = Math.max(0, entries.length - visible.length);

  React.useEffect(() => setShowAll(false), [workspaceRoot]);

  return <section className="problems">
    <div className="problems-title">
      <h2>问题与告警 · {total}</h2>
      <small>扫描 {diagnostics.length} · 契约 {contractIssues.length} · 拓扑 {topologyIssues.length}</small>
    </div>
    {total === 0
      ? <p className="ok">扫描、DataContract 与项目拓扑均未发现问题</p>
      : <div className="problem-list">
          {visible.map((entry) => entry.kind === "scanner" ? <button
              className={`problem problem-${entry.item.diagnostic.severity}`}
              key={entry.key}
              type="button"
              title={entry.item.diagnostic.file ? "打开对应 Header" : entry.item.diagnostic.message}
              onClick={() => onOpenDiagnostic(entry.item.diagnostic)}
            >
              <span className="problem-severity">{entry.item.diagnostic.severity === "error" ? "错误" : "警告"}</span>
              <span className="problem-message">{entry.item.diagnostic.message}</span>
              <small>扫描 · {displayLocation(entry.item.diagnostic, workspaceRoot)}{entry.item.count > 1 ? ` · 重复 ${entry.item.count} 次` : ""}</small>
            </button> : entry.kind === "contract" ? <button className="problem problem-warning" key={entry.key} type="button" onClick={() => onOpenContract(entry.item.contract.id)}>
              <span className="problem-severity">契约</span>
              <span className="problem-message">{entry.item.message}</span>
              <small>{entry.item.contract.semanticName} v{entry.item.contract.contractVersion}</small>
            </button> : <button className="problem problem-warning" key={entry.key} type="button" onClick={onOpenTopology}>
              <span className="problem-severity">拓扑</span>
              <span className="problem-message">{entry.item.message}</span>
              <small>完整性告警 · 不阻断生成</small>
            </button>)}
          {hiddenCount > 0 && <button className="problems-more" type="button" onClick={() => setShowAll(true)}>显示其余 {hiddenCount} 组问题</button>}
          {showAll && entries.length > INITIAL_VISIBLE_PROBLEMS && <button className="problems-more" type="button" onClick={() => setShowAll(false)}>收起问题列表</button>}
        </div>}
  </section>;
}
