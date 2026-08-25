import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { access } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import type {
  ClientLibraryMockValidationReport,
  ClientLibraryMockValidationStep,
  WorkspaceClientLibraryProfileView,
  WorkspaceView
} from "../shared/workspace";

const execFileAsync = promisify(execFile);
const MAX_OUTPUT = 16 * 1024 * 1024;
const DEFAULT_STEP_TIMEOUT_MS = 5 * 60 * 1000;

function validationStepTimeoutMs(): number {
  const configured = Number(process.env.PROTOVAULT_MOCK_VALIDATION_TIMEOUT_MS);
  return Number.isFinite(configured) && configured >= 1_000 && configured <= 30 * 60 * 1000
    ? Math.trunc(configured)
    : DEFAULT_STEP_TIMEOUT_MS;
}

function compactOutput(stdout: string, stderr: string): string {
  const value = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
  if (!value) return "命令已完成。";
  return value.length > 24_000 ? `${value.slice(0, 24_000)}\n…输出已截断` : value;
}

function commandText(command: string, args: string[]): string {
  return [command, ...args.map((arg) => /\s/.test(arg) ? `"${arg}"` : arg)].join(" ");
}

async function runStep(
  id: ClientLibraryMockValidationStep["id"],
  label: string,
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv
): Promise<ClientLibraryMockValidationStep> {
  const started = Date.now();
  const timeout = validationStepTimeoutMs();
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd,
      env,
      maxBuffer: MAX_OUTPUT,
      timeout,
      killSignal: "SIGTERM",
      windowsHide: true
    });
    return {
      id,
      label,
      status: "passed",
      durationMs: Date.now() - started,
      command: commandText(command, args),
      output: compactOutput(stdout, stderr)
    };
  } catch (error) {
    const detail = error as Error & { stdout?: string; stderr?: string; killed?: boolean };
    const timeoutMessage = detail.killed ? `命令执行超过 ${timeout} ms，已终止。\n` : "";
    return {
      id,
      label,
      status: "failed",
      durationMs: Date.now() - started,
      command: commandText(command, args),
      output: compactOutput(detail.stdout ?? "", `${timeoutMessage}${detail.stderr ?? detail.message}`)
    };
  }
}

function windowsToolchainEnvironment(): { env: NodeJS.ProcessEnv; generator?: string } {
  const env = { ...process.env };
  if (process.platform !== "win32") return { env, generator: process.env.PROTOVAULT_CMAKE_GENERATOR?.trim() || undefined };
  const programFilesX86 = process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  const editions = ["BuildTools", "Community", "Professional", "Enterprise"];
  const candidates = [
    ...(process.env.PROTOVAULT_VC_TARGETS_PATH?.trim() ? [{ path: process.env.PROTOVAULT_VC_TARGETS_PATH.trim(), generator: undefined }] : []),
    ...editions.map((edition) => ({ path: join(programFilesX86, "Microsoft Visual Studio", "2022", edition, "MSBuild", "Microsoft", "VC", "v170"), generator: "Visual Studio 17 2022" })),
    ...editions.map((edition) => ({ path: join(programFilesX86, "Microsoft Visual Studio", "2019", edition, "MSBuild", "Microsoft", "VC", "v160"), generator: "Visual Studio 16 2019" }))
  ];
  const detected = candidates.find((candidate) => existsSync(candidate.path));
  if (detected) env.VCTargetsPath = `${detected.path.replace(/[\\/]+$/, "")}\\`;
  else delete env.VCTargetsPath;
  return {
    env,
    generator: process.env.PROTOVAULT_CMAKE_GENERATOR?.trim() || detected?.generator
  };
}

function skippedStep(id: ClientLibraryMockValidationStep["id"], label: string, reason: string): ClientLibraryMockValidationStep {
  return { id, label, status: "skipped", durationMs: 0, command: "—", output: reason };
}

export function resolveClientLibraryValidationPaths(workspaceRoot: string, outputDirectory: string): {
  outputPath: string;
  buildPath: string;
} {
  const root = resolve(workspaceRoot);
  const outputPath = resolve(root, outputDirectory);
  const relativeOutput = relative(root, outputPath);
  if (!relativeOutput || relativeOutput === "." || relativeOutput === ".." || relativeOutput.startsWith(`..${sep}`) || isAbsolute(relativeOutput)) {
    throw new Error("C 客户端库验收目录必须位于工作区内，且不能是工作区根目录。");
  }
  return { outputPath, buildPath: join(outputPath, "build-protovault-mock") };
}

export async function validateGeneratedClientLibraryWithMock(
  workspace: WorkspaceView,
  profile: WorkspaceClientLibraryProfileView
): Promise<ClientLibraryMockValidationReport> {
  const startedAt = new Date().toISOString();
  const { outputPath, buildPath } = resolveClientLibraryValidationPaths(workspace.rootPath, profile.outputDirectory);
  await access(join(outputPath, "CMakeLists.txt"));

  const toolchain = windowsToolchainEnvironment();
  const generator = toolchain.generator;
  const configureArgs = ["-S", outputPath, "-B", buildPath];
  if (generator) configureArgs.push("-G", generator);
  if (generator?.startsWith("Visual Studio ")) configureArgs.push("-A", "x64");
  configureArgs.push("-DPV_TRANSPORT=mock", "-DBUILD_TESTING=ON");

  const steps: ClientLibraryMockValidationStep[] = [];
  const configure = await runStep("configure", "配置 Mock 工程", "cmake", configureArgs, outputPath, toolchain.env);
  steps.push(configure);
  if (configure.status !== "passed") {
    steps.push(skippedStep("build", "编译生成库", "CMake 配置未通过。"));
    steps.push(skippedStep("test", "运行缓存回归", "生成库尚未编译。"));
  } else {
    const build = await runStep("build", "编译生成库", "cmake", ["--build", buildPath, "--config", "Release", "--parallel"], outputPath, toolchain.env);
    steps.push(build);
    if (build.status !== "passed") {
      steps.push(skippedStep("test", "运行缓存回归", "生成库编译未通过。"));
    } else {
      steps.push(await runStep("test", "运行缓存回归", "ctest", ["--test-dir", buildPath, "-C", "Release", "--output-on-failure"], outputPath, toolchain.env));
    }
  }

  const passed = steps.every((step) => step.status === "passed");
  return {
    profileId: profile.id,
    projectName: profile.projectName,
    outputPath,
    buildPath,
    passed,
    startedAt,
    completedAt: new Date().toISOString(),
    steps,
    summary: passed
      ? "Mock 回归通过：生成库已完成配置、编译和缓存收发测试。"
      : "Mock 回归未通过：请展开失败步骤查看工具链或生成代码诊断。"
  };
}
