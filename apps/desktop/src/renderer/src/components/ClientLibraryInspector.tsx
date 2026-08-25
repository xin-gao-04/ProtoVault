import React from "react";
import type { WorkspaceView } from "../../../shared/workspace";

export function ClientLibraryInspector({ workspace, selectedProfileId }: {
  workspace: WorkspaceView;
  selectedProfileId: string | null;
}): React.JSX.Element {
  const profile = workspace.network.clientLibraryProfiles.find((item) => item.id === selectedProfileId);
  const selected = new Set(profile?.topicSelections.map((item) => item.topicId) ?? []);
  const topics = workspace.network.topics.filter((topic) => selected.has(topic.id));
  return <dl><dt>Profile</dt><dd>{profile?.name ?? "新建配置"}</dd><dt>目标节点</dt><dd>{profile?.nodeName ?? "手动集合"}</dd><dt>传输</dt><dd>{profile?.transport.toUpperCase() ?? "ZMQ"}</dd><dt>DataContracts</dt><dd>{topics.length}</dd><dt>发布端</dt><dd className="break">{profile?.publishEndpoint ?? "尚未配置"}</dd><dt>订阅端</dt><dd className="break">{profile?.subscribeEndpoint ?? "尚未配置"}</dd><dt>输出</dt><dd className="break">{profile?.outputDirectory ?? "尚未保存"}</dd></dl>;
}
