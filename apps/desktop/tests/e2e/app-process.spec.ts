import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

test.setTimeout(90_000);

async function createProcessWorkspace(prefix: string): Promise<{ root: string; headerPath: string }> {
  const root = await mkdtemp(resolve(tmpdir(), prefix));
  await mkdir(resolve(root, "headers", "process"), { recursive: true });
  await mkdir(resolve(root, "empty-folder"), { recursive: true });
  const headerPath = resolve(root, "headers", "process", "process_packet.hpp");
  await writeFile(headerPath, `#pragma once
#include <cstdint>
namespace demo::process {
struct ProcessPacket {
  std::uint32_t id;
  std::uint16_t sequence;
};
}
`, "utf8");
  return { root, headerPath };
}

async function launchDesktop(env: NodeJS.ProcessEnv): Promise<ElectronApplication> {
  const desktopRoot = resolve(import.meta.dirname, "../..");
  const mergedEnv = Object.fromEntries(
    Object.entries({ ...process.env, ...env }).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  );
  return electron.launch({
    args: ["."],
    cwd: desktopRoot,
    env: mergedEnv
  });
}

test("app process hides native chrome, scans sample workspace, runs lint, rescans, and reports external file changes", async () => {
  const workspace = await createProcessWorkspace("protovault-e2e-process-");
  const application = await launchDesktop({
    PROTOVAULT_DISABLE_RESTORE: "1",
    PROTOVAULT_SAMPLE_WORKSPACE: workspace.root
  });

  try {
    const page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByRole("heading", { name: "ProtoVault" })).toBeVisible({ timeout: 15_000 });

    const processState = await application.evaluate(({ BrowserWindow, Menu }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return {
        applicationMenuHidden: Menu.getApplicationMenu() === null,
        menuBarVisible: window?.isMenuBarVisible(),
        minimumSize: window?.getMinimumSize()
      };
    });
    expect(processState.applicationMenuHidden).toBe(true);
    expect(processState.menuBarVisible).toBe(false);
    expect(processState.minimumSize).toEqual([960, 640]);

    await page.getByRole("button", { name: "加载示例项目" }).click();
    await expect(page.getByRole("button", { name: "新增数据结构" })).toBeEnabled({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "demo::process::ProcessPacket", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "重新扫描当前工作区" })).toBeEnabled();

    await page.getByRole("button", { name: "问题面板 / 运行 Lint" }).click();
    await expect(page.getByRole("region", { name: "协议报告" })).toContainText("协议 Lint");
    await page.getByRole("button", { name: "关闭报告" }).click();

    await page.getByRole("button", { name: "重新扫描当前工作区" }).click();
    await expect(page.getByRole("button", { name: "demo::process::ProcessPacket", exact: true })).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(2_800);

    const before = await readFile(workspace.headerPath, "utf8");
    await writeFile(workspace.headerPath, `${before}\n// external process edit\n`, "utf8");
    const externalChangePanel = page.getByRole("region", { name: "外部修改冲突" });
    await expect(externalChangePanel).toBeVisible({ timeout: 8_000 });
    await expect(externalChangePanel).toContainText("process/process_packet.hpp");
    await externalChangePanel.getByRole("button", { name: "导入磁盘版本" }).click();
    await expect(externalChangePanel).toHaveCount(0);
    await expect(page.getByRole("button", { name: "demo::process::ProcessPacket", exact: true })).toBeVisible({ timeout: 20_000 });
  } finally {
    await application.close();
    await rm(workspace.root, { recursive: true, force: true });
  }
});

test("field clipboard supports batch cross-struct paste and drag reorder persists to the header", async () => {
  const workspace = await createProcessWorkspace("protovault-e2e-copy-reorder-");
  await writeFile(workspace.headerPath, `#pragma once
#include <cstdint>
namespace demo::process {
/// @brief Source packet
struct ProcessPacket {
  std::uint32_t id = 7; // Stable ID
  std::uint16_t flags; // Status flags
  std::uint16_t sequence; // Sequence number
};
/// @brief Paste target
struct TargetPacket {
  float marker = 1.0F; // Target marker
};
}
`, "utf8");
  const application = await launchDesktop({
    PROTOVAULT_DISABLE_RESTORE: "1",
    PROTOVAULT_SAMPLE_WORKSPACE: workspace.root
  });

  try {
    const page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "加载示例项目" }).click();
    await page.getByRole("button", { name: "demo::process::ProcessPacket", exact: true }).click();
    await expect(page.getByRole("heading", { name: "ProcessPacket", exact: true })).toBeVisible({ timeout: 20_000 });

    await page.getByRole("checkbox", { name: "选择字段 id" }).check();
    await page.getByRole("checkbox", { name: "选择字段 sequence" }).click({ modifiers: ["Shift"] });
    await page.getByRole("button", { name: "复制字段 (3)" }).click();

    await page.getByRole("button", { name: "demo::process::TargetPacket", exact: true }).click();
    await page.getByRole("button", { name: "粘贴字段 (3)" }).click();
    await expect(page.getByRole("checkbox", { name: "选择字段 id" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("textbox", { name: "id 字段注释" })).toHaveValue("Stable ID");
    await expect(page.getByRole("textbox", { name: "sequence 字段注释" })).toHaveValue("Sequence number");

    await page.getByRole("button", { name: "拖动字段 id" }).dragTo(page.getByRole("button", { name: "拖动字段 marker" }));
    await expect.poll(async () => {
      const content = await readFile(workspace.headerPath, "utf8");
      return content.indexOf("std::uint32_t id") < content.indexOf("float marker");
    }, { timeout: 20_000 }).toBe(true);

    await page.getByRole("button", { name: "拖动结构体 demo::process::TargetPacket" }).dragTo(
      page.getByRole("button", { name: "拖动结构体 demo::process::ProcessPacket" })
    );
    await expect.poll(async () => {
      const content = await readFile(workspace.headerPath, "utf8");
      return content.indexOf("struct TargetPacket") < content.indexOf("struct ProcessPacket");
    }, { timeout: 20_000 }).toBe(true);

    const content = await readFile(workspace.headerPath, "utf8");
    expect(content).toContain("std::uint32_t id = 7; // Stable ID");
    expect(content).toContain("std::uint16_t flags; // Status flags");
    expect(content).toContain("std::uint16_t sequence; // Sequence number");
    expect(content.indexOf("/// @brief Paste target")).toBeLessThan(content.indexOf("struct TargetPacket"));
  } finally {
    await application.close();
    await rm(workspace.root, { recursive: true, force: true });
  }
});

test("app process persists and restores the last workspace across restarts", async () => {
  const workspace = await createProcessWorkspace("protovault-e2e-restore-workspace-");
  const appDataRoot = await mkdtemp(resolve(tmpdir(), "protovault-e2e-appdata-"));

  let application: ElectronApplication | null = null;
  try {
    application = await launchDesktop({
      APPDATA: appDataRoot,
      PROTOVAULT_SAMPLE_WORKSPACE: workspace.root
    });
    let page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByRole("button", { name: "加载示例项目" })).toBeEnabled({ timeout: 15_000 });
    await page.getByRole("button", { name: "加载示例项目" }).click();
    await expect(page.getByRole("button", { name: "新增数据结构" })).toBeEnabled({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "demo::process::ProcessPacket", exact: true })).toBeVisible();
    await application.close();
    application = null;

    application = await launchDesktop({
      APPDATA: appDataRoot
    });
    let restoreStderr = "";
    application.process().stderr?.on("data", (chunk) => { restoreStderr += String(chunk); });
    page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByRole("button", { name: "新增数据结构" })).toBeEnabled({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "demo::process::ProcessPacket", exact: true })).toBeVisible();
    expect(restoreStderr).not.toContain("AbortError");
  } finally {
    if (application) await application.close();
    await rm(workspace.root, { recursive: true, force: true });
    await rm(appDataRoot, { recursive: true, force: true });
  }
});

test("workspace settings add, persist, validate, and remove an additional include path", async () => {
  const workspace = await createProcessWorkspace("protovault-e2e-include-settings-workspace-");
  const dependencyRoot = await mkdtemp(resolve(tmpdir(), "protovault-e2e-include-settings-dependency-"));
  const application = await launchDesktop({
    PROTOVAULT_DISABLE_RESTORE: "1",
    PROTOVAULT_SAMPLE_WORKSPACE: workspace.root
  });

  try {
    await writeFile(resolve(dependencyRoot, "external_types.hpp"), `#pragma once
namespace external { struct ExternalType { int value; }; }
`, "utf8");
    await writeFile(workspace.headerPath, `#pragma once
#include <external_types.hpp>
namespace demo::process { struct ProcessPacket { external::ExternalType value; }; }
`, "utf8");

    const page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByRole("heading", { name: "ProtoVault" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "加载示例项目" }).click();
    await expect(page.getByRole("button", { name: "工作区设置" })).toBeEnabled({ timeout: 20_000 });
    await page.getByRole("button", { name: "工作区设置", exact: true }).click();

    const settings = page.getByRole("dialog", { name: "工作区设置" });
    const includePathInput = settings.getByRole("textbox", { name: "补充依赖路径" });
    await includePathInput.fill(resolve(workspace.root, "missing-include"));
    await settings.getByRole("button", { name: "添加补充依赖路径" }).click();
    await expect(page.getByText(/补充依赖路径不存在或不是目录/)).toBeVisible();
    await expect(settings.locator(".include-path-row")).toHaveCount(0);

    await includePathInput.fill(dependencyRoot);
    await settings.getByRole("button", { name: "添加补充依赖路径" }).click();
    await expect(settings.locator(".include-path-row code")).toHaveText(dependencyRoot, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "demo::process::ProcessPacket", exact: true })).toBeVisible();
    await expect.poll(async () => {
      const record = JSON.parse(await readFile(resolve(workspace.root, ".protocol", "workspace.json"), "utf8")) as {
        settings?: { additionalIncludePaths?: string[] };
      };
      return record.settings?.additionalIncludePaths ?? [];
    }).toEqual([dependencyRoot]);

    await settings.getByRole("button", { name: `移除补充依赖路径 ${dependencyRoot}` }).click();
    await expect(settings.locator(".include-path-row")).toHaveCount(0, { timeout: 20_000 });
    await expect.poll(async () => {
      const record = JSON.parse(await readFile(resolve(workspace.root, ".protocol", "workspace.json"), "utf8")) as {
        settings?: { additionalIncludePaths?: string[] };
      };
      return record.settings?.additionalIncludePaths ?? [];
    }).toEqual([]);
  } finally {
    await application.close();
    await rm(workspace.root, { recursive: true, force: true });
    await rm(dependencyRoot, { recursive: true, force: true });
  }
});

test("folder context creation keeps the selected directory", async () => {
  const workspace = await createProcessWorkspace("protovault-e2e-folder-create-");
  const application = await launchDesktop({
    PROTOVAULT_DISABLE_RESTORE: "1",
    PROTOVAULT_SAMPLE_WORKSPACE: workspace.root
  });
  try {
    const page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "加载示例项目" }).click();
    const folder = page.getByRole("button", { name: "目录 empty-folder", exact: true });
    await expect(folder).toBeVisible({ timeout: 20_000 });
    await folder.click({ button: "right" });
    await page.getByRole("menuitem", { name: "在此目录新建 Header" }).click();
    const pathInput = page.getByRole("textbox", { name: "Header 相对路径" });
    await expect(pathInput).toHaveValue(/empty-folder\/new_protocol_\d+\.hpp/);
    await pathInput.fill("empty-folder/nested/generated.hpp");
    await page.getByRole("button", { name: "创建 Header" }).click();
    await expect(page.getByRole("button", { name: "打开 Header empty-folder/nested/generated.hpp" })).toBeVisible({ timeout: 20_000 });
    expect(await readFile(resolve(workspace.root, "empty-folder", "nested", "generated.hpp"), "utf8"))
      .toContain("#ifndef PROTOVAULT_EMPTY_FOLDER_NESTED_GENERATED_HPP");
  } finally {
    await application.close();
    await rm(workspace.root, { recursive: true, force: true });
  }
});

test("workspace encoding tool converts GBK comments before Clang parsing", async () => {
  const workspace = await createProcessWorkspace("protovault-e2e-gbk-convert-");
  const gbkContent = Buffer.concat([
    Buffer.from("#pragma once\nnamespace demo::process {\n/// ", "ascii"),
    Buffer.from("d6d0cec4d0add2e9", "hex"),
    Buffer.from("\nstruct ProcessPacket { unsigned short code; };\n}\n", "ascii")
  ]);
  await writeFile(workspace.headerPath, gbkContent);
  const application = await launchDesktop({
    PROTOVAULT_DISABLE_RESTORE: "1",
    PROTOVAULT_SAMPLE_WORKSPACE: workspace.root
  });
  try {
    const page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "加载示例项目" }).click();
    await page.getByRole("button", { name: "打开 Header headers/process/process_packet.hpp" }).dblclick();
    await expect(page.getByLabel("Header 源码")).toHaveAttribute("readonly", "");
    await expect(page.getByText("需先转换编码")).toBeVisible();
    await page.getByRole("button", { name: "工作区设置", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "工作区设置" });
    await expect(settings.getByRole("region", { name: "Header 文件编码" })).toContainText("GBK/GB18030 1");
    await settings.getByRole("button", { name: "批量转为 UTF-8" }).click();
    await page.getByRole("dialog", { name: "批量转换 Header 编码" }).getByRole("button", { name: "转换并重新扫描" }).click();
    await expect(page.getByRole("button", { name: "demo::process::ProcessPacket", exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Header 源码")).not.toHaveAttribute("readonly", "");
    const disk = await readFile(workspace.headerPath);
    expect(new TextDecoder("utf-8", { fatal: true }).decode(disk)).toContain("中文协议");
  } finally {
    await application.close();
    await rm(workspace.root, { recursive: true, force: true });
  }
});

test("source editor Ctrl+S persists the active Header without losing its directory", async () => {
  const workspace = await createProcessWorkspace("protovault-e2e-source-save-");
  const application = await launchDesktop({
    PROTOVAULT_DISABLE_RESTORE: "1",
    PROTOVAULT_SAMPLE_WORKSPACE: workspace.root
  });
  try {
    const page = await application.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "加载示例项目" }).click();
    const header = page.getByRole("button", { name: "打开 Header headers/process/process_packet.hpp" });
    await expect(header).toBeVisible({ timeout: 20_000 });
    await header.dblclick();

    const editor = page.getByLabel("Header 源码");
    const original = await editor.inputValue();
    await editor.fill(original.replace("std::uint16_t sequence;", "std::uint16_t sequence; // saved from source editor"));
    await expect(page.getByText("源码未保存")).toBeVisible();
    await page.keyboard.press("Control+S");

    await expect.poll(async () => readFile(workspace.headerPath, "utf8"), { timeout: 20_000 })
      .toContain("sequence; // saved from source editor");
    await expect(page.getByText("源码已同步")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "保存源码" })).toBeDisabled();
  } finally {
    await application.close();
    await rm(workspace.root, { recursive: true, force: true });
  }
});
