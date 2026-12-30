import test from "node:test";
import assert from "node:assert/strict";
import { createCloudflareFallbackFetch } from "../src/lib/ai/cloudflare-fallback.ts";

const groqUrl = "https://api.groq.com/openai/v1/chat/completions";
const accountId = "test-account";
const apiToken = "test-cloudflare-token";
const cloudflareUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`;

test("Cloudflare fallback retries a Groq 429 using the same messages and tools", async () => {
  let fallbackRequest;
  let fallbackNotice = 0;
  const fetchImpl = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (request.url === groqUrl) {
      return new Response(JSON.stringify({ error: "rate limit" }), { status: 429 });
    }
    fallbackRequest = request.clone();
    return new Response(JSON.stringify({
      id: "chatcmpl-test",
      object: "chat.completion",
      choices: [{ index: 0, message: { role: "assistant", content: "I checked your stock." }, finish_reason: "stop" }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const fallbackFetch = createCloudflareFallbackFetch({
    accountId,
    apiToken,
    fetchImpl,
    onFallback: (status) => {
      assert.equal(status, 429);
      fallbackNotice += 1;
    },
  });
  const response = await fallbackFetch(groqUrl, {
    method: "POST",
    headers: {
      authorization: "Bearer groq-test-key",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "openai/gpt-oss-120b",
      messages: [{ role: "user", content: "Check my stock." }],
      tools: [{ type: "function", function: { name: "getInventorySummary", parameters: { type: "object" } } }],
    }),
  });

  assert.equal(response.status, 200);
  assert.equal(fallbackNotice, 1);
  assert.equal(fallbackRequest.url, cloudflareUrl);
  assert.equal(fallbackRequest.headers.get("authorization"), "Bearer test-cloudflare-token");
  const payload = await fallbackRequest.json();
  assert.equal(payload.model, "@cf/zai-org/glm-4.7-flash");
  assert.equal(payload.messages[0].content, "Check my stock.");
  assert.equal(payload.tools[0].function.name, "getInventorySummary");
});

test("Cloudflare fallback is not called when Groq succeeds", async () => {
  let requests = 0;
  let fallbackNotice = 0;
  const fetchImpl = async () => {
    requests += 1;
    return new Response(JSON.stringify({ choices: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const fallbackFetch = createCloudflareFallbackFetch({
    accountId,
    apiToken,
    fetchImpl,
    onFallback: () => { fallbackNotice += 1; },
  });

  const response = await fallbackFetch(groqUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "openai/gpt-oss-120b", messages: [] }),
  });

  assert.equal(response.status, 200);
  assert.equal(requests, 1);
  assert.equal(fallbackNotice, 0);
});

test("Cloudflare fallback stays disabled when credentials are missing", async () => {
  let requests = 0;
  const fetchImpl = async () => {
    requests += 1;
    return new Response("rate limited", { status: 429 });
  };
  const fallbackFetch = createCloudflareFallbackFetch({ fetchImpl });

  const response = await fallbackFetch(groqUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "openai/gpt-oss-120b", messages: [] }),
  });

  assert.equal(response.status, 429);
  assert.equal(requests, 1);
});
