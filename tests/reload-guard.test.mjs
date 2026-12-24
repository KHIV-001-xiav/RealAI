import test from "node:test";
import assert from "node:assert/strict";
import {
  clearRetryAttempt,
  isDeploymentSkewError,
  takeRetryAttempt,
} from "../src/lib/errors/reload-guard.ts";
import {
  resolveBuildId,
  shouldReloadForBuild,
} from "../src/lib/errors/build-id.ts";

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

test("deployment skew errors are recognised from chunk and server action failures", () => {
  assert.equal(isDeploymentSkewError(new Error("ChunkLoadError: Loading chunk 123 failed")), true);
  assert.equal(isDeploymentSkewError(new Error("Failed to fetch dynamically imported module")), true);
  assert.equal(isDeploymentSkewError(new Error("Failed to find Server Action")), true);
  assert.equal(isDeploymentSkewError(new Error("Cannot read properties of undefined")), false);
});

test("reload guard allows one automatic retry and then stops", () => {
  const storage = memoryStorage();
  assert.equal(takeRetryAttempt(storage), true);
  assert.equal(takeRetryAttempt(storage), false);
  clearRetryAttempt(storage);
  assert.equal(takeRetryAttempt(storage), true);
});

test("build id prefers the Vercel deployment id and ignores empty commit SHAs", () => {
  assert.equal(resolveBuildId({
    VERCEL_DEPLOYMENT_ID: "dpl_123",
    VERCEL_GIT_COMMIT_SHA: "",
    NEXT_PUBLIC_XIAV_BUILD_ID: "build_old",
  }), "dpl_123");
  assert.equal(resolveBuildId({
    VERCEL_DEPLOYMENT_ID: "",
    VERCEL_GIT_COMMIT_SHA: "abc123",
  }), "abc123");
  assert.equal(resolveBuildId({
    VERCEL_DEPLOYMENT_ID: "",
    VERCEL_GIT_COMMIT_SHA: "",
  }, "next_build"), "next_build");
  assert.equal(resolveBuildId({
    VERCEL_DEPLOYMENT_ID: "",
    VERCEL_GIT_COMMIT_SHA: "",
  }), "");
});

test("build id check reloads only when both ids are known and different", () => {
  assert.equal(shouldReloadForBuild("dpl_1", "dpl_1"), false);
  assert.equal(shouldReloadForBuild("dpl_1", "dpl_2"), true);
  assert.equal(shouldReloadForBuild("", "dpl_2"), false);
  assert.equal(shouldReloadForBuild("dpl_1", ""), false);
  assert.equal(shouldReloadForBuild("dev", "dpl_2"), false);
  assert.equal(shouldReloadForBuild("dpl_1", "unknown"), false);
});
