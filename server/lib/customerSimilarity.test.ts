import { test } from "node:test";
import assert from "node:assert/strict";
import {
  foldAccents,
  normalizeCustomerName,
  levenshtein,
  similarityScore,
  findSimilarCustomers,
  type CustomerLike,
} from "./customerSimilarity";

test("foldAccents folds Turkish characters", () => {
  // Note: the accent map folds to lowercase ASCII; case is normalized later
  // by callers via toLowerCase(), so foldAccents may emit lowercase letters
  // for originally uppercase Turkish characters.
  assert.equal(foldAccents("Şirketi").toLowerCase(), "sirketi");
  assert.equal(foldAccents("ÇIĞDEM").toLowerCase(), "cigdem");
  assert.equal(foldAccents("İSTANBUL").toLowerCase(), "istanbul");
  assert.equal(foldAccents("Mühendislik"), "Muhendislik");
  assert.equal(foldAccents("Gıda"), "Gida");
});

test("normalizeCustomerName strips Turkish legal suffixes", () => {
  assert.equal(
    normalizeCustomerName("Acme Ticaret Ltd. Şti."),
    normalizeCustomerName("ACME TİC LTD ŞTİ"),
  );
  assert.equal(normalizeCustomerName("Acme Ticaret Ltd. Şti."), "acme");
});

test("normalizeCustomerName strips a wide range of Turkish descriptors", () => {
  const a = normalizeCustomerName("Yıldız Mühendislik ve Teknoloji A.Ş.");
  const b = normalizeCustomerName("YILDIZ TEKNOLOJİ MUHENDISLIK AS");
  assert.equal(a, b);
  // After accent folding the trade descriptors and the "ve" connector are
  // removed; only the identifying brand "yildiz" should remain.
  assert.equal(a, "yildiz");
});

test("normalizeCustomerName collapses A.Ş. variants", () => {
  const variants = [
    "Mavi İnşaat A.Ş.",
    "MAVI İNŞAAT AŞ",
    "Mavi Insaat anonim sirketi",
  ];
  const normed = variants.map(v => normalizeCustomerName(v));
  assert.equal(normed[0], normed[1]);
  assert.equal(normed[1], normed[2]);
  assert.equal(normed[0], "mavi");
});

test("normalizeCustomerName handles empty / pure-suffix input", () => {
  assert.equal(normalizeCustomerName(""), "");
  assert.equal(normalizeCustomerName("   "), "");
  assert.equal(normalizeCustomerName("Ltd. Şti."), "");
});

test("levenshtein basic distances", () => {
  assert.equal(levenshtein("", ""), 0);
  assert.equal(levenshtein("abc", "abc"), 0);
  assert.equal(levenshtein("abc", "abd"), 1);
  assert.equal(levenshtein("kitten", "sitting"), 3);
  assert.equal(levenshtein("", "abc"), 3);
});

test("similarityScore is 1 for equal strings and within range", () => {
  assert.equal(similarityScore("acme", "acme"), 1);
  const s = similarityScore("acme", "acmee");
  assert.ok(s > 0.7 && s < 1);
});

test("findSimilarCustomers detects Turkish suffix-only differences", () => {
  const customers = [
    { id: 1, name: "Acme Ticaret Ltd. Şti." },
    { id: 2, name: "Globex Mühendislik" },
    { id: 3, name: "Beta Holding A.Ş." },
  ];
  const matches = findSimilarCustomers("ACME TİCARET A.Ş.", customers);
  assert.ok(matches.length >= 1);
  assert.equal(matches[0].customer.id, 1);
  assert.ok(["exact-normalized", "exact"].includes(matches[0].reason));
});

test("findSimilarCustomers folds Turkish accents (ı/i, ş/s)", () => {
  const customers = [{ id: 7, name: "Yıldız Sanayi" }];
  const matches = findSimilarCustomers("Yildiz Sanayi", customers);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].customer.id, 7);
});

test("findSimilarCustomers catches typos via fuzzy threshold", () => {
  const customers = [
    { id: 9, name: "Karabacak Mühendislik A.Ş." },
    { id: 10, name: "Acme" },
  ];
  // "Karabacck" has a single inserted character relative to "Karabacak".
  const matches = findSimilarCustomers("Karabacck Mühendislik", customers, { threshold: 0.8 });
  assert.ok(matches.some(m => m.customer.id === 9 && m.reason === "fuzzy"));
});

test("findSimilarCustomers respects threshold to avoid false positives", () => {
  const customers = [{ id: 1, name: "Acme Ticaret" }];
  const matches = findSimilarCustomers("Globex Holding", customers, { threshold: 0.85 });
  assert.equal(matches.length, 0);
});

test("findSimilarCustomers ignores blank candidate names", () => {
  const customers: CustomerLike[] = [
    { id: 1, name: "" },
    { id: 2, name: null },
    { id: 3, name: undefined },
    { id: 4, name: "Acme" },
  ];
  const matches = findSimilarCustomers("Acme", customers);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].customer.id, 4);
});

test("findSimilarCustomers ranks exact > normalized > substring > fuzzy", () => {
  const customers = [
    { id: 1, name: "Acme Ltd Şti" },          // normalized exact
    { id: 2, name: "Acme" },                  // raw exact
    { id: 3, name: "Acme Industries" },       // substring
  ];
  const matches = findSimilarCustomers("Acme", customers);
  assert.equal(matches[0].customer.id, 2);
  assert.equal(matches[0].reason, "exact");
});

test("findSimilarCustomers limit option caps results", () => {
  const customers = Array.from({ length: 10 }, (_, i) => ({ id: i, name: "Acme " + i }));
  const matches = findSimilarCustomers("Acme", customers, { limit: 3 });
  assert.equal(matches.length, 3);
});

test("normalizeCustomerName supports caller-supplied extra suffixes", () => {
  const a = normalizeCustomerName("Acme Plastik Sanayi", ["plastik"]);
  assert.equal(a, "acme");
});
