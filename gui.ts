import { Plugin, Slot } from "@opencode/plugin/gui"
import { createEffect, createSignal, onCleanup, untrack } from "solid-js"
import { cacheSegment, latestUsage } from "./cache"

export default Plugin.define({
  setup(ctx) {
    const ttlMs = (typeof ctx.options.cacheTtlMinutes === "number" ? ctx.options.cacheTtlMinutes : 5) * 60_000
    const debug = ctx.options.debug === true
    ctx.add(Slot, {
      at: "session.header",
      order: -20,
      render(props) {
        const label = document.createElement("span")
        label.className = "text-12-regular text-text-weak whitespace-nowrap"
        const [now, setNow] = createSignal(Date.now())
        const [usageVersion, setUsageVersion] = createSignal(0)
        let version = 0
        let lastDiagnostic = ""
        const diagnose = (reason: string, event?: { created?: number; data: { sessionID: string; assistantMessageID?: string } }) => untrack(() => {
          if (!debug) return
          const session = props.session
          const data = session.server.data
          const boundary = data.session.get(session.id)?.revert?.messageID
          const messages = data.session.message.list(session.id)
          const latest = latestUsage(messages, boundary)
          console.info("cache indicator diagnostic", JSON.stringify({
            reason, sessionID: session.id, serverID: session.server.id,
            active: props.active, connected: session.server.connected,
            eventMessageID: event?.data.assistantMessageID, eventTime: event?.created,
            messageCount: messages.length, boundary,
            latestMessageID: latest?.id, created: latest?.time.created, completed: latest?.time.completed,
            cacheRead: latest?.tokens.cache.read, cacheWrite: latest?.tokens.cache.write,
            now: Date.now(), ttlMs, displayed: label.textContent,
          }))
        })

        createEffect(() => {
          const session = props.session
          if (!props.active || !session.server.connected) return
          const sessionID = session.id
          let active = true
          const refreshUsage = (event: { created?: number; data: { sessionID: string; assistantMessageID?: string } }) => {
            if (event.data.sessionID !== sessionID) return
            diagnose("completion event", event)
            // Event listeners can run before the host finishes publishing its store update.
            queueMicrotask(() => {
              if (!active) return
              setNow(Date.now())
              setUsageVersion(++version)
              diagnose("after completion event", event)
            })
          }
          const data = session.server.data
          const stopEnded = data.on("session.step.ended", refreshUsage)
          const stopFailed = data.on("session.step.failed", refreshUsage)
          diagnose("subscribe")
          setNow(Date.now())
          const timer = setInterval(() => setNow(Date.now()), 15_000)
          onCleanup(() => {
            active = false
            stopEnded()
            stopFailed()
            clearInterval(timer)
          })
        })

        createEffect(() => {
          usageVersion()
          const session = props.session
          if (!props.active || !session.server.connected) {
            label.hidden = true
            return
          }
          const data = session.server.data
          const info = data.session.get(session.id)
          const cache = cacheSegment(data.session.message.list(session.id), info?.revert?.messageID, ttlMs, now())
          label.hidden = !cache
          if (!cache) return
          label.textContent = `· Cache: ${cache.hit}${cache.rest}`
          if (debug) {
            const latest = latestUsage(data.session.message.list(session.id), info?.revert?.messageID)
            const diagnostic = `${session.server.id}:${session.id}:${latest?.id}:${latest?.time.completed}:${cache.remaining !== undefined && cache.remaining <= 0}`
            if (diagnostic !== lastDiagnostic) {
              lastDiagnostic = diagnostic
              diagnose("render")
            }
          }
          label.title = cache.remaining === undefined
            ? "No cache activity reported for the latest step."
            : cache.remaining <= 0
              ? "Estimated cache lifetime has expired. Provider TTL is not reported by OpenCode."
              : "Estimated cache lifetime remaining. Provider TTL is not reported by OpenCode."
        })
        return label
      },
    })
  },
})
