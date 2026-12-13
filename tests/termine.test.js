// Regressionstests für assets/js/termine.js (ohne Abhängigkeiten): node --test tests/
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { formatRange, normalize, safeUrl, load } = require("../assets/js/termine.js");

// Format wie apps/events/feeds.py im verein-Repo: Ortszeit mit Offset; ganztägig
// ist `end` die lokale Mitternacht des letzten Tages (inklusive).
test("Termin mit Uhrzeit an einem Tag", () => {
  assert.equal(
    formatRange("2027-01-16T19:00:00+01:00", "2027-01-16T21:00:00+01:00", false),
    "Sa., 16.01.2027, 19:00 – 21:00"
  );
});

test("UTC-Eingabe wird in Wiener Zeit angezeigt (Winter- und Sommerzeit)", () => {
  assert.equal(formatRange("2027-01-16T18:00:00Z", null, false), "Sa., 16.01.2027, 19:00");
  assert.equal(formatRange("2027-07-17T18:00:00Z", null, false), "Sa., 17.07.2027, 20:00");
});

test("Termin über die Zeitumstellung", () => {
  assert.equal(
    formatRange("2027-03-27T20:00:00+01:00", "2027-03-28T10:00:00+02:00", false),
    "Sa., 27.03., 20:00 – So., 28.03.2027, 10:00"
  );
  assert.equal(
    formatRange("2027-10-31T00:00:00+02:00", "2027-10-31T00:00:00+02:00", true),
    "So., 31.10.2027"
  );
});

test("ganztägig: ein Tag und mehrere Tage (Ende inklusive)", () => {
  assert.equal(
    formatRange("2027-03-29T00:00:00+02:00", "2027-03-29T00:00:00+02:00", true),
    "Mo., 29.03.2027"
  );
  assert.equal(
    formatRange("2027-07-17T00:00:00+02:00", "2027-07-18T00:00:00+02:00", true),
    "Sa., 17.07. – So., 18.07.2027"
  );
});

test("Spanne über den Jahreswechsel zeigt beide Jahre", () => {
  assert.equal(
    formatRange("2026-12-31T00:00:00+01:00", "2027-01-01T00:00:00+01:00", true),
    "Do., 31.12.2026 – Fr., 01.01.2027"
  );
  assert.equal(
    formatRange("2026-12-31T23:30:00+01:00", "2027-01-01T01:00:00+01:00", false),
    "Do., 31.12.2026, 23:30 – Fr., 01.01.2027, 01:00"
  );
});

test("ungültiger Start verwirft, ungültiges oder früheres Ende wird ignoriert", () => {
  assert.equal(formatRange("kaputt", null, false), null);
  assert.equal(
    formatRange("2027-01-16T19:00:00+01:00", "2027-01-16T18:00:00+01:00", false),
    "Sa., 16.01.2027, 19:00"
  );
  assert.equal(formatRange("2027-01-16T19:00:00+01:00", "kaputt", false), "Sa., 16.01.2027, 19:00");
});

test("safeUrl lässt nur Links auf verein.oe5xrx.org zu", () => {
  assert.equal(safeUrl("https://verein.oe5xrx.org/termine/3/"), "https://verein.oe5xrx.org/termine/3/");
  assert.equal(safeUrl("https://verein.oe5xrx.org.evil.example/"), null);
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("http://verein.oe5xrx.org/"), null);
  assert.equal(safeUrl(null), null);
});

test("normalize prüft die Antwort und übernimmt die Felder", () => {
  assert.equal(normalize(null), null);
  assert.equal(normalize({}), null);
  assert.deepEqual(normalize({ events: [] }), []);
  const out = normalize({
    events: [
      { title: "  Clubabend  ", start: "2027-01-16T19:00:00+01:00", end: "2027-01-16T21:00:00+01:00",
        all_day: false, location: " Linz ", url: "https://verein.oe5xrx.org/termine/3/", cancelled: true },
      { title: "", start: "2027-01-16T19:00:00+01:00" },
      { title: "ohne Datum", start: "nope" },
      null
    ]
  });
  assert.deepEqual(out, [{
    title: "Clubabend",
    start: "2027-01-16T19:00:00+01:00",
    when: "Sa., 16.01.2027, 19:00 – 21:00",
    location: "Linz",
    url: "https://verein.oe5xrx.org/termine/3/",
    cancelled: true
  }]);
});

test("normalize begrenzt auf 5 Termine", () => {
  const ev = { title: "T", start: "2027-01-16T19:00:00+01:00" };
  assert.equal(normalize({ events: Array(8).fill(ev) }).length, 5);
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

test("load rendert die Liste, Absagen markiert, nur als Text", async () => {
  global.document = fakeDocument();
  const c = document.createElement("div");
  await load(c, () => Promise.resolve({ ok: true, json: () => Promise.resolve({ events: [{
    title: "<img src=x onerror=alert(1)>", start: "2027-01-16T19:00:00+01:00",
    url: "https://verein.oe5xrx.org/termine/3/", cancelled: true
  }] }) }));
  assert.ok(text(c).includes("<img src=x onerror=alert(1)>"));
  assert.ok(find(c, (n) => n.tagName === "s"));
  assert.ok(find(c, (n) => n.className === "termine__badge" && n.textContent === "abgesagt"));
  assert.equal(find(c, (n) => n.tagName === "a").href, "https://verein.oe5xrx.org/termine/3/");
  assert.equal(c.attrs["aria-busy"], undefined);
});

for (const [name, fetchImpl] of [
  ["leere Liste", () => Promise.resolve({ ok: true, json: () => Promise.resolve({ events: [] }) })],
  ["HTTP-Fehler", () => Promise.resolve({ ok: false, status: 500 })],
  ["ungültiges JSON", () => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError("x")) })],
  ["Netzwerkfehler", () => Promise.reject(new TypeError("net"))]
]) {
  test("load zeigt den Hinweis mit Link bei " + name, async () => {
    global.document = fakeDocument();
    const c = document.createElement("div");
    await load(c, fetchImpl);
    assert.equal(text(c), "Aktuelle Termine findest du auf verein.oe5xrx.org/termine.");
    assert.equal(find(c, (n) => n.tagName === "a").href, "https://verein.oe5xrx.org/termine/");
    assert.equal(c.attrs["aria-busy"], undefined);
  });
}
