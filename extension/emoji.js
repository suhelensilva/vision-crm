// ═══ Quadro de emojis (os mesmos que o WhatsApp aceita) ═══
// A lista vem de emoji-data.js (VCRM_EMOJI). Os que você usa aparecem primeiro, em "Recentes".

const VCRM_EMOJI_ID = "vcrm-emoji"
let vcrmEmojiRecent = []
try {
  chrome.storage.local.get("vcrmEmojiRecent").then((c) => { if (Array.isArray(c.vcrmEmojiRecent)) vcrmEmojiRecent = c.vcrmEmojiRecent }).catch(() => {})
} catch {}

function closeEmojiPicker() {
  const p = document.getElementById(VCRM_EMOJI_ID)
  if (p) p.remove()
  document.removeEventListener("mousedown", emojiClickOutside, true)
  window.removeEventListener("keydown", emojiEscape, true)
}

function emojiClickOutside(e) {
  const p = document.getElementById(VCRM_EMOJI_ID)
  if (!p || p.contains(e.target) || (e.target.closest && e.target.closest("[data-emoji-btn]"))) return
  closeEmojiPicker()
}

function emojiEscape(e) {
  if (e.key !== "Escape" || !document.getElementById(VCRM_EMOJI_ID)) return
  e.stopImmediatePropagation() // fecha só o quadro de emojis, não a janela embaixo dele
  e.preventDefault()
  closeEmojiPicker()
}

/**
 * Quais emojis este computador consegue desenhar. O Windows 10 não tem os mais novos (aparecem como
 * quadradinho vazio); esses ficam fora do quadro. Bandeiras sempre ficam (no Windows viram letras,
 * mas no WhatsApp aparecem certinho).
 */
let vcrmEmojiOk = null
function emojiDrawable() {
  if (vcrmEmojiOk) return vcrmEmojiOk
  try {
    const cache = new Map()
    const c = document.createElement("canvas")
    c.width = c.height = 40
    const ctx = c.getContext("2d", { willReadFrequently: true })
    ctx.font = '28px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'
    ctx.textBaseline = "top"
    const refW = ctx.measureText("😀").width
    const draw = (e) => { ctx.clearRect(0, 0, 40, 40); ctx.fillText(e, 2, 2); return ctx.getImageData(0, 0, 40, 40).data }
    const tofu = draw(String.fromCodePoint(0x10fffd)) // um caractere que nenhuma fonte tem: o desenho do "quadradinho"
    vcrmEmojiOk = (e) => {
      if (cache.has(e)) return cache.get(e)
      let ok = true
      if (refW && ctx.measureText(e).width > refW * 1.4) ok = false // o computador não junta: viraria 2 emojis
      else {
        const d = draw(e)
        let same = true
        for (let i = 0; i < d.length; i++) if (d[i] !== tofu[i]) { same = false; break }
        ok = !same
      }
      cache.set(e, ok)
      return ok
    }
  } catch { vcrmEmojiOk = () => true }
  return vcrmEmojiOk
}

/** Abre (ou fecha, se já estiver aberto) o quadro de emojis perto do botão. Cada clique chama onPick(emoji). */
function toggleEmojiPicker(anchor, onPick) {
  if (document.getElementById(VCRM_EMOJI_ID)) return closeEmojiPicker()
  const can = emojiDrawable()
  const groups = [
    ...(vcrmEmojiRecent.length ? [{ id: "recentes", icon: "🕘", label: "Recentes", list: vcrmEmojiRecent.join(" ") }] : []),
    ...VCRM_EMOJI,
  ].map((g) => (g.id === "bandeiras" ? g : { ...g, list: g.list.split(" ").filter((e) => can(e)).join(" ") })).filter((g) => g.list)
  const p = document.createElement("div")
  p.id = VCRM_EMOJI_ID
  p.innerHTML = `<div class="ve-tabs">${groups.map((g, i) => `<button type="button" data-ve-tab="${g.id}" class="${i ? "" : "on"}" title="${esc(g.label)}">${g.icon}</button>`).join("")}</div>
    <div class="ve-scroll">${groups.map((g) => {
      const list = g.list.split(" ")
      return `<div class="ve-sec" data-ve-sec="${g.id}"><b>${esc(g.label)}</b>${g.note ? `<small>${esc(g.note)}</small>` : ""}<div class="ve-grid">${list.map((e, i) => `<button type="button" data-ve="${e}"${g.titles && g.titles[i] ? ` title="${esc(g.titles[i])}"` : ""}>${e}</button>`).join("")}</div></div>`
    }).join("")}</div>
    <div class="ve-foot">Mais emojis: tecla <kbd>Windows</kbd> + <kbd>.</kbd> (ponto)</div>`
  // clicar num emoji não tira o cursor do campo de texto
  p.addEventListener("mousedown", (e) => e.preventDefault())
  const scroll = p.querySelector(".ve-scroll")
  p.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-ve-tab]")
    if (tab) {
      const sec = p.querySelector(`[data-ve-sec="${tab.dataset.veTab}"]`)
      if (sec) scroll.scrollTop = sec.offsetTop - scroll.offsetTop
      return
    }
    const b = e.target.closest("[data-ve]")
    if (!b) return
    const emo = b.dataset.ve
    vcrmEmojiRecent = [emo, ...vcrmEmojiRecent.filter((x) => x !== emo)].slice(0, 27)
    try { chrome.storage.local.set({ vcrmEmojiRecent }).catch(() => {}) } catch {}
    onPick(emo)
  })
  // a aba da categoria que está aparecendo fica marcada
  scroll.addEventListener("scroll", () => {
    let cur = groups[0].id
    for (const sec of p.querySelectorAll("[data-ve-sec]")) if (sec.offsetTop - scroll.offsetTop <= scroll.scrollTop + 8) cur = sec.dataset.veSec
    for (const t of p.querySelectorAll("[data-ve-tab]")) t.classList.toggle("on", t.dataset.veTab === cur)
  }, { passive: true })
  document.body.appendChild(p)
  // embaixo do botão; se não couber, em cima
  const r = anchor.getBoundingClientRect()
  const w = p.offsetWidth
  const h = p.offsetHeight
  const top = window.innerHeight - r.bottom >= h + 12 ? r.bottom + 6 : Math.max(8, r.top - h - 6)
  p.style.top = Math.round(top) + "px"
  p.style.left = Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8))) + "px"
  setTimeout(() => {
    document.addEventListener("mousedown", emojiClickOutside, true)
    window.addEventListener("keydown", emojiEscape, true)
  }, 0)
}
