import test from "node:test";
import assert from "node:assert/strict";
import {
  allowSunbirdRequest,
  cleanSpeechText,
  resetSunbirdTestState,
  sunbirdLanguageForLocale,
  sunbirdVoiceForLanguage,
  synthesizeSunbirdSpeech,
  transcribeSunbirdSpeech,
} from "../src/lib/speech/sunbird.ts";

test("speech cleaner still strips dashes before Sunbird TTS", () => {
  const cleaned = cleanSpeechText("Leero wasigadde UGX 15,000 — kale.");
  assert.equal(cleaned.includes("—"), false);
  assert.equal(cleaned.includes("-"), false);
  assert.match(cleaned, /15,000/);
});

test("Sunbird language and voice mapping uses Luganda and Swahili speakers", () => {
  assert.equal(sunbirdLanguageForLocale("lg"), "lug");
  assert.equal(sunbirdLanguageForLocale("sw"), "swa");
  assert.equal(sunbirdLanguageForLocale("en"), null);
  assert.equal(sunbirdVoiceForLanguage("lug"), "Namuli");
  assert.equal(sunbirdVoiceForLanguage("swa"), "Rehema");
});

test("missing Sunbird key fails closed without throwing", async () => {
  const previous = process.env.SUNBIRD_API_KEY;
  delete process.env.SUNBIRD_API_KEY;
  resetSunbirdTestState();
  const result = await synthesizeSunbirdSpeech({ text: "Wasuze otya", locale: "lg" });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "missing_key");
  if (previous) process.env.SUNBIRD_API_KEY = previous;
});

test("Sunbird TTS mock returns audio bytes and caches the phrase", async () => {
  process.env.SUNBIRD_API_KEY = "test-key";
  resetSunbirdTestState();
  let ttsCalls = 0;
  const fetchImpl = async (url) => {
    if (String(url).includes("/tasks/audio/speech")) {
      ttsCalls += 1;
      return new Response(JSON.stringify({ audio_url: "https://cdn.example.test/speech.wav" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(Uint8Array.from([1, 2, 3, 4]), {
      status: 200,
      headers: { "Content-Type": "audio/wav" },
    });
  };

  const first = await synthesizeSunbirdSpeech({ text: "Wasuze otya", locale: "lg", fetchImpl });
  const second = await synthesizeSunbirdSpeech({ text: "Wasuze otya", locale: "lg", fetchImpl });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(ttsCalls, 1);
  delete process.env.SUNBIRD_API_KEY;
});

test("Sunbird STT mock reads Luganda transcription", async () => {
  process.env.SUNBIRD_API_KEY = "test-key";
  const fetchImpl = async () => new Response(JSON.stringify({ audio_transcription: "Njagala okumanya ssente za leero" }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
  const audio = new Blob([Uint8Array.from([9, 9, 9])], { type: "audio/webm" });
  const result = await transcribeSunbirdSpeech({
    audio,
    filename: "speech.webm",
    locale: "lg",
    fetchImpl,
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.match(result.text, /ssente/);
  delete process.env.SUNBIRD_API_KEY;
});

test("Sunbird rate limit blocks a burst from one user", () => {
  resetSunbirdTestState();
  for (let i = 0; i < 20; i += 1) {
    assert.equal(allowSunbirdRequest("user-1", 1_000 + i), true);
  }
  assert.equal(allowSunbirdRequest("user-1", 1_050), false);
  assert.equal(allowSunbirdRequest("user-2", 1_050), true);
});
