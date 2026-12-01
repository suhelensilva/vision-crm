"use client"

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { EMOJI_GROUPS, type EmojiGroup } from "@/lib/emoji"

/**
 * Botão "😊 Emoji" com o quadro dos emojis que o WhatsApp aceita (o mesmo da extensão).
 * Cada clique num emoji chama onPick(emoji); os usados por último aparecem em "Recentes".
 */
const RECENT_KEY = "vision-emoji-recentes"
const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'

/** Quais emojis este computador consegue desenhar (o Windows 10 não tem os mais novos: viram quadradinho). */
let drawable: ((e: string) => boolean) | null = null
function canDraw(): (e: string) => boolean {
  if (drawable) return drawable
  try {
    const cache = new Map<string, boolean>()
    const c = document.createElement("canvas")
    c.width = c.height = 40
    const ctx = c.getContext("2d", { willReadFrequently: true })
    if (!ctx) throw new Error("sem canvas")
    ctx.font = `28px ${EMOJI_FONT}`
    ctx.textBaseline = "top"
    const refW = ctx.measureText("😀").width
    const draw = (e: string) => { ctx.clearRect(0, 0, 40, 40); ctx.fillText(e, 2, 2); return ctx.getImageData(0, 0, 40, 40).data }
    const tofu = draw(String.fromCodePoint(0x10fffd)) // caractere que nenhuma fonte tem: o "quadradinho"
    drawable = (e: string) => {
      const hit = cache.get(e)
      if (hit !== undefined) return hit
      let ok = true
      if (refW && ctx.measureText(e).width > refW * 1.4) ok = false // não junta: viraria 2 emojis
      else {
        const d = draw(e)
        let same = true
        for (let i = 0; i < d.length; i++) if (d[i] !== tofu[i]) { same = false; break }
        ok = !same
      }
      cache.set(e, ok)
      return ok
    }
  } catch {
    drawable = () => true
  }
  return drawable
}

export function EmojiButton({ onPick, style }: { onPick: (emoji: string) => void; style?: CSSProperties }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={btn}
        type="button"
        title="Emojis do WhatsApp"
        onMouseDown={(e) => e.preventDefault()} // não tira o cursor da mensagem
        onClick={() => setOpen((v) => !v)}
        style={style}
      >
        😊 Emoji
      </button>
      {open && <EmojiPanel anchor={btn.current} onPick={onPick} onClose={() => setOpen(false)} />}
    </>
  )
}

function EmojiPanel({ anchor, onPick, onClose }: { anchor: HTMLElement | null; onPick: (emoji: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const [active, setActive] = useState("")
  const [recent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") } catch { return [] }
  })

  const groups = useMemo(() => {
    const can = canDraw()
    const all: EmojiGroup[] = [
      ...(recent.length ? [{ id: "recentes", icon: "🕘", label: "Recentes", list: recent.join(" ") }] : []),
      ...EMOJI_GROUPS,
    ]
    return all
      .map((g) => (g.id === "bandeiras" ? g : { ...g, list: g.list.split(" ").filter((e) => can(e)).join(" ") }))
      .filter((g) => g.list)
  }, [recent])

  // embaixo do botão; se não couber, em cima
  useEffect(() => {
    const el = box.current
    if (!el || !anchor) return
    const r = anchor.getBoundingClientRect()
    const h = el.offsetHeight
    const w = el.offsetWidth
    const top = window.innerHeight - r.bottom >= h + 12 ? r.bottom + 6 : Math.max(8, r.top - h - 6)
    setPos({ top, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) })
  }, [anchor])

  // fecha clicando fora ou no Esc (só o quadro, não a janela embaixo)
  useEffect(() => {
    const off = (e: MouseEvent) => {
      const t = e.target as Node
      if (box.current?.contains(t) || anchor?.contains(t)) return
      onClose()
    }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); onClose() } }
    document.addEventListener("mousedown", off, true)
    window.addEventListener("keydown", esc, true)
    return () => { document.removeEventListener("mousedown", off, true); window.removeEventListener("keydown", esc, true) }
  }, [anchor, onClose])

  function pick(e: string) {
    try {
      const next = [e, ...JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter((x: string) => x !== e)].slice(0, 27)
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {}
    onPick(e)
  }

  function jump(id: string) {
    const s = scroll.current
    const sec = s?.querySelector<HTMLElement>(`[data-sec="${id}"]`)
    if (s && sec) s.scrollTop = sec.offsetTop - s.offsetTop
  }

  function onScroll() {
    const s = scroll.current
    if (!s) return
    let cur = groups[0]?.id || ""
    for (const sec of s.querySelectorAll<HTMLElement>("[data-sec]")) if (sec.offsetTop - s.offsetTop <= s.scrollTop + 8) cur = sec.dataset.sec || cur
    setActive(cur)
  }

  const on = active || groups[0]?.id
  return (
    <div ref={box} onMouseDown={(e) => e.preventDefault()} style={{ ...panel, top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}>
      <div style={tabs}>
        {groups.map((g) => (
          <button key={g.id} type="button" title={g.label} onClick={() => jump(g.id)} style={{ ...tab, ...(on === g.id ? tabOn : {}) }}>{g.icon}</button>
        ))}
      </div>
      <div ref={scroll} onScroll={onScroll} style={scrollBox}>
        {groups.map((g) => {
          const list = g.list.split(" ")
          return (
            <div key={g.id} data-sec={g.id}>
              <b style={secTitle}>{g.label}</b>
              {g.note && <small style={secNote}>{g.note}</small>}
              <div style={grid}>
                {list.map((e, i) => (
                  <button key={e + i} type="button" title={g.titles?.[i] || undefined} onClick={() => pick(e)} style={cell}
                    onMouseEnter={(ev) => { ev.currentTarget.style.background = "var(--hover)" }}
                    onMouseLeave={(ev) => { ev.currentTarget.style.background = "transparent" }}>{e}</button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <div style={foot}>Mais emojis: tecla <kbd style={kbd}>Windows</kbd> + <kbd style={kbd}>.</kbd> (ponto)</div>
    </div>
  )
}

const panel: CSSProperties = { position: "fixed", zIndex: 80, width: 352, display: "flex", flexDirection: "column", overflow: "hidden", background: "var(--popup)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: 14, boxShadow: "0 14px 36px rgba(0,0,0,.55)" }
const tabs: CSSProperties = { display: "flex", padding: "4px 6px 0", borderBottom: "1px solid var(--soft)" }
// a borda é escrita sempre do mesmo jeito (borderColor) pra o React não "esquecer" de apagar a cor da aba anterior
const tab: CSSProperties = { flex: 1, height: 34, padding: 0, borderStyle: "solid", borderWidth: "0 0 2px 0", borderColor: "transparent", background: "transparent", cursor: "pointer", fontSize: 17, lineHeight: 1, filter: "grayscale(1)", opacity: 0.65, fontFamily: EMOJI_FONT }
const tabOn: CSSProperties = { filter: "none", opacity: 1, borderColor: "transparent transparent var(--accent) transparent" }
const scrollBox: CSSProperties = { height: 290, overflowY: "auto", padding: "0 8px 8px" }
const secTitle: CSSProperties = { display: "block", padding: "10px 4px 4px", fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--muted)" }
const secNote: CSSProperties = { display: "block", margin: "0 4px 4px", fontSize: 11, color: "var(--faint)" }
const grid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(9, 1fr)" }
const cell: CSSProperties = { height: 36, padding: 0, border: 0, borderRadius: 8, background: "transparent", cursor: "pointer", fontSize: 22, lineHeight: 1, fontFamily: EMOJI_FONT }
const foot: CSSProperties = { padding: "7px 12px", fontSize: 11, color: "var(--muted)", borderTop: "1px solid var(--soft)" }
const kbd: CSSProperties = { padding: "0 5px", fontFamily: "inherit", fontSize: 10, border: "1px solid var(--line)", borderRadius: 4 }
