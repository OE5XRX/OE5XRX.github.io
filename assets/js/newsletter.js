/*
 * "Newsletter" auf der Startseite.
 * Lädt die letzten öffentlichen Ausgaben von verein.oe5xrx.org und rendert sie als Liste.
 * Ohne Bibliotheken; Daten landen nur über textContent im DOM.
 */
(function () {
  "use strict";

  var ENDPOINT = "https://verein.oe5xrx.org/newsletter/letzte.json";
  var LINK_PREFIX = "https://verein.oe5xrx.org/newsletter/";
  var TIMEOUT_MS = 5000;
  var MAX_ISSUES = 5;

  // "2026-12-25" -> "25.12.2026". Das Datum ist schon ein Kalendertag in Wiener Zeit,
  // deshalb ohne Date-Objekt (sonst verschiebt die Zeitzone des Browsers den Tag).
  function formatDate(value) {
    var m = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
    if (!m) {
      return null;
    }
    var year = Number(m[1]);
    var month = Number(m[2]);
    var day = Number(m[3]);
    var check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
      return null;
    }
    return m[3] + "." + m[2] + "." + m[1];
  }

  // Nur Links ins Archiv; geparst, damit "/newsletter/../" nicht aus dem Pfad herausführt.
  function safeUrl(url) {
    if (typeof url !== "string" || url.indexOf(LINK_PREFIX) !== 0) {
      return null;
    }
    var parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      return null;
    }
    return parsed.href.indexOf(LINK_PREFIX) === 0 ? parsed.href : null;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text) {
      node.textContent = text;
    }
    return node;
  }

  // Prüft die Antwort und gibt nur brauchbare Ausgaben zurück.
  function normalize(data) {
    if (!data || !Array.isArray(data.issues)) {
      return null;
    }
    var out = [];
    data.issues.forEach(function (issue) {
      if (!issue || typeof issue.subject !== "string" || !issue.subject.trim()) {
        return;
      }
      var when = formatDate(issue.date);
      if (!when) {
        return;
      }
      out.push({
        subject: issue.subject.trim(),
        date: issue.date,
        when: when,
        url: safeUrl(issue.url)
      });
    });
    return out.slice(0, MAX_ISSUES);
  }

  function renderList(container, issues) {
    var list = el("ul", "newsletter__list");
    issues.forEach(function (issue) {
      var item = el("li", "newsletter__item");

      var time = el("time", "newsletter__when", issue.when);
      time.setAttribute("datetime", issue.date);
      item.appendChild(time);

      var title = el("p", "newsletter__title");
      var titleNode = issue.url ? el("a", null, issue.subject) : el("span", null, issue.subject);
      if (issue.url) {
        titleNode.href = issue.url;
      }
      title.appendChild(titleNode);
      item.appendChild(title);
      list.appendChild(item);
    });
    container.replaceChildren(list);
  }

  function renderEmpty(container) {
    container.replaceChildren(el("p", "newsletter__note",
      "Die erste Ausgabe ist in Vorbereitung. Abonniere den Newsletter, dann kommt sie direkt zu dir."));
  }

  function renderFallback(container) {
    // Archiv und Anmeldung verlinkt schon die feste Zeile unter dem Baustein.
    container.replaceChildren(el("p", "newsletter__note", "Die letzten Ausgaben konnten gerade nicht geladen werden."));
  }

  function load(container, fetchImpl) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, TIMEOUT_MS) : null;
    container.setAttribute("aria-busy", "true");
    container.replaceChildren(el("p", "newsletter__note", "Ausgaben werden geladen …"));

    return fetchImpl(ENDPOINT, {
      credentials: "omit",
      headers: { Accept: "application/json" },
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        if (!res.ok) {
          throw new Error("HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (data) {
        var issues = normalize(data);
        if (issues && issues.length) {
          renderList(container, issues);
        } else if (issues && !data.issues.length) {
          renderEmpty(container);
        } else {
          renderFallback(container);
        }
      })
      .catch(function () {
        renderFallback(container);
      })
      .then(function () {
        if (timer) {
          clearTimeout(timer);
        }
        container.removeAttribute("aria-busy");
      });
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { formatDate: formatDate, normalize: normalize, safeUrl: safeUrl, load: load };
  }

  if (typeof document !== "undefined" && typeof window !== "undefined" && window.fetch) {
    var container = document.getElementById("newsletter");
    if (container) {
      load(container, window.fetch.bind(window));
    }
  }
})();
