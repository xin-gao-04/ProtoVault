import React from "react";
import type { WorkspaceView } from "../../../shared/workspace";
import {
  ALL_TOPOLOGY_FILTERS,
  filterProjectTopology,
  projectTopologyStage,
  topologyFilterOptions
} from "../project-topology";

export function ProjectTopologyMapView({ workspace, onOpenProtocolType, onOpenProjects, onExplain }: {
  workspace: WorkspaceView;
  onOpenProtocolType(typeId: string): void;
  onOpenProjects(): void;
  onExplain(question: string): void;
}): React.JSX.Element {
  const topology = workspace.network.projectTopology;
  const contractById = React.useMemo(() => new Map(workspace.network.topics.map((contract) => [contract.id, contract])), [workspace.network.topics]);
  const usedContracts = React.useMemo(() => new Set(topology.participants.flatMap((participant) => [...participant.publishTopicIds, ...participant.subscribeTopicIds])), [topology.participants]);
  const totalBandwidth = React.useMemo(() => topology.flows.reduce((sum, flow) => sum + flow.estimatedBandwidthBps, 0), [topology.flows]);
  const [query, setQuery] = React.useState("");
  const [publisher, setPublisher] = React.useState(ALL_TOPOLOGY_FILTERS);
  const [subscriber, setSubscriber] = React.useState(ALL_TOPOLOGY_FILTERS);
  const [stage, setStage] = React.useState(ALL_TOPOLOGY_FILTERS);
  const options = React.useMemo(() => topologyFilterOptions(topology.flows), [topology.flows]);
  const visible = React.useMemo(
    () => filterProjectTopology(topology, { query, publisher, subscriber, stage }),
    [publisher, query, stage, subscriber, topology]
  );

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
      <select aria-label="发布项目筛选" value={publisher} onChange={(event) => setPublisher(event.target.value)}><option value={ALL_TOPOLOGY_FILTERS}>全部发布项目</option>{options.publishers.map((name) => <option key={name} value={name}>{name}</option>)}</select>
      <select aria-label="订阅项目筛选" value={subscriber} onChange={(event) => setSubscriber(event.target.value)}><option value={ALL_TOPOLOGY_FILTERS}>全部订阅项目</option>{options.subscribers.map((name) => <option key={name} value={name}>{name}</option>)}</select>
      <select aria-label="数据阶段筛选" value={stage} onChange={(event) => setStage(event.target.value)}><option value={ALL_TOPOLOGY_FILTERS}>全部数据阶段</option>{options.stages.map((name) => <option key={name} value={name}>{name}</option>)}</select>
      <small>显示 {visible.flows.length} / {topology.flows.length} 条流</small>
    </div>

    <div className="network-grid project-topology-grid">
      <section className="project-topology-card project-flow-card">
        <header><h3>自动生成的数据流</h3><small>发布项目 → DataContract → 订阅项目</small></header>
        {topology.flows.length === 0 ? <div className="project-topology-empty"><b>尚未形成端到端流向</b><p>至少需要一个项目发布、另一个项目订阅同一个 DataContract。</p></div> : visible.flows.length === 0 ? <div className="project-topology-empty"><b>当前筛选没有匹配数据流</b><p>清空搜索或放宽项目、阶段筛选。</p></div> : <div className="project-flow-list">
          {visible.flows.map((flow) => <article className={flow.requiresBridge ? "bridge" : ""} key={flow.id}>
            <div className="project-flow-route"><b>{flow.publisherProjectName}</b><span>→</span><b>{flow.subscriberProjectName}</b></div>
            <button className="link-button" onClick={() => onOpenProtocolType(flow.typeId)}>{flow.contractName} · {flow.topicPath}</button>
            <div className="project-flow-meta"><span>{projectTopologyStage(flow.topicPath)}</span><span>{flow.transport.toUpperCase()}</span><span>{flow.publicationPeriodMs} ms</span><span>{flow.payloadSize === undefined ? "大小未知" : formatBytes(flow.payloadSize)}</span><span>{formatBandwidth(flow.estimatedBandwidthBps)}</span></div>
          </article>)}
        </div>}
      </section>

      <section className="project-topology-card">
        <header><h3>项目参与者</h3><small>一个生成 Profile 对应一个运行节点</small></header>
        <div className="project-participant-list">
          {visible.participants.length === 0 && <p className="scan-empty">没有匹配的项目参与者。</p>}
          {visible.participants.map((participant) => <article key={participant.id}>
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

function formatBandwidth(value: number): string {
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(2)} MB/s`;
  if (value >= 1024) return `${(value / 1024).toFixed(2)} KB/s`;
  return `${value.toFixed(0)} B/s`;
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
