// @bun
// tui.tsx
import { memo as _$memo } from "@opentui/solid";
import { effect as _$effect } from "@opentui/solid";
import { insert as _$insert } from "@opentui/solid";
import { createTextNode as _$createTextNode } from "@opentui/solid";
import { insertNode as _$insertNode } from "@opentui/solid";
import { setProp as _$setProp } from "@opentui/solid";
import { createElement as _$createElement } from "@opentui/solid";
import { createComponent as _$createComponent } from "@opentui/solid";
import { Plugin } from "@opencode/plugin/tui";
import { createMemo, createSignal, onCleanup, Show } from "solid-js";

// cache.ts
function latestUsage(messages, boundary) {
  const boundaryIndex = boundary ? messages.findIndex((message) => message.id === boundary) : -1;
  if (boundary && boundaryIndex === -1)
    return;
  const end = boundaryIndex === -1 ? messages.length : boundaryIndex;
  const compactionIndex = messages.findLastIndex((message, index) => message.type === "compaction" && message.status === "completed" && index < end);
  return messages.findLast((message, index) => message.type === "assistant" && message.tokens !== undefined && index > compactionIndex && index < end);
}
function duration(ms) {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}m` : `${minutes}m`;
}
function cacheSegment(messages, boundary, ttlMs, now) {
  const last = latestUsage(messages, boundary);
  if (!last)
    return;
  const read = last.tokens.cache.read;
  const write = last.tokens.cache.write;
  const prompt = read + write + last.tokens.input;
  if (prompt <= 0)
    return;
  if (read === 0 && write === 0)
    return { hit: "--", rest: "", remaining: undefined };
  const hit = `${Math.round(read / prompt * 100)}%`;
  const expires = (last.time.completed ?? last.time.created) + ttlMs;
  const remaining = expires - now;
  if (remaining <= 0)
    return { hit, rest: " cold", remaining };
  return { hit, rest: ` ${duration(remaining)}`, remaining };
}

// tui.tsx
var DEFAULT_CACHE_TTL_MINUTES = 5;
var CACHE_WARNING_MS = 60000;
function CacheStatus(props) {
  const theme = props.context.theme;
  const options = props.context.options;
  const ttlMs = (typeof options.cacheTtlMinutes === "number" ? options.cacheTtlMinutes : DEFAULT_CACHE_TTL_MINUTES) * 60000;
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), 15000);
  onCleanup(() => clearInterval(timer));
  const cache = createMemo(() => {
    const session = props.context.data.session.get(props.sessionID);
    return cacheSegment(props.context.data.session.message.list(props.sessionID), session?.revert?.messageID, ttlMs, now());
  });
  const color = () => {
    const remaining = cache()?.remaining;
    if (remaining === undefined)
      return theme.text.muted;
    if (remaining <= 0)
      return theme.text.feedback.error.base;
    return remaining < CACHE_WARNING_MS ? theme.text.feedback.warning.base : theme.text.feedback.success.base;
  };
  return _$createComponent(Show, {
    get when() {
      return cache();
    },
    children: (value) => (() => {
      var _el$ = _$createElement("text"), _el$2 = _$createElement("span"), _el$4 = _$createElement("span"), _el$5 = _$createElement("span"), _el$6 = _$createElement("span");
      _$insertNode(_el$, _el$2);
      _$insertNode(_el$, _el$4);
      _$insertNode(_el$, _el$5);
      _$insertNode(_el$, _el$6);
      _$setProp(_el$, "wrapMode", "none");
      _$setProp(_el$, "truncate", true);
      _$setProp(_el$, "flexShrink", 1);
      _$setProp(_el$, "minWidth", 0);
      _$insertNode(_el$2, _$createTextNode(`\xB7 Cache: `));
      _$insert(_el$4, () => value().hit);
      _$insert(_el$5, () => value().rest);
      _$insertNode(_el$6, _$createTextNode(` \xB7`));
      _$effect((_p$) => {
        var _v$ = {
          fg: theme.text.muted
        }, _v$2 = {
          fg: theme.text.base
        }, _v$3 = {
          fg: color()
        }, _v$4 = {
          fg: theme.text.muted
        };
        _v$ !== _p$.e && (_p$.e = _$setProp(_el$2, "style", _v$, _p$.e));
        _v$2 !== _p$.t && (_p$.t = _$setProp(_el$4, "style", _v$2, _p$.t));
        _v$3 !== _p$.a && (_p$.a = _$setProp(_el$5, "style", _v$3, _p$.a));
        _v$4 !== _p$.o && (_p$.o = _$setProp(_el$6, "style", _v$4, _p$.o));
        return _p$;
      }, {
        e: undefined,
        t: undefined,
        a: undefined,
        o: undefined
      });
      return _el$;
    })()
  });
}
var tui_default = Plugin.define({
  id: "semidark.cacheindicator",
  setup(context) {
    return context.ui.slot({
      append: "prompt.footer.status",
      render: (input) => _$createComponent(Show, {
        get when() {
          return _$memo(() => input.mode === "normal")() ? input.sessionID : undefined;
        },
        children: (sessionID) => _$createComponent(CacheStatus, {
          context,
          get sessionID() {
            return sessionID();
          }
        })
      })
    });
  }
});
export {
  tui_default as default
};
