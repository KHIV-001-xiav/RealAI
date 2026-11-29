import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const configPath = fileURLToPath(new URL("../next.config.ts", import.meta.url));
const config = readFileSync(configPath, "utf8");

const errors = [];
const policyLine = config.match(/\{\s*key:\s*"Permissions-Policy",\s*value:\s*"([^"]+)"\s*\}/);

if (!policyLine) {
  errors.push("A Permissions-Policy header must be configured in next.config.ts.");
} else {
  const policy = policyLine[1];
  if (!/\bmicrophone\s*=\s*\(self\)/i.test(policy)) {
    errors.push("XiAV must allow microphone access for its own origin with microphone=(self).");
  }
  if (/\bmicrophone\s*=\s*\(\)/i.test(policy)) {
    errors.push("The microphone directive must not deny all microphone access.");
  }
  if (!/\bcamera\s*=\s*\(\)/i.test(policy)) {
    errors.push("Camera access should remain disabled by default.");
  }
  if (!/\bgeolocation\s*=\s*\(\)/i.test(policy)) {
    errors.push("Geolocation access should remain disabled by default.");
  }
}

if (errors.length) {
  for (const error of errors) console.error("Browser permission check failed: " + error);
  process.exit(1);
}

console.log("XiAV browser permission checks passed: microphone allowed for this origin; camera and geolocation remain disabled.");
