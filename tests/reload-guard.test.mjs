import test from "node:test";
import assert from "node:assert/strict";
import {
  clearRetryAttempt,
  isDeploymentSkewError,
  rememberBuildId,
  takeRetryAttempt,
} from "../src/lib/errors/reload-guard.ts";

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

test("build id check reloads only after a later deploy", () => {
  const storage = memoryStorage();
  assert.equal(rememberBuildId(storage, "aaa"), "first");
  assert.equal(rememberBuildId(storage, "aaa"), "same");
  assert.equal(rememberBuildId(storage, "bbb"), "changed");
  assert.equal(rememberBuildId(storage, "bbb"), "same");
});
