import test from "node:test";
import assert from "node:assert/strict";
import { isFeedbackId, isFeedbackStatus, parsePublicFeedback } from "../src/lib/feedback/validation.ts";

test("accepts a valid anonymous suggestion with optional rating", () => {
  const result = parsePublicFeedback({
    category: "idea",
    rating: "5",
    message: "Please add an easier way to compare supplier quotations.",
    display_name: "",
    contact_email: "",
    page_path: "/trade-network",
    locale: "en",
  });
  assert.equal(result.ok, true);
  if (result.ok && !result.spam) {
    assert.equal(result.data.category, "idea");
    assert.equal(result.data.rating, 5);
    assert.equal(result.data.contact_email, null);
    assert.equal(result.data.page_path, "/trade-network");
  }
});

test("rejects short messages and unsupported categories", () => {
  assert.equal(parsePublicFeedback({ category: "idea", message: "Too short" }).ok, false);
  assert.equal(parsePublicFeedback({
    category: "payment",
    message: "A sufficiently long message describing the problem.",
  }).ok, false);
});

test("rejects malformed contact email and invalid rating", () => {
  assert.equal(parsePublicFeedback({
    category: "question",
    message: "I want to understand how to invite another team member.",
    contact_email: "not-an-email",
  }).ok, false);
  assert.equal(parsePublicFeedback({
    category: "question",
    message: "I want to understand how to invite another team member.",
    rating: 7,
  }).ok, false);
});

test("normalizes unsafe page paths to the site root", () => {
  const result = parsePublicFeedback({
    category: "other",
    message: "The navigation link sent me to an unexpected place.",
    page_path: "//external.example/path",
  });
  assert.equal(result.ok, true);
  if (result.ok && !result.spam) assert.equal(result.data.page_path, "/");
});

test("silently treats a filled honeypot as spam", () => {
  const result = parsePublicFeedback({
    category: "bug",
    message: "This should not reach the database as it is a bot.",
    website: "https://spam.example",
  });
  assert.deepEqual(result, { ok: true, spam: true });
});

test("accepts only supported feedback statuses and UUIDs", () => {
  assert.equal(isFeedbackStatus("reviewing"), true);
  assert.equal(isFeedbackStatus("deleted"), false);
  assert.equal(isFeedbackId("f47ac10b-58cc-4372-a567-0e02b2c3d479"), true);
  assert.equal(isFeedbackId("not-a-uuid"), false);
});
