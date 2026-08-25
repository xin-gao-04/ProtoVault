import { _electron as electron, expect, test } from "@playwright/test";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test.setTimeout(90_000);

test("loads real JOSim Topic contracts and generates a Gateway project from the UI", async () => {
  const josimRoot = "D:\\code\\josim";
  test.skip(!existsSync(join(josimRoot, "cmake", "FindJOSim.cmake")), "Local JOSim SDK is not available.");

  const desktopRoot = resolve(import.meta.dirname, "../..");
  const sourceWorkspace = resolve(desktopRoot, "../../examples/josim-gateway-workspace");
  const workspaceRoot = await mkdtemp(join(tmpdir(), "protovault-josim-e2e-"));
  const appDataRoot = await mkdtemp(join(tmpdir(), "protovault-josim-e2e-appdata-"));
  await cp(sourceWorkspace, workspaceRoot, { recursive: true });
  const application = await electron.launch({
    args: ["."],
    cwd: desktopRoot,
    env: {
      ...process.env,
      APPDATA: appDataRoot,
      LOCALAPPDATA: resolve(appDataRoot, "Local"),
      PROTOVAULT_DISABLE_RESTORE: "1",
      PROTOVAULT_SAMPLE_WORKSPACE: workspaceRoot
    }
  });

  try {
    const page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "加载示例项目" }).click();
    await expect(page.getByRole("button", { name: "Topic 工程" })).toBeEnabled({ timeout: 20_000 });

    await page.getByRole("button", { name: "搜索协议树" }).click();
    await page.getByRole("textbox", { name: "协议树搜索" }).fill("WeaponLaunchCommand");
    await page.getByRole("button", { name: "afsim_demo::WeaponLaunchCommand", exact: true }).click();
    const launchEditor = page.getByRole("region", { name: "WeaponLaunchCommand 注释编辑" });
    await expect(launchEditor).toContainText("确定性快照");
    await expect(page.getByRole("row", { name: /engagement_id.*相同的交战编号/ })).toBeVisible();
    await page.getByRole("textbox", { name: "协议树搜索" }).fill("MQMSG_RealTimeRun");
    await page.getByRole("button", { name: "josim::MQMSG_RealTimeRun", exact: true }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "创建 Topic 契约…" }).click();
    const topicStudio = page.getByRole("region", { name: "Topic 契约工作台" });
    await expect(topicStudio.getByRole("heading", { name: "编辑 Topic 契约" })).toBeVisible();
    await expect(page.getByText(/该数据结构已经绑定.*已打开现有契约/)).toBeVisible();
    await page.getByRole("button", { name: "新建 DataContract" }).click();
    await expect(topicStudio.getByRole("heading", { name: "创建 Topic 契约" })).toBeVisible();
    const typeSelect = topicStudio.getByLabel("Topic 数据结构", { exact: true });
    const realTimeRunTypeId = await typeSelect.locator("option", { hasText: "josim::MQMSG_RealTimeRun" }).getAttribute("value");
    expect(realTimeRunTypeId).toBeTruthy();
    await typeSelect.selectOption(realTimeRunTypeId!);
    await expect(typeSelect).toContainText("josim::MQMSG_RealTimeRun");

    await expect(page.getByRole("button", { name: /新 Topic 契约.*未保存草稿/ })).toBeVisible();
    await topicStudio.getByLabel("Topic 名称").fill("Recoverable Topic");
    await topicStudio.getByLabel("Topic 路径").fill("$RTRun");
    await page.getByRole("tab", { name: "项目生成" }).click();
    const unsavedDialog = page.getByRole("dialog", { name: "Topic 契约尚未保存" });
    await expect(unsavedDialog).toBeVisible();
    await unsavedDialog.getByRole("button", { name: "取消" }).click();
    await expect(topicStudio.getByLabel("Topic 名称")).toHaveValue("Recoverable Topic");
    await topicStudio.getByRole("button", { name: "创建 Topic" }).click();
    await expect(page.getByText("Topic 路径已存在：$RTRun")).toBeVisible();
    await expect(topicStudio.getByLabel("Topic 名称")).toHaveValue("Recoverable Topic");
    await expect(topicStudio.getByLabel("Topic 路径")).toHaveValue("$RTRun");
    await topicStudio.getByLabel("Topic 路径").fill("$Recovery");
    await page.keyboard.press("Control+s");
    await expect(page.getByRole("button", { name: /Recoverable Topic.*\$Recovery/ })).toBeVisible();

    await page.getByRole("tab", { name: "项目生成" }).click();
    const codegen = page.getByRole("region", { name: "JOSim Gateway 生成工作台" });
    await expect(codegen.getByRole("heading", { name: "编辑生成配置" })).toBeVisible();
    await page.getByRole("button", { name: "新建 Gateway Profile" }).click();
    await expect(codegen.getByRole("heading", { name: "创建 Gateway 工程" })).toBeVisible();
    await expect(page.getByRole("button", { name: /新 Gateway Profile.*未保存草稿/ })).toBeVisible();
    await expect(page.getByText("已切换到新的 Gateway Profile 草稿，请填写配置后保存。")).toBeVisible();
    await expect(codegen.getByLabel("Profile 名称")).toHaveValue("JOSim Topic Gateway");
    await codegen.getByLabel("Profile 名称").fill("Unsaved Gateway Draft");
    await page.getByRole("button", { name: /Realtime Control Gateway.*josim_realtime_gateway/ }).click();
    const profileUnsavedDialog = page.getByRole("dialog", { name: "Gateway Profile 尚未保存" });
    await expect(profileUnsavedDialog).toBeVisible();
    await profileUnsavedDialog.getByRole("button", { name: "取消" }).click();
    await expect(codegen.getByLabel("Profile 名称")).toHaveValue("Unsaved Gateway Draft");
    await page.getByRole("button", { name: /Realtime Control Gateway.*josim_realtime_gateway/ }).click();
    await profileUnsavedDialog.getByRole("button", { name: "放弃并切换" }).click();
    await expect(codegen.getByRole("heading", { name: "编辑生成配置" })).toBeVisible();
    await expect(codegen).toContainText("$RTRun");
    await expect(codegen).toContainText("$RTStop");
    await expect(codegen).toContainText("$Ping");
    await codegen.getByLabel("JOSim 根目录").fill(josimRoot);
    await codegen.getByRole("button", { name: "预检查" }).click();
    await expect(codegen.getByText("可以生成", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(codegen).toContainText("3 Topics · 接收 2 · 发布 1");
    await codegen.getByRole("button", { name: "生成 CMake 工程" }).click();
    await expect(page.getByText(/已生成 \d+ 个文件/)).toBeVisible({ timeout: 20_000 });

    await page.getByRole("button", { name: "网络地图" }).click();
    const topology = page.getByRole("region", { name: "协议网络地图" });
    await expect(topology.getByRole("heading", { name: "项目订阅发布拓扑" })).toBeVisible();
    const participants = topology.locator(".project-participant-list");
    await expect(participants.locator("article", { hasText: "AFSIM Scenario and C2 Controller" })).toBeVisible();
    await expect(participants.locator("article", { hasText: "AFSIM Air Entity and Sensor Model" })).toBeVisible();
    await expect(participants.locator("article", { hasText: "AFSIM Ground Target Model" })).toBeVisible();
    await expect(participants.locator("article", { hasText: "AFSIM Multi Domain Track Processor" })).toBeVisible();
    await expect(participants.locator("article", { hasText: "AFSIM Weapon and Engagement Model" })).toBeVisible();
    await expect(participants.locator("article", { hasText: "AFSIM Damage Assessment Model" })).toBeVisible();
    await expect(topology.getByRole("button", { name: /AFSIM Air Entity State/ }).first()).toBeVisible();
    await expect(topology.getByRole("button", { name: /AFSIM Engagement Result/ }).first()).toBeVisible();
    await expect(topology.getByRole("button", { name: "添加节点" })).toHaveCount(0);

    await page.getByRole("button", { name: "Topic 工程" }).click();
    await page.getByRole("tab", { name: "DataContract" }).click();
    await expect(page.getByRole("button", { name: /AFSIM Damage Assessment.*damage_assessment.*approved.*afsim\/assessment\/damage/ })).toBeVisible();
    await page.getByRole("tab", { name: "C 客户端库" }).click();
    await page.getByRole("button", { name: /AFSIM Scenario and C2 Controller.*17 DataContracts/ }).click();
    const clientCodegen = page.getByRole("region", { name: "C 客户端库生成工作台" });
    await expect(clientCodegen).toContainText("weapon_launch_command");
    await expect(clientCodegen).toContainText("damage_assessment");
    await clientCodegen.getByRole("button", { name: "预检查" }).click();
    await expect(clientCodegen.getByText("可以生成", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(clientCodegen).toContainText("接收 8 · 发布 9");
    await clientCodegen.getByRole("button", { name: "生成并运行 Mock 回归" }).click();
    await expect(clientCodegen.getByText("交付验收通过", { exact: true })).toBeVisible({ timeout: 60_000 });

    const outputRoot = join(workspaceRoot, "generated", "protovault", "realtime-gateway");
    expect(await readFile(join(outputRoot, "CMakeLists.txt"), "utf8")).toContain("JOSim::Gateway");
    expect(await readFile(join(outputRoot, "generated", "include", "protovault", "topic_contracts.hpp"), "utf8")).toContain("MQMSG_RealTimeRun");
    expect(await readFile(join(outputRoot, "processor", "user", "topic_handlers.cpp"), "utf8")).toContain("OnJOSimRealTimeRun");
    const clientHeader = await readFile(join(workspaceRoot, "generated", "protovault", "afsim-controller", "include", "afsim_ctrl_topics.h"), "utf8");
    expect(clientHeader).toContain("afsim_ctrl_set_weapon_launch_command");
    expect(clientHeader).toContain("afsim_ctrl_get_damage_assessment");
  } finally {
    await application.close();
    await rm(workspaceRoot, { recursive: true, force: true });
    await rm(appDataRoot, { recursive: true, force: true });
  }
});
