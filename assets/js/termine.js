/*
 * "Nächste Termine" auf der Startseite.
 * Lädt die öffentlichen Termine von verein.oe5xrx.org und rendert sie als Liste.
 * Ohne Bibliotheken; Daten landen nur über textContent im DOM.
 */
(function () {
  "use strict";

  var ENDPOINT = "https://verein.oe5xrx.org/termine/oeffentlich.json?limit=5";
  var TERMINE_URL = "https://verein.oe5xrx.org/termine/";
  var LINK_PREFIX = "https://verein.oe5xrx.org/";
  var TIMEOUT_MS = 5000;
  var MAX_EVENTS = 5;

  var dateParts = new Intl.DateTimeFormat("de-AT", {
    timeZone: "Europe/Vienna",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });

  // Zerlegt einen Zeitpunkt in Wiener Ortszeit: {weekday, day, month, year, time, ymd}.
  function viennaParts(date) {
    var p = {};
    dateParts.formatToParts(date).forEach(function (part) {
      p[part.type] = part.value;
    });
    return {
      weekday: p.weekday,
      day: p.day,
      month: p.month,
      year: p.year,
      time: p.hour + ":" + p.minute,
      ymd: p.year + "-" + p.month + "-" + p.day
    };
  }

  function dayLabel(p, withYear) {
    return p.weekday + ", " + p.day + "." + p.month + "." + (withYear ? p.year : "");
  }

  // Liefert den Anzeigetext für den Zeitraum eines Termins.
  // Ganztägig: "Sa., 16.01.2027" bzw. "Sa., 16.01. – So., 17.01.2027".
  // Mit Uhrzeit: "Sa., 16.01.2027, 19:00 – 21:00" bzw. über mehrere Tage
  // "Fr., 15.01., 18:00 – So., 17.01.2027, 12:00".
  function formatRange(startIso, endIso, allDay) {
    var start = new Date(startIso);
    if (isNaN(start.getTime())) {
      return null;
    }
    var end = endIso ? new Date(endIso) : null;
    if (end && (isNaN(end.getTime()) || end < start)) {
      end = null;
    }
    var s = viennaParts(start);
    var e = end ? viennaParts(end) : null;

    if (allDay) {
      if (!e || e.ymd === s.ymd) {
        return dayLabel(s, true);
      }
      return dayLabel(s, s.year !== e.year) + " – " + dayLabel(e, true);
    }

    if (!e) {
      return dayLabel(s, true) + ", " + s.time;
    }
    if (e.ymd === s.ymd) {
      if (e.time === s.time) {
        return dayLabel(s, true) + ", " + s.time;
      }
      return dayLabel(s, true) + ", " + s.time + " – " + e.time;
    }
    return dayLabel(s, s.year !== e.year) + ", " + s.time + " – " + dayLabel(e, true) + ", " + e.time;
  }

  function safeUrl(url) {
    return typeof url === "string" && url.indexOf(LINK_PREFIX) === 0 ? url : null;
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

  // Prüft die Antwort und gibt nur brauchbare Termine zurück.
  function normalize(data) {
    if (!data || !Array.isArray(data.events)) {
      return null;
    }
    var out = [];
    data.events.forEach(function (ev) {
      if (!ev || typeof ev.title !== "string" || !ev.title.trim()) {
        return;
      }
      var when = formatRange(ev.start, ev.end, ev.all_day === true);
      if (!when) {
        return;
      }
      out.push({
        title: ev.title.trim(),
        start: String(ev.start),
        when: when,
        location: typeof ev.location === "string" ? ev.location.trim() : "",
        url: safeUrl(ev.url),
        cancelled: ev.cancelled === true
      });
    });
    return out.slice(0, MAX_EVENTS);
  }

  function renderList(container, events) {
    var list = el("ul", "termine__list");
    events.forEach(function (ev) {
      var item = el("li", "termine__item" + (ev.cancelled ? " termine__item--cancelled" : ""));

      var time = el("time", "termine__when", ev.when);
      time.setAttribute("datetime", ev.start);
      item.appendChild(time);

      var body = el("div", "termine__body");
      var head = el("p", "termine__title");
      var titleNode = ev.url ? el("a", null, ev.title) : el("span", null, ev.title);
      if (ev.url) {
        titleNode.href = ev.url;
      }
      if (ev.cancelled) {
        var struck = el("s");
        struck.appendChild(titleNode);
        head.appendChild(struck);
        head.appendChild(document.createTextNode(" "));
        head.appendChild(el("span", "termine__badge", "abgesagt"));
      } else {
        head.appendChild(titleNode);
      }
      body.appendChild(head);

      if (ev.location) {
        body.appendChild(el("p", "termine__where", ev.location));
      }
      item.appendChild(body);
      list.appendChild(item);
    });
    container.replaceChildren(list);
  }

  function renderFallback(container) {
    var p = el("p", "termine__note");
    p.appendChild(document.createTextNode("Aktuelle Termine findest du auf "));
    var a = el("a", null, "verein.oe5xrx.org/termine");
    a.href = TERMINE_URL;
    p.appendChild(a);
    p.appendChild(document.createTextNode("."));
    container.replaceChildren(p);
  }

  function load(container, fetchImpl) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, TIMEOUT_MS) : null;
    container.setAttribute("aria-busy", "true");
    container.replaceChildren(el("p", "termine__note", "Termine werden geladen …"));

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
        var events = normalize(data);
        if (events && events.length) {
          renderList(container, events);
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
    module.exports = { formatRange: formatRange, normalize: normalize, safeUrl: safeUrl, load: load };
  }

  if (typeof document !== "undefined" && typeof window !== "undefined" && window.fetch) {
    var container = document.getElementById("termine");
    if (container) {
      load(container, window.fetch.bind(window));
    }
  }
})();
