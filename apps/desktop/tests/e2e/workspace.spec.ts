import { _electron as electron, expect, test } from "@playwright/test";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

test.setTimeout(90_000);

test("opens the sample workspace and navigates headers and protocol types", async () => {
  const desktopRoot = resolve(import.meta.dirname, "../..");
  const fixtureRoot = resolve(desktopRoot, "../../fixtures");
  const geometryHeader = resolve(fixtureRoot, "radar-workspace/headers/common/geometry.hpp");
  const trackHeader = resolve(fixtureRoot, "radar-workspace/headers/radar/track.hpp");
  const networkConfig = resolve(fixtureRoot, ".protocol/network/network.json");
  const originalGeometryHeader = await readFile(geometryHeader, "utf8");
  const originalTrackHeader = await readFile(trackHeader, "utf8");
  const originalNetworkConfig = await readFile(networkConfig, "utf8").catch(() => null);
  const appDataRoot = await mkdtemp(resolve(tmpdir(), "protovault-e2e-workspace-appdata-"));
  const application = await electron.launch({
    args: ["."],
    cwd: desktopRoot,
    env: {
      ...process.env,
      APPDATA: appDataRoot,
      LOCALAPPDATA: resolve(appDataRoot, "Local"),
      PROTOVAULT_DISABLE_RESTORE: "1",
      PROTOVAULT_SAMPLE_WORKSPACE: fixtureRoot
    }
  });

  try {
    const page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect(page.getByRole("heading", { name: "ProtoVault" })).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "加载示例项目" }).click();
    await expect(page.getByRole("button", { name: "新增数据结构" })).toBeEnabled({ timeout: 20_000 });
    await page.getByRole("button", { name: "工作区设置" }).click();
    const workspaceSettings = page.getByRole("dialog", { name: "工作区设置" });
    await expect(workspaceSettings.getByText("补充依赖路径", { exact: true })).toBeVisible();
    await expect(workspaceSettings.getByRole("textbox", { name: "补充依赖路径" })).toBeVisible();
    await expect(workspaceSettings).toContainText("仅用于解析 Header 的 -I");
    await workspaceSettings.getByRole("button", { name: "关闭设置" }).click();
    await expect(page.getByRole("button", { name: "新增枚举" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "新建 Header 文件" })).toBeEnabled();
    await page.getByRole("button", { name: "Lint", exact: true }).click();
    await expect(page.getByRole("region", { name: "协议报告" })).toContainText("协议 Lint");
    await page.getByRole("button", { name: "关闭报告" }).click();
    await page.getByRole("button", { name: "文档" }).click();
    await expect(page.getByRole("region", { name: "协议报告" })).toContainText(".protocol/reports/protocol-documentation.md");
    await page.getByRole("button", { name: "关闭报告" }).click();
    await expect(page.getByRole("button", { name: "基线 Tag" })).toBeVisible();
    await page.getByRole("button", { name: "版本 Diff" }).click();
    await expect(page.getByRole("region", { name: "协议报告" })).toContainText("版本 Diff");
    await expect(page.getByRole("region", { name: "协议报告" })).toContainText("working-tree");
    await page.getByRole("button", { name: "关闭报告" }).click();
    await page.getByRole("button", { name: "网络地图" }).click();
    const network = page.getByRole("region", { name: "协议网络地图" });
    await expect(network).toBeVisible();
    await expect(page.getByRole("heading", { name: "网络摘要" })).toBeVisible();
    await expect(network.getByRole("heading", { name: "项目订阅发布拓扑" })).toBeVisible();
    await expect(network).toContainText("这里不再维护节点、链路和协议绑定");
    await expect(network.getByRole("button", { name: "打开项目配置" })).toBeVisible();
    await expect(network.getByRole("heading", { name: "拓扑完整性" })).toBeVisible();

    if (process.env.PROTOVAULT_LEGACY_NETWORK_E2E === "1") {
    await network.getByLabel("名称").fill("E2E RadarModel");
    await network.getByLabel("类型").selectOption({ label: "模型节点" });
    await network.getByLabel("主机").fill("sim-host-e2e");
    await network.getByRole("button", { name: "添加节点" }).click();
    await expect(page.getByText("已创建网络节点：E2E RadarModel")).toBeVisible();
    await expect(network.getByRole("row", { name: /E2E RadarModel/ })).toBeVisible();

    await network.getByLabel("名称").fill("E2E TrackService");
    await network.getByLabel("类型").selectOption({ label: "算法服务" });
    await network.getByRole("button", { name: "添加节点" }).click();
    await expect(page.getByText("已创建网络节点：E2E TrackService")).toBeVisible();

    await network.getByLabel("名称").fill("E2E Recorder");
    await network.getByLabel("类型").selectOption({ label: "记录/存储" });
    await network.getByRole("button", { name: "添加节点" }).click();
    await expect(page.getByText("已创建网络节点：E2E Recorder")).toBeVisible();

    await network.getByRole("button", { name: "链路" }).click();
    await network.getByLabel("名称").fill("E2E DDS Link");
    await network.getByLabel("源节点").selectOption({ label: "E2E RadarModel" });
    await network.getByLabel("目标节点").selectOption({ label: "E2E TrackService" });
    await network.getByLabel("传输").selectOption({ label: "DDS" });
    await network.getByLabel("Endpoint").fill("E2E/RadarFrame");
    await network.getByRole("button", { name: "添加链路" }).click();
    await expect(page.getByText("已创建通信链路：E2E DDS Link")).toBeVisible();
    await expect(network.getByRole("row", { name: /E2E DDS Link/ })).toBeVisible();

    await network.getByLabel("名称").fill("E2E Archive Link");
    await network.getByLabel("源节点").selectOption({ label: "E2E RadarModel" });
    await network.getByLabel("目标节点").selectOption({ label: "E2E Recorder" });
    await network.getByLabel("传输").selectOption({ label: "MQ" });
    await network.getByLabel("Endpoint").fill("E2E/RadarArchive");
    await network.getByRole("button", { name: "添加链路" }).click();
    await expect(page.getByText("已创建通信链路：E2E Archive Link")).toBeVisible();

    await network.getByRole("button", { name: "协议绑定" }).click();
    await network.getByLabel("名称").fill("E2E RadarTrack@20Hz");
    await network.getByLabel("链路").selectOption({ label: "E2E DDS Link" });
    await network.getByLabel("协议类型").selectOption({ label: "demo::radar::RadarTrack" });
    await network.getByLabel("频率 Hz").fill("20");
    await network.getByRole("button", { name: "添加绑定" }).click();
    await expect(page.getByText("已创建协议绑定：E2E RadarTrack@20Hz")).toBeVisible();
    await expect(network.getByRole("row", { name: /E2E RadarTrack@20Hz/ })).toContainText("demo::radar::RadarTrack");
    await network.getByRole("button", { name: "demo::radar::RadarTrack" }).click();
    await expect(page.getByRole("button", { name: "切换到 RadarTrack", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "网络地图" }).click();
    await network.getByRole("button", { name: "数据流视角" }).click();
    await expect(network.getByRole("heading", { name: "全量网络" })).toBeVisible();
    await network.getByLabel("名称").fill("E2E Tracking Flow");
    await network.getByLabel("过滤条件").fill("E2E RadarTrack");
    await network.getByLabel("说明").fill("E2E 创建的数据流观察视角");
    await network.getByRole("button", { name: "添加视图" }).click();
    await expect(page.getByText("已创建数据流视图：E2E Tracking Flow")).toBeVisible();
    await expect(network.getByRole("heading", { name: "E2E Tracking Flow" })).toBeVisible();
    await expect(network.getByText("E2E RadarTrack@20Hz")).toBeVisible();
    await network.getByRole("button", { name: "生成视图报告" }).click();
    await expect(page.getByRole("region", { name: "协议报告" })).toContainText("网络数据流报告");
    await expect(page.getByRole("region", { name: "协议报告" })).toContainText("network-flow-");
    await page.getByRole("button", { name: "关闭报告" }).click();
    await network.getByRole("button", { name: "数据流画布" }).click();
    const flowCanvas = network.getByRole("region", { name: "数据流画布" });
    await expect(flowCanvas).toBeVisible();
    await expect(flowCanvas).toContainText("E2E Tracking Flow");
    await expect(flowCanvas).toContainText("E2E DDS Link");
    await expect(flowCanvas).toContainText("E2E RadarModel");
    await expect(flowCanvas).toContainText("E2E TrackService");
    await expect(flowCanvas).toContainText("demo::radar::RadarTrack");
    await flowCanvas.getByLabel("数据流画布视图").selectOption({ label: "全量网络" });
    await expect(flowCanvas.getByRole("heading", { name: "全量网络" })).toBeVisible();
    await expect(flowCanvas.getByRole("button", { name: "生产节点 E2E RadarModel", exact: true })).toHaveCount(1);
    await expect(flowCanvas.getByRole("button", { name: "生产节点 E2E RadarModel", exact: true })).toContainText("发往 2 个节点");
    await expect(flowCanvas.getByRole("button", { name: "消费节点 E2E TrackService", exact: true })).toHaveCount(1);
    await expect(flowCanvas.getByRole("button", { name: "消费节点 E2E Recorder", exact: true })).toHaveCount(1);
    await expect(flowCanvas.locator(".flow-canvas-edge")).toHaveCount(2);
    await network.getByRole("button", { name: "协议绑定" }).click();
    const bindingRow = network.getByRole("row", { name: /E2E RadarTrack@20Hz/ });
    await bindingRow.getByRole("button", { name: "删除" }).click();
    let modal = page.getByRole("dialog", { name: "删除协议绑定" });
    await expect(modal).toContainText("确认删除协议绑定");
    await modal.getByRole("button", { name: "删除绑定" }).click();
    await expect(page.getByText("已删除协议绑定：E2E RadarTrack@20Hz")).toBeVisible();
    await network.getByRole("button", { name: "协议绑定" }).click();
    await network.getByLabel("名称").fill("E2E RadarTrack@15Hz");
    await network.getByLabel("链路").selectOption({ label: "E2E DDS Link" });
    await network.getByLabel("协议类型").selectOption({ label: "demo::radar::RadarTrack" });
    await network.getByLabel("频率 Hz").fill("15");
    await network.getByRole("button", { name: "添加绑定" }).click();
    await expect(page.getByText("已创建协议绑定：E2E RadarTrack@15Hz")).toBeVisible();
    }

    await page.getByRole("button", { name: "关系图谱" }).click();
    const graph = page.getByRole("region", { name: "协议关系图谱" });
    await expect(graph).toBeVisible();
    await expect(page.getByRole("heading", { name: "图谱上下文" })).toBeVisible();
    await expect(page.getByLabel("协议关系图谱画布")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "图谱搜索" })).toBeVisible();
    await expect(graph.getByRole("button", { name: "数据流" })).toHaveCount(0);
    await expect(page.getByLabel("图谱数据流视图")).toHaveCount(0);
    await expect(graph.getByRole("button", { name: "图谱节点 struct RadarTrack" })).toBeVisible();
    await expect(graph.getByRole("button", { name: "图谱节点 struct Vec3" })).toBeVisible();
    await page.getByRole("textbox", { name: "图谱搜索" }).fill("Timestamp");
    await expect(graph.getByRole("button", { name: "图谱节点 struct Timestamp" })).toBeVisible();
    await expect(graph.getByRole("button", { name: "图谱节点 struct RadarTrack" })).toBeVisible();
    await page.getByRole("textbox", { name: "图谱搜索" }).fill("");
    await graph.getByRole("button", { name: "图谱节点 struct Vec3" }).click();
    await expect(page.getByText("影响力")).toBeVisible();
    await expect(page.getByText("布局摘要")).toBeVisible();
    await expect(page.getByRole("heading", { name: "数据流标签" })).toHaveCount(0);
    await graph.getByRole("button", { name: "图谱节点 struct Vec3" }).dblclick();
    await expect(page.getByRole("button", { name: "切换到 Vec3" })).toBeVisible();
    await expect(page.getByRole("button", { name: "切换到 Vec3", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "关系图谱" }).click();
    await expect(page.getByRole("button", { name: "demo::common::Vec3", exact: true })).toBeVisible();
    await graph.getByRole("button", { name: "图谱节点 struct RadarTrack" }).dblclick();
    await expect(page.getByRole("button", { name: "切换到 RadarTrack" })).toBeVisible();
    await page.getByRole("button", { name: "AI 使用助手" }).click();
    const manual = page.getByRole("region", { name: "AI 使用助手" });
    await expect(manual).toContainText("延迟预算");
    await expect(manual).toContainText("Alt");
    await expect(manual).toContainText("Ollama");
    await expect(manual.getByLabel("本地 AI 模型")).toBeVisible();
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByRole("button", { name: "切换到 RadarTrack" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "内存布局" })).toBeVisible();
    await page.keyboard.press("Alt+ArrowRight");
    await expect(manual).toBeVisible();
    await writeFile(geometryHeader, `${originalGeometryHeader}\n// E2E git diff marker\n`, "utf8");
    await page.getByRole("button", { name: "源代码管理" }).click();
    const sourceControl = page.getByRole("region", { name: "源代码管理" });
    await expect(sourceControl).toBeVisible();
    await sourceControl.getByRole("button", { name: "刷新 Git 状态" }).click();
    await expect(sourceControl.getByLabel("Git 提交信息")).toBeVisible();
    await expect(sourceControl.getByRole("button", { name: "提交暂存更改" })).toBeVisible();
    await expect(sourceControl.getByRole("navigation", { name: "Git 文件变化" })).toContainText("Changes");
    const gitHistoryGraph = sourceControl.getByRole("region", { name: "Git 版本流程图" });
    await expect(gitHistoryGraph).toBeVisible();
    await expect(gitHistoryGraph.getByRole("textbox", { name: "搜索 Git 历史" })).toBeVisible();
    await expect(page.getByText("选中提交")).toBeVisible();
    await expect(gitHistoryGraph.getByRole("button", { name: /提交/ }).first()).toBeVisible();
    await expect(gitHistoryGraph.locator(".git-graph-file").first()).toBeVisible();
    await gitHistoryGraph.locator(".git-graph-file").first().click();
    await expect(page.getByRole("region", { name: "Git 文件对比" })).toContainText("COMMIT DIFF");
    await sourceControl.getByRole("button", { name: /geometry\.hpp/ }).first().click();
    await expect(page.getByRole("button", { name: /切换到 geometry\.hpp \(Working Tree\)/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "Git 文件对比" })).toBeVisible();
    await page.getByRole("button", { name: "协议工作区" }).click();
    await page.getByRole("button", { name: "关闭 RadarTrack" }).click();
    const treeBox = await page.locator(".tree").evaluate((element) => element.getBoundingClientRect());
    const dockBox = await page.locator(".workspace-dock").evaluate((element) => element.getBoundingClientRect());
    expect(treeBox.bottom).toBeLessThanOrEqual(dockBox.top + 1);
    await page.getByRole("button", { name: "搜索协议树" }).click();
    await page.getByRole("textbox", { name: "协议树搜索" }).fill("FaultSeverity");
    await expect(page.getByRole("button", { name: "demo::diagnostics::FaultSeverity", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "demo::radar::RadarTrack", exact: true })).toHaveCount(0);
    await page.getByRole("textbox", { name: "协议树搜索" }).fill("trackId");
    await expect(page.getByRole("button", { name: "RadarTrack trackId", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "清空搜索" }).click();
    await expect(page.getByRole("button", { name: "demo::radar::RadarTrack", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "新建 Header 文件" }).click();
    let actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("新建 Header");
    await expect(page.getByLabel("Header 相对路径")).toBeVisible();
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();

    const radarTrack = page.getByRole("button", { name: "demo::radar::RadarTrack", exact: true });
    await expect(radarTrack).toBeVisible();
    await radarTrack.click();
    await expect(page.getByRole("navigation", { name: "工作区标签页" })).toBeVisible();
    await expect(page.getByRole("button", { name: "预览 RadarTrack", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "切换到 RadarTrack" })).toHaveCount(0);
    await radarTrack.dblclick();
    await expect(page.getByRole("button", { name: "切换到 RadarTrack" })).toBeVisible();
    await expect(page.getByRole("button", { name: "预览 RadarTrack", exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "内存布局" })).toBeVisible();
    await page.getByRole("button", { name: "打开 Header radar-workspace/headers/radar/track.hpp" }).dblclick();
    const headerTab = page.getByRole("button", { name: "切换到 track.hpp" });
    await expect(headerTab).toBeVisible();
    await headerTab.click({ button: "right" });
    let tabMenu = page.getByRole("menu", { name: "标签页菜单" });
    await expect(tabMenu).toBeVisible();
    await expect(tabMenu.getByRole("menuitem", { name: "打开文件位置" })).toBeEnabled();
    await expect(tabMenu.getByRole("menuitem", { name: "关闭", exact: true })).toBeEnabled();
    await expect(tabMenu.getByRole("menuitem", { name: "关闭其他标签" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "切换到 RadarTrack" }).click({ button: "right" });
    tabMenu = page.getByRole("menu", { name: "标签页菜单" });
    await expect(tabMenu.getByRole("menuitem", { name: "打开文件位置" })).toBeDisabled();
    await tabMenu.getByRole("menuitem", { name: "关闭右侧标签" }).click();
    await expect(headerTab).toHaveCount(0);
    await expect(page.getByRole("button", { name: "切换到 RadarTrack" })).toBeVisible();
    await expect(page.getByText("Padding")).toBeVisible();
    await expect(page.getByText("字段布局")).toBeVisible();
    await page.keyboard.press("F2");
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("编辑数据结构");
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();
    await radarTrack.click({ button: "right" });
    await expect(page.getByRole("menu", { name: "上下文菜单" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "编辑 Struct" })).toBeVisible();
    await page.getByRole("menuitem", { name: "添加字段" }).click();
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("添加字段");
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();
    await page.getByRole("button", { name: "新增数据结构" }).click();
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("新增数据结构");
    await expect(page.getByLabel("Struct 名称")).toBeVisible();
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();

    await page.getByRole("button", { name: "新增枚举" }).click();
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("新增枚举");
    await expect(page.getByLabel("Enum 名称")).toBeVisible();
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();

    await page.getByRole("button", { name: "编辑 Struct" }).click();
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("编辑数据结构");
    await expect(page.getByLabel("Struct 名称")).toHaveValue("RadarTrack");
    await page.getByRole("button", { name: "demo::radar::RadarDetection", exact: true }).click();
    await expect(page.getByLabel("Struct 名称")).toHaveValue("RadarDetection");
    await expect(page.getByRole("button", { name: "删除 Struct" })).toBeVisible();
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();
    await radarTrack.click();

    await page.locator(".tree-actions").getByRole("button", { name: "添加字段" }).click();
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("添加字段");
    await expect(page.getByRole("textbox", { name: "字段类型", exact: true })).toBeVisible();
    await expect(page.getByLabel("字段名称")).toBeVisible();
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();

    await expect(page.getByRole("cell", { name: "trackId" })).toBeVisible();
    const editor = page.locator(".editor");
    await editor.getByRole("button", { name: "添加字段" }).click();
    await expect(editor.getByLabel("新增字段名称")).toHaveValue("field9");
    await expect(editor.getByRole("textbox", { name: "新增字段类型", exact: true })).toHaveValue("std::uint32_t");
    await editor.getByLabel("新增字段类型 类型索引").click();
    await expect(page.getByRole("button", { name: /基础类型/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /组合类型/ })).toBeVisible();
    await page.getByRole("button", { name: /基础类型/ }).click();
    await expect(page.getByRole("heading", { name: "基础支持类型" })).toBeVisible();
    await page.locator(".field-type-menu button", { hasText: "std::uint16_t" }).click();
    await expect(editor.getByRole("textbox", { name: "新增字段类型", exact: true })).toHaveValue("std::uint16_t");
    await editor.getByRole("textbox", { name: "新增字段类型", exact: true }).fill("std::vector<int>");
    await editor.locator("tr.draft-row").getByRole("button", { name: "保存" }).click();
    await expect(page.getByText("字段类型不在支持范围内")).toBeVisible();
    await editor.locator("tr.draft-row").getByRole("button", { name: "取消" }).click();
    await expect(editor.getByLabel("新增字段名称")).toHaveCount(0);

    const trackIdRow = page.getByRole("row", { name: /trackId/ });
    await trackIdRow.dblclick();
    await expect(trackIdRow.getByLabel("字段名称")).toHaveValue("trackId");
    await expect(trackIdRow.getByRole("textbox", { name: "字段类型", exact: true })).toHaveValue("std::uint32_t");
    await page.keyboard.press("Escape");
    await expect(trackIdRow.getByRole("textbox", { name: "字段类型", exact: true })).toHaveCount(0);

    const timestampRow = page.getByRole("row", { name: /timestamp/ });
    await timestampRow.dblclick();
    await expect(timestampRow.getByLabel("字段名称")).toHaveValue("timestamp");
    await expect(timestampRow.getByRole("textbox", { name: "字段类型", exact: true })).toHaveValue("demo::common::Timestamp");
    await page.keyboard.press("Escape");
    await expect(timestampRow.getByRole("textbox", { name: "字段类型", exact: true })).toHaveCount(0);

    await trackIdRow.click({ button: "right" });
    await page.getByRole("menuitem", { name: "编辑字段" }).click();
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("编辑字段");
    await expect(page.getByLabel("字段名称")).toHaveValue("trackId");
    await expect(page.getByRole("button", { name: "保存修改" })).toBeVisible();
    await expect(page.getByRole("button", { name: "删除字段" })).toBeVisible();
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();
    await expect(page.getByText("扫描 0 · 契约 0 · 拓扑 1")).toBeVisible();
    await expect(page.getByText(/尚未创建项目配置；网络拓扑将在项目选择发布\/订阅 DataContract 后自动出现/)).toBeVisible();
    await expect(page.getByText("__vcrt_va_list_is_reference")).toHaveCount(0);

    await page.getByRole("button", { name: "折叠类型 demo::radar::RadarTrack", exact: true }).click();
    await expect(page.getByRole("button", { name: "RadarTrack trackId" })).toHaveCount(0);
    await page.getByRole("row", { name: /history/ }).click({ modifiers: ["Control"] });
    await expect(page.getByRole("button", { name: "RadarTrack history" })).toBeVisible();
    await page.getByRole("button", { name: "RadarTrack velocity" }).click();
    await page.keyboard.press("F2");
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("编辑字段");
    await expect(page.getByLabel("字段名称")).toHaveValue("velocity");
    await expect(page.getByRole("heading", { name: "当前字段", exact: true })).toBeVisible();
    await expect(page.getByText("Offset", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "RadarTrack confidence" }).click();
    await expect(page.getByLabel("字段名称")).toHaveValue("confidence");
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();
    await expect(page.locator("tr.selected-row").getByRole("cell", { name: "confidence" })).toBeVisible();

    await expect(page.getByRole("button", { name: "目录 radar-workspace", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "目录 headers", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "折叠 Header radar-workspace/headers/radar/track.hpp" }).click();
    await expect(radarTrack).toHaveCount(0);
    await page.getByRole("button", { name: "展开 Header radar-workspace/headers/radar/track.hpp" }).click();
    await expect(radarTrack).toBeVisible();

    await page.getByRole("button", { name: "折叠目录 common" }).click();
    await expect(page.getByRole("button", { name: "打开 Header radar-workspace/headers/common/geometry.hpp" })).toHaveCount(0);
    await page.getByRole("button", { name: "展开目录 common" }).click();
    await expect(page.getByRole("button", { name: "打开 Header radar-workspace/headers/common/geometry.hpp" })).toBeVisible();

    await page.getByRole("button", { name: "demo::radar::RadarTrack", exact: true }).click();
    await editor.getByText("demo::common::Timestamp").click({ modifiers: ["Control"] });
    await expect(page.getByRole("heading", { name: "Timestamp" })).toBeVisible();
    await page.getByRole("button", { name: "demo::radar::RadarTrack", exact: true }).click();

    const navigatorWidthBefore = await page.locator(".navigator").evaluate((element) => element.getBoundingClientRect().width);
    const leftResizer = page.getByRole("separator", { name: "调整左侧树栏宽度" });
    const leftBox = await leftResizer.boundingBox();
    if (!leftBox) throw new Error("Missing left resize handle");
    const leftStartX = leftBox.x + leftBox.width / 2;
    const leftDelta = navigatorWidthBefore > 300 ? -70 : 70;
    await page.mouse.move(leftStartX, leftBox.y + 40);
    await page.mouse.down();
    await page.mouse.move(leftStartX + leftDelta, leftBox.y + 40);
    await page.mouse.up();
    const navigatorWidthAfter = await page.locator(".navigator").evaluate((element) => element.getBoundingClientRect().width);
    expect(Math.abs(navigatorWidthAfter - navigatorWidthBefore)).toBeGreaterThan(30);
    expect(Math.sign(navigatorWidthAfter - navigatorWidthBefore)).toBe(Math.sign(leftDelta));

    const inspectorWidthBefore = await page.locator(".inspector").evaluate((element) => element.getBoundingClientRect().width);
    const rightResizer = page.getByRole("separator", { name: "调整属性栏宽度" });
    const rightBox = await rightResizer.boundingBox();
    if (!rightBox) throw new Error("Missing right resize handle");
    const rightStartX = rightBox.x + rightBox.width / 2;
    const rightDelta = inspectorWidthBefore > 240 ? 60 : -60;
    await page.mouse.move(rightStartX, rightBox.y + 40);
    await page.mouse.down();
    await page.mouse.move(rightStartX + rightDelta, rightBox.y + 40);
    await page.mouse.up();
    const inspectorWidthAfter = await page.locator(".inspector").evaluate((element) => element.getBoundingClientRect().width);
    expect(Math.abs(inspectorWidthAfter - inspectorWidthBefore)).toBeGreaterThan(30);
    expect(Math.sign(inspectorWidthAfter - inspectorWidthBefore)).toBe(-Math.sign(rightDelta));

    await page.getByRole("button", { name: "打开 Header radar-workspace/headers/radar/track.hpp" }).click();
    await expect(page.getByRole("button", { name: "预览 track.hpp", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "打开 Header radar-workspace/headers/radar/track.hpp" }).dblclick();
    await expect(page.getByRole("button", { name: "切换到 track.hpp" })).toBeVisible();
    await expect(page.getByLabel("Header 源码")).toHaveValue(/struct RadarTrack/);
    await expect(page.locator(".source-highlight .cpp-keyword", { hasText: "struct" }).first()).toBeVisible();
    await expect(page.getByText("源码已同步")).toBeVisible();
    await expect(page.getByRole("button", { name: "保存源码" })).toBeDisabled();
    await page.getByRole("button", { name: "Header 操作" }).click();
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("编辑 Header");
    await expect(page.getByLabel("Header 相对路径")).toHaveValue("radar-workspace/headers/radar/track.hpp");
    await page.getByRole("button", { name: "打开 Header radar-workspace/headers/common/time.hpp" }).click();
    await expect(page.getByLabel("Header 相对路径")).toHaveValue("radar-workspace/headers/common/time.hpp");
    await expect(page.getByRole("button", { name: "删除 Header" })).toBeVisible();
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();
    await page.getByRole("button", { name: "打开 Header radar-workspace/headers/radar/track.hpp" }).click();
    await page.getByRole("button", { name: "打开 Header radar-workspace/headers/radar/track.hpp" }).click({ button: "right" });
    await expect(page.getByRole("menu", { name: "上下文菜单" })).toBeVisible();
    await page.getByRole("menuitem", { name: "编辑 Header" }).click();
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("编辑 Header");
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();

    await page.getByRole("button", { name: "demo::common::CoordinateFrame", exact: true }).click();
    await expect(page.getByRole("cell", { name: "ECEF" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "2", exact: true })).toBeVisible();
    await page.keyboard.press("F2");
    actionPanel = page.getByRole("region", { name: "结构化编辑" });
    await expect(actionPanel).toContainText("编辑枚举");
    await expect(page.getByLabel("Enum 名称")).toHaveValue("CoordinateFrame");
    await actionPanel.getByRole("button", { name: "关闭", exact: true }).click();

    await editor.getByRole("button", { name: "添加枚举项" }).click();
    await expect(editor.getByLabel("新增枚举项名称")).toBeVisible();
    await expect(editor.getByLabel("新增枚举值")).toBeVisible();
    await editor.locator("tr.draft-row").getByRole("button", { name: "取消" }).click();

    const ecefRow = page.getByRole("row", { name: /ECEF/ });
    const tabStrip = page.getByRole("navigation", { name: "工作区标签页" });
    await ecefRow.dblclick();
    await expect(ecefRow.getByLabel("枚举项名称")).toHaveValue("ECEF");
    await expect(ecefRow.getByLabel("枚举值")).toHaveValue("2");
    await ecefRow.getByLabel("枚举值").fill("bad");
    await page.keyboard.press("Control+S");
    await expect(page.getByText("枚举值必须是整数，或留空使用自动编号")).toBeVisible();
    await expect(ecefRow.getByLabel("枚举值")).toHaveValue("bad");
    await ecefRow.getByLabel("枚举值").fill("22");
    await expect(tabStrip.getByRole("button", { name: /CoordinateFrame 未保存/ })).toBeVisible();
    const editorBox = await editor.boundingBox();
    if (!editorBox) throw new Error("Missing editor box");
    await page.mouse.click(editorBox.x + 20, editorBox.y + editorBox.height - 20);
    let modal = page.getByRole("dialog", { name: "保存当前行？" });
    await expect(modal).toContainText("当前行存在未保存的结构化更改");
    await modal.getByRole("button", { name: "保存当前行" }).click();
    await expect(page.getByText("已保存枚举项：ECEF")).toBeVisible();
    await expect(ecefRow.getByLabel("枚举值")).toHaveCount(0);

    const noteText = `测试坐标系枚举项注释 CtrlS ${Date.now()}`;
    await ecefRow.getByRole("textbox", { name: "ECEF 枚举项注释" }).fill(noteText);
    await expect(tabStrip.getByRole("button", { name: /CoordinateFrame 未保存/ })).toBeVisible();
    await page.keyboard.press("Control+S");
    await expect(page.getByText("注释已同步到 Header 和 .protocol/meta/metadata.json")).toBeVisible();
    await expect(tabStrip.getByRole("button", { name: /^(预览|切换到) CoordinateFrame$/ })).toBeVisible();
    await expect.poll(async () => readFile(geometryHeader, "utf8")).toContain(noteText);

    await page.getByRole("button", { name: "demo::common::Vec3", exact: true }).click();
    const zRow = editor.getByRole("row", { name: /^z\s+double/ });
    await zRow.click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "删除字段" })).toBeVisible();
    await page.getByRole("menuitem", { name: "删除字段" }).click();
    modal = page.getByRole("dialog", { name: "删除字段" });
    await expect(modal).toContainText("确认删除字段");
    await modal.getByRole("button", { name: "删除字段" }).click();
    await expect(page.getByText("已删除字段：z")).toBeVisible();
    await expect(editor.getByRole("row", { name: /^z\s+double/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Vec3 y" }).click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "删除字段" })).toBeVisible();
    await page.getByRole("menuitem", { name: "删除字段" }).click();
    modal = page.getByRole("dialog", { name: "删除字段" });
    await expect(modal).toContainText("确认删除字段");
    await modal.getByRole("button", { name: "删除字段" }).click();
    await expect(page.getByText("已删除字段：y")).toBeVisible();
    await expect(editor.getByRole("row", { name: /^y\s+double/ })).toHaveCount(0);
  } finally {
    await application.close();
    await rm(appDataRoot, { recursive: true, force: true });
    for (const entry of await readdir(resolve(fixtureRoot, "radar-workspace/headers/common"))) {
      if (entry.startsWith(".geometry.hpp.") && entry.endsWith(".tmp")) {
        await rm(resolve(fixtureRoot, "radar-workspace/headers/common", entry), { force: true });
      }
    }
    await writeFile(geometryHeader, originalGeometryHeader, "utf8");
    await writeFile(trackHeader, originalTrackHeader, "utf8");
    if (originalNetworkConfig === null) {
      await rm(resolve(fixtureRoot, ".protocol/network"), { recursive: true, force: true });
    } else {
      await writeFile(networkConfig, originalNetworkConfig, "utf8");
    }
  }
});
