// Regressionstests für assets/js/newsletter.js (ohne Abhängigkeiten): node --test tests/
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { formatDate, normalize, safeUrl, load } = require("../assets/js/newsletter.js");

// Format wie latest_json in apps/newsletter/views_public.py im verein-Repo:
// {issues: [{subject, date: "YYYY-MM-DD" (Wiener Kalendertag), url}], archive, subscribe}.
const ISSUE = { subject: "Ausgabe 1", date: "2026-12-25", url: "https://verein.oe5xrx.org/newsletter/ausgabe-1/" };

test("formatDate zeigt den Kalendertag ohne Zeitzonen-Verschiebung", () => {
  assert.equal(formatDate("2026-12-25"), "25.12.2026");
  assert.equal(formatDate("2027-01-01"), "01.01.2027");
  assert.equal(formatDate("2028-02-29"), "29.02.2028");
});

test("formatDate verwirft ungültige Werte", () => {
  for (const v of ["2027-02-29", "2026-13-01", "2026-12-32", "2026-12-25T10:00:00Z", "25.12.2026", "", null, 20261225]) {
    assert.equal(formatDate(v), null, String(v));
  }
});

test("safeUrl lässt nur Links ins Newsletter-Archiv zu", () => {
  assert.equal(safeUrl(ISSUE.url), ISSUE.url);
  assert.equal(safeUrl("https://verein.oe5xrx.org/admin/"), null);
  assert.equal(safeUrl("https://verein.oe5xrx.org.evil.example/newsletter/"), null);
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("http://verein.oe5xrx.org/newsletter/x/"), null);
  assert.equal(safeUrl(undefined), null);
  assert.equal(safeUrl("https://verein.oe5xrx.org/newsletter/../admin/"), null);
  assert.equal(safeUrl("https://verein.oe5xrx.org/newsletter/%2e%2e/admin/"), null);
});

test("normalize prüft die Antwort und übernimmt die Felder", () => {
  assert.equal(normalize(null), null);
  assert.equal(normalize({}), null);
  assert.equal(normalize({ issues: "x" }), null);
  assert.deepEqual(normalize({ issues: [] }), []);
  const out = normalize({
    issues: [
      { subject: "  Weihnachten  ", date: "2026-12-24", url: "https://evil.example/" },
      { subject: "", date: "2026-12-24" },
      { subject: "   ", date: "2026-12-24" },
      { subject: "ohne Datum", date: "nope" },
      { subject: 42, date: "2026-12-24" },
      null
    ]
  });
  assert.deepEqual(out, [{ subject: "Weihnachten", date: "2026-12-24", when: "24.12.2026", url: null }]);
});

test("normalize begrenzt auf 5 Ausgaben", () => {
  assert.equal(normalize({ issues: Array(8).fill(ISSUE) }).length, 5);
});

// Minimaler DOM-Ersatz: rendert ohne innerHTML, deshalb genügen Elemente und Textknoten.
function fakeDocument() {
  function node(tag) {
    return {
      tagName: tag, children: [], attrs: {}, className: "", textContent: "",
      appendChild(c) { this.children.push(c); return c; },
      replaceChildren(...c) { this.children = c; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      removeAttribute(k) { delete this.attrs[k]; }
    };
  }
  return {
    createElement: node,
    createTextNode: (t) => ({ tagName: "#text", textContent: t, children: [] })
  };
}

function text(n) {
  return (n.textContent || "") + n.children.map(text).join("");
}

function find(n, pred) {
  if (pred(n)) return n;
  for (const c of n.children) {
    const hit = find(c, pred);
    if (hit) return hit;
  }
  return null;
}

function respond(data) {
  return () => Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
}

test("load rendert die Liste nur als Text, Link nur bei sicherer URL", async () => {
  global.document = fakeDocument();
  const c = document.createElement("div");
  let seen;
  await load(c, (url, opts) => {
    seen = { url, opts };
    return respond({ issues: [
      { ...ISSUE, subject: "<img src=x onerror=alert(1)>" },
      { subject: "Ohne Link", date: "2026-11-01", url: "javascript:alert(1)" }
    ] })();
  });
  assert.equal(seen.url, "https://verein.oe5xrx.org/newsletter/letzte.json");
  assert.equal(seen.opts.credentials, "omit");
  const items = find(c, (n) => n.tagName === "ul").children;
  assert.equal(items.length, 2);
  assert.ok(text(items[0]).includes("<img src=x onerror=alert(1)>"));
  assert.equal(find(items[0], (n) => n.tagName === "a").href, ISSUE.url);
  assert.equal(find(items[0], (n) => n.tagName === "time").attrs.datetime, "2026-12-25");
  assert.equal(find(items[1], (n) => n.tagName === "a"), null);
  assert.ok(text(items[1]).includes("01.11.2026"));
  assert.equal(c.attrs["aria-busy"], undefined);
});

test("load zeigt bei leerer Liste einen freundlichen Hinweis", async () => {
  global.document = fakeDocument();
  const c = document.createElement("div");
  await load(c, respond({ issues: [], archive: "x", subscribe: "y" }));
  assert.match(text(c), /erste Ausgabe ist in Vorbereitung/);
  assert.equal(find(c, (n) => n.tagName === "ul"), null);
  assert.equal(c.attrs["aria-busy"], undefined);
});

for (const [name, fetchImpl] of [
  ["nur ungültigen Einträgen", respond({ issues: [{ subject: "", date: "2026-12-24" }] })],
  ["falschem Format", respond({ events: [] })],
  ["HTTP-Fehler", () => Promise.resolve({ ok: false, status: 500 })],
  ["ungültigem JSON", () => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError("x")) })],
  ["Netzwerkfehler", () => Promise.reject(new TypeError("net"))]
]) {
  test("load zeigt einen Hinweis bei " + name, async () => {
    global.document = fakeDocument();
    const c = document.createElement("div");
    await load(c, fetchImpl);
    assert.equal(text(c), "Die letzten Ausgaben konnten gerade nicht geladen werden.");
    assert.equal(find(c, (n) => n.tagName === "ul"), null);
    assert.equal(c.attrs["aria-busy"], undefined);
  });
}
