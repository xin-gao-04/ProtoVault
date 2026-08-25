import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveClientLibraryValidationPaths } from "./client-library-validator";

describe("client library validation paths", () => {
  const workspaceRoot = resolve("test-workspaces/protovault-sample");

  it("resolves generated output and the isolated Mock build directory", () => {
    const paths = resolveClientLibraryValidationPaths(workspaceRoot, "generated/c-client");
    expect(paths.outputPath).toBe(resolve(workspaceRoot, "generated/c-client"));
    expect(paths.buildPath).toBe(resolve(workspaceRoot, "generated/c-client/build-protovault-mock"));
  });

  it("rejects the workspace root as an execution directory", () => {
    expect(() => resolveClientLibraryValidationPaths(workspaceRoot, ".")).toThrow("必须位于工作区内");
  });

  it("rejects parent and absolute paths outside the workspace", () => {
    expect(() => resolveClientLibraryValidationPaths(workspaceRoot, "../outside")).toThrow("必须位于工作区内");
    expect(() => resolveClientLibraryValidationPaths(workspaceRoot, resolve(workspaceRoot, "..", "outside"))).toThrow("必须位于工作区内");
  });
});
