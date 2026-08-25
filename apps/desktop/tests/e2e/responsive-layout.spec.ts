import { _electron as electron, expect, test, type Page } from "@playwright/test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test.setTimeout(90_000);

async function expectNoRootOverflow(page: Page): Promise<void> {
  const geometry = await page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>(".shell")?.getBoundingClientRect();
    const workspace = document.querySelector<HTMLElement>(".workspace")?.getBoundingClientRect();
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      bodyScrollWidth: document.body.scrollWidth,
      bodyScrollHeight: document.body.scrollHeight,
      shellWidth: shell?.width ?? 0,
      shellHeight: shell?.height ?? 0,
      workspaceWidth: workspace?.width ?? 0
    };
  });
  expect(geometry.shellWidth).toBeLessThanOrEqual(geometry.innerWidth + 1);
  expect(geometry.shellHeight).toBeLessThanOrEqual(geometry.innerHeight + 1);
  expect(geometry.bodyScrollWidth).toBeLessThanOrEqual(geometry.innerWidth + 1);
  expect(geometry.bodyScrollHeight).toBeLessThanOrEqual(geometry.innerHeight + 1);
  expect(geometry.workspaceWidth).toBeGreaterThan(340);
}

async function expectPaneCollapsed(page: Page, selector: ".navigator" | ".inspector"): Promise<void> {
  await expect.poll(
    () => page.locator(selector).evaluate((element) => element.getBoundingClientRect().width),
    { timeout: 2_000 }
  ).toBeLessThan(2);
}

async function expectViewWithinWorkspace(page: Page, selector: string): Promise<void> {
  const geometry = await page.evaluate((viewSelector) => {
    const workspace = document.querySelector<HTMLElement>(".workspace")?.getBoundingClientRect();
    const view = document.querySelector<HTMLElement>(viewSelector)?.getBoundingClientRect();
    return {
      workspaceLeft: workspace?.left ?? 0,
      workspaceRight: workspace?.right ?? 0,
      viewLeft: view?.left ?? 0,
      viewRight: view?.right ?? 0,
      viewWidth: view?.width ?? 0
    };
  }, selector);
  expect(geometry.viewWidth).toBeGreaterThan(0);
  expect(geometry.viewLeft).toBeGreaterThanOrEqual(geometry.workspaceLeft - 1);
  expect(geometry.viewRight).toBeLessThanOrEqual(geometry.workspaceRight + 1);
  await expectNoRootOverflow(page);
}

test("adapts the workbench across wide, laptop, compact, narrow, and short viewports", async () => {
  const desktopRoot = resolve(import.meta.dirname, "../..");
  const sourceFixture = resolve(desktopRoot, "../../fixtures");
  const workspaceRoot = await mkdtemp(join(tmpdir(), "protovault-responsive-e2e-"));
  const appDataRoot = await mkdtemp(join(tmpdir(), "protovault-responsive-e2e-appdata-"));
  await cp(sourceFixture, workspaceRoot, { recursive: true });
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
    const shell = page.locator(".shell");
    const navigator = page.locator(".navigator");
    const inspector = page.locator(".inspector");

    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(shell).toHaveAttribute("data-layout-tier", "wide");
    expect(await navigator.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(280);
    expect(await inspector.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(220);
    await expectNoRootOverflow(page);

    await page.setViewportSize({ width: 1366, height: 768 });
    await expect(shell).toHaveAttribute("data-layout-tier", "standard");
    expect(await navigator.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(280);
    expect(await inspector.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(220);
    await expectNoRootOverflow(page);

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(shell).toHaveAttribute("data-layout-tier", "compact");
    expect(await navigator.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(280);
    await expectPaneCollapsed(page, ".inspector");
    await expect(page.getByRole("button", { name: "展开右侧属性栏" })).toBeVisible();
    await expectNoRootOverflow(page);

    await page.getByRole("button", { name: "网络地图" }).click();
    await expect(page.getByRole("region", { name: "协议网络地图" })).toBeVisible();
    const networkGridColumns = await page.locator(".network-grid").first().evaluate((element) => getComputedStyle(element).gridTemplateColumns);
    expect(networkGridColumns.trim().split(/\s+/)).toHaveLength(1);

    await page.getByRole("button", { name: "Topic 工程" }).click();
    await expect(page.getByRole("region", { name: "Topic 契约工作台" })).toBeVisible();
    const topicGridColumns = await page.locator(".topic-contract-grid").evaluate((element) => getComputedStyle(element).gridTemplateColumns);
    expect(topicGridColumns.trim().split(/\s+/)).toHaveLength(1);
    await expectViewWithinWorkspace(page, ".topic-contracts-view");

    await page.getByRole("button", { name: "关系图谱" }).click();
    await expect(page.getByRole("region", { name: "协议关系图谱" })).toBeVisible();
    await expectViewWithinWorkspace(page, ".graph-view");

    await page.getByRole("button", { name: "源代码管理" }).click();
    await expect(page.getByRole("region", { name: "Git 对比" })).toBeVisible();
    await expectViewWithinWorkspace(page, ".git-diff-empty");

    await page.getByRole("button", { name: "AI 使用助手" }).click();
    await expect(page.getByRole("region", { name: "AI 使用助手" })).toBeVisible();
    await expectViewWithinWorkspace(page, ".assistant-view");

    await page.getByRole("button", { name: "协议工作区" }).click();
    await expectNoRootOverflow(page);

    await page.getByRole("button", { name: "展开右侧属性栏" }).click();
    expect(await inspector.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(220);
    await expectNoRootOverflow(page);

    await page.setViewportSize({ width: 780, height: 700 });
    await expect(shell).toHaveAttribute("data-layout-tier", "narrow");
    await expectPaneCollapsed(page, ".navigator");
    await expectPaneCollapsed(page, ".inspector");
    await expectNoRootOverflow(page);
    await page.getByRole("button", { name: "展开左侧树图" }).click();
    expect(await navigator.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(280);
    await expectNoRootOverflow(page);

    await page.setViewportSize({ width: 1366, height: 640 });
    await expect(shell).toHaveClass(/layout-short/);
    await expect(shell).toHaveAttribute("data-layout-tier", "standard");
    const verticalLayout = await page.evaluate(() => {
      const tree = document.querySelector<HTMLElement>(".tree")?.getBoundingClientRect();
      const dock = document.querySelector<HTMLElement>(".workspace-dock")?.getBoundingClientRect();
      return { treeBottom: tree?.bottom ?? 0, dockTop: dock?.top ?? 0 };
    });
    expect(verticalLayout.treeBottom).toBeLessThanOrEqual(verticalLayout.dockTop + 1);
    await expectNoRootOverflow(page);
  } finally {
    await application.close();
    await rm(workspaceRoot, { recursive: true, force: true });
    await rm(appDataRoot, { recursive: true, force: true });
  }
});
