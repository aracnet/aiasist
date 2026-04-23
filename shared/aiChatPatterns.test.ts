import { test } from "node:test";
import assert from "node:assert/strict";
import { YES_RE, NO_RE } from "./aiChatPatterns";

test("YES_RE matches Turkish and English affirmatives", () => {
  for (const s of ["evet", "Evet.", "EVET", "onayla", "kaydet", "tamam", "yes", "y", "ok", "okay", "confirm", "save", "save it"]) {
    assert.ok(YES_RE.test(s), `expected YES_RE to match: ${s}`);
  }
});

test("YES_RE rejects sentences and negatives", () => {
  for (const s of ["evet ama dur", "yes please add", "hayır", "no", "evet ekle"]) {
    assert.ok(!YES_RE.test(s), `YES_RE should not match: ${s}`);
  }
});

test("NO_RE matches Turkish and English negatives", () => {
  for (const s of ["hayır", "Hayir", "iptal", "vazgeç", "vazgec", "no", "n", "cancel", "nope", "skip", "don't"]) {
    assert.ok(NO_RE.test(s), `expected NO_RE to match: ${s}`);
  }
});

test("NO_RE rejects sentences and affirmatives", () => {
  for (const s of ["hayır şimdi değil", "no thanks just wait", "evet"]) {
    assert.ok(!NO_RE.test(s), `NO_RE should not match: ${s}`);
  }
});
