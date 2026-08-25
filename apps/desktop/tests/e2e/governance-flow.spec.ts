import { _electron as electron, expect, test } from "@playwright/test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test.setTimeout(60_000);

test("guides protocol governance, filters derived topology, and keeps AI explain-only", async () => {
  const desktopRoot = resolve(import.meta.dirname, "../..");
  const sourceWorkspace = resolve(desktopRoot, "../../examples/josim-gateway-workspace");
  const workspaceRoot = await mkdtemp(join(tmpdir(), "protovault-governance-e2e-"));
  const appDataRoot = await mkdtemp(join(tmpdir(), "protovault-governance-e2e-appdata-"));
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
    const guide = page.getByRole("region", { name: "协议治理团队入门" });
    await expect(guide).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("note")).toContainText("不代表 AFSIM 文件格式、官方模型或二进制兼容");
    await guide.getByRole("button", { name: /治理 DataContract/ }).click();
    await expect(page.getByRole("region", { name: "Topic 契约工作台" })).toBeVisible();

    await page.getByRole("button", { name: "网络地图", exact: true }).click();
    const topology = page.getByRole("region", { name: "协议网络地图" });
    await expect(topology.getByText("显示 31 / 31 条流", { exact: true })).toBeVisible();
    await topology.getByRole("textbox", { name: "搜索拓扑数据流" }).fill("damage");
    await expect(topology.getByText("显示 4 / 31 条流", { exact: true })).toBeVisible();
    await expect(topology.locator(".topology-diagnostics li.error")).toHaveCount(0);
    await expect(topology.locator(".topology-diagnostics li.warning")).toHaveCount(3);

    await topology.getByRole("button", { name: "AI 解释告警" }).click();
    const assistant = page.getByRole("region", { name: "AI 使用助手" });
    await expect(assistant).toContainText("只解释、诊断和建议，不修改 DataContract、Header 或项目配置");
    await expect(assistant.getByLabel("向 ProtoVault 助手提问")).toHaveValue(/当前项目拓扑的 3 条完整性告警/);
    await expect(assistant.getByText("运行程序", { exact: true })).toBeVisible({ timeout: 10_000 });
  } finally {
    await application.close();
    await rm(workspaceRoot, { recursive: true, force: true });
    await rm(appDataRoot, { recursive: true, force: true });
  }
});
