// src/host-adapter.mjs
import * as SDK2 from "@hermes/plugin-sdk";
import { jsx as jsx2 } from "react/jsx-runtime";

// src/pane.mjs
import * as SDK from "@hermes/plugin-sdk";
import { jsx, jsxs } from "react/jsx-runtime";
import { useSyncExternalStore } from "react";
var avatarProfile = (bot) => {
  try {
    return JSON.parse(bot.key)?.[1] || bot.name;
  } catch {
    return bot.name;
  }
};
var secondary = { fontSize: "12px", color: "var(--ui-text-secondary)" };
var initials = (name) => String(name || "?").split(/[\s_-]+/).filter(Boolean).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase();
function QuickPane({ model }) {
  const view = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const Button2 = SDK.Button ?? "button";
  const roster = view.roster, bots = view.bots ?? {};
  const botRows = (roster?.sections ?? []).map((section) => {
    const rows = section.rowKeys.map((key) => bots[key]).filter(Boolean);
    if (!rows.length) return null;
    return jsxs("section", { "aria-label": section.name, style: { display: "grid", gap: "4px" }, children: [
      jsx("h3", { style: { ...secondary, margin: "8px 0 4px", fontWeight: 600 }, children: section.name }),
      ...rows.map((bot) => {
        const image = typeof bot.avatar === "string" && /^data:image\/(png|jpeg|webp|gif);base64,/.test(bot.avatar);
        const avatarStyle = { width: "28px", height: "28px", borderRadius: "50%", flexShrink: 0 };
        return jsxs(Button2, {
          type: "button",
          variant: "ghost",
          "data-bot-key": bot.key,
          "aria-label": `Quick chat with ${bot.name}`,
          disabled: !bot.enabled,
          onClick: () => {
            if (bot.enabled) model.openBot(bot.key);
          },
          style: { height: "auto", width: "100%", padding: "6px", textAlign: "left", display: "flex", gap: "8px", whiteSpace: "normal", justifyContent: "start" },
          children: [
            image ? jsx("img", { src: bot.avatar, alt: "", style: { ...avatarStyle, objectFit: "cover" } }) : jsx("span", { "data-avatar-fallback": true, style: { ...avatarStyle, display: "grid", placeItems: "center", fontSize: "11px", background: "var(--ui-fill-secondary)", color: SDK.profileColor?.(avatarProfile(bot)) ?? "var(--ui-text-secondary)" }, children: initials(bot.name) }),
            jsxs("span", { style: { display: "grid", gap: "2px", minWidth: 0 }, children: [
              jsx("strong", { style: { fontWeight: 500, overflowWrap: "anywhere" }, children: bot.name }),
              jsx("span", { role: "status", style: secondary, children: bot.line || "\u2014" })
            ] })
          ]
        }, bot.key);
      })
    ] }, section.key);
  }).filter(Boolean);
  return jsxs("section", { ref: model.mount, "aria-label": "Quick chats", style: { padding: "12px", display: "grid", gap: "10px" }, children: [
    jsxs(Button2, {
      type: "button",
      variant: "ghost",
      "aria-label": "Quick chat",
      onClick: model.open,
      disabled: !view.available && !view.retryRoute && !view.retryStorage,
      style: { height: "auto", textAlign: "left", display: "grid", gap: "4px", whiteSpace: "normal", justifyContent: "start" },
      children: [
        jsx("strong", { children: view.title }),
        jsx("span", { style: { fontSize: "12px", color: "var(--ui-text-secondary)" }, children: `Last activity: ${view.lastActivity ? new Date(view.lastActivity).toLocaleString() : "Not yet recorded"}` }),
        jsx("span", { role: "status", style: { fontSize: "12px", color: "var(--ui-text-secondary)" }, children: view.line })
      ]
    }),
    jsx(Button2, { type: "button", variant: "outline", onClick: model.newQuick, disabled: !view.available, children: "New quick chat" }),
    roster ? jsxs("section", { "aria-label": "Bots", style: { borderTop: "1px solid var(--ui-stroke-secondary)", paddingTop: "10px", display: "grid", gap: "4px" }, children: [
      jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between" }, children: [
        jsx("h2", { style: { ...secondary, margin: 0, fontWeight: 600 }, children: "BOTS" }),
        jsx(Button2, { type: "button", variant: "ghost", "aria-label": "Refresh bots", title: "Refresh bots", disabled: roster.status === "loading", onClick: model.refreshRoster, children: "\u21BB" })
      ] }),
      roster.line ? jsx("span", { role: "status", style: secondary, children: roster.line }) : null,
      ...botRows,
      roster.status === "ready" && !botRows.length ? jsx("span", { style: secondary, children: "No bots to show" }) : null,
      roster.hiddenCount ? jsx("span", { style: secondary, children: `Hidden ${roster.hiddenCount}` }) : null
    ] }) : null
  ] });
}

// src/quick-core.mjs
var STORAGE_KEY = "quick-state.v1";
var scopeKey = (connectionId, profile) => JSON.stringify([connectionId, profile]);
var nonempty = (value) => typeof value === "string" && !!value.trim();
var validScope = (scope) => nonempty(scope?.connectionId) && nonempty(scope?.profile);
function initialState(scope, storedSessionId = null, generation = 0) {
  return { status: nonempty(storedSessionId) ? "REMEMBERED" : "IDLE", scope, generation, retryError: null, mintSupport: "unknown", ...nonempty(storedSessionId) ? { storedSessionId, probing: false } : {} };
}
var matchesNewCommand = (text) => typeof text === "string" && /^\/(new|reset|clear)(\s|$)/i.test(text.trim());
var viewKey = (scope) => scopeKey(scope?.connectionId, scope?.profile);
var scopeState = (state, scope) => viewKey(state.scope) === viewKey(scope) ? state : state.scopeStates?.[viewKey(scope)];
function reduce(state, event) {
  const { scopeStates = {}, ...view } = state;
  if (event.type === "PANE_HIDDEN") {
    const latch = (v) => !v.paneBound || v.binding !== "route-bound" ? v : v.status === "MINTING" ? { ...v, focusMoved: true } : v.probing ? { ...v, probeFocusMoved: true } : v;
    return { state: { ...latch(view), scopeStates: Object.fromEntries(Object.entries(scopeStates).map(([k, v]) => [k, latch(v)])) }, effects: [] };
  }
  if (event.type === "SCOPE_CHANGED") {
    if (viewKey(view.scope) === viewKey(event.scope)) return { state, effects: [] };
    const saved = view.status === "MINTING" ? view : { ...view, probing: false, generation: view.generation + 1 };
    const views2 = { ...scopeStates, [viewKey(view.scope)]: saved };
    for (const [k, v] of Object.entries(views2)) if (v.binding === "route-bound") views2[k] = v.status === "MINTING" ? { ...v, focusMoved: true } : v.probing ? { ...v, probeFocusMoved: true } : v;
    let next2 = views2[viewKey(event.scope)] ?? initialState(event.scope, event.storedSessionId, view.generation + 1);
    if (event.restoreFromStorage === true && "storedSessionId" in event && next2.status !== "MINTING" && !next2.probing && (next2.storedSessionId ?? null) !== (event.storedSessionId ?? null)) next2 = { ...initialState(event.scope, event.storedSessionId, next2.generation + 1), opToken: next2.opToken, mintSupport: next2.mintSupport, ...next2.mintSupport === "unsupported" ? { retryError: next2.retryError } : {} };
    delete views2[viewKey(event.scope)];
    return { state: { ...next2, scopeStates: views2 }, effects: [] };
  }
  if (event.type === "CANCEL_PENDING") {
    const result2 = reduceView(view, event);
    return { ...result2, state: { ...result2.state, scopeStates: {} } };
  }
  const owner = event.scope ?? view.scope, background = viewKey(owner) !== viewKey(view.scope);
  let target = background ? scopeStates[viewKey(owner)] : view;
  const gesture = ["ACTIVATE", "NEW_QUICK", "COMPOSER"].includes(event.type);
  if (!target && gesture && validScope(owner)) target = initialState(owner, event.storedSessionId);
  if (!target) return { state, effects: [] };
  const rearmed = event.type === "ACTIVATE" && event.reason === "row" && target.status === "MINTING" && target.paneBound && target.focusMoved;
  if (rearmed) target = { ...target, focusMoved: false, anchorFocusedId: event.focusedStoredId ?? null };
  const result = reduceView(target, event);
  const startsOperation = gesture && result.effects.some((e) => ["MINT_SESSION", "PROBE_REMEMBERED"].includes(e.type));
  const binding = startsOperation ? event.binding ?? "window-bound" : target.binding;
  const capturedRoute = startsOperation ? event.capturedRoute ?? target.capturedRoute : target.capturedRoute;
  const paneBound = startsOperation ? binding === "route-bound" && event.reason === "row" : target.paneBound;
  if (result.state !== target && (startsOperation || binding)) result.state = { ...result.state, binding, paneBound, savedWithoutOpen: event.type === "MINT_SUCCEEDED" ? Boolean(target.paneBound && target.focusMoved) : startsOperation ? false : target.savedWithoutOpen, ...capturedRoute ? { capturedRoute } : {} };
  let views = scopeStates;
  if (event.type === "FOCUS_CHANGED" || rearmed || gesture && result.effects.some((e) => ["MINT_SESSION", "PROBE_REMEMBERED"].includes(e.type))) {
    views = { ...views };
    const latch = (v) => event.type === "FOCUS_CHANGED" ? reduceView(v, event).state : v.status === "MINTING" ? { ...v, focusMoved: true } : v.probing ? { ...v, probeFocusMoved: true } : v;
    for (const [k, v] of Object.entries(views)) if (k !== viewKey(owner) || event.type === "FOCUS_CHANGED") views[k] = latch(v);
    if (background && event.type !== "FOCUS_CHANGED") Object.assign(view, latch(view));
  }
  if (!rearmed && result.state === target && result.effects.length === 0 && views === scopeStates) return { state, effects: [] };
  if (background) views = { ...views, [viewKey(owner)]: result.state };
  const next = background ? view : result.state;
  const effects = result.effects.filter((e) => !background || binding === "route-bound" || e.type !== "OPEN_SESSION").map((e) => ({ ...e, scope: owner, generation: result.state.generation, opToken: result.state.opToken, ...binding ? { binding } : {}, ...capturedRoute ? { capturedRoute } : {} }));
  return { state: Object.keys(views).length ? { ...next, scopeStates: views } : next, effects };
}
function reduceView(state, event) {
  let s = state;
  const effects = [];
  const matching = () => event.generation === s.generation && event.opToken === s.opToken;
  const mint = (origin, prev = s.storedSessionId ?? null, focused = event.focusedStoredId ?? null) => {
    const opToken = (s.opToken ?? 0) + 1;
    s = { ...initialState(s.scope, null, s.generation), mintSupport: s.mintSupport, status: "MINTING", opToken, origin, prevStoredSessionId: prev, anchorFocusedId: focused, focusMoved: false, sendNotified: false };
    effects.push({ type: "MINT_SESSION", scope: s.scope, generation: s.generation, opToken });
  };
  const open = (id) => effects.push({ type: "OPEN_SESSION", storedSessionId: id, generation: s.generation, opToken: s.opToken });
  switch (event.type) {
    case "RESTORE":
    case "SCOPE_CHANGED":
      s = initialState(event.scope, event.storedSessionId, event.type === "SCOPE_CHANGED" ? s.generation + 1 : s.generation);
      break;
    case "ACTIVATE":
      if (s.mintSupport === "unsupported" || !validScope(s.scope) || s.status === "MINTING") break;
      if (s.status === "IDLE") mint(event.reason ?? "row");
      else if (!s.probing || event.reason === "row") {
        s = { ...s, probing: true, probeFocusMoved: false, probeFocusedId: event.focusedStoredId ?? null, retryError: null, opToken: (s.opToken ?? 0) + 1 };
        effects.push({ type: "PROBE_REMEMBERED", scope: s.scope, generation: s.generation, opToken: s.opToken, id: s.storedSessionId });
      }
      break;
    case "NEW_QUICK":
      if (s.status !== "MINTING" && s.mintSupport !== "unsupported" && validScope(s.scope)) mint("button");
      break;
    case "COMPOSER": {
      if (s.mintSupport === "unsupported" || !validScope(s.scope)) break;
      const command = matchesNewCommand(event.text);
      if (s.status === "REMEMBERED" && event.focusedStoredId === s.storedSessionId && command) {
        effects.push({ type: "CANCEL_SEND" }, { type: "CLEAR_COMPOSER", storedSessionId: s.storedSessionId });
        mint("command", s.storedSessionId, s.storedSessionId);
      } else if (s.status === "MINTING" && s.prevStoredSessionId && s.anchorFocusedId === s.prevStoredSessionId && event.focusedStoredId === s.anchorFocusedId && typeof event.text === "string" && event.text.trim()) {
        effects.push({ type: "CANCEL_SEND" });
        if (command) effects.push({ type: "CLEAR_COMPOSER", storedSessionId: s.anchorFocusedId });
        else if (!s.sendNotified) {
          s = { ...s, sendNotified: true };
          effects.push({ type: "NOTIFY", kind: "info", message: "Quick chat is opening. Your text stays in the old chat\u2019s input box." });
        }
      }
      break;
    }
    case "FOCUS_CHANGED":
      if (s.status === "MINTING" && event.storedSessionId !== s.anchorFocusedId) s = { ...s, focusMoved: true };
      else if (s.status === "REMEMBERED" && s.probing && event.storedSessionId !== s.probeFocusedId) s = { ...s, probeFocusMoved: true };
      break;
    case "REMEMBERED_PROBED":
      if (s.status !== "REMEMBERED" || !s.probing || !matching() || s.storedSessionId !== event.id) break;
      if (s.probeFocusMoved) {
        s = { ...s, probing: false };
        break;
      }
      if (event.outcome === "live") {
        s = { ...s, probing: false, retryError: null, metadata: event.metadata ?? {} };
        open(s.storedSessionId);
      } else if (event.outcome === "not-found" || event.outcome === "archived") {
        effects.push({ type: "PERSIST_POINTER", storedSessionId: null });
        mint("replace-gone", null, s.probeFocusedId);
      } else {
        s = { ...s, probing: false, retryError: "Could not check quick chat \u2014 click Quick chat to retry" };
        effects.push({ type: "RENDER_RETRY" });
      }
      break;
    case "MINT_SUCCEEDED":
      if (s.status !== "MINTING" || !matching() || event.proof !== "owned-create" || !nonempty(event.storedSessionId)) break;
      {
        const moved = s.focusMoved, token = s.opToken, anchorFocusedId = s.anchorFocusedId;
        s = { ...initialState(s.scope, event.storedSessionId, s.generation), opToken: token, mintSupport: "ok" };
        effects.push({ type: "PERSIST_POINTER", storedSessionId: event.storedSessionId });
        if (!moved) {
          open(event.storedSessionId);
          effects[effects.length - 1].anchorFocusedId = anchorFocusedId;
        }
      }
      break;
    case "MINT_FAILED":
      if (s.status !== "MINTING" || !matching()) break;
      {
        const origin = s.origin, token = s.opToken, support = event.kind === "unsupported" ? "unsupported" : s.mintSupport;
        s = { ...initialState(s.scope, s.prevStoredSessionId, s.generation), opToken: token, mintSupport: support, retryError: event.message ?? "Could not start quick chat \u2014 click to retry" };
        effects.push({ type: "RENDER_RETRY" });
        if (origin === "command" || origin === "button") effects.push({ type: "NOTIFY", kind: "error", message: s.retryError });
      }
      break;
    case "CANCEL_PENDING":
      s = { ...initialState(s.scope, s.status === "MINTING" ? s.prevStoredSessionId : s.storedSessionId, s.generation + 1), mintSupport: s.mintSupport };
      break;
    case "EFFECT_FAILED":
      if (event.generation !== s.generation) break;
      s = { ...s, ...event.operation === "persist" ? { status: typeof event.previousStoredSessionId === "string" ? "REMEMBERED" : "IDLE", storedSessionId: event.previousStoredSessionId ?? null } : {}, probing: false, retryError: `${event.message ?? "Quick chat unavailable"} \u2014 click Quick chat to retry` };
      effects.push({ type: "RENDER_RETRY" });
      break;
  }
  return { state: s, effects };
}
function documentOf(raw) {
  const empty = () => ({ version: 1, entries: [] });
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return empty();
    }
  }
  if (raw?.version !== 1 || !Array.isArray(raw.entries)) return empty();
  const entries = [], seen = /* @__PURE__ */ new Set();
  for (const row of raw.entries) {
    if (!validScope(row) || !nonempty(row.storedSessionId)) continue;
    const key = scopeKey(row.connectionId, row.profile);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ connectionId: row.connectionId, profile: row.profile, storedSessionId: row.storedSessionId });
  }
  return { version: 1, entries };
}
function deserialize(raw, connectionId, profile) {
  const scope = { connectionId, profile };
  const row = validScope(scope) ? documentOf(raw).entries.find((r) => scopeKey(r.connectionId, r.profile) === scopeKey(connectionId, profile)) : null;
  return initialState(scope, row?.storedSessionId);
}
function serialize(raw, connectionId, profile, state) {
  const doc = documentOf(raw);
  if (!validScope({ connectionId, profile })) return doc;
  const key = scopeKey(connectionId, profile);
  doc.entries = doc.entries.filter((r) => scopeKey(r.connectionId, r.profile) !== key);
  const id = state.status === "MINTING" ? state.prevStoredSessionId : state.status === "REMEMBERED" ? state.storedSessionId : null;
  if (nonempty(id)) doc.entries.push({ connectionId, profile, storedSessionId: id });
  doc.entries.sort((a, b) => scopeKey(a.connectionId, a.profile).localeCompare(scopeKey(b.connectionId, b.profile)));
  return doc;
}

// src/roster.mjs
var clean = (value) => typeof value === "string" ? value.trim() : "";
var metaOf = (bot) => bot?.ui_meta?.["hermes-bots"] ?? {};
var unassigned = "section:unassigned";
var numeric = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
var activity = (bot) => Math.max(numeric(metaOf(bot).created), numeric(bot.last_session?.last_active) * 1e3, numeric(bot.canonical_session?.last_active) * 1e3);
function displayName(bot) {
  const title = clean(metaOf(bot).title), display = clean(bot.display_name);
  if (title || display) return title || display;
  if (bot.name.toLowerCase() === "default") return "Hermes";
  return bot.name.replace(/[-_]+/g, " ").trim().replace(/\b\w/g, (ch) => ch.toUpperCase());
}
function buildRoster(profilesListReply, routes, windowScope) {
  const empty = { rows: [], sections: [], hiddenCount: 0 };
  if (!validScope(windowScope) || !Array.isArray(profilesListReply?.profiles)) return empty;
  const connectionId = windowScope.connectionId, seen = /* @__PURE__ */ new Set(), source = [];
  const routeKeys = new Set((Array.isArray(routes) ? routes : []).filter((r) => r?.connectionId === connectionId).map((r) => scopeKey(r.connectionId, r.profile ?? r.targetProfile)));
  let hiddenCount = 0;
  for (const bot of profilesListReply.profiles) {
    if (!clean(bot?.name) || bot.remoteSource || bot.connectionId != null && bot.connectionId !== connectionId || seen.has(bot.name)) continue;
    seen.add(bot.name);
    if (metaOf(bot).hidden) {
      hiddenCount++;
      continue;
    }
    source.push(bot);
  }
  source.sort((a, b) => Number(Boolean(metaOf(b).pinned)) - Number(Boolean(metaOf(a).pinned)) || activity(b) - activity(a));
  const folders = /* @__PURE__ */ new Map();
  for (const bot of source) {
    const meta = metaOf(bot), id = clean(meta.sectionId), name = clean(meta.sectionName);
    if (id && name && !folders.has(id)) folders.set(id, name);
  }
  const rows = source.map((bot) => {
    const key = scopeKey(connectionId, bot.name), id = clean(metaOf(bot).sectionId);
    return { key, scope: { connectionId, profile: bot.name }, name: displayName(bot), hasAvatar: bot.has_avatar === true, sectionKey: folders.has(id) ? `section:${id}` : unassigned, hasRoute: routeKeys.has(key), isWindowProfile: bot.name === windowScope.profile };
  });
  const sections = [...folders].map(([id, name]) => ({ key: `section:${id}`, name, rowKeys: [] })).sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  if (rows.some((row) => row.sectionKey === unassigned)) sections.push({ key: unassigned, name: "Unassigned", rowKeys: [] });
  const byKey = new Map(sections.map((s) => [s.key, s]));
  for (const row of rows) byKey.get(row.sectionKey).rowKeys.push(row.key);
  return { rows, sections, hiddenCount };
}

// src/roster-adapter.mjs
var blank = () => ({ rows: [], sections: [], hiddenCount: 0, avatars: {} });
var safePicture = (reply) => reply?.found === true && typeof reply.data === "string" && reply.data.length < 300 * 1024 && /^data:image\/(png|jpeg|webp|gif);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)$/.test(reply.data) ? reply.data : null;
function createRoster({ host: host2, getWindowScope, getWindowRoute, onChange = () => {
} }) {
  let disposed = false, generation = 0, active = 0;
  let view = { status: "idle", line: "", ...blank(), connectionId: null }, viewScope = null;
  const attempts = /* @__PURE__ */ new Map(), waiting = [];
  const sameConnection = (scope) => !disposed && getWindowScope()?.connectionId === scope.connectionId;
  const live = (token, scope) => !disposed && token === generation && getWindowScope()?.connectionId === scope.connectionId;
  const publish = (token, scope, next) => {
    if (live(token, scope)) {
      view = { ...next, connectionId: scope.connectionId };
      onChange();
    }
  };
  function pump() {
    while (waiting.length && (active < 3 || disposed)) {
      const { valid, resolve } = waiting.shift();
      if (disposed || !valid()) {
        resolve(null);
        continue;
      }
      active++;
      let released = false;
      resolve(() => {
        if (!released) {
          released = true;
          active--;
          pump();
        }
      });
    }
  }
  const acquire = (valid) => new Promise((resolve) => {
    waiting.push({ valid, resolve });
    pump();
  });
  async function avatar(row, token, scope) {
    if (attempts.has(row.key)) return attempts.get(row.key);
    const release = await acquire(() => live(token, scope));
    if (!release) return null;
    if (!live(token, scope)) {
      release();
      return null;
    }
    if (attempts.has(row.key)) {
      release();
      return attempts.get(row.key);
    }
    const result = (async () => {
      try {
        const reply = await host2.request("profiles.get_asset", { name: row.scope.profile, asset: "avatar" });
        return sameConnection(scope) ? safePicture(reply) : null;
      } catch {
        return null;
      } finally {
        release();
      }
    })();
    attempts.set(row.key, result);
    return result;
  }
  async function refresh(_reason) {
    if (disposed) return;
    const token = ++generation;
    let scope;
    try {
      scope = getWindowScope();
      if (!validScope(scope)) throw Error("No window connection");
      scope = { ...scope };
      const retained = viewScope === scope.connectionId ? view : blank();
      viewScope = scope.connectionId;
      publish(token, scope, { ...retained, status: "loading", line: "Loading bots\u2026" });
      const route = getWindowRoute();
      if (!route || route.connectionId !== scope.connectionId || (route.profile ?? route.targetProfile) !== scope.profile) throw Error("No window route");
      const [reply, routes] = await Promise.all([host2.requestProfile(route, "profiles.list", {}), host2.profileRoutes()]);
      if (!live(token, scope)) return;
      if (!Array.isArray(reply?.profiles)) throw Error("Invalid profiles reply");
      const roster = buildRoster(reply, routes, scope);
      const avatars = Object.fromEntries(roster.rows.filter((row) => row.hasAvatar && view.avatars[row.key]).map((row) => [row.key, view.avatars[row.key]]));
      publish(token, scope, { status: "ready", line: "", ...roster, avatars: { ...avatars } });
      const queue = roster.rows.filter((row) => row.hasAvatar);
      let next = 0;
      async function worker() {
        while (live(token, scope) && next < queue.length) {
          const row = queue[next++], data = await avatar(row, token, scope);
          if (!live(token, scope)) return;
          if (data && avatars[row.key] !== data) {
            avatars[row.key] = data;
            publish(token, scope, { status: "ready", line: "", ...roster, avatars: { ...avatars } });
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, () => worker()));
      publish(token, scope, { status: "ready", line: "", ...roster, avatars });
    } catch {
      if (scope) publish(token, scope, { ...view, status: "error", line: "Unable to load bots. Refresh to retry." });
    } finally {
      if (!disposed && token === generation && scope && !live(token, scope)) {
        view = { status: "idle", line: "", ...blank(), connectionId: null };
        viewScope = null;
        onChange();
      }
    }
  }
  return { refresh, snapshot: () => view, dispose() {
    if (disposed) return;
    disposed = true;
    generation++;
    waiting.splice(0).forEach(({ resolve }) => resolve(null));
    attempts.clear();
  } };
}

// src/host-adapter.mjs
var ADAPTER_SWITCHES = Object.freeze({ CREATE_DOOR: "requestProfile", OPEN_OPTIONS: Object.freeze({}), RPC_TIMEOUT_MS: 15e3, OPEN_OPTIONS_ROUTED: Object.freeze((route) => ({ route })), CROSS_PROFILE_MODE: "route", ROUTED_RPC_TIMEOUT_MS: 6e4, WARM_ON_HOVER: false, ACTIVATE_ON_TAB_SHOW: false });
function isMissingSessionError(error) {
  return error?.code === 4001 && error?.message === "not_found";
}
function classifySessionInfo(info, profile) {
  const unavailable = { outcome: "unavailable" };
  if (!info || typeof info !== "object" || Array.isArray(info) || !Object.keys(info).length) return unavailable;
  if (info.profile_name !== profile) return unavailable;
  if (info.archived === true) return { outcome: "archived" };
  if (info.archived !== false || info.profile_name !== profile) return unavailable;
  return { outcome: "live", metadata: { ...typeof info.title === "string" ? { title: info.title } : {}, ...typeof info.last_active_at === "number" && Number.isFinite(info.last_active_at) && Math.abs(info.last_active_at) < 864e10 ? { lastActivity: new Date(info.last_active_at * 1e3).toISOString() } : {} } };
}
var failure = (kind, message) => Object.assign(new Error(message), { kind });
function verifyCreateReceipt(reply, profile) {
  if (reply?.info?.desktop_protocol !== "hermes-gateway-v1") throw failure("unsupported", "Unsupported gateway \u2014 QUICK requires hermes-gateway-v1");
  if (typeof reply.stored_session_id !== "string" || !reply.stored_session_id.trim()) throw failure("refused", "Malformed create receipt");
  if (reply.info.profile_name !== profile) throw failure("refused", "Create receipt profile does not match the requested profile");
  return { storedSessionId: reply.stored_session_id };
}
function withTimeout(fn, timeoutMs, signal) {
  return new Promise((resolve, reject) => {
    let timer;
    const finish = (callback, value) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      callback(value);
    };
    const abort = () => finish(reject, failure("indeterminate", "Quick chat operation cancelled"));
    timer = setTimeout(() => finish(reject, failure("indeterminate", "Quick chat RPC timed out")), timeoutMs);
    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });
    Promise.resolve().then(fn).then((value) => finish(resolve, value), (error) => finish(reject, error));
  });
}
function registerQuickTab(ctx) {
  const host2 = SDK2.host, listeners = /* @__PURE__ */ new Set(), timers = /* @__PURE__ */ new Set(), controllers = /* @__PURE__ */ new Set();
  const retryRequests = /* @__PURE__ */ new Map(), unsupported = /* @__PURE__ */ new Map(), pendingStorage = /* @__PURE__ */ new Map();
  let disposed = false, rosterShown = false, rosterRequest = null, routes = [], routeError = "Checking connection route\u2026", routeEpoch = 0, routeRefresh = null;
  const readScope = () => ({ connectionId: host2?.state?.connectionId?.get?.() ?? null, profile: host2?.state?.profile?.get?.() ?? "" });
  const key = (scope2) => scopeKey(scope2.connectionId, scope2.profile);
  const same = (a, b) => key(a) === key(b);
  const focused = () => host2.state.focusedStoredSessionId.get();
  let scope = readScope(), doc;
  try {
    doc = ctx.storage.get(STORAGE_KEY, null);
  } catch {
    doc = null;
  }
  let state = deserialize(doc, scope.connectionId, scope.profile), snapshot, roster;
  roster = createRoster({ host: new Proxy(host2, { get(target, prop) {
    if (prop === "profileRoutes") return async () => routes;
    if (prop === "requestProfile") return (route, method, params, timeout, ...rest) => target.requestProfile(route, method, params, method === "profiles.list" ? ADAPTER_SWITCHES.ROUTED_RPC_TIMEOUT_MS : timeout, ...rest);
    return target[prop];
  } }), getWindowScope: readScope, getWindowRoute: () => matchingRoute(readScope()), onChange: () => {
    if (!disposed) publish();
  } });
  for (const row of documentOf(doc).entries) {
    const owner = { connectionId: row.connectionId, profile: row.profile };
    if (!same(owner, scope)) state = { ...state, scopeStates: { ...state.scopeStates, [key(owner)]: initialState(owner, row.storedSessionId) } };
  }
  const owned = (owner) => scopeState(state, owner);
  function replaceOwned(owner, value) {
    if (same(owner, state.scope)) state = { ...value, scopeStates: state.scopeStates };
    else state = { ...state, scopeStates: { ...state.scopeStates, [key(owner)]: value } };
  }
  const bindingFor = (owner) => same(owner, scope) ? "window-bound" : "route-bound";
  const deadline = (effect) => effect.binding === "route-bound" ? ADAPTER_SWITCHES.ROUTED_RPC_TIMEOUT_MS : ADAPTER_SWITCHES.RPC_TIMEOUT_MS;
  function matchingRoute(owner) {
    return routes.find((r) => r && r.connectionId === owner.connectionId && r.profile === owner.profile && r.targetProfile === owner.profile && ["local", "remote"].includes(r.mode));
  }
  function unavailableReason(owner = scope) {
    const entry = owned(owner);
    if (!validScope(owner) || owner.connectionId !== scope.connectionId) return "QUICK unavailable \u2014 no window connection/profile";
    if (typeof host2?.state?.focusedStoredSessionId?.get !== "function" || typeof SDK2.COMPOSER_AREAS?.middleware !== "string" || typeof host2?.openSession !== "function" || typeof host2?.request !== "function" || typeof SDK2.randomUuid !== "function") return "QUICK unavailable \u2014 update Desktop session/composer SDK";
    if (entry?.mintSupport === "unsupported" || unsupported.has(key(owner))) return entry?.retryError ?? unsupported.get(key(owner)) ?? "Unsupported gateway";
    if (pendingStorage.has(key(owner))) return "Quick chat storage unavailable \u2014 click Quick chat to retry saving; no new chat will be created";
    if (ADAPTER_SWITCHES.CREATE_DOOR === "requestProfile") {
      if (typeof host2.profileRoutes !== "function" || typeof host2.requestProfile !== "function") return "QUICK unavailable \u2014 routed create SDK is missing";
      if (!matchingRoute(owner)) return routeError || "QUICK unavailable \u2014 no matching connection route";
    }
    return null;
  }
  function mintAvailable(owner = scope) {
    return !disposed && !unavailableReason(owner);
  }
  const botReason = (text, enabled) => enabled ? text.replace(/click Quick chat/gi, "click this bot") : text.replace(/(?:[;—]\s*)?click (?:Quick chat|this bot) to retry[^;—]*/gi, "").trim();
  const botRetry = (text) => {
    const line = String(text).replace(/click Quick chat/gi, "click this bot");
    return /click .*retry/i.test(line) ? line : `${line} \u2014 click this bot to retry`;
  };
  function publish() {
    const reason = unavailableReason();
    const line = reason ?? (state.retryError ? /click .*retry/i.test(state.retryError) ? state.retryError : `${state.retryError} \u2014 click Quick chat to retry` : null) ?? (state.status === "MINTING" ? "Opening a new quick chat\u2026" : state.probing ? "Checking quick chat\u2026" : state.status === "REMEMBERED" ? "Remembered quick chat" : "Start a quick chat");
    snapshot = { ...state, retryStorage: !disposed && pendingStorage.has(key(scope)), available: !disposed && !reason, retryRoute: !disposed && state.mintSupport !== "unsupported" && validScope(scope) && !matchingRoute(scope) && typeof host2.profileRoutes === "function" && typeof host2.requestProfile === "function", title: state.metadata?.title || "Quick chat", lastActivity: state.metadata?.lastActivity ?? null, line };
    const listing = roster?.snapshot(), bots = {};
    if (listing) {
      for (const row of listing.rows) {
        if (row.scope.connectionId !== scope.connectionId) continue;
        const entry = owned(row.scope) ?? deserialize(doc, row.scope.connectionId, row.scope.profile), reason2 = unavailableReason(row.scope);
        const enabled = !disposed && row.hasRoute && (!reason2 || pendingStorage.has(row.key));
        bots[row.key] = { key: row.key, name: row.name, avatar: listing.avatars[row.key] ?? null, isWindowProfile: same(row.scope, scope), status: entry.status, line: (reason2 ? botReason(reason2, enabled) : null) ?? (entry.retryError ? botRetry(entry.retryError) : null) ?? (entry.status === "MINTING" ? "opening\u2026" : entry.probing ? "checking\u2026" : entry.status === "REMEMBERED" ? entry.savedWithoutOpen ? "Saved \u2014 click to open" : "saved" : "\u2014"), enabled };
      }
      const connecting = !validScope(scope), waiting = connecting || rosterShown && listing.connectionId !== scope.connectionId;
      snapshot = { ...snapshot, roster: waiting ? { status: "loading", line: connecting ? "Connecting\u2026" : "Loading bots\u2026", sections: [], hiddenCount: 0 } : { status: listing.status, line: listing.line, sections: listing.sections, hiddenCount: listing.hiddenCount }, bots };
    }
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch {
      }
    }
  }
  function refreshRoutes() {
    if (routeRefresh) return routeRefresh;
    routeRefresh = loadRoutes().finally(() => {
      routeRefresh = null;
    });
    return routeRefresh;
  }
  async function loadRoutes() {
    const epoch = ++routeEpoch;
    routeError = "Checking connection route\u2026";
    publish();
    if (ADAPTER_SWITCHES.CREATE_DOOR !== "requestProfile" || typeof host2.profileRoutes !== "function") return;
    const controller = new AbortController();
    controllers.add(controller);
    try {
      const result = await withTimeout(() => host2.profileRoutes(), ADAPTER_SWITCHES.RPC_TIMEOUT_MS, controller.signal);
      if (disposed || epoch !== routeEpoch) return;
      routes = Array.isArray(result) ? result : [];
      routeError = "QUICK unavailable \u2014 no matching connection route";
    } catch {
      if (disposed || epoch !== routeEpoch) return;
      routeError = "QUICK unavailable \u2014 connection routes failed; click Quick chat to retry";
    } finally {
      controllers.delete(controller);
    }
    publish();
  }
  function changeScope() {
    const next = readScope();
    if (same(next, scope)) return;
    const connectionChanged = next.connectionId !== scope.connectionId;
    scope = next;
    try {
      doc = ctx.storage.get(STORAGE_KEY, doc);
    } catch {
    }
    const restored = deserialize(doc, scope.connectionId, scope.profile);
    state = reduce(state, { type: "SCOPE_CHANGED", scope, storedSessionId: restored.storedSessionId, restoreFromStorage: true }).state;
    if (unsupported.has(key(scope))) state = { ...state, mintSupport: "unsupported", retryError: unsupported.get(key(scope)) };
    publish();
    if (validScope(scope) && !matchingRoute(scope)) void refreshRoutes();
    if (connectionChanged && validScope(scope) && rosterShown) void refreshRoster("connection");
  }
  const current = (effect) => {
    if (disposed) return false;
    changeScope();
    const owner = effect.scope ?? scope, entry = owned(owner);
    return (effect.binding === "route-bound" ? scope.connectionId === owner.connectionId : same(scope, owner)) && entry?.generation === effect.generation && entry?.opToken === effect.opToken;
  };
  const navigable = (effect) => {
    if (!current(effect)) return false;
    const entry = owned(effect.scope);
    return !entry?.focusMoved && !entry?.probeFocusMoved && (!("anchorFocusedId" in effect) || focused() === effect.anchorFocusedId) && (!(effect.binding === "route-bound" && "probeFocusedId" in entry) || focused() === entry.probeFocusedId);
  };
  function mintCurrent(effect) {
    if (disposed) return false;
    changeScope();
    const pending = scopeState(state, effect.scope);
    return pending?.status === "MINTING" && pending.generation === effect.generation && pending.opToken === effect.opToken;
  }
  function notify(kind, message) {
    try {
      host2.notify?.({ kind, message });
    } catch {
    }
  }
  function clearComposer(id) {
    try {
      Promise.resolve(host2.composer?.setDraft?.(id, "")).catch(() => {
      });
    } catch {
    }
  }
  function persist(id, owner, previousStoredSessionId = null) {
    try {
      const raw = ctx.storage.get(STORAGE_KEY, doc);
      const next = serialize(raw, owner.connectionId, owner.profile, initialState(owner, id));
      ctx.storage.set(STORAGE_KEY, next);
      const saved = ctx.storage.get(STORAGE_KEY, null);
      if (JSON.stringify(saved) !== JSON.stringify(next)) throw Error("Quick chat storage did not persist");
      doc = next;
      pendingStorage.delete(key(owner));
      if (id !== null) retryRequests.delete(key(owner));
    } catch (error) {
      pendingStorage.set(key(owner), { id, previousStoredSessionId });
      throw Error(`Quick chat storage unavailable: ${error?.message ?? "write failed"}`);
    }
  }
  function dispatch(event) {
    if (disposed) return [];
    changeScope();
    const before = state, { state: next, effects } = reduce(state, event);
    state = next;
    const owner = event.scope ?? scope, owned2 = scopeState(state, owner);
    if (event.type === "MINT_FAILED" && owned2?.mintSupport === "unsupported") unsupported.set(key(owner), owned2.retryError);
    publish();
    void runBatch(effects, before);
    return effects;
  }
  async function mintSession(owner, requestId, effect, signal) {
    if (!current(effect)) throw failure("indeterminate", "Window scope changed");
    let route;
    if (ADAPTER_SWITCHES.CREATE_DOOR === "requestProfile") {
      route = effect.capturedRoute ?? matchingRoute(owner);
      if (!route) {
        void refreshRoutes();
        throw failure("refused", "No matching connection route \u2014 click to retry");
      }
    }
    if (effect.binding === "route-bound" && !route) throw failure("refused", "Routed create requires a route");
    const timeout = deadline(effect);
    const params = { source: "desktop", profile: owner.profile, request_id: requestId };
    const answer = await withTimeout(() => {
      if (!current(effect)) throw failure("indeterminate", "Window scope changed");
      return ADAPTER_SWITCHES.CREATE_DOOR === "requestProfile" ? host2.requestProfile(route, "session.create", params, timeout, { spawnPriority: "foreground" }) : host2.request("session.create", params, timeout);
    }, timeout, signal);
    return verifyCreateReceipt(answer, owner.profile);
  }
  async function runMint(effect) {
    if (!mintCurrent(effect)) return;
    const owner = { ...effect.scope }, requestKey = key(owner), controller = new AbortController();
    controllers.add(controller);
    let requestId, terminal;
    try {
      requestId = retryRequests.get(requestKey) ?? SDK2.randomUuid();
      if (typeof requestId !== "string" || !requestId.trim()) throw failure("indeterminate", "Could not allocate create request id");
      retryRequests.set(requestKey, requestId);
      const result = await mintSession(owner, requestId, effect, controller.signal);
      terminal = { type: "MINT_SUCCEEDED", ...effect, ...result, proof: "owned-create" };
      terminal.type = "MINT_SUCCEEDED";
    } catch (error) {
      if (!disposed && !error?.kind && validScope(owner)) void refreshRoutes();
      const kind = error?.kind ?? (Number.isInteger(error?.code) && error?.name !== "AbortError" ? "refused" : "indeterminate");
      if (kind !== "indeterminate" && retryRequests.get(requestKey) === requestId) retryRequests.delete(requestKey);
      terminal = { ...effect, type: "MINT_FAILED", kind, message: error?.message ?? "Could not start quick chat \u2014 click to retry" };
    } finally {
      controllers.delete(controller);
      if (mintCurrent(effect)) {
        dispatch(terminal ?? { ...effect, type: "MINT_FAILED", kind: "indeterminate", message: "Quick chat creation failed \u2014 click to retry" });
        if (terminal?.type === "MINT_SUCCEEDED" && rosterShown) void refreshRoster("create");
      }
    }
  }
  async function probe(effect) {
    if (!current(effect)) return;
    const controller = new AbortController();
    controllers.add(controller);
    let result, routed = false;
    const route = effect.capturedRoute ?? matchingRoute(effect.scope);
    try {
      const answer = await withTimeout(() => {
        if (!current(effect)) throw Error("Window scope changed");
        if (!route || !same(route, effect.scope) || route.targetProfile !== effect.scope.profile) throw Error("No confirmed profile route");
        routed = true;
        return host2.requestProfile(route, "session.info", { session_id: effect.id, profile: effect.scope.profile }, deadline(effect), { spawnPriority: "foreground" });
      }, deadline(effect), controller.signal);
      result = classifySessionInfo(answer, effect.scope.profile);
    } catch (error) {
      if (routed && !disposed && !isMissingSessionError(error)) void refreshRoutes();
      result = { outcome: routed && same(route, effect.scope) && route.targetProfile === effect.scope.profile && isMissingSessionError(error) ? "not-found" : "unavailable" };
    } finally {
      controllers.delete(controller);
    }
    if (current(effect)) dispatch({ ...effect, type: "REMEMBERED_PROBED", ...result });
  }
  function recover(effects, before, error) {
    if (disposed) return;
    for (const effect of effects) {
      const owner = effect.scope ?? before.scope, owned2 = scopeState(state, owner);
      if (!owned2) continue;
      const generation = effect.generation ?? before.generation, opToken = effect.opToken ?? before.opToken;
      if (owned2.generation !== generation || owned2.opToken !== opToken) continue;
      const prior = scopeState(before, owner);
      const event = owned2.status === "MINTING" ? { type: "MINT_FAILED", kind: "indeterminate" } : { type: "EFFECT_FAILED", operation: effect.type === "PERSIST_POINTER" ? "persist" : "open", previousStoredSessionId: prior?.status === "MINTING" ? prior.prevStoredSessionId : prior?.storedSessionId };
      state = reduce(state, { ...event, scope: owner, generation, opToken, message: error?.message ?? "Quick chat unavailable \u2014 click to retry" }).state;
    }
    try {
      publish();
    } catch {
      snapshot = { ...state, available: false, title: "Quick chat", line: "Quick chat unavailable \u2014 click to retry" };
    }
  }
  async function runBatch(effects, before) {
    try {
      await runEffects(effects, before);
    } catch (error) {
      recover(effects, before, error);
    }
  }
  async function runEffects(effects, before) {
    const batchGeneration = state.generation, batchScope = { ...scope }, batchToken = state.opToken;
    for (const effect of effects) {
      if (disposed) return;
      try {
        if (effect.type === "MINT_SESSION") void runMint(effect).catch((error) => recover([effect], before, error));
        else if (effect.type === "PROBE_REMEMBERED") void probe(effect).catch((error) => recover([effect], before, error));
        else if (effect.type === "CLEAR_COMPOSER") clearComposer(effect.storedSessionId);
        else if (effect.type === "NOTIFY") notify(effect.kind, effect.message);
        else if (effect.type === "PERSIST_POINTER") {
          const owner = effect.scope ?? batchScope, prior = scopeState(before, owner);
          persist(effect.storedSessionId, owner, prior?.status === "MINTING" ? prior.prevStoredSessionId : prior?.storedSessionId);
        } else if (effect.type === "OPEN_SESSION") {
          if (!navigable(effect)) return;
          const id = effect.storedSessionId, owner = effect.scope, route = effect.capturedRoute ?? matchingRoute(owner);
          if (!same(scope, owner)) {
            if (!route) return;
            await host2.openSession(id, ADAPTER_SWITCHES.OPEN_OPTIONS_ROUTED(route));
          } else if (Object.keys(ADAPTER_SWITCHES.OPEN_OPTIONS).length) await host2.openSession(id, ADAPTER_SWITCHES.OPEN_OPTIONS);
          else await host2.openSession(id);
        }
      } catch (error) {
        if (disposed) return;
        if (effect.type === "OPEN_SESSION" && error?.message === "Session open was superseded by a newer selection.") continue;
        changeScope();
        const owner = effect.scope ?? batchScope, owned2 = scopeState(state, owner), prior = scopeState(before, owner);
        const generation = effect.generation ?? batchGeneration, opToken = effect.opToken ?? batchToken;
        if (!owned2 || owned2.generation !== generation || owned2.opToken !== opToken) return;
        const previous = prior?.status === "MINTING" ? prior.prevStoredSessionId : prior?.storedSessionId;
        dispatch({ type: "EFFECT_FAILED", scope: owner, generation, opToken, previousStoredSessionId: previous, operation: effect.type === "PERSIST_POINTER" ? "persist" : "open", message: error?.message ?? "Quick chat unavailable" });
        return;
      }
    }
  }
  function later(effects, before) {
    const capturedScope = { ...scope }, generation = state.generation;
    const mintEffect = effects.find((effect) => effect.type === "MINT_SESSION");
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (disposed) return;
      try {
        changeScope();
        if (mintEffect) {
          if (!mintCurrent(mintEffect)) return;
        } else if (state.generation !== generation || !same(scope, capturedScope)) return;
        void runBatch(effects, before);
      } catch (error) {
        recover(effects, before, error);
      }
    }, 0);
    timers.add(timer);
    return timer;
  }
  function registerComposerGate() {
    if (typeof SDK2.COMPOSER_AREAS?.middleware !== "string") return;
    ctx.register({ id: "quick-send-gate", area: SDK2.COMPOSER_AREAS.middleware, data: { handler(draft) {
      let before, timer;
      try {
        if (disposed) return draft;
        changeScope();
        const id = focused();
        const entries = [state, ...Object.values(state.scopeStates ?? {})];
        const owners = entries.filter((v) => v.status === "REMEMBERED" && v.storedSessionId === id || v.status === "MINTING" && v.prevStoredSessionId && v.prevStoredSessionId === id && v.anchorFocusedId === id);
        if (owners.length !== 1) return draft;
        const owner = owners[0].scope;
        if (!matchingRoute(owner) || !mintAvailable(owner)) return draft;
        const event = { type: "COMPOSER", scope: owner, binding: bindingFor(owner), capturedRoute: matchingRoute(owner), text: draft?.text, focusedStoredId: id };
        before = state;
        const next = reduce(state, event);
        if (!next.effects.some((effect) => effect.type === "CANCEL_SEND")) return draft;
        timer = later(next.effects, before);
        state = next.state;
        publish();
        return null;
      } catch {
        if (timer) {
          clearTimeout(timer);
          timers.delete(timer);
          if (before) state = before;
        }
        return draft;
      }
    } } });
  }
  function listen(atom, fn) {
    if (typeof atom?.get !== "function") return;
    let previous = atom.get();
    const callback = (value) => {
      if (disposed || Object.is(value, previous)) return;
      const old = previous;
      previous = value;
      try {
        fn(value, old);
      } catch {
      }
    };
    const off = typeof atom.listen === "function" ? atom.listen(callback) : atom.subscribe?.(callback);
    if (typeof off === "function") ctx.onDispose(off);
  }
  async function gesture(type, reason, target) {
    try {
      changeScope();
      const owner = { ...target ?? scope }, windowOwner = { ...scope }, binding = bindingFor(owner), anchor = focused(), wait = validScope(owner) && !matchingRoute(owner) && typeof host2.profileRoutes === "function";
      const visible = reason !== "visibility-rise" || host2.paneVisibility("hermes-quick-tab:pane").get() === true;
      if (owner.connectionId !== scope.connectionId) return;
      if (wait) await refreshRoutes();
      if (disposed || !same(readScope(), windowOwner) || wait && (focused() !== anchor || !visible || reason === "visibility-rise" && host2.paneVisibility("hermes-quick-tab:pane").get() !== true)) return;
      changeScope();
      if (!owned(owner)) replaceOwned(owner, deserialize(doc, owner.connectionId, owner.profile));
      if (pendingStorage.has(key(owner))) {
        const pending = pendingStorage.get(key(owner));
        if (pending.id === null) {
          const raw = ctx.storage.get(STORAGE_KEY, doc), stored = deserialize(raw, owner.connectionId, owner.profile).storedSessionId ?? null;
          if (stored !== pending.previousStoredSessionId) {
            pendingStorage.delete(key(owner));
            doc = raw;
          }
        }
        if (pendingStorage.has(key(owner))) {
          try {
            persist(pending.id, owner, pending.previousStoredSessionId);
          } catch {
            publish();
            return;
          }
          const prior2 = owned(owner);
          replaceOwned(owner, { ...initialState(owner, pending.id, prior2.generation + 1), opToken: prior2.opToken, mintSupport: prior2.mintSupport });
          if (pending.id) type = "ACTIVATE";
        }
        publish();
      }
      const prior = owned(owner);
      if (prior.status !== "MINTING") {
        const raw = ctx.storage.get(STORAGE_KEY, doc), restored = deserialize(raw, owner.connectionId, owner.profile);
        doc = raw;
        if (restored.storedSessionId !== prior.storedSessionId) replaceOwned(owner, { ...initialState(owner, restored.storedSessionId, prior.generation + 1), opToken: prior.opToken, mintSupport: prior.mintSupport });
        publish();
      }
      if (reason === "visibility-rise" && owned(owner).status === "REMEMBERED" && focused() === owned(owner).storedSessionId) return;
      if (mintAvailable(owner)) dispatch({ type, scope: owner, binding, capturedRoute: matchingRoute(owner), reason, focusedStoredId: focused() });
    } catch {
      notify("error", "Quick chat unavailable \u2014 click to retry");
    }
  }
  function refreshRoster(reason = "manual") {
    if (disposed) return Promise.resolve();
    try {
      changeScope();
      if (reason !== "create") rosterShown = true;
    } catch {
      return Promise.resolve();
    }
    const owner = { ...scope };
    if (!validScope(owner)) {
      publish();
      return Promise.resolve();
    }
    if (rosterRequest?.connectionId === owner.connectionId) {
      if (roster.snapshot().status === "ready") rosterRequest.again = true;
      return rosterRequest.promise;
    }
    const request = { connectionId: owner.connectionId, promise: null };
    rosterRequest = request;
    request.promise = Promise.resolve().then(async () => {
      try {
        if (!matchingRoute(owner)) await refreshRoutes();
        if (!disposed && readScope().connectionId === owner.connectionId) await roster.refresh(reason);
      } catch {
      }
    }).finally(() => {
      if (rosterRequest === request) {
        rosterRequest = null;
        if (request.again && !disposed && scope.connectionId === owner.connectionId) return refreshRoster("follow-up");
      }
    });
    return request.promise;
  }
  const model = { mount: (node) => {
    if (node && !disposed && !rosterShown) void refreshRoster("mount");
  }, subscribe(fn) {
    if (disposed) return () => {
    };
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, getSnapshot: () => snapshot, open: () => gesture("ACTIVATE", "row"), newQuick: () => gesture("NEW_QUICK"), refreshRoster: () => refreshRoster("manual"), openBot: (botKey) => {
    let tuple;
    try {
      tuple = JSON.parse(botKey);
    } catch {
      return;
    }
    if (!Array.isArray(tuple) || tuple.length !== 2) return;
    const owner = { connectionId: tuple[0], profile: tuple[1] };
    if (!validScope(owner) || !matchingRoute(owner)) return;
    return gesture("ACTIVATE", "row", owner);
  } };
  publish();
  ctx.onDispose(() => {
    state = reduce(state, { type: "CANCEL_PENDING" }).state;
    disposed = true;
    ++routeEpoch;
    roster.dispose();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const controller of controllers) controller.abort();
    controllers.clear();
    listeners.clear();
  });
  ctx.register({ id: "pane", area: "panes", title: "Quick", data: { placement: "left", width: "260px", collapsible: true, hideOnly: true, tabTitle: () => "QUICK", tabTitleText: () => "QUICK", dock: { pane: "sessions", pos: "center", enforce: true } }, render: () => jsx2(QuickPane, { model }) });
  registerComposerGate();
  listen(host2?.state?.connectionId, changeScope);
  listen(host2?.state?.profile, changeScope);
  listen(host2?.state?.focusedStoredSessionId, (id) => dispatch({ type: "FOCUS_CHANGED", storedSessionId: id }));
  if (typeof host2?.paneVisibility === "function") {
    try {
      listen(host2.paneVisibility("hermes-quick-tab:pane"), (value, previous) => {
        if (value === false) dispatch({ type: "PANE_HIDDEN" });
        if (previous === false && value === true) {
          void refreshRoster("visibility-rise");
          if (ADAPTER_SWITCHES.ACTIVATE_ON_TAB_SHOW) gesture("ACTIVATE", "visibility-rise");
        }
      });
      if (host2.paneVisibility("hermes-quick-tab:pane").get() === true) void refreshRoster("boot");
    } catch {
    }
  }
  void refreshRoutes();
}

// src/plugin-entry.mjs
var plugin_entry_default = { id: "hermes-quick-tab", register: registerQuickTab };
export {
  plugin_entry_default as default
};
