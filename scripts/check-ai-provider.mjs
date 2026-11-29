import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const routePath = fileURLToPath(new URL("../app/api/assistant/route.ts", import.meta.url));
const envPath = fileURLToPath(new URL("../.env.example", import.meta.url));
const route = readFileSync(routePath, "utf8");
const env = readFileSync(envPath, "utf8");

const errors = [];
const assert = (condition, message) => {
  if (!condition) errors.push(message);
};

assert(/process\.env\.GROQ_API_KEY/.test(route), "The assistant route must read GROQ_API_KEY server-side.");
assert(/https:\/\/api\.groq\.com\/openai\/v1\/chat\/completions/.test(route), "The direct Groq endpoint is missing.");
assert(/GROQ_ZERO_DATA_RETENTION_CONFIRMED\s*!==\s*"true"/.test(route), "Groq must remain disabled until Global Zero Data Retention is confirmed.");
assert(/openai\/gpt-oss-20b/.test(route), "The supported default Groq model is missing.");
assert(!/NEXT_PUBLIC_GROQ_API_KEY/.test(route + env), "A Groq key must never be exposed as a public browser variable.");
assert(/GROQ_ZERO_DATA_RETENTION_CONFIRMED=false/.test(env), "The environment template must default the Groq privacy confirmation to false.");

if (errors.length) {
  for (const error of errors) console.error("AI provider security check failed: " + error);
  process.exit(1);
}

console.log("XiAV AI provider checks passed: server-only Groq key, supported model and mandatory Zero Data Retention gate.");
