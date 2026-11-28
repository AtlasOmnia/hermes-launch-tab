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
var helpId = "hermes-quick-tab:reorder-help";
var srOnly = { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" };
function QuickPane({ model }) {
  const view = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const Button2 = SDK.Button ?? "button";
  const roster = view.roster, bots = view.bots ?? {};
  const dragMime = "application/x-hermes-quick-layout";
  const isOwnDrag = (event) => Array.from(event.dataTransfer?.types ?? []).includes(dragMime) && model.getSnapshot().layout?.drag;
  const after = (event) => {
    const rect = event.currentTarget?.getBoundingClientRect?.();
    return Boolean(rect && event.clientY > rect.top + rect.height / 2);
  };
  const marker = (kind, id) => view.layout?.drop?.kind === kind && view.layout.drop.id === id ? view.layout.drop.after ? "after" : "before" : void 0;
  const dropStyle = (kind, id) => marker(kind, id) ? { [marker(kind, id) === "after" ? "borderBottom" : "borderTop"]: "2px solid var(--ui-text-primary)" } : {};
  const refusalNode = (kind, id) => view.layout?.refusal?.kind === kind && view.layout.refusal.id === id ? jsx("span", { "data-drop-refusal": id, role: "alert", style: { ...secondary, padding: "4px 6px" }, children: view.layout.refusal.text }) : null;
  const dragProps = (kind, id) => ({
    draggable: kind === "bot" || !["section:unassigned", "quick:hidden"].includes(id),
    "data-drop-indicator": marker(kind, id),
    "aria-describedby": helpId,
    onPointerDown: () => model.clearDragClick?.(),
    onDragStart: (event) => {
      event.stopPropagation();
      if (!model.beginLayoutDrag?.(kind, id)) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(dragMime, JSON.stringify({ kind, id }));
    },
    onDragOver: (event) => {
      if (!isOwnDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      const allowed = model.hoverLayout?.(kind, id, after(event));
      event.dataTransfer.dropEffect = allowed ? "move" : "none";
    },
    onDrop: (event) => {
      if (!isOwnDrag(event)) return;
      event.preventDefault();
      event.stopPropagation();
      model.dropLayout?.(kind, id, after(event));
    },
    onDragEnd: () => model.endLayoutDrag?.(),
    onKeyDown: (event) => {
      if (event.altKey && !event.shiftKey && !event.metaKey && !event.ctrlKey && ["ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        model.moveLayout?.(kind, id, event.key === "ArrowUp" ? -1 : 1);
      } else if (event.key === "Enter" || event.key === " ") model.clearDragClick?.();
    }
  });
  const plainProps = { onPointerDown: () => model.clearDragClick?.(), onKeyDown: (event) => {
    if (event.key === "Enter" || event.key === " ") model.clearDragClick?.();
  } };
  const visibleSections = [...roster?.sections ?? []];
  if (roster?.hiddenCount && !visibleSections.some((s) => s.key === "quick:hidden")) visibleSections.push({ key: "quick:hidden", name: "Hidden", rowKeys: [], collapsed: true });
  const botRows = visibleSections.map((section) => {
    const rows = section.rowKeys.map((key) => bots[key]).filter(Boolean), hidden = section.key === "quick:hidden";
    if (!rows.length && !hidden && section.rowKeys.length) return null;
    const count2 = hidden ? roster.hiddenCount : rows.length, countId = "hermes-quick-tab:count:" + encodeURIComponent(section.key);
    return jsxs("section", { "aria-label": section.name, style: { display: "grid", gap: "4px" }, children: [
      jsx("h3", { style: { margin: 0 }, children: jsxs(Button2, { type: "button", variant: "ghost", "data-section-key": section.key, "aria-expanded": !section.collapsed, "aria-label": section.name, ...dragProps("folder", section.key), "aria-describedby": `${countId} ${helpId}`, onClick: () => model.toggleSection?.(section.key), style: { ...secondary, ...dropStyle("folder", section.key), width: "100%", justifyContent: "start", gap: "4px", margin: "8px 0 4px", fontWeight: 600, textAlign: "left" }, children: [jsx("span", { "aria-hidden": true, children: section.collapsed ? "\u25B8" : "\u25BE" }), jsx("span", { children: section.name }), jsx("span", { "aria-hidden": true, children: count2 })] }) }),
      jsx("span", { id: countId, style: srOnly, children: `${count2} ${count2 === 1 ? "bot" : "bots"}` }),
      refusalNode("folder", section.key),
      // REVIEW15 C1: a folder LAUNCH emptied stays a drop target; dropping here is the same as on its header (on top).
      !hidden && !section.collapsed && !rows.length ? jsx("div", { ...dragProps("folder", section.key), draggable: false, "data-drop-indicator": void 0, "data-empty-folder": section.key, style: { ...secondary, padding: "6px", border: "1px dashed var(--ui-stroke-secondary)", borderRadius: "6px" }, children: "Drop bots here" }) : null,
      ...section.collapsed ? [] : rows.map((bot) => {
        const image = typeof bot.avatar === "string" && /^data:image\/(png|jpeg|webp|gif);base64,/.test(bot.avatar);
        const avatarStyle = { width: "28px", height: "28px", borderRadius: "50%", flexShrink: 0 };
        const button = jsxs(Button2, {
          type: "button",
          variant: "ghost",
          "data-bot-key": bot.key,
          "aria-label": `Quick chat with ${bot.name}`,
          disabled: !bot.enabled,
          ...dragProps("bot", bot.key),
          draggable: false,
          "data-drop-indicator": void 0,
          onClick: () => {
            if (bot.enabled) (model.clickBot ?? model.openBot)(bot.key);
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
        return jsxs("div", { ...dragProps("bot", bot.key), tabIndex: bot.enabled ? -1 : 0, role: "group", "aria-label": `Reorder ${bot.name}`, style: dropStyle("bot", bot.key), children: [button, refusalNode("bot", bot.key)] }, bot.key);
      })
    ] }, section.key);
  }).filter(Boolean);
  return jsxs("section", { ref: model.mount, "aria-label": "Launch", style: { padding: "12px", display: "grid", gap: "10px" }, children: [
    jsxs(Button2, {
      type: "button",
      variant: "ghost",
      "aria-label": "Quick chat",
      ...plainProps,
      onClick: model.open,
      disabled: !view.available && !view.retryRoute && !view.retryStorage,
      style: { height: "auto", textAlign: "left", display: "grid", gap: "4px", whiteSpace: "normal", justifyContent: "start" },
      children: [
        jsx("strong", { children: view.title }),
        jsx("span", { style: { fontSize: "12px", color: "var(--ui-text-secondary)" }, children: `Last activity: ${view.lastActivity ? new Date(view.lastActivity).toLocaleString() : "Not yet recorded"}` }),
        jsx("span", { role: "status", style: { fontSize: "12px", color: "var(--ui-text-secondary)" }, children: view.line })
      ]
    }),
    jsx(Button2, { type: "button", variant: "outline", ...plainProps, onClick: model.newQuick, disabled: !view.available, children: "New quick chat" }),
    roster ? jsxs("section", { "aria-label": "Bots", style: { borderTop: "1px solid var(--ui-stroke-secondary)", paddingTop: "10px", display: "grid", gap: "4px" }, children: [
      jsxs("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", minWidth: 0 }, children: [
        jsx("h2", { style: { ...secondary, margin: 0, fontWeight: 600 }, children: "BOTS" }),
        // REVIEW16 D3: "Loading bots…" and the error line share the heading row (one line, never wrapping), so they shift
        // no row when they come and go and take no line of their own while idle.
        jsx("span", { role: "status", "data-roster-line": true, title: roster.line || void 0, style: { ...secondary, minHeight: "18px", flex: "1 1 auto", minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "right" }, children: roster.line || "" }),
        jsx(Button2, { type: "button", variant: "ghost", "aria-label": "Refresh bots", title: "Refresh bots", disabled: roster.status === "loading", onClick: model.refreshRoster, children: "\u21BB" })
      ] }),
      jsx("span", { id: helpId, style: secondary, children: "Drag to reorder or move between folders \xB7 Alt+\u2191/\u2193 to move" }),
      ...botRows,
      roster.status === "ready" && !botRows.length ? jsx("span", { style: secondary, children: "No bots to show" }) : null,
      jsx(Button2, { type: "button", variant: "ghost", "aria-label": "Reset Launch to BOTS order", onClick: model.resetLayout, children: "Reset Launch to BOTS order" }),
      view.layout?.canUndo ? jsx(Button2, { type: "button", variant: "ghost", "aria-label": "Undo reset order", onClick: model.undoLayout, children: "Undo reset" }) : null,
      view.layout?.message ? jsx("span", { role: "status", style: secondary, children: view.layout.message }) : null,
      jsx("span", { role: "status", "aria-live": "polite", "aria-atomic": true, style: srOnly, children: view.layout?.announcement ?? "" })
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
  const entries2 = [], seen = /* @__PURE__ */ new Set();
  for (const row of raw.entries) {
    if (!validScope(row) || !nonempty(row.storedSessionId)) continue;
    const key = scopeKey(row.connectionId, row.profile);
    if (seen.has(key)) continue;
    seen.add(key);
    entries2.push({ connectionId: row.connectionId, profile: row.profile, storedSessionId: row.storedSessionId });
  }
  return { version: 1, entries: entries2 };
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

// src/sections.mjs
var LAYOUT_KEY = "quick-layout.v1";
var HIDDEN_KEY = "quick:hidden";
var loose = "section:unassigned";
var CAP = 1e4;
var list = (value) => Array.isArray(value) ? [...new Set(value.filter((x) => typeof x === "string" && x.trim() && x.length <= 512))].slice(0, CAP) : [];
var entries = (value) => value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value).slice(0, CAP) : [];
var same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function normalizeSections(value) {
  const out = [], seen = /* @__PURE__ */ new Set();
  for (const row of Array.isArray(value) ? value : []) {
    const id = typeof row?.id === "string" ? row.id.trim() : "", name = typeof row?.name === "string" ? row.name.trim() : "";
    if (!id || id === "unassigned" || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}
function ordered(defaults, saved) {
  const valid = new Set(defaults), queue = list(saved).filter((id) => valid.has(id)), known = new Set(queue);
  let next = 0;
  return defaults.map((id) => known.has(id) ? queue[next++] : id);
}
var byName = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function placed(defaults, positions, r10) {
  const fixed = entries(positions).filter(([id]) => defaults.includes(id)), known = new Set(fixed.map(([id]) => id)), slots = Array(defaults.length);
  const sorted = fixed.map(([id, at]) => ({ id, at })).sort((a, b) => a.at - b.at || (r10 ? defaults.indexOf(a.id) - defaults.indexOf(b.id) : byName(a.id, b.id)));
  let previous = -1;
  sorted.forEach(({ id, at }, index) => {
    const slot = Math.max(previous + 1, Math.min(at, slots.length - (sorted.length - index)));
    slots[slot] = id;
    previous = slot;
  });
  const rest = defaults.filter((id) => !known.has(id));
  let next = 0;
  return Array.from(slots, (id) => id === void 0 ? rest[next++] : id);
}
function withNew(defaults, positions, known, r10) {
  if (!Array.isArray(known)) return placed(defaults, positions, r10);
  if (r10) {
    const seen2 = new Set(known);
    return [...defaults.filter((id) => !seen2.has(id)), ...placed(defaults.filter((id) => seen2.has(id)), positions, r10)];
  }
  const seen = /* @__PURE__ */ new Set([...known, ...Object.keys(positions ?? {})]);
  let lead = 0;
  while (lead < defaults.length && !seen.has(defaults[lead])) lead++;
  return [...defaults.slice(0, lead), ...placed(defaults.slice(lead), positions, r10)];
}
function placeFolders(folders, bots, isNew) {
  let top = 0;
  bots.forEach((id, i) => {
    if (folders.includes(id) || !isNew(id)) return;
    const at = (k) => folders.indexOf(k), above = Math.max(-1, ...bots.slice(0, i).map(at)), below = Math.min(folders.length, ...bots.slice(i + 1).map(at).filter((n) => n >= 0));
    folders.splice(above < below ? above + 1 : top++, 0, id);
  });
  return folders;
}
var noLegacy = { folders: [], bots: {}, positions: {}, known: {}, folderPositions: {} };
var count = (v) => Object.values(v.order).reduce((n, c) => n + Object.values(c).reduce((m, ids) => m + ids.length, 0), 0) + Object.values(v.folderOrder).reduce((n, ids) => n + ids.length, 0) + Object.values(v.overrides ?? {}).reduce((n, c) => n + Object.keys(c).length, 0);
var overCapacity = (value) => count(value) > CAP || value.collapsed.length > CAP;
function legacyOrder(shown, absent, place) {
  const out = place(shown);
  if (!absent.length) return out;
  const wide = place([...shown, ...absent]);
  wide.forEach((id, i) => {
    if (out.includes(id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const p = out.indexOf(wide[j]);
      if (p >= 0) {
        at = p + 1;
        break;
      }
    }
    out.splice(at, 0, id);
  });
  return out;
}
function applyMove(doc, op) {
  const list2 = op.kind === "folder" ? doc.folderOrder[op.at] : doc.order[op.at]?.[op.section];
  if (!list2?.includes(op.id)) return null;
  const rest = list2.filter((x) => x !== op.id);
  rest.splice(op.prev === null ? 0 : rest.indexOf(op.prev) + 1, 0, op.id);
  if (same(rest, list2)) return null;
  return op.kind === "folder" ? { ...doc, folderOrder: { ...doc.folderOrder, [op.at]: rest } } : { ...doc, order: { ...doc.order, [op.at]: { ...doc.order[op.at], [op.section]: rest } } };
}
function applyAcross(doc, op) {
  const mine = { ...doc.order[op.at] ?? {} };
  for (const [k, ids] of Object.entries(mine)) if (k !== HIDDEN_KEY && k !== op.to && ids.includes(op.id)) mine[k] = ids.filter((x) => x !== op.id);
  const rest = (mine[op.to] ?? []).filter((x) => x !== op.id);
  rest.splice(op.prev === null ? 0 : rest.indexOf(op.prev) + 1, 0, op.id);
  mine[op.to] = rest;
  const own = { ...doc.overrides?.[op.at] ?? {} };
  if (op.to === op.home) delete own[op.id];
  else own[op.id] = { to: op.to, from: op.home };
  const next = withOverrides({ ...doc, order: { ...doc.order, [op.at]: mine } }, op.at, own);
  return same(next, doc) ? null : next;
}
function withOverrides(doc, at, own) {
  const overrides = { ...doc.overrides ?? {} };
  if (own && Object.keys(own).length) overrides[at] = own;
  else delete overrides[at];
  const out = { ...doc, overrides };
  if (!Object.keys(overrides).length) delete out.overrides;
  return out;
}
var keysOf = (...maps) => [...new Set(maps.flatMap((m) => Object.keys(m ?? {})))];
function normalize(raw) {
  const empty = { version: 1, order: {}, folderOrder: {}, ...noLegacy, collapsed: [HIDDEN_KEY] };
  if (raw?.version !== 1) return empty;
  let budget = CAP;
  const bots = Object.fromEntries(entries(raw.bots).map(([id, ids]) => {
    const kept = list(ids).slice(0, budget);
    budget -= kept.length;
    return [id, kept];
  }));
  budget = CAP;
  const positions = Object.fromEntries(entries(raw.positions).map(([id, value]) => {
    const kept = entries(value).filter(([name, at]) => name && name.length <= 512 && Number.isInteger(at) && at >= 0 && at < CAP).slice(0, budget);
    budget -= kept.length;
    return [id, Object.fromEntries(kept)];
  }));
  budget = CAP;
  const order = Object.fromEntries(entries(raw.order).filter(([c, v]) => c.length <= 512 && entries(v).length).map(([c, v]) => [c, Object.fromEntries(entries(v).filter(([k, ids]) => k.length <= 512 && Array.isArray(ids)).map(([k, ids]) => {
    const kept = list(ids).slice(0, budget);
    budget -= kept.length;
    return [k, kept];
  }))]));
  const folderOrder = Object.fromEntries(entries(raw.folderOrder).filter(([c, ids]) => c.length <= 512 && Array.isArray(ids)).map(([c, ids]) => [c, list(ids)]));
  const out = { ...empty, order, folderOrder, folders: list(raw.folders), bots, positions, known: Object.fromEntries(entries(raw.known).filter(([, names]) => Array.isArray(names)).map(([id, names]) => [id, list(names)])), folderPositions: Object.fromEntries(entries(raw.folderPositions).filter(([, at]) => Number.isInteger(at) && at >= 0 && at < CAP)), collapsed: Array.isArray(raw.collapsed) ? list(raw.collapsed) : empty.collapsed };
  if (Array.isArray(raw.knownFolders)) out.knownFolders = list(raw.knownFolders);
  budget = CAP;
  const key = (k) => typeof k === "string" && k.startsWith("section:") && k.length <= 512;
  const overrides = Object.fromEntries(entries(raw.overrides).filter(([c]) => c.length <= 512).map(([c, v]) => {
    const kept = entries(v).filter(([p, o]) => p.trim() && p.length <= 512 && key(o?.to) && key(o?.from) && o.to !== o.from).slice(0, budget);
    budget -= kept.length;
    return [c, Object.fromEntries(kept.map(([p, o]) => [p, { to: o.to, from: o.from }]))];
  }).filter(([, v]) => Object.keys(v).length));
  if (Object.keys(overrides).length) out.overrides = overrides;
  return out;
}
function createQuickLayout({ storage, onChange = () => {
} }) {
  const read = () => normalize(storage.get(LAYOUT_KEY, null));
  let state;
  try {
    state = read();
  } catch {
    state = normalize(null);
  }
  let sections = [], base = [], folderNames = {}, rowByKey = /* @__PURE__ */ new Map(), conn = null, folderIds = [], loaded = false, drag = null, drop = null, refusal = null, message = "", announcement = "", dirty = false, undoState = null, refused = false, replaying = false;
  let pending = [];
  const tried = /* @__PURE__ */ new Set();
  const lastList = /* @__PURE__ */ Object.create(null), doomed = /* @__PURE__ */ Object.create(null);
  const lastShape = /* @__PURE__ */ Object.create(null), arrived = /* @__PURE__ */ Object.create(null);
  const emit = () => onChange();
  const folderKeys = () => sections.filter((s) => s.key !== loose && s.key !== HIDDEN_KEY).map((s) => s.key);
  const profile = (key) => rowByKey.get(key)?.scope.profile;
  const owner = (key) => sections.find((s) => s.rowKeys.includes(key));
  const target = (key) => key === loose || folderIds.includes(key) && Boolean(folderNames[key]);
  const crossable = (from, to) => Boolean(from && to) && from !== HIDDEN_KEY && to !== HIDDEN_KEY && target(to);
  function prune(value) {
    const mine = conn ? value.overrides?.[conn] : null;
    if (!mine || !folderIds.length) return value;
    const kept = { ...mine };
    let cut = false;
    for (const s of base) if (s.key !== HIDDEN_KEY) for (const k of s.rowKeys) {
      const p = profile(k);
      if (kept[p] && kept[p].from !== s.key) {
        delete kept[p];
        cut = true;
      }
    }
    for (const [p, o] of doomed[conn] ?? []) if (same(kept[p], o)) {
      delete kept[p];
      cut = true;
    }
    return cut ? withOverrides(value, conn, kept) : value;
  }
  function effective(value) {
    const mine = conn ? value.overrides?.[conn] : null;
    if (!mine) return base;
    const out = base.map((s) => ({ ...s, rowKeys: [...s.rowKeys] })), rank = [...folderIds, loose, HIDDEN_KEY];
    for (const s of base) {
      if (s.key === HIDDEN_KEY) continue;
      for (const k of s.rowKeys) {
        const o = mine[profile(k)];
        if (!o || o.from !== s.key || !target(o.to)) continue;
        const from = out.find((x) => x.key === s.key);
        from.rowKeys = from.rowKeys.filter((x) => x !== k);
        let to = out.find((x) => x.key === o.to);
        if (!to) {
          to = { key: o.to, name: o.to === loose ? "Unassigned" : folderNames[o.to], rowKeys: [] };
          const at = out.findIndex((x) => rank.indexOf(x.key) > rank.indexOf(o.to));
          out.splice(at < 0 ? out.length : at, 0, to);
        }
        to.rowKeys.push(k);
      }
    }
    return out.filter((s) => s.rowKeys.length || s.key === HIDDEN_KEY || base.some((b) => b.key === s.key && b.rowKeys.length));
  }
  function complete(value) {
    if (!conn) return null;
    const pruned = prune(value);
    let changed = !value.order[conn] || pruned !== value;
    value = pruned;
    const defaults = effective(value);
    const r10 = Array.isArray(value.knownFolders), mine = value.order[conn] ?? {}, next = { ...mine }, listed = new Set(folderIds), here = new Set([...rowByKey.values()].map((r) => r.scope?.profile));
    for (const section of defaults) {
      const names = section.rowKeys.map(profile).filter(Boolean), saved = mine[section.key], key = section.key;
      const base2 = next[key] ?? legacyOrder(names, [.../* @__PURE__ */ new Set([...value.bots[key] ?? [], ...Object.keys(value.positions[key] ?? {})])].filter((n) => !here.has(n)), (ids) => withNew(ordered(ids, value.bots[key]), value.positions[key], value.known[key], r10));
      const have = new Set(base2), fresh = names.filter((n) => !have.has(n));
      if (saved && !fresh.length) continue;
      next[section.key] = [...fresh, ...base2];
      changed = true;
      if (section.key === HIDDEN_KEY) continue;
      const before = new Set(saved ?? []);
      for (const name of names) if (!before.has(name)) {
        for (const [other, ids] of Object.entries(next)) if (other !== section.key && other !== HIDDEN_KEY && (other === loose || listed.has(other)) && ids.includes(name)) next[other] = ids.filter((n) => n !== name);
      }
    }
    const named = defaults.filter((s) => s.key !== loose && s.key !== HIDDEN_KEY).map((s) => s.key), bots = [...folderIds, ...named.filter((k) => !listed.has(k))], savedFolders = value.folderOrder[conn];
    const folders = savedFolders ? [...savedFolders] : legacyOrder(named, [.../* @__PURE__ */ new Set([...value.folders, ...Object.keys(value.folderPositions)])].filter((k) => !named.includes(k)), (ids) => placed(ordered(ids, value.folders), value.folderPositions, r10));
    placeFolders(folders, bots, (id) => named.includes(id));
    if (!same(folders, savedFolders)) changed = true;
    return changed ? { ...value, order: { ...value.order, [conn]: next }, folderOrder: { ...value.folderOrder, [conn]: folders } } : null;
  }
  function derive(value) {
    const full = complete(value) ?? value, defaults = effective(full), mine = full.order[conn] ?? {}, saved = full.folderOrder[conn] ?? [];
    const named = defaults.filter((s) => s.key !== loose && s.key !== HIDDEN_KEY).map((s) => s.key), shown = new Set(named), byKey = new Map(defaults.map((s) => [s.key, s]));
    const ids = [...saved.filter((k) => shown.has(k)), ...named.filter((k) => !saved.includes(k)), ...defaults.filter((s) => s.key === loose || s.key === HIDDEN_KEY).map((s) => s.key)];
    return ids.map((id) => {
      const section = byKey.get(id), byName2 = new Map(section.rowKeys.map((k) => [profile(k), k])), order = mine[id] ?? [], have = new Set(order);
      return { ...section, rowKeys: [...section.rowKeys.filter((k) => !have.has(profile(k))), ...order.filter((n) => byName2.has(n)).map((n) => byName2.get(n))], collapsed: full.collapsed.includes(id) };
    });
  }
  function commit(change) {
    let latest;
    refused = false;
    try {
      latest = read();
      if (dirty) {
        replaying = true;
        try {
          latest = pending.reduce((doc, redo) => normalize(redo(doc) ?? doc), latest);
        } finally {
          replaying = false;
        }
      }
    } catch {
      latest = state;
    }
    const next = change(latest);
    if (!next) return false;
    if (overCapacity(next)) {
      message = "Launch layout capacity limit reached \u2014 reset order to free space; move not saved.";
      refused = true;
      return false;
    }
    state = normalize(next);
    try {
      storage.set(LAYOUT_KEY, state);
      if (JSON.stringify(read()) !== JSON.stringify(state)) throw Error("Layout readback differs");
      dirty = false;
      pending = [];
      message = "";
      for (const c in doomed) doomed[c] = doomed[c].filter(([p, o]) => same(state.overrides?.[c]?.[p], o));
    } catch {
      pending.push(change.redo ?? change);
      dirty = true;
      message = "Launch layout not saved \u2014 available in this window only.";
    }
    return true;
  }
  function project(roster) {
    const all = [...roster.rows, ...roster.hiddenRows ?? []];
    rowByKey = new Map(all.map((row) => [row.key, row]));
    base = roster.sections.map((s) => ({ ...s, rowKeys: [...s.rowKeys] }));
    folderNames = { ...Object.fromEntries(roster.sections.map((s) => [s.key, s.name])), ...roster.folderNames && typeof roster.folderNames === "object" ? roster.folderNames : {} };
    if (roster.hiddenCount) base.push({ key: HIDDEN_KEY, name: "Hidden", rowKeys: (roster.hiddenRows ?? []).map((r) => r.key) });
    conn = typeof roster.connectionId === "string" && roster.connectionId ? roster.connectionId : all[0]?.scope?.connectionId ?? null;
    folderIds = (Array.isArray(roster.folderIds) ? roster.folderIds : roster.sections.map((s) => s.key)).filter((k) => typeof k === "string" && k !== loose && k !== HIDDEN_KEY);
    loaded = (roster.status === void 0 || roster.status === "ready") && all.length > 0;
    if (!drag && !dirty) {
      try {
        state = read();
      } catch {
      }
    }
    if (loaded && conn) {
      const shape = JSON.stringify(base.map((s) => [s.key, s.rowKeys]));
      if (lastShape[conn] !== shape) {
        lastShape[conn] = shape;
        arrived[conn] = (arrived[conn] ?? 0) + 1;
      }
      const here = new Set(all.map((r) => r.scope?.profile)), prev = lastList[conn], mine = state.overrides?.[conn] ?? {};
      if (!prev || prev.size !== here.size || [...here].some((p) => !prev.has(p))) {
        lastList[conn] = here;
        doomed[conn] = Object.entries(mine).filter(([p]) => !here.has(p));
      }
    }
    const ready = loaded, degraded = !folderIds.length && Boolean(state.folderOrder[conn]?.length);
    let follow = Boolean(drag?.followed);
    if (drag && !follow && ready && conn) {
      sections = derive(state);
      const current = resolve2(drag.kind, drag.id);
      follow = Boolean(current && current.section !== drag.section);
    }
    if (ready && conn && (!drag || follow) && !degraded) {
      const next = complete(state), mark = next && JSON.stringify([conn, arrived[conn], next.order[conn], next.folderOrder[conn], next.overrides?.[conn]]);
      if (next && (!tried.has(mark) || !state.order[conn])) {
        tried.add(mark);
        const at = conn, lists = next.order[at], folders = next.folderOrder[at];
        const forgot = Object.fromEntries(Object.entries(state.order[at] ?? {}).map(([k, ids]) => [k, new Set(ids.filter((n) => !(lists[k] ?? []).includes(n)))]));
        const dropped = Object.entries(state.overrides?.[at] ?? {}).filter(([p, o]) => !same(next.overrides?.[at]?.[p], o));
        const seed = (latest) => complete(latest);
        seed.redo = (latest) => {
          const merged = { ...lists };
          for (const [k, stored] of Object.entries(latest.order[at] ?? {})) {
            const ids = forgot[k]?.size ? stored.filter((n) => !forgot[k].has(n)) : stored, have = new Set(ids);
            merged[k] = [...(lists[k] ?? []).filter((n) => !have.has(n)), ...ids];
          }
          const saved = latest.folderOrder[at], order = saved ? [...saved] : folders;
          if (saved) folders.forEach((id, i) => {
            if (order.includes(id)) return;
            let to = 0;
            for (let j = i - 1; j >= 0; j--) {
              const p = order.indexOf(folders[j]);
              if (p >= 0) {
                to = p + 1;
                break;
              }
            }
            order.splice(to, 0, id);
          });
          const own = { ...latest.overrides?.[at] ?? {} };
          for (const [p, o] of dropped) if (same(own[p], o)) delete own[p];
          const filled = withOverrides({ ...latest, order: { ...latest.order, [at]: merged }, folderOrder: { ...latest.folderOrder, [at]: order } }, at, own);
          return same(filled, latest) ? null : filled;
        };
        if (!commit(seed) && refused) message = "Launch layout capacity limit reached \u2014 reset order to free space; new order not saved.";
      }
    }
    sections = derive(state);
    if (undoState?.at === conn && loaded && folderIds.length) {
      const fo = state.folderOrder?.[conn], wroteF = undoState.wrote.folderOrder;
      if (fo && wroteF && fo.some((f) => !wroteF.includes(f) && !(undoState.sight ?? []).includes(f))) undoState.sight = fo;
      const gone = undoState.gone ??= {};
      for (const [k, ids] of Object.entries(undoState.wrote.order ?? {})) {
        if (k === HIDDEN_KEY) continue;
        const shown = new Set((base.find((x) => x.key === k)?.rowKeys ?? []).map(profile)), slots = state.order?.[conn]?.[k] ?? [];
        for (const n of ids) if (!shown.has(n) && !slots.includes(n) && !(gone[k] ?? []).includes(n)) gone[k] = [...gone[k] ?? [], n];
      }
    }
    if (drag) {
      const current = resolve2(drag.kind, drag.id);
      if (!current) {
        drag = null;
        drop = null;
        refusal = null;
      } else if (current.section !== drag.section) {
        drag = { ...current, followed: true };
        drop = null;
        refusal = null;
      }
    }
    return sections;
  }
  function resolve2(kind, id) {
    return kind === "folder" ? folderKeys().includes(id) || drag?.kind === "bot" && sections.some((s) => s.key === id) ? { kind, id, section: id } : null : kind === "bot" && profile(id) ? { kind, id, section: owner(id)?.key } : null;
  }
  const allowed = (to) => {
    if (!drag || !to) return false;
    if (drag.kind === "folder") return to.kind === "folder";
    if (to.kind === "bot") return to.section === drag.section || crossable(drag.section, to.section);
    return to.section !== drag.section && crossable(drag.section, to.section);
  };
  function guidance(kind, id) {
    if (drag?.kind !== "bot") return { kind, id, text: "Drop folders on named folder headers; Unassigned and Hidden stay last." };
    if (kind === "folder" && id === drag.section) return { kind, id, text: "Drop on a bot row in this folder to choose a position." };
    const into = kind === "folder" ? id : owner(id)?.key;
    return drag.section === HIDDEN_KEY || into === HIDDEN_KEY ? { kind, id, text: "Launch cannot move bots into or out of Hidden \u2014 hide and unhide bots in BOTS." } : null;
  }
  function across(from, to, after) {
    let result = null;
    const change = (latest) => {
      if (!conn) return null;
      const full = complete(latest) ?? latest;
      sections = derive(full);
      const source = resolve2("bot", from), into = to.kind === "bot" ? resolve2("bot", to.id)?.section : to.id, row = rowByKey.get(from);
      if (!source || !row || source.section === into || !crossable(source.section, into)) return null;
      const dest = sections.find((s) => s.key === into), ids = dest ? [...dest.rowKeys] : [];
      let at = 0;
      if (to.kind === "bot") {
        at = ids.indexOf(to.id);
        if (at < 0) return null;
        if (after) at++;
      }
      const home = base.find((s) => s.key !== HIDDEN_KEY && s.rowKeys.includes(from))?.key;
      if (!home) return null;
      const op = { at: conn, id: profile(from), to: into, home, prev: at ? profile(ids[at - 1]) : null };
      result = { name: row.name, folder: dest?.name ?? folderNames[into] ?? "Unassigned", at, count: ids.length + 1 };
      change.redo = (doc) => applyAcross(doc, op);
      return applyAcross(full, op);
    };
    const changed = commit(change);
    if (changed) {
      undoState = null;
      announcement = `${result.name} moved to ${result.folder}, position ${result.at + 1} of ${result.count}.`;
    } else if (refused) announcement = message;
    return changed;
  }
  function move(kind, from, to, after) {
    let result = null;
    const seen = kind === "folder" ? folderKeys() : owner(from) ? [...owner(from).rowKeys] : null;
    const change = (latest) => {
      if (!conn) return null;
      const full = complete(latest) ?? latest;
      sections = derive(full);
      const source = resolve2(kind, from), target2 = resolve2(kind, to);
      if (!source || !target2 || source.kind !== target2.kind || source.section !== target2.section && kind === "bot") return null;
      const ids = kind === "folder" ? folderKeys() : [...owner(from).rowKeys], shown = [...ids];
      if (from === to || !ids.includes(from) || !ids.includes(to)) return null;
      ids.splice(ids.indexOf(from), 1);
      ids.splice(ids.indexOf(to) + (after ? 1 : 0), 0, from);
      const adopt = same(ids, shown);
      if (adopt && (!dirty || !seen || same(seen, shown))) return null;
      const at = ids.indexOf(from);
      result = { at, count: ids.length, name: kind === "folder" ? sections.find((s) => s.key === from).name : rowByKey.get(from).name };
      const id = kind === "folder" ? (x) => x : profile, op = { at: conn, kind, section: source.section, id: id(from), prev: at ? id(ids[at - 1]) : null };
      change.redo = (doc) => applyMove(doc, op);
      return adopt ? full : applyMove(full, op);
    };
    const changed = commit(change);
    if (changed) {
      undoState = null;
      announcement = `${result.name} moved to position ${result.at + 1} of ${result.count}.`;
    } else if (refused) announcement = message;
    return changed;
  }
  const transient = () => JSON.stringify({ drag, drop, refusal });
  return {
    project,
    snapshot: () => ({ drag, drop, refusal, message, announcement, canUndo: Boolean(undoState && undoState.at === conn) }),
    begin(kind, id) {
      drag = resolve2(kind, id);
      drop = null;
      refusal = null;
      announcement = "";
      emit();
      return Boolean(drag);
    },
    hover(kind, id, after = false) {
      const before = transient(), valid = allowed(resolve2(kind, id));
      drop = valid ? { kind, id, after } : null;
      refusal = valid ? null : drag ? guidance(kind, id) : null;
      if (before !== transient()) emit();
      return valid;
    },
    drop(kind, id, after = false) {
      const to = resolve2(kind, id), valid = allowed(to), result = valid ? drag.kind === "bot" && (kind === "folder" || to.section !== drag.section) ? across(drag.id, to, after) : move(kind, drag.id, id, after) : false;
      drag = null;
      drop = null;
      refusal = null;
      emit();
      return result;
    },
    end() {
      if (drag || drop || refusal) {
        drag = null;
        drop = null;
        refusal = null;
        emit();
      }
    },
    clearClick() {
      if (drag || drop || refusal) {
        drag = null;
        drop = null;
        refusal = null;
        emit();
      }
    },
    consumeClick() {
      return Boolean(drag);
    },
    toggle(id) {
      const shown = sections.find((s) => s.key === id);
      if (drag || !shown) return;
      undoState = null;
      commit((latest) => ({ ...latest, collapsed: shown.collapsed ? latest.collapsed.filter((k) => k !== id) : latest.collapsed.includes(id) ? latest.collapsed : [...latest.collapsed, id] }));
      emit();
    },
    keyboard(kind, id, delta) {
      if (delta !== -1 && delta !== 1) return;
      const source = resolve2(kind, id);
      if (!source) return;
      const ids = kind === "folder" ? folderKeys() : owner(id).rowKeys, target2 = ids[ids.indexOf(id) + delta];
      if (target2) {
        move(kind, id, target2, delta === 1);
        emit();
      }
    },
    // Rule 7: Reset = a fresh snapshot of BOTS' current order for the connection being viewed only (A5). Other
    // connections and the earlier candidates' read-only fields are left as they are.
    reset() {
      drag = null;
      drop = null;
      refusal = null;
      const at = conn;
      if (!at) {
        emit();
        return;
      }
      const without = (map, c) => {
        const out = { ...map };
        delete out[c];
        return out;
      };
      const change = (latest) => {
        const cleared = withOverrides({ ...latest, ...noLegacy, order: without(latest.order, at), folderOrder: without(latest.folderOrder, at) }, at, null);
        delete cleared.knownFolders;
        const fresh = complete(cleared), lists = fresh?.order[at] ?? {}, folders = fresh?.folderOrder[at];
        const put = (doc) => {
          const one = withOverrides({ ...doc, order: { ...doc.order, [at]: lists }, folderOrder: folders ? { ...doc.folderOrder, [at]: folders } : without(doc.folderOrder, at) }, at, null);
          if (!overCapacity(normalize(one))) return one;
          const escape = { ...one, order: { [at]: lists }, folderOrder: folders ? { [at]: folders } : {} };
          delete escape.overrides;
          return escape;
        };
        change.redo = (doc) => {
          const again = put(doc);
          return same(normalize(again), doc) ? null : again;
        };
        const next = put(latest);
        if (same(normalize(next), latest)) return null;
        if (!replaying && !undoState?.kept) undoState = { at, order: latest.order[at] ?? {}, folderOrder: latest.folderOrder[at], overrides: latest.overrides?.[at], wrote: { order: lists, folderOrder: folders }, had: lastList[at], shown: Object.fromEntries(sections.map((x) => [x.key, x.rowKeys.map(profile)])) };
        return next;
      };
      const changed = commit(change);
      if (changed) announcement = "Launch order reset to BOTS order. Undo is available.";
      else if (!refused && undoState?.at === conn) undoState.stale = true;
      emit();
    },
    undo() {
      if (!undoState || undoState.at !== conn) return;
      const arrivals = (now, wrote, before, gone = [], shown = [], filed = /* @__PURE__ */ new Set()) => {
        if (!now || !wrote || !before || same(now, wrote)) return null;
        const back = gone.filter((n) => now.includes(n) && !filed.has(n)), added = now.filter((n) => !wrote.includes(n) || back.includes(n));
        if (!same(now.slice(0, added.length), added) || !same(now.filter((n) => !added.includes(n)), wrote.filter((n) => now.includes(n) && !back.includes(n)))) return null;
        const top = now.filter((n) => !before.includes(n) || added.includes(n) && (!shown.includes(n) || filed.has(n)));
        const out = [...top, ...before.filter((n) => now.includes(n) ? !top.includes(n) : !wrote.includes(n))];
        out.merged = true;
        return out;
      };
      const folderArrivals = (now, wrote, before, sight) => {
        if (!now || !wrote || !before || !sight || same(now, wrote)) return null;
        const added = now.filter((f) => !wrote.includes(f));
        if (!added.length || !same(now, sight.filter((f) => now.includes(f))) || !same(now.filter((f) => wrote.includes(f)), wrote.filter((f) => now.includes(f)))) return null;
        const bots = [...pressedIds, ...now.filter((f) => !pressedIds.includes(f))];
        return placeFolders(before.filter((f) => now.includes(f) || !wrote.includes(f)), bots, (f) => added.includes(f) && !before.includes(f));
      };
      const saved = undoState, at = saved.at, pressedIds = [...folderIds];
      let kept = false;
      const known = lastList[at], had = saved.had, unreadable = !folderIds.length && Boolean(saved.folderOrder?.length);
      const shownNow = saved.stale && rowByKey.size && !unreadable ? Object.fromEntries(effective(prune(withOverrides(state, at, state.overrides?.[at] ?? saved.overrides))).map((s) => [s.key, new Set(s.rowKeys.map(profile))])) : null;
      const pick = (now, wrote, before) => {
        const v = now === void 0 || same(now, wrote) || wrote === void 0 && before !== void 0 ? before ?? now : now;
        if (v === now && now !== void 0 && before !== void 0 && !same(now, before)) kept = true;
        return v;
      };
      const changed = commit((latest) => {
        kept = false;
        const mine = latest.order[at] ?? {}, out = {}, filings = Object.entries(latest.overrides?.[at] ?? {});
        for (const k of keysOf(saved.order, mine)) {
          let v = arrivals(mine[k], saved.wrote.order[k], saved.order[k], saved.gone?.[k], saved.shown?.[k], new Set(filings.filter(([, o]) => o.to === k).map(([n]) => n))) ?? pick(mine[k], saved.wrote.order[k], saved.order[k]);
          if (shownNow && (v === saved.order[k] || v.merged)) {
            const ids = shownNow[k] ?? /* @__PURE__ */ new Set();
            v = v.filter((n) => ids.has(n));
          }
          if (v) out[k] = v;
        }
        const folders = folderArrivals(latest.folderOrder[at], saved.wrote.folderOrder, saved.folderOrder, saved.sight) ?? pick(latest.folderOrder[at], saved.wrote.folderOrder, saved.folderOrder), folderOrder = { ...latest.folderOrder };
        if (folders) folderOrder[at] = folders;
        else delete folderOrder[at];
        const now = latest.overrides?.[at];
        if (now !== void 0 && !same(now, saved.overrides)) kept = true;
        const restored = now ?? (known && had && saved.overrides ? Object.fromEntries(Object.entries(saved.overrides).filter(([p]) => known.has(p) || !had.has(p))) : saved.overrides);
        return withOverrides({ ...latest, order: { ...latest.order, [at]: out }, folderOrder }, at, restored);
      });
      if (changed) {
        undoState = null;
        announcement = kept ? "Launch order restored; lists changed since the Reset keep their newer order." : "Launch order restored.";
      } else if (refused) {
        saved.kept = true;
        message = "Launch layout capacity limit reached \u2014 reset order to free space; order not restored.";
        announcement = "Launch order not restored \u2014 capacity limit reached.";
      }
      emit();
    },
    cancel() {
      drag = null;
      drop = null;
      refusal = null;
    }
  };
}

// src/roster.mjs
var clean = (value) => typeof value === "string" ? value.trim() : "";
var record = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
var metaOf = (bot) => record(bot?.ui_meta?.["hermes-bots"]) ? bot.ui_meta["hermes-bots"] : {};
var unassigned = "section:unassigned";
var numeric = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
var titleCase = (name) => name.replace(/[-_]+/g, " ").trim().replace(/\b\w/g, (ch) => ch.toUpperCase());
function localMeta(raw) {
  if (record(raw?.v2)) return { map: raw.v2, scoped: true };
  if (record(raw?.v1)) return { map: raw.v1, scoped: false };
  return null;
}
function aliasIndex(routes) {
  const index = /* @__PURE__ */ new Map();
  for (const route of Array.isArray(routes) ? routes : []) {
    const c = clean(route?.connectionId), p = clean(route?.profile), t = clean(route?.targetProfile);
    if (!c || !p || !t || p === t) continue;
    const at = c + "::" + t;
    index.set(at, index.has(at) ? null : { name: p, keys: [c + "::" + p, p] });
  }
  return index;
}
function resolve(bot, local, aliases, connectionId) {
  const ui = metaOf(bot), claim = aliases.get(connectionId + "::" + bot.name), alias = claim && claim.name !== bot.name ? claim : null;
  const own = local ? local.map[local.scoped ? connectionId + "::" + bot.name : bot.name] : void 0;
  const lent = alias && local ? alias.keys.map((k) => local.map[k]).find(record) : void 0;
  const mine = record(own) ? own : record(lent) ? lent : null;
  return { meta: { ...ui, ...mine }, ui, mine, alias };
}
function displayName(bot, { ui, mine, alias }) {
  const title = clean(mine?.title) || (alias ? "" : clean(ui.title)), display = clean(bot.display_name);
  if (title || display) return title || display;
  if (alias) return titleCase(alias.name);
  if (bot.name.toLowerCase() === "default") return "Hermes";
  return titleCase(bot.name);
}
function buildRoster(profilesListReply, routes, windowScope, storedSections = [], botsMeta = null) {
  const empty = { rows: [], sections: [], hiddenCount: 0 };
  if (!validScope(windowScope) || !Array.isArray(profilesListReply?.profiles)) return empty;
  const connectionId = windowScope.connectionId, seen = /* @__PURE__ */ new Set(), source = [], resolved = /* @__PURE__ */ new Map(), local = localMeta(botsMeta), aliases = aliasIndex(routes);
  const routeKeys = new Set((Array.isArray(routes) ? routes : []).filter((r) => r?.connectionId === connectionId).map((r) => scopeKey(r.connectionId, r.profile ?? r.targetProfile)));
  const metaFor = (bot) => resolved.get(bot).meta;
  let hiddenCount = 0;
  for (const bot of profilesListReply.profiles) {
    if (!clean(bot?.name) || bot.remoteSource || bot.connectionId != null && bot.connectionId !== connectionId || seen.has(bot.name)) continue;
    seen.add(bot.name);
    resolved.set(bot, resolve(bot, local, aliases, connectionId));
    if (metaFor(bot).hidden) hiddenCount++;
    source.push(bot);
  }
  const activity = (bot) => Math.max(numeric(metaFor(bot).created) || numeric(metaOf(bot).created), numeric(bot.last_session?.last_active) * 1e3, numeric(bot.canonical_session?.last_active) * 1e3);
  source.sort((a, b) => Number(Boolean(metaFor(b).pinned)) - Number(Boolean(metaFor(a).pinned)) || activity(b) - activity(a));
  const folders = new Map(normalizeSections(storedSections).map((s) => [s.id, s.name]));
  for (const bot of source) {
    const meta = metaFor(bot), id = clean(meta.sectionId), name = clean(meta.sectionName);
    if (id && id !== "unassigned" && name && !folders.has(id)) folders.set(id, name);
  }
  const rows = source.map((bot) => {
    const key = scopeKey(connectionId, bot.name), id = clean(metaFor(bot).sectionId);
    return { key, scope: { connectionId, profile: bot.name }, name: displayName(bot, resolved.get(bot)), hasAvatar: bot.has_avatar === true, hidden: Boolean(metaFor(bot).hidden), sectionKey: folders.has(id) ? `section:${id}` : unassigned, hasRoute: routeKeys.has(key), isWindowProfile: bot.name === windowScope.profile };
  });
  const sections = [...folders].map(([id, name]) => ({ key: `section:${id}`, name, rowKeys: [] }));
  if (rows.some((row) => row.sectionKey === unassigned)) sections.push({ key: unassigned, name: "Unassigned", rowKeys: [] });
  const byKey = new Map(sections.map((s) => [s.key, s]));
  for (const row of rows) if (!row.hidden) byKey.get(row.sectionKey).rowKeys.push(row.key);
  return { rows: rows.filter((r) => !r.hidden), hiddenRows: rows.filter((r) => r.hidden), sections: sections.filter((s) => s.rowKeys.length), folderIds: [...folders.keys()].map((id) => `section:${id}`), folderNames: Object.fromEntries([...folders].map(([id, name]) => [`section:${id}`, name])), hiddenCount };
}

// src/roster-adapter.mjs
var blank = () => ({ rows: [], sections: [], hiddenCount: 0, avatars: {} });
var record2 = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
var usable = (meta) => record2(meta?.v2) ? 2 : record2(meta?.v1) ? 1 : 0;
var safePicture = (reply) => reply?.found === true && typeof reply.data === "string" && reply.data.length < 300 * 1024 && /^data:image\/(png|jpeg|webp|gif);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)$/.test(reply.data) ? reply.data : null;
function createRoster({ host: host2, getWindowScope, getWindowRoute, getSections = () => [], getBotsMeta = () => null, onChange = () => {
} }) {
  let disposed = false, generation = 0, active = 0, lastMeta = null;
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
      const { valid, resolve: resolve2 } = waiting.shift();
      if (disposed || !valid()) {
        resolve2(null);
        continue;
      }
      active++;
      let released = false;
      resolve2(() => {
        if (!released) {
          released = true;
          active--;
          pump();
        }
      });
    }
  }
  const acquire = (valid) => new Promise((resolve2) => {
    waiting.push({ valid, resolve: resolve2 });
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
      const fresh = getBotsMeta();
      if (usable(fresh) >= usable(lastMeta)) lastMeta = fresh;
      const roster = buildRoster(reply, routes, scope, getSections(), lastMeta);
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
    waiting.splice(0).forEach(({ resolve: resolve2 }) => resolve2(null));
    attempts.clear();
  } };
}

// src/bots-layout-read.mjs
function readBotsSections() {
  try {
    return JSON.parse(globalThis.localStorage.getItem("hermes.plugin.hermes-bots.bot-sections-v1"));
  } catch {
    return [];
  }
}
function readBotsMeta() {
  let v2 = null, v1 = null;
  try {
    v2 = JSON.parse(globalThis.localStorage.getItem("hermes.plugin.hermes-bots.bot-meta-v2"));
  } catch {
    v2 = null;
  }
  try {
    v1 = JSON.parse(globalThis.localStorage.getItem("hermes.plugin.hermes-bots.bot-meta"));
  } catch {
    v1 = null;
  }
  return { v2, v1 };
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
var displayText = (value) => typeof value === "string" ? value.replace(/\bQUICK\b/g, "Launch") : value;
var failure = (kind, message) => Object.assign(new Error(message), { kind });
function verifyCreateReceipt(reply, profile) {
  if (reply?.info?.desktop_protocol !== "hermes-gateway-v1") throw failure("unsupported", "Unsupported gateway \u2014 Launch requires hermes-gateway-v1");
  if (typeof reply.stored_session_id !== "string" || !reply.stored_session_id.trim()) throw failure("refused", "Malformed create receipt");
  if (reply.info.profile_name !== profile) throw failure("refused", "Create receipt profile does not match the requested profile");
  return { storedSessionId: reply.stored_session_id };
}
function withTimeout(fn, timeoutMs, signal) {
  return new Promise((resolve2, reject) => {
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
    Promise.resolve().then(fn).then((value) => finish(resolve2, value), (error) => finish(reject, error));
  });
}
function registerQuickTab(ctx) {
  const host2 = SDK2.host, listeners = /* @__PURE__ */ new Set(), timers = /* @__PURE__ */ new Set(), controllers = /* @__PURE__ */ new Set();
  const retryRequests = /* @__PURE__ */ new Map(), unsupported = /* @__PURE__ */ new Map(), pendingStorage = /* @__PURE__ */ new Map();
  let disposed = false, rosterShown = false, rosterRequest = null, routes = [], routeError = "Checking connection route\u2026", routeEpoch = 0, routeRefresh = null;
  const readScope = () => ({ connectionId: host2?.state?.connectionId?.get?.() ?? null, profile: host2?.state?.profile?.get?.() ?? "" });
  const key = (scope2) => scopeKey(scope2.connectionId, scope2.profile);
  const same2 = (a, b) => key(a) === key(b);
  const focused = () => host2.state.focusedStoredSessionId.get();
  let scope = readScope(), doc;
  try {
    doc = ctx.storage.get(STORAGE_KEY, null);
  } catch {
    doc = null;
  }
  let state = deserialize(doc, scope.connectionId, scope.profile), snapshot, roster;
  const layout = createQuickLayout({ storage: ctx.storage, onChange: () => {
    if (!disposed) publish();
  } });
  roster = createRoster({ host: new Proxy(host2, { get(target, prop) {
    if (prop === "profileRoutes") return async () => routes;
    if (prop === "requestProfile") return (route, method, params, timeout, ...rest) => target.requestProfile(route, method, params, method === "profiles.list" ? ADAPTER_SWITCHES.ROUTED_RPC_TIMEOUT_MS : timeout, ...rest);
    return target[prop];
  } }), getSections: readBotsSections, getBotsMeta: readBotsMeta, getWindowScope: readScope, getWindowRoute: () => matchingRoute(readScope()), onChange: () => {
    if (!disposed) publish();
  } });
  for (const row of documentOf(doc).entries) {
    const owner = { connectionId: row.connectionId, profile: row.profile };
    if (!same2(owner, scope)) state = { ...state, scopeStates: { ...state.scopeStates, [key(owner)]: initialState(owner, row.storedSessionId) } };
  }
  const owned = (owner) => scopeState(state, owner);
  function replaceOwned(owner, value) {
    if (same2(owner, state.scope)) state = { ...value, scopeStates: state.scopeStates };
    else state = { ...state, scopeStates: { ...state.scopeStates, [key(owner)]: value } };
  }
  const bindingFor = (owner) => same2(owner, scope) ? "window-bound" : "route-bound";
  const deadline = (effect) => effect.binding === "route-bound" ? ADAPTER_SWITCHES.ROUTED_RPC_TIMEOUT_MS : ADAPTER_SWITCHES.RPC_TIMEOUT_MS;
  function matchingRoute(owner) {
    return routes.find((r) => r && r.connectionId === owner.connectionId && r.profile === owner.profile && r.targetProfile === owner.profile && ["local", "remote"].includes(r.mode));
  }
  function unavailableReason(owner = scope) {
    const entry = owned(owner);
    if (!validScope(owner) || owner.connectionId !== scope.connectionId) return "Launch unavailable \u2014 no window connection/profile";
    if (typeof host2?.state?.focusedStoredSessionId?.get !== "function" || typeof SDK2.COMPOSER_AREAS?.middleware !== "string" || typeof host2?.openSession !== "function" || typeof host2?.request !== "function" || typeof SDK2.randomUuid !== "function") return "Launch unavailable \u2014 update Desktop session/composer SDK";
    if (entry?.mintSupport === "unsupported" || unsupported.has(key(owner))) return entry?.retryError ?? unsupported.get(key(owner)) ?? "Unsupported gateway";
    if (pendingStorage.has(key(owner))) return "Quick chat storage unavailable \u2014 click Quick chat to retry saving; no new chat will be created";
    if (ADAPTER_SWITCHES.CREATE_DOOR === "requestProfile") {
      if (typeof host2.profileRoutes !== "function" || typeof host2.requestProfile !== "function") return "Launch unavailable \u2014 routed create SDK is missing";
      if (!matchingRoute(owner)) return routeError || "Launch unavailable \u2014 no matching connection route";
    }
    return null;
  }
  function mintAvailable(owner = scope) {
    return !disposed && !unavailableReason(owner);
  }
  const botReason = (raw, enabled) => {
    const text = displayText(raw);
    return enabled ? text.replace(/click Quick chat/gi, "click this bot") : text.replace(/(?:[;—]\s*)?click (?:Quick chat|this bot) to retry[^;—]*/gi, "").trim();
  };
  const botRetry = (text) => {
    const line = displayText(String(text)).replace(/click Quick chat/gi, "click this bot");
    return /click .*retry/i.test(line) ? line : `${line} \u2014 click this bot to retry`;
  };
  function publish() {
    const reason = unavailableReason();
    const line = reason ?? (state.retryError ? /click .*retry/i.test(state.retryError) ? state.retryError : `${state.retryError} \u2014 click Quick chat to retry` : null) ?? (state.status === "MINTING" ? "Opening a new quick chat\u2026" : state.probing ? "Checking quick chat\u2026" : state.status === "REMEMBERED" ? "Remembered quick chat" : "Start a quick chat");
    snapshot = { ...state, retryStorage: !disposed && pendingStorage.has(key(scope)), available: !disposed && !reason, retryRoute: !disposed && state.mintSupport !== "unsupported" && validScope(scope) && !matchingRoute(scope) && typeof host2.profileRoutes === "function" && typeof host2.requestProfile === "function", title: state.metadata?.title || "Quick chat", lastActivity: state.metadata?.lastActivity ?? null, line: displayText(line) };
    const listing = roster?.snapshot(), bots = {};
    if (listing) {
      for (const row of [...listing.rows, ...listing.hiddenRows ?? []]) {
        if (row.scope.connectionId !== scope.connectionId) continue;
        const entry = owned(row.scope) ?? deserialize(doc, row.scope.connectionId, row.scope.profile), reason2 = unavailableReason(row.scope);
        const enabled = !disposed && row.hasRoute && (!reason2 || pendingStorage.has(row.key));
        bots[row.key] = { key: row.key, name: row.name, avatar: listing.avatars[row.key] ?? null, isWindowProfile: same2(row.scope, scope), status: entry.status, line: (reason2 ? botReason(reason2, enabled) : null) ?? (entry.retryError ? botRetry(entry.retryError) : null) ?? (entry.status === "MINTING" ? "opening\u2026" : entry.probing ? "checking\u2026" : entry.status === "REMEMBERED" ? entry.savedWithoutOpen ? "Saved \u2014 click to open" : "saved" : "\u2014"), enabled };
      }
      const connecting = !validScope(scope), waiting = connecting || rosterShown && listing.connectionId !== scope.connectionId;
      snapshot = { ...snapshot, roster: waiting ? { status: "loading", line: connecting ? "Connecting\u2026" : "Loading bots\u2026", sections: [], hiddenCount: 0 } : { status: listing.status, line: listing.line, sections: layout.project(listing), hiddenCount: listing.hiddenCount }, bots, layout: layout.snapshot() };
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
      routeError = "Launch unavailable \u2014 no matching connection route";
    } catch {
      if (disposed || epoch !== routeEpoch) return;
      routeError = "Launch unavailable \u2014 connection routes failed; click Quick chat to retry";
    } finally {
      controllers.delete(controller);
    }
    publish();
  }
  function changeScope() {
    const next = readScope();
    if (same2(next, scope)) return;
    const connectionChanged = next.connectionId !== scope.connectionId;
    layout.cancel();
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
    return (effect.binding === "route-bound" ? scope.connectionId === owner.connectionId : same2(scope, owner)) && entry?.generation === effect.generation && entry?.opToken === effect.opToken;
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
      host2.notify?.({ kind, message: displayText(message) });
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
        if (!route || !same2(route, effect.scope) || route.targetProfile !== effect.scope.profile) throw Error("No confirmed profile route");
        routed = true;
        return host2.requestProfile(route, "session.info", { session_id: effect.id, profile: effect.scope.profile }, deadline(effect), { spawnPriority: "foreground" });
      }, deadline(effect), controller.signal);
      result = classifySessionInfo(answer, effect.scope.profile);
    } catch (error) {
      if (routed && !disposed && !isMissingSessionError(error)) void refreshRoutes();
      result = { outcome: routed && same2(route, effect.scope) && route.targetProfile === effect.scope.profile && isMissingSessionError(error) ? "not-found" : "unavailable" };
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
          if (!same2(scope, owner)) {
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
        } else if (state.generation !== generation || !same2(scope, capturedScope)) return;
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
        const entries2 = [state, ...Object.values(state.scopeStates ?? {})];
        const owners = entries2.filter((v) => v.status === "REMEMBERED" && v.storedSessionId === id || v.status === "MINTING" && v.prevStoredSessionId && v.prevStoredSessionId === id && v.anchorFocusedId === id);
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
      if (disposed || !same2(readScope(), windowOwner) || wait && (focused() !== anchor || !visible || reason === "visibility-rise" && host2.paneVisibility("hermes-quick-tab:pane").get() !== true)) return;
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
  const model = { beginLayoutDrag: (kind, id) => layout.begin(kind, id), hoverLayout: (kind, id, after) => layout.hover(kind, id, after), dropLayout: (kind, id, after) => layout.drop(kind, id, after), endLayoutDrag: () => layout.end(), clearDragClick: () => layout.clearClick(), moveLayout: (kind, id, delta) => layout.keyboard(kind, id, delta), toggleSection: (id) => layout.toggle(id), resetLayout: () => layout.reset(), undoLayout: () => layout.undo(), clickBot: (botKey) => {
    if (!layout.consumeClick()) return model.openBot(botKey);
  }, mount: (node) => {
    if (node && !disposed && !rosterShown) void refreshRoster("mount");
  }, subscribe(fn) {
    if (disposed) return () => {
    };
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, getSnapshot: () => snapshot, open: () => {
    if (!layout.consumeClick()) return gesture("ACTIVATE", "row");
  }, newQuick: () => {
    if (!layout.consumeClick()) return gesture("NEW_QUICK");
  }, refreshRoster: () => refreshRoster("manual"), openBot: (botKey) => {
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
    layout.cancel();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const controller of controllers) controller.abort();
    controllers.clear();
    listeners.clear();
  });
  ctx.register({ id: "pane", area: "panes", title: "Launch", data: { placement: "left", width: "260px", collapsible: true, hideOnly: true, tabTitle: () => "LAUNCH", tabTitleText: () => "LAUNCH", dock: { pane: "sessions", pos: "center", enforce: true } }, render: () => jsx2(QuickPane, { model }) });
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
