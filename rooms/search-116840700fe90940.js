"use strict";
(() => {
  // football-fixture.mjs
  var FOOTBALL_PATH = "/api/football-guide";
  var FOOTBALL_FEEDBACK_PATH = "/api/football-feedback";
  var GUIDE_BYTES = 256 * 1024;
  var LIVE_AGE = 3 * 6e4;

  // src/control-origin.ts
  function readControlOrigin(value) {
    if (value === "") return "";
    try {
      const u = new URL(value);
      if (u.protocol === "https:" && u.origin === value && !u.username && !u.password && !value.includes("*")) return value;
    } catch {
    }
    throw Error("Invalid Same End control origin configuration");
  }
  function roomRequestUrl(path, origin) {
    if (![FOOTBALL_PATH, FOOTBALL_FEEDBACK_PATH, "/api/config", "/api/page", "/api/rooms", "/api/socket-ticket", "/api/directory", "/api/directory-cover", "/api/directory?includeAway=1", "/api/programme-listing", "/api/web-source"].includes(path)) throw Error("Invalid room request path");
    return origin ? origin + path : path;
  }

  // src/home-people.ts
  var roomStateCopy = {
    live: "Live now",
    earlier: "Earlier",
    away: "Away"
  };
  function roomState(room) {
    if (room.availability === "host-away") return "away";
    return room.held === true ? "earlier" : "live";
  }
  var stateOrder = { live: 0, earlier: 1, away: 2 };

  // room-profile.mjs
  var ROOM_ID_PATTERN = /^(?:[A-Za-z0-9_-]{22}|(?:[0-9]|[12][0-9]|3[0-4])-[A-Za-z0-9_-]{22})$/;

  // src/public-room-link.ts
  function parsePublicRoomRoute(search, hash) {
    const params = new URLSearchParams(search);
    if (!params.has("publicRoom")) return { kind: "none" };
    const values = params.getAll("publicRoom");
    if (values.length !== 1 || [...params.keys()].length !== 1 || hash || !ROOM_ID_PATTERN.test(values[0])) return { kind: "invalid" };
    return { kind: "target", roomId: values[0] };
  }

  // src/listed-rooms.ts
  var publicKeys = /* @__PURE__ */ new Set([
    "roomId",
    "title",
    "description",
    "host",
    "person",
    "personSeal",
    "personProof",
    "followQuestion",
    "participants",
    "capacity",
    "pageSource",
    "expiresAtMs",
    "availability",
    "held",
    "coverRevision"
  ]);
  var text = (value, limit) => typeof value === "string" && value.length <= limit && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value) && !/[#&?](?:host|join|share|source|invite|room|go|page)=/i.test(value);
  function publicListings(data, now) {
    if (!data || typeof data !== "object" || !("rooms" in data) || !Array.isArray(data.rooms)) throw Error("Invalid room directory");
    const rooms = [], seen = /* @__PURE__ */ new Set(), duplicates = /* @__PURE__ */ new Set();
    for (const row of data.rooms) {
      if (!row || typeof row !== "object" || typeof row.roomId !== "string" || !ROOM_ID_PATTERN.test(row.roomId)) continue;
      const { roomId, title, description, host, expiresAtMs, pageSource } = row;
      if (seen.has(roomId)) {
        duplicates.add(roomId);
        continue;
      }
      seen.add(roomId);
      if (!Object.keys(row).every((key) => publicKeys.has(key)) || !text(title, 80) || !title.trim() || !text(host, 60) || !host.trim() || !text(description, 400) || !Number.isSafeInteger(row.participants) || row.participants < 0 || !Number.isSafeInteger(row.capacity) || row.capacity < 1 || row.availability !== void 0 && row.availability !== "host-away" || row.held !== void 0 && row.held !== true) continue;
      if (pageSource === void 0 ? !Number.isSafeInteger(expiresAtMs) || expiresAtMs <= now : expiresAtMs !== void 0 || typeof pageSource !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(pageSource)) continue;
      rooms.push({
        roomId,
        title: title.trim(),
        host: host.trim(),
        description: description.trim() === "Join the conversation." ? "" : description.trim(),
        state: roomState(row),
        ...expiresAtMs === void 0 ? {} : { expiresAtMs }
      });
    }
    return rooms.filter((room) => !duplicates.has(room.roomId)).sort((a, b) => stateOrder[a.state] - stateOrder[b.state] || a.title.localeCompare(b.title));
  }
  var normalise = (s) => s.normalize("NFKD").toLowerCase().replace(new RegExp("\\p{M}", "gu"), "").trim();
  function matchingListings(rooms, query, now) {
    const terms = normalise(query).split(/\s+/).filter(Boolean);
    return rooms.filter((room) => {
      if (room.expiresAtMs !== void 0 && room.expiresAtMs <= now) return false;
      const words = normalise([room.title, room.description, room.host].join(" "));
      return terms.every((term) => words.includes(term));
    });
  }
  function listingRoute(search, hash) {
    if (hash) return { kind: "invalid" };
    if (!search) return { kind: "none" };
    const route2 = parsePublicRoomRoute(search, "");
    return route2.kind === "target" && search === "?publicRoom=" + route2.roomId ? route2 : { kind: "invalid" };
  }

  // src/room-name.ts
  var KINDS = [
    ["fight", "\u{1F94A}", /\b(boxing|fight|ufc|mma|bout|vs?\.? .*(title|belt))\b/i],
    ["race", "\u{1F3C1}", /\b(f1|formula ?1|grand prix|gp|motogp|nascar|race|marathon)\b/i],
    ["match", "\u26BD", /\b(v|vs|versus|football|soccer|match|league|cup|derby|premier|champions|fa cup|world cup|euros?|rugby|cricket|test match|final|semi.?final|nba|nfl)\b/i],
    ["film", "\u{1F3AC}", /\b(film|movie|cinema|premiere|director'?s cut)\b/i],
    ["tv", "\u{1F4FA}", /\b(series|season|episode|ep\.? ?\d|s\d+ ?e\d+|show|drama|soap|box ?set|documentary|doc)\b/i],
    ["music", "\u{1F3B5}", /\b(music|gig|concert|album|playlist|radio|dj|set|festival|glastonbury|eurovision)\b/i],
    ["game", "\u{1F3AE}", /\b(gaming|game night|playthrough|stream|twitch|esports?)\b/i],
    ["talk", "\u{1F4AC}", /\b(chat|catch.?up|hangout|talk|q ?& ?a|meeting|book club|study)\b/i]
  ];
  function roomEmblem(title) {
    for (const [kind, symbol, test] of KINDS) if (test.test(title)) return { kind, symbol };
    const letter = [...title.trim()].find((ch) => new RegExp("\\p{L}|\\p{N}", "u").test(ch));
    return { kind: "name", symbol: letter ? letter.toLocaleUpperCase() : "\u2022" };
  }

  // src/room-search.ts
  var byId = (id) => document.getElementById(id);
  var input = byId("search");
  var status = byId("status");
  var results = byId("results");
  var heading = byId("heading");
  var form = byId("filter");
  var back = byId("back");
  var clear = byId("clear");
  var retry = byId("retry");
  var sample = byId("try");
  var directoryTitle = document.title;
  var robots = document.querySelector('meta[name="robots"]');
  var canonical = document.createElement("link");
  canonical.rel = "canonical";
  var directory = roomRequestUrl("/api/directory?includeAway=1", readControlOrigin(document.querySelector('meta[name="same-end-control-origin"]').content));
  var listingPath = (id) => "/rooms/?publicRoom=" + id;
  var route = listingRoute(location.search, location.hash);
  var active;
  var listings;
  var expiry;
  var lastView;
  function node(tag, content, className = "") {
    const el = document.createElement(tag);
    el.textContent = content;
    if (className) el.className = className;
    return el;
  }
  function card(room) {
    const article = document.createElement("article");
    article.dataset.state = room.state;
    const emblem = roomEmblem(room.title);
    const tile = node("span", emblem.symbol, "tile");
    tile.setAttribute("aria-hidden", "true");
    const label = node("span", roomStateCopy[room.state], "presence");
    const top = node("div", "", "top");
    top.append(tile, label);
    article.append(top);
    if (route.kind === "none") {
      const title = node("h2", "");
      const link = node("a", room.title);
      link.href = listingPath(room.roomId);
      title.append(link);
      article.append(title);
    }
    const host = node("p", "", "host");
    host.append("Hosted by ", node("bdi", room.host));
    article.append(host);
    if (room.description) article.append(node("p", room.description));
    const open = node("a", "Open room", "open");
    open.href = "/?publicRoom=" + room.roomId;
    open.setAttribute("aria-label", "Open room " + room.title);
    article.append(open);
    return article;
  }
  function metadata(room) {
    document.title = room ? room.title + " \xB7 Same End" : directoryTitle;
    heading.textContent = room?.title ?? "Listed rooms";
    const indexable = route.kind === "none" || !!room;
    robots.content = indexable ? "index, follow" : "noindex, nofollow";
    if (indexable) {
      canonical.href = new URL(room ? listingPath(room.roomId) : "/rooms/", location.origin).href;
      if (!canonical.isConnected) document.head.append(canonical);
    } else canonical.remove();
    form.hidden = route.kind !== "none";
    back.hidden = route.kind === "none";
  }
  function display() {
    clear.hidden = !input.value;
    if (!listings) return;
    const now = Date.now();
    const shown = matchingListings(listings, route.kind === "none" ? input.value : "", now);
    const key = JSON.stringify(shown);
    sample.hidden = route.kind !== "none" || shown.length > 0 || !!input.value.trim();
    let message = "";
    if (route.kind === "target") {
      metadata(shown[0]);
      if (!shown.length) message = "Room not listed.";
    } else {
      metadata();
      message = shown.length ? shown.length + " " + (shown.length === 1 ? "room" : "rooms") : input.value.trim() ? "No matching rooms." : "No rooms listed right now.";
    }
    if (status.textContent !== message) status.textContent = message;
    if (lastView !== key) {
      lastView = key;
      const focus = document.activeElement;
      const link = focus instanceof HTMLAnchorElement && results.contains(focus) ? focus.href : null;
      results.replaceChildren(...shown.map(card));
      if (link) {
        const match = [...results.querySelectorAll("a")].find((a) => a.href === link);
        (match ?? (route.kind === "none" ? input : back)).focus({ preventScroll: true });
      }
    }
    window.clearTimeout(expiry);
    const earliest = listings.reduce((t, r) => r.expiresAtMs && r.expiresAtMs > now ? Math.min(t, r.expiresAtMs) : t, Infinity);
    if (Number.isFinite(earliest)) expiry = window.setTimeout(display, Math.min(earliest - now, 2147483647));
  }
  function reset(message) {
    active?.abort();
    active = void 0;
    listings = void 0;
    lastView = void 0;
    window.clearTimeout(expiry);
    results.replaceChildren();
    clear.hidden = !input.value;
    sample.hidden = true;
    metadata();
    status.textContent = message;
    retry.disabled = false;
  }
  async function refresh() {
    if (active || route.kind === "invalid") return;
    const request = active = new AbortController();
    const timeout = window.setTimeout(() => request.abort(), 8e3);
    retry.disabled = true;
    try {
      const response = await fetch(directory, { credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store", signal: request.signal });
      if (response.status !== 200) throw Error("Directory unavailable");
      const rooms = publicListings(await response.json(), Date.now());
      if (active !== request) return;
      if (request.signal.aborted) throw Error("Directory timed out");
      const target = route;
      listings = target.kind === "target" ? rooms.filter((room) => room.roomId === target.roomId) : rooms;
      display();
    } catch {
      if (active === request) reset("Couldn\u2019t load rooms. Try refreshing.");
    } finally {
      window.clearTimeout(timeout);
      if (active === request) {
        active = void 0;
        retry.disabled = false;
      }
    }
  }
  function start() {
    route = listingRoute(location.search, location.hash);
    retry.hidden = route.kind === "invalid";
    reset(route.kind === "invalid" ? "Room not listed." : "Loading rooms\u2026");
    void refresh();
  }
  input.addEventListener("input", display);
  clear.onclick = () => {
    input.value = "";
    display();
    input.focus();
  };
  retry.onclick = () => void refresh();
  window.addEventListener("offline", () => reset("Offline"));
  window.addEventListener("online", start);
  window.addEventListener("hashchange", start);
  window.addEventListener("pagehide", () => reset(""));
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) start();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) reset("");
    else start();
  });
  window.setInterval(() => {
    if (!document.hidden) void refresh();
  }, 15e3);
  start();
})();
