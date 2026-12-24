import test from "node:test";
import assert from "node:assert/strict";
import { en } from "../src/lib/i18n/dictionaries/en.ts";
import { lg } from "../src/lib/i18n/dictionaries/lg.ts";
import { sw } from "../src/lib/i18n/dictionaries/sw.ts";
import { collectMessageKeys } from "../src/lib/i18n/translate.ts";
import { parseLocale } from "../src/lib/i18n/locales.ts";
import { pickNaturalVoice, speechLocaleTag } from "../src/lib/speech/pick-voice.ts";

test("locale dictionaries share the same keys", () => {
  const english = collectMessageKeys(en);
  assert.deepEqual(collectMessageKeys(lg), english);
  assert.deepEqual(collectMessageKeys(sw), english);
});

test("locale parser accepts native language names", () => {
  assert.equal(parseLocale("Luganda"), "lg");
  assert.equal(parseLocale("Kiswahili"), "sw");
  assert.equal(parseLocale("English"), "en");
  assert.equal(parseLocale("nope"), "en");
});

test("speech locale tags prefer East African Swahili", () => {
  assert.equal(speechLocaleTag("sw"), "sw-KE");
  assert.equal(speechLocaleTag("lg"), "lg-UG");
  const picked = pickNaturalVoice([
    { name: "English", lang: "en-UG" },
    { name: "Swahili Kenya", lang: "sw-KE" },
  ], "sw");
  assert.equal(picked?.lang, "sw-KE");
});
