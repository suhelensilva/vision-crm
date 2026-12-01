// ─────────────────────────────────────────────────────────────────────────────
// Vision CRM — content script (roda dentro do WhatsApp Web)
//
// Coluna de ícones na direita (estilo Hotzapp) + painel que abre ao lado:
//   Conversa · Notas · Cobranças · Respostas rápidas · Painel web
// E, acima do campo de mensagem: barra de respostas rápidas + atalho ";".
//
// ⚠ PARTE FRÁGIL: os seletores do WhatsApp Web mudam de tempos em tempos.
// Se parar de detectar o nome/telefone ou de inserir texto, ajuste só
// getActivePhone(), getActiveName() e getComposer() abaixo.
// ─────────────────────────────────────────────────────────────────────────────

const ROOT_ID = "vcrm-root"
const BAR_ID = "vcrm-bar"
const POP_ID = "vcrm-pop"
const PANEL_W = 340
const RAIL_W = 44

const state = {
  open: false,
  tab: "conversa",
  phone: null,
  name: null,
  contact: null, // resposta de /api/crm/contact
  detail: null, // resposta de /api/crm/contacts/:id (dados, notas)
  charges: [],
  reminders: [],
  lists: [],
  replies: [],
  categories: [], // categorias salvas no servidor: ordem escolhida e as vazias [{ name, position }]
  repliesQuery: "",
  myName: "",
  apiUrl: "",
  status: "idle", // idle | loading | ok | no_config | bad_token | offline
}

// ── Utilidades ───────────────────────────────────────────────────────────────

let seq = 0 // numera as leituras da conversa (fica no topo: nada pode usar antes de existir)
let dragActive = false // arrastando uma resposta: o painel não se redesenha no meio (era isso que piscava)
let renderLater = false
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const brl = (n) => (n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const fmtDate = (iso) => {
  if (!iso) return "—"
  try { return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }) } catch { return "—" }
}
const todayPlus = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })

function api(method, path, body) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type: "api", method, path, body }, (r) => resolve(r || { ok: false, status: 0 }))
    } catch {
      resolve({ ok: false, status: 0, error: "extension_reloaded" })
    }
  })
}

// Ícones (Lucide, traço)
const ICONS = {
  pix: '<path d="M12 2.8 15.2 6 12 9.2 8.8 6z"/><path d="M12 14.8 15.2 18 12 21.2 8.8 18z"/><path d="M2.8 12 6 8.8 9.2 12 6 15.2z"/><path d="M14.8 12 18 8.8 21.2 12 18 15.2z"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  note: '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8l8-8V5a2 2 0 0 0-2-2h-3"/><path d="M15 21v-6h6"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  checklist: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  chevron: '<path d="m15 18-6-6 6-6"/>',
  circleminus: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  panelleft: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  chevrondown: '<path d="m6 9 6 6 6-6"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/>',
  chevronright: '<path d="m9 18 6-6-6-6"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  penline: '<path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/>',
  arrowup: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  arrowdown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  copyplus: '<line x1="15" x2="15" y1="12" y2="18"/><line x1="12" x2="18" y1="15" y2="15"/><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/><path d="M6.38 18.7 4 21"/><path d="M17.64 18.67 20 21"/>',
  circlecheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  columns: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>',
  mic_old: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  ext: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  list: '<path d="M3 5h.01"/><path d="M3 12h.01"/><path d="M3 19h.01"/><path d="M8 5h13"/><path d="M8 12h13"/><path d="M8 19h13"/>',
  text: '<path d="M21 6H3"/><path d="M15 12H3"/><path d="M17 18H3"/>',
  paperclip: '<path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  spark: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
}
const icon = (n, s = 18) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ""}</svg>`

// Mesmas regras de nomes e variáveis do sistema (server/src/lib/names.ts e quick-reply-vars.ts)
function cleanNameParts(name) {
  if (!name || name === "Cliente WhatsApp") return []
  return name.replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter((p) => p && !/^clientes?$/i.test(p))
}
const firstName = (n) => cleanNameParts(n)[0] || ""
const fullName = (n) => cleanNameParts(n).join(" ")

function renderVariables(text) {
  const now = new Date()
  const TZ = "America/Sao_Paulo"
  const hour = parseInt(now.toLocaleString("pt-BR", { hour: "2-digit", hour12: false, timeZone: TZ }), 10)
  const greet = hour >= 5 && hour < 12 ? "Bom dia" : hour >= 12 && hour < 18 ? "Boa tarde" : "Boa noite"
  const contactName = (state.contact && state.contact.name) || state.name
  const values = {
    "{primeiro_nome}": firstName(contactName),
    "{nome_completo}": fullName(contactName),
    "{saudacao}": greet,
    "{seu_nome}": (state.myName || "").trim(),
    "{telefone}": state.phone || "",
    "{data_de_hoje}": now.toLocaleDateString("pt-BR", { timeZone: TZ }),
    "{hora_agora}": now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ }),
  }
  let out = text
  let anyEmpty = false
  for (const [token, value] of Object.entries(values)) {
    if (!out.includes(token)) continue
    if (!value) anyEmpty = true
    out = out.split(token).join(value)
  }
  if (anyEmpty) out = out.replace(/[ \t]+([,.!?;:])/g, "$1").replace(/[ \t]{2,}/g, " ")
  return out
}

function chargeMessage(c) {
  const value = brl(c.amount)
  const due = new Date(c.dueDate).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })
  const who = firstName(c.contactName)
  const what = c.description && c.description.trim() ? ` (${c.description.trim()})` : ""
  const lines = [`Oi${who ? `, ${who}` : ""}! Passando pra lembrar do pagamento${what} no valor de ${value}, com vencimento em ${due}.`]
  if (c.paymentLink && c.paymentLink.trim()) lines.push("", `Pra pagar: ${c.paymentLink.trim()}`)
  lines.push("", "Qualquer dúvida é só me chamar. Obrigada!")
  return lines.join("\n")
}

// ── WhatsApp Web: conversa ativa e campo de mensagem ──────────────────────────

function getActivePhone() {
  const main = document.querySelector("#main")
  if (!main) return null
  for (const el of main.querySelectorAll("[data-id]")) {
    const id = el.getAttribute("data-id") || ""
    if (id.includes("@g.us")) return null // grupo
    const m = id.match(/_(\d+)@c\.us/)
    if (m) return m[1]
  }
  return null
}

// Pede à página (page-bridge.js) a conversa aberta. Devolve {phone, name, dbg} ou null.
let bridgeSeq = 0
function askBridge(kind = "chat", timeoutMs = 1200, arg = null) {
  return new Promise((resolve) => {
    const id = ++bridgeSeq
    const done = (ev) => {
      let d = null
      try { d = JSON.parse(ev.detail) } catch {}
      if (!d || d.id !== id) return
      document.removeEventListener("vcrm-res", done)
      clearTimeout(t)
      resolve(d)
    }
    const t = setTimeout(() => { document.removeEventListener("vcrm-res", done); resolve(null) }, timeoutMs)
    document.addEventListener("vcrm-res", done)
    document.dispatchEvent(new CustomEvent("vcrm-req", { detail: JSON.stringify({ id, kind, arg }) }))
  })
}

/** Telefone da conversa: dados internos (ponte) primeiro; senão o que a página mostra. */
async function resolveChat() {
  const b = await askBridge()
  state.bridgeDbg = b ? b.dbg : { semResposta: true }
  if (b && b.phone === "GROUP") return { phone: null, name: null }
  if (b && b.phone) return { phone: b.phone, name: (b.name || getActiveName() || "").trim() || null, key: b.key || "", lastT: b.lastT || 0 }
  // plano B: título do cabeçalho é um número (contato sem nome salvo)
  const nm = getActiveName()
  const only = nm ? nm.replace(/[ ()+\- ]/g, "") : ""
  if (/^[0-9]{10,15}$/.test(only)) return { phone: only, name: nm }
  const legacy = getActivePhone()
  return { phone: legacy, name: nm }
}

function getActiveName() {
  const header = document.querySelector("#main header")
  if (!header) return null
  const titled = header.querySelector("span[title]")
  if (titled && titled.getAttribute("title")) return titled.getAttribute("title").trim()
  const span = header.querySelector("span[dir='auto']")
  return span ? span.textContent.trim() : null
}

function getComposer() {
  return (
    document.querySelector('#main footer div[contenteditable="true"][role="textbox"]') ||
    document.querySelector('#main footer div[contenteditable="true"]')
  )
}

/** Diagnóstico: só a ESTRUTURA da página (números viram 9), nada de texto de conversa. */
function collectDiagnostic() {
  const mask = (t) => String(t || "").replace(/[0-9]/g, "9").slice(0, 120)
  const main = document.querySelector("#main")
  const header = document.querySelector("#main header") || document.querySelector("header")
  const ids = main ? [...main.querySelectorAll("[data-id]")].slice(0, 6).map((e) => mask(e.getAttribute("data-id"))) : []
  const pre = main ? [...main.querySelectorAll("[data-pre-plain-text]")].slice(0, 2).map((e) => mask(e.getAttribute("data-pre-plain-text"))) : []
  const titles = header ? [...header.querySelectorAll("[title]")].slice(0, 4).map((e) => mask(e.getAttribute("title"))) : []
  const attrs = new Set()
  if (main) main.querySelectorAll("*").forEach((e) => { for (const a of e.attributes) if (/^data-/.test(a.name)) attrs.add(a.name) })
  return JSON.stringify({
    versao: "diag2",
    temMain: !!main,
    temHeader: !!header,
    totalDataId: main ? main.querySelectorAll("[data-id]").length : 0,
    exemplosDataId: ids,
    exemplosPrePlain: pre,
    titulosHeader: titles,
    atributosData: [...attrs].slice(0, 25),
    temCampo: !!getComposer(),
    telefoneLido: state.phone ? "sim" : "nao",
    ponte: state.bridgeDbg || null,
  }, null, 1)
}

/** Escreve no campo de mensagem (não envia: quem aperta Enter é ela). */
function insertIntoComposer(text) {
  const box = getComposer()
  if (!box) { toast("Abra uma conversa pra usar a mensagem."); return false }
  box.focus()
  let ok = false
  try {
    const dt = new DataTransfer()
    dt.setData("text/plain", text)
    ok = box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }))
    // paste tratado pelo WhatsApp devolve false (preventDefault)
    ok = !ok
  } catch { ok = false }
  if (!ok) ok = document.execCommand("insertText", false, text)
  if (!ok) toast("Não consegui escrever no campo. Copiei o texto.")
  if (!ok) navigator.clipboard && navigator.clipboard.writeText(text).catch(() => {})
  return ok
}

// ── Interface: raiz, coluna de ícones, painel ────────────────────────────────

const TABS = [
  { id: "conversa", label: "Esta conversa", icon: "user" },
  { id: "notas", label: "Notas", icon: "note" },
  { id: "lembretes", label: "Lembretes", icon: "bell" },
  { id: "cobrancas", label: "Cobranças", icon: "wallet" },
  { id: "respostas", label: "Respostas rápidas", icon: "zap" },
  { id: "importar", label: "Importar do WhatsApp", icon: "download" },
]

function ensureRoot() {
  let root = document.getElementById(ROOT_ID)
  if (root) return root
  root = document.createElement("div")
  root.id = ROOT_ID
  root.addEventListener("click", onClick)
  // Arrastar uma resposta pra outra categoria (como no Kanban)
  let dragId = null
  const groupAt = (e) => {
    const direct = e.target.closest && e.target.closest("[data-rp-drop]")
    if (direct) return direct
    // nos espaços entre as categorias vale a mais perto do mouse (assim o destaque não fica pulando)
    let best = null
    let dist = Infinity
    for (const g of root.querySelectorAll("[data-rp-drop]")) {
      const r = g.getBoundingClientRect()
      const d = e.clientY < r.top ? r.top - e.clientY : e.clientY > r.bottom ? e.clientY - r.bottom : 0
      if (d < dist) { dist = d; best = g }
    }
    return dist <= 40 ? best : null
  }
  const setOver = (g) => {
    for (const n of root.querySelectorAll(".rp-over")) if (n !== g) n.classList.remove("rp-over")
    if (g && !g.classList.contains("rp-over")) g.classList.add("rp-over")
  }
  const clearCardMarks = () => root.querySelectorAll(".rp-card-before, .rp-card-after").forEach((n) => n.classList.remove("rp-card-before", "rp-card-after"))
  // a mensagem embaixo do mouse (e se o arrastado vai antes ou depois dela)
  const cardAt = (e) => {
    const card = e.target.closest && e.target.closest("[data-rp-drag]")
    if (!card || card.getAttribute("data-rp-drag") === dragId) return null
    const r = card.getBoundingClientRect()
    return { card, id: card.getAttribute("data-rp-drag"), before: e.clientY < r.top + r.height / 2 }
  }
  const endDrag = () => {
    dragId = null
    dragActive = false
    clearCardMarks()
    setOver(null)
    root.querySelectorAll(".rp-dragging").forEach((n) => n.classList.remove("rp-dragging"))
    if (renderLater) { renderLater = false; render() }
  }
  let dragCat = null
  const clearCatMarks = () => root.querySelectorAll(".rp-cat-before, .rp-cat-after").forEach((n) => n.classList.remove("rp-cat-before", "rp-cat-after"))
  const catDropAt = (e) => {
    const g = groupAt(e)
    if (!g) return null
    const target = g.getAttribute("data-rp-drop")
    const r = g.getBoundingClientRect()
    const before = target === "Sem categoria" ? true : e.clientY < r.top + Math.min(r.height / 2, 60)
    return { g, target, before }
  }
  root.addEventListener("dragstart", (e) => {
    const head = e.target.closest && e.target.closest("[data-rp-catdrag]")
    if (head && !(e.target.closest && e.target.closest("[data-rp-drag]"))) {
      e.stopPropagation()
      dragCat = head.getAttribute("data-rp-catdrag")
      dragActive = true
      try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "vcrm-cat:" + dragCat) } catch {}
      const grp = head.closest(".rp-group")
      if (grp) grp.classList.add("rp-dragging")
      return
    }
  })
  root.addEventListener("dragover", (e) => {
    if (!dragCat) return
    e.stopPropagation()
    const at = catDropAt(e)
    clearCatMarks()
    if (!at || at.target === dragCat) return
    e.preventDefault()
    try { e.dataTransfer.dropEffect = "move" } catch {}
    at.g.classList.add(at.before ? "rp-cat-before" : "rp-cat-after")
  })
  root.addEventListener("drop", (e) => {
    if (!dragCat) return
    e.stopPropagation()
    e.preventDefault()
    const at = catDropAt(e)
    const moving = dragCat
    dragCat = null
    clearCatMarks()
    endDrag()
    if (!at || at.target === moving) return
    const names = allCats().filter((n) => n !== moving)
    let i = at.target === "Sem categoria" ? names.length : names.indexOf(at.target)
    if (i < 0) i = names.length
    if (!at.before && at.target !== "Sem categoria") i++
    names.splice(i, 0, moving)
    saveCatOrder(names)
  })
  root.addEventListener("dragend", () => { if (dragCat) { dragCat = null; clearCatMarks(); endDrag() } })
  root.addEventListener("dragstart", (e) => {
    if (dragCat) return
    const card = e.target.closest && e.target.closest("[data-rp-drag]")
    if (!card) return
    e.stopPropagation()
    dragId = card.getAttribute("data-rp-drag")
    dragActive = true
    try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "vcrm:" + dragId) } catch {}
    card.classList.add("rp-dragging")
  })
  root.addEventListener("dragend", (e) => { if (dragId || dragActive) { e.stopPropagation(); endDrag() } })
  for (const type of ["dragenter", "dragover"]) {
    root.addEventListener(type, (e) => {
      if (!dragId) return
      e.stopPropagation() // o WhatsApp não precisa saber do arraste (senão ele mostra a área de "soltar arquivo")
      const g = groupAt(e)
      clearCardMarks()
      if (!g) return setOver(null)
      e.preventDefault()
      try { e.dataTransfer.dropEffect = "move" } catch {}
      setOver(g)
      const at = cardAt(e)
      if (at) at.card.classList.add(at.before ? "rp-card-before" : "rp-card-after")
    })
  }
  root.addEventListener("dragleave", (e) => { if (dragId) e.stopPropagation() })
  root.addEventListener("drop", async (e) => {
    if (!dragId) return
    e.stopPropagation()
    const g = groupAt(e)
    const id = dragId
    const at = cardAt(e)
    if (!g) return endDrag()
    e.preventDefault()
    endDrag()
    const cat = g.getAttribute("data-rp-drop")
    const r = state.replies.find((x) => x.id === id)
    if (!r) return
    // nova ordem da categoria de destino: antes/depois da mensagem embaixo do mouse, ou no fim
    const old = catReplies(cat).map((x) => x.id)
    const ids = old.filter((x) => x !== id)
    let pos = ids.length
    if (at) { const k = ids.indexOf(at.id); if (k >= 0) pos = at.before ? k : k + 1 }
    ids.splice(pos, 0, id)
    const changedCat = catName(r) !== cat
    if (!changedCat && ids.join() === old.join()) return // ficou onde estava
    if (await saveReplyOrder(cat, ids) && changedCat) toast(`Movida pra ${cat}.`)
  })
  root.addEventListener("submit", onSubmit)
  root.addEventListener("input", onInput)
  document.body.appendChild(root)
  document.documentElement.classList.add("vcrm-on")
  return root
}

function applyLayout() {
  document.documentElement.style.setProperty("--vcrm-pad", `${RAIL_W + (state.open ? PANEL_W : 0)}px`)
}

function toast(msg, ms = 3200) {
  // o aviso tem o lugar dele: aparecer e sumir não redesenha o painel (nada pisca, a lista não volta pro topo)
  const root = ensureRoot()
  let el = root.querySelector(":scope > .vc-toast")
  clearTimeout(toast.t)
  if (!msg) { if (el) el.remove(); return }
  if (!el) { el = document.createElement("div"); el.className = "vc-toast"; root.appendChild(el) }
  if (el.textContent !== msg) el.textContent = msg
  toast.t = setTimeout(() => { const e = root.querySelector(":scope > .vc-toast"); if (e) e.remove() }, ms)
}

function render() {
  const root = ensureRoot()
  applyLayout()
  ensureSide()
  ensureHeaderBar()
  if (dragActive) { renderLater = true; return } // no meio de um arraste: redesenha quando soltar
  renderRail(root)
  renderPanel(root)
}

/** Coluna fina, só ícones (como a do Hotzapp), com uma linha separando o grupo da conversa do resto. */
function renderRail(root) {
  let rail = root.querySelector(":scope > .vc-rail")
  if (!rail) { rail = document.createElement("aside"); rail.className = "vc-rail"; root.prepend(rail) }
  const openReminders = state.reminders.filter((r) => r.state !== "feito").length
  const items = TABS.map(
    (t, i) =>
      `<button class="vc-ico ${state.open && state.tab === t.id ? "on" : ""}" data-tab="${t.id}" title="${t.label}">${icon(t.icon, 19)}${t.id === "lembretes" && openReminders ? `<b class="vc-badge-n">${openReminders}</b>` : ""}</button>` +
      (i === 0 ? `<button class="vc-ico" data-act="wait-toggle" title="Painel do dia: clientes esperando resposta">${icon("list", 19)}</button>` : "") +
      (i === 3 ? '<div class="vc-sep"></div>' : "")
  ).join("")
  const html = `<div class="vc-logo" title="Vision CRM">${icon("spark", 20)}</div>${items}<div class="vc-grow"></div><button class="vc-ico" data-act="web" title="Abrir o painel web">${icon("ext", 19)}</button>`
  if (rail.dataset.sig !== html) { rail.innerHTML = html; rail.dataset.sig = html }
}

function renderPanel(root) {
  let panel = root.querySelector(":scope > .vc-panel")
  if (!state.open) { if (panel) panel.remove(); return }
  if (!panel) {
    panel = document.createElement("section")
    panel.className = "vc-panel"
    panel.innerHTML = `<header class="vc-head"><div class="vc-title"></div><button class="vc-x" data-act="close" title="Fechar">${icon("x", 18)}</button></header><div class="vc-body"></div>`
    root.insertBefore(panel, root.querySelector(":scope > .vc-toast"))
  }
  const active = TABS.find((t) => t.id === state.tab)
  const title = panel.querySelector(".vc-title")
  const label = active ? active.label : ""
  if (title.textContent !== label) title.textContent = label
  const body = panel.querySelector(".vc-body")
  if (rp.form) syncReplyForm()
  const html = renderBody()
  const sameTab = body.dataset.tab === state.tab
  if (sameTab && body.dataset.sig === html) return // nada mudou: não mexe (nada pisca, nada perde o foco)
  // a tela se redesenha sozinha de vez em quando: guarda onde você estava e o que estava digitando
  const top = sameTab ? body.scrollTop : 0
  const typed = sameTab ? keepTyped(body) : null
  body.innerHTML = html
  body.dataset.sig = html
  body.dataset.tab = state.tab
  if (typed) restoreTyped(body, typed)
  body.scrollTop = top
}

/** Nome estável de um campo do painel (pra devolver o que foi digitado depois de redesenhar). */
function fieldKey(el) {
  if (!el || !el.closest) return ""
  const id = el.name || (el.hasAttribute("data-search") ? "search" : el.hasAttribute("data-newcat") ? "newcat" : "")
  if (!id) return ""
  const form = el.closest("form[data-form]")
  return (form ? form.dataset.form : "") + ":" + id
}

function keepTyped(body) {
  const fields = []
  const a = document.activeElement
  for (const el of body.querySelectorAll("input, textarea")) {
    if (el.type === "checkbox" || el.type === "radio" || el.type === "file") continue
    const key = fieldKey(el)
    if (key && (el.value !== el.defaultValue || el === a)) fields.push({ key, value: el.value })
  }
  const focus = a && body.contains(a) && fieldKey(a) ? { key: fieldKey(a), s: a.selectionStart, e: a.selectionEnd } : null
  return { fields, focus }
}

function restoreTyped(body, t) {
  const find = (key) => [...body.querySelectorAll("input, textarea")].find((el) => fieldKey(el) === key)
  for (const f of t.fields) { const el = find(f.key); if (el && el.value !== f.value) el.value = f.value }
  if (t.focus) { const el = find(t.focus.key); if (el) { el.focus(); try { el.setSelectionRange(t.focus.s, t.focus.e) } catch {} } }
}

function renderBody() {
  if (state.status === "no_config") return empty("Extensão não configurada", "Clique no ícone da extensão no Chrome e cole o seu token (fica em Configurações, no site).")
  if (state.status === "bad_token") return empty("Token inválido", "Gere um token novo em Configurações no painel web e atualize na extensão.")
  if (state.status === "offline") return empty("Sem conexão", "Confira a URL do sistema no ícone da extensão. O sistema precisa estar no ar.")
  if (state.tab === "respostas") return renderReplies()
  if (state.tab === "importar") return renderImport()
  if (!state.phone) return empty("Abra uma conversa", "Escolha uma conversa individual, com mensagens, pra ver os dados da cliente.")
  if (state.status === "loading" && !state.contact) return `<div class="vc-muted">Carregando…</div>`
  if (state.tab === "notas") return renderNotes()
  if (state.tab === "lembretes") return renderReminders()
  if (state.tab === "cobrancas") return renderCharges()
  return renderConversa() + `<button class="vc-link vc-tiny" data-act="ad-copy" title="Lê o que o WhatsApp guarda sobre o anúncio desta conversa">Copiar origem do anúncio (diagnóstico)</button>`
}

const empty = (t, s) => `<div class="vc-empty"><b>${esc(t)}</b><p>${esc(s)}</p><button class="vc-ghost" data-act="diag" style="margin-top:12px">Copiar diagnóstico</button></div>`

// ── Aba: Esta conversa ────────────────────────────────────────────────────────

// ── Origem do anúncio: tudo que o WhatsApp guarda sobre como esta cliente chegou ──
function adFields(a) {
  const f = {}
  if (!a) return f
  Object.assign(f, a.chatKeys || {})
  for (const m of a.mensagens || []) Object.assign(f, m.suspeitos || {})
  return f
}

function adOriginBlock() {
  const a = state.adInfo
  const head = `<div class="vc-sec first">Origem do anúncio</div>`
  if (a === undefined) return `<div class="vc-card ad">${head}<p class="vc-muted">Lendo a conversa…</p></div>`
  const rows = Object.entries(adFields(a)).slice(0, 14)
  const banner = a && a.banner
  const found = rows.length > 0 || !!banner
  return `<div class="vc-card ad">${head}
    ${banner ? `<p class="vc-ad-banner">${esc(banner.texto)}</p>` : ""}
    ${rows.map(([k, v]) => `<div class="vc-ad-row"><span>${esc(k)}</span><b>${esc(String(v))}</b></div>`).join("")}
    ${banner && banner.links && banner.links.length ? `<div class="vc-ad-row"><span>link</span><b>${esc(banner.links[0])}</b></div>` : ""}
    ${found ? "" : `<p class="vc-muted">Não achei dado de anúncio nesta conversa. Pode ser conversa orgânica, ou o começo dela ainda não carregou: role até o topo da conversa e abra de novo.</p>`}
    <button class="vc-link" data-act="ad-copy">Copiar detalhes técnicos</button></div>`
}

async function loadAdInfo(forChat) {
  const r = await askBridge("adinfo", 5000)
  if (state.phone !== forChat) return // trocou de conversa enquanto lia
  state.adInfo = r && !r.erro ? r : null
  if (state.open && state.tab === "conversa") render()
}

function renderConversa() {
  const c = state.contact
  if (!c) return ""
  const name = esc(c.name || state.name || "Cliente")
  const head = `
    <div class="vc-person">
      <div class="vc-avatar">${(() => { const ini = esc((fullName(c.name || state.name) || "?").slice(0, 1).toUpperCase()); const ph = headerPhoto(); return ph ? `<img src="${esc(ph)}" data-ini="${ini}" alt="" />` : ini })()}</div>
      <div><div class="vc-name">${name}</div><div class="vc-sub">${esc(state.phone)}</div></div>
    </div>`

  if (!c.found) {
    return `${head}
      <div class="vc-card">
        <p class="vc-muted">Esta cliente ainda não está no CRM.</p>
        <button class="vc-btn" data-act="add-contact">${icon("plus", 15)} Adicionar ao CRM</button>
      </div>
      ${purchaseForm()}`
  }

  const s = c.stats
  const applied = c.lists || []
  const ids = new Set(applied.map((l) => l.id))
  const chips = applied.map((l) => `<span class="vc-chip" style="--c:${esc(l.color)}">${esc(l.name)}<button data-remove-list="${esc(l.id)}" title="Tirar da lista">×</button></span>`).join("")
  const free = state.lists.filter((l) => !ids.has(l.id))
  const d = state.detail && state.detail.contact
  const SOURCES = { anuncio: "Anúncio", organico: "Orgânico", indicacao: "Indicação", outro: "Outro" }

  return `${head}
    <div class="vc-tags">${chips || `<span class="vc-muted">Em nenhuma lista</span>`}</div>
    <div class="vc-add">
      <button class="vc-btn" data-act="toggle-lists">${icon("plus", 15)} Adicionar à lista</button>
      <div class="vc-menu" id="vc-listmenu" hidden>
        ${free.map((l) => `<button data-add-list="${esc(l.id)}"><i style="background:${esc(l.color)}"></i>${esc(l.name)}</button>`).join("") || `<div class="vc-muted pad">Nenhuma lista livre</div>`}
        <form class="vc-newlist" data-form="newlist"><input name="name" placeholder="Nova lista" maxlength="60" /><button class="vc-btn sm">Criar</button></form>
      </div>
    </div>

    <div class="vc-badges">
      <span class="vc-badge">${esc(s.tierLabel)}</span>
      ${s.cadenceLabel ? `<span class="vc-badge gold">${esc(s.cadenceLabel)}</span>` : ""}
      ${d && d.source ? `<span class="vc-badge">${esc(SOURCES[d.source] || d.source)}</span>` : ""}
    </div>

    <div class="vc-stats">
      <div><b>${s.count}</b><span>compras</span></div>
      <div><b>${brl(s.totalSpent)}</b><span>total</span></div>
      <div><b>${s.daysSinceLast == null ? "—" : s.daysSinceLast + "d"}</b><span>última</span></div>
    </div>

    ${purchaseForm()}

    <div class="vc-sec">Histórico</div>
    ${c.purchases.length ? c.purchases.slice(0, 15).map((p) => `
      <div class="vc-row"><div><b>${esc(p.productName || "Compra")}</b><span>${fmtDate(p.purchasedAt)}</span></div><em>${brl(p.amount)}</em></div>`).join("") : `<p class="vc-muted">Nenhuma compra registrada.</p>`}
  `
}

function purchaseForm() {
  return `
    <form class="vc-card" data-form="purchase">
      <div class="vc-sec first">Registrar compra</div>
      <input name="amount" type="number" step="0.01" min="0" placeholder="Valor (R$)" required />
      <input name="product" type="text" placeholder="Produto ou serviço (opcional)" />
      <button class="vc-btn">${icon("check", 15)} Registrar compra</button>
      <div class="vc-note" data-msg="purchase"></div>
    </form>`
}

// ── Aba: Notas ────────────────────────────────────────────────────────────────

function renderNotes() {
  const notes = (state.detail && state.detail.notes) || []
  return `
    <form class="vc-card" data-form="note">
      <textarea name="text" rows="3" maxlength="2000" placeholder="Escreva uma anotação sobre esta cliente…"></textarea>
      <button class="vc-btn">${icon("plus", 15)} Adicionar nota</button>
      <div class="vc-note" data-msg="note"></div>
    </form>
    ${notes.length ? notes.map((n) => `
      <div class="vc-card note"><div class="vc-sub">${esc(new Date(n.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }))}</div><p>${esc(n.text)}</p></div>`).join("") : `<p class="vc-muted">Nenhuma nota ainda.</p>`}
  `
}

// ── Aba: Importar do WhatsApp ─────────────────────────────────────────────────

const imp = { phase: "idle", scan: null, result: null, msg: "", done: 0, total: 0, withoutLabel: false, archived: true, onlyNew: true, known: new Set(), selected: new Set() }

const tailOf = (phone) => String(phone || "").replace(/\D/g, "").slice(-8)

/** Conversas que vão entrar, já só com as etiquetas escolhidas (e, no modo "só novos", sem quem já está no CRM). */
function importable() {
  const s = imp.scan
  if (!s) return []
  const out = []
  for (const c of s.chats) {
    if (!imp.archived && c.archived) continue
    if (imp.onlyNew && imp.known.has(tailOf(c.phone))) continue
    const mine = c.labels.filter((l) => imp.selected.has(l))
    if (mine.length) out.push({ ...c, labels: mine })
    else if (imp.withoutLabel) out.push({ ...c, labels: [] }) // sem etiqueta, ou só com etiquetas não escolhidas
  }
  return out
}

function renderImport() {
  const s = imp.scan
  const box = (inner) => `<div class="vc-card">${inner}</div>`
  if (imp.phase === "scanning") return box(`<p class="vc-muted">Lendo o seu WhatsApp… pode levar alguns segundos.</p>`)
  if (imp.phase === "importing") {
    const pct = imp.total ? Math.round((imp.done / imp.total) * 100) : 0
    return box(`<b style="color:#fff">Importando… ${imp.done} de ${imp.total}</b><div class="vc-bar"><i style="width:${pct}%"></i></div><p class="vc-muted">Não feche esta aba do WhatsApp.</p>`)
  }
  if (imp.phase === "done" && imp.result) {
    const r = imp.result
    return box(`<b style="color:#fff">Pronto!</b>
      <p class="vc-muted">${r.created} contatos novos${r.existing ? `, ${r.existing} já estavam no CRM (não mexi)` : ""}${r.updated ? `, ${r.updated} atualizados` : ""}, ${r.listsCreated} listas criadas, ${r.memberships} ligações às listas.${r.skipped ? ` ${r.skipped} sem telefone válido foram pulados.` : ""}</p>
      <p class="vc-muted">Agora abra o painel web, em <b>Configurações</b>, e ligue cada lista ao pixel dela.</p>
      <button class="vc-ghost" data-act="imp-reset">Ler de novo</button>`)
  }
  if (imp.phase === "ready" && s) {
    const list = importable()
    const withLabel = s.chats.filter((c) => c.labels.length).length
    const noLabel = s.chats.length - withLabel
    const counts = new Map()
    for (const c of s.chats) for (const l of c.labels) counts.set(l, (counts.get(l) || 0) + 1)
    const names = [...new Set([...s.labels.map((l) => l.name), ...counts.keys()])]
    const already = s.chats.filter((c) => imp.known.has(tailOf(c.phone))).length
    return box(`<b style="color:#fff">Encontrei no seu WhatsApp</b>
      <p class="vc-muted">${s.labels.length} etiquetas · ${s.chats.length} conversas com telefone (${s.chats.length - already} novas, ${already} já estão no CRM)${s.semTelefone ? ` · ${s.semTelefone} sem telefone descoberto (não entram)` : ""}${s.grupos ? ` · ${s.grupos} grupos ignorados` : ""}.</p>
      <label class="vc-check"><input type="checkbox" data-imp-opt="onlyNew" ${imp.onlyNew ? "checked" : ""}/> <span>Só contatos novos (não mexe em quem já está no CRM)</span></label>
      <div class="vc-sec first">Quais etiquetas importar?</div>
      <div class="vc-quick"><button class="vc-ghost" data-act="imp-all">Marcar todas</button><button class="vc-ghost" data-act="imp-none">Desmarcar todas</button></div>
      <div class="vc-labels">${names.length ? names.map((n) => `<label class="vc-check"><input type="checkbox" data-imp-label="${esc(n)}" ${imp.selected.has(n) ? "checked" : ""}/> <span>${esc(n)}</span> <em>${counts.get(n) || 0}</em></label>`).join("") : `<p class="vc-muted">Nenhuma etiqueta encontrada.</p>`}</div>
      <label class="vc-check"><input type="checkbox" data-imp-opt="withoutLabel" ${imp.withoutLabel ? "checked" : ""}/> <span>Também as conversas sem etiqueta</span> <em>${noLabel}</em></label>
      <label class="vc-check"><input type="checkbox" data-imp-opt="archived" ${imp.archived ? "checked" : ""}/> <span>Incluir conversas arquivadas</span></label>
      <button class="vc-btn" data-act="imp-go" ${list.length ? "" : "disabled"}>${icon("download", 15)} Importar ${list.length} contatos</button>
      <button class="vc-ghost" data-act="imp-diag">Copiar diagnóstico da leitura</button>`)
  }
  return box(`<b style="color:#fff">Trazer seus contatos pro CRM</b>
    <p class="vc-muted">Lê as suas etiquetas (viram listas), os contatos e o estado das conversas (respondida, não lida, arquivada). Só copia pro SEU CRM. Nada é enviado nem alterado no WhatsApp.</p>
    ${imp.msg ? `<div class="vc-note">${esc(imp.msg)}</div>` : ""}
    <button class="vc-btn" data-act="imp-scan">${icon("download", 15)} Ler meu WhatsApp</button>
    ${imp.scan ? `<button class="vc-ghost" data-act="imp-diag">Copiar diagnóstico da leitura</button>` : ""}`)
}

async function importScan() {
  imp.phase = "scanning"; imp.msg = ""; render()
  const r = await askBridge("scan", 20000)
  if (!r || !r.chats) {
    imp.phase = "idle"
    imp.msg = "Não consegui ler o WhatsApp. Aperte F5 e tente de novo."
    imp.scan = r || { dbg: { semResposta: true }, labels: [], chats: [] }
    return render()
  }
  imp.scan = r
  const known = await api("GET", "/api/crm/import")
  imp.known = new Set(known.ok && known.data && Array.isArray(known.data.tails) ? known.data.tails : [])
  imp.selected = new Set([...r.labels.map((l) => l.name), ...r.chats.flatMap((c) => c.labels)]) // começa com todas marcadas
  imp.phase = r.chats.length ? "ready" : "idle"
  if (!r.chats.length) imp.msg = "Não achei conversas pra importar. Clique em \"Copiar diagnóstico da leitura\" e me mande."
  render()
}

async function importGo() {
  const list = importable()
  const used = new Set(list.flatMap((c) => c.labels))
  const labels = imp.scan.labels.filter((l) => used.has(l.name))
  imp.phase = "importing"; imp.done = 0; imp.total = list.length
  imp.result = { existing: 0, created: 0, updated: 0, skipped: 0, listsCreated: 0, memberships: 0 }
  render()
  const BATCH = 250
  for (let i = 0; i < list.length; i += BATCH) {
    const res = await api("POST", "/api/crm/import", { labels, contacts: list.slice(i, i + BATCH), onlyNew: imp.onlyNew })
    if (!res.ok || !res.data) {
      imp.phase = "idle"
      imp.msg = `Parou em ${imp.done} de ${imp.total}: ${(res.data && res.data.error) || "erro de conexão"}. Pode clicar de novo, o que já entrou não duplica.`
      return render()
    }
    for (const k of Object.keys(imp.result)) imp.result[k] += res.data[k] || 0
    imp.done = Math.min(list.length, i + BATCH)
    render()
  }
  imp.phase = "done"
  state.replies = []; state.lists = []
  render()
}

// ── Aba: Lembretes ────────────────────────────────────────────────────────────

const whenFmt = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })

function tomorrow9() {
  const d = new Date(Date.now() + 864e5)
  d.setHours(9, 0, 0, 0)
  const p = (n) => String(n).padStart(2, "0")
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes())
}

function renderReminders() {
  const mine = state.reminders
  return `
    <form class="vc-card" data-form="reminder">
      <div class="vc-sec first">Novo lembrete</div>
      <input name="text" maxlength="300" placeholder="O que lembrar? Ex.: cobrar o pacote" required />
      <input name="at" type="datetime-local" value="${tomorrow9()}" required />
      <button class="vc-btn">${icon("plus", 15)} Criar lembrete</button>
      <div class="vc-note" data-msg="reminder"></div>
    </form>
    ${mine.length ? mine.map((r) => `
      <div class="vc-card charge ${r.state === "atrasado" ? "vencida" : ""}">
        <div class="vc-row flat"><div><b>${esc(r.text)}</b><span>${whenFmt(r.dueAt)}${r.snoozeCount ? " · adiado " + r.snoozeCount + "×" : ""}</span></div><span class="vc-badge ${r.state === "atrasado" ? "vencida" : r.state === "hoje" ? "pendente" : "cancelada"}">${r.state === "atrasado" ? "Atrasado" : r.state === "hoje" ? "Hoje" : "Próximo"}</span></div>
        <div class="vc-actions">
          <button class="vc-btn sm" data-rem-done="${esc(r.id)}">Feito</button>
          <button class="vc-ghost" data-rem-snooze="${esc(r.id)}:1h">+1 hora</button>
          <button class="vc-ghost" data-rem-snooze="${esc(r.id)}:amanha">Amanhã</button>
        </div>
      </div>`).join("") : `<p class="vc-muted">Nenhum lembrete aberto para esta cliente.</p>`}
  `
}

// ── Aba: Cobranças ────────────────────────────────────────────────────────────

function renderCharges() {
  const mine = state.charges.filter((c) => state.contact && c.contactId === state.contact.contactId)
  const label = { vencida: "Vencida", pendente: "A receber", paga: "Paga", cancelada: "Cancelada" }
  return `
    <form class="vc-card" data-form="charge">
      <div class="vc-sec first">Nova cobrança</div>
      <input name="amount" type="number" step="0.01" min="0" placeholder="Valor (R$)" required />
      <input name="due" type="date" value="${todayPlus(3)}" required />
      <input name="desc" type="text" maxlength="200" placeholder="Descrição (opcional)" />
      <input name="link" type="text" maxlength="1000" placeholder="Link de pagamento ou Pix (opcional)" />
      <button class="vc-btn">${icon("plus", 15)} Criar cobrança</button>
      <div class="vc-note" data-msg="charge"></div>
    </form>
    ${mine.length ? mine.map((c) => `
      <div class="vc-card charge ${c.state}">
        <div class="vc-row flat"><div><b>${brl(c.amount)}</b><span>${esc(c.description || "Sem descrição")} · vence ${fmtDate(c.dueDate)}</span></div><span class="vc-badge ${c.state}">${label[c.state]}</span></div>
        ${c.state === "pendente" || c.state === "vencida" ? `
        <div class="vc-actions">
          <button class="vc-ghost" data-charge-send="${esc(c.id)}">${icon("send", 14)} Cobrar</button>
          <button class="vc-btn sm" data-charge-pay="${esc(c.id)}">Marcar paga</button>
          <button class="vc-ghost" data-charge-cancel="${esc(c.id)}">Cancelar</button>
        </div>` : ""}
      </div>`).join("") : `<p class="vc-muted">Nenhuma cobrança para esta cliente.</p>`}
  `
}

// ── Aba: Respostas rápidas ────────────────────────────────────────────────────

const TYPE_ICON = { TEXT: "text", CONTACT: "user", AUDIO: "paperclip", IMAGE: "paperclip", VIDEO: "paperclip", DOCUMENT: "paperclip", SEQUENCE: "list" }

function matchReplies(q) {
  const s = q.trim().toLowerCase()
  const list = state.replies.filter((r) => !s || r.name.toLowerCase().includes(s) || (r.shortcut || "").toLowerCase().includes(s) || (r.text || "").toLowerCase().includes(s))
  return list.sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.usageCount - a.usageCount)
}

// ── Aba: Respostas rápidas (cópia do painel do Hotzapp, tudo dentro da conversa) ──

const rp = { form: null, prefsOpen: false, msg: "" }
const catName = (r) => r.category || "Sem categoria"
const VAR_CHIPS = [["{primeiro_nome}", "Primeiro nome"], ["{nome_completo}", "Nome completo"], ["{saudacao}", "Saudação"], ["{seu_nome}", "Seu nome"], ["{telefone}", "Telefone"], ["{data_de_hoje}", "Data de hoje"], ["{hora_agora}", "Hora agora"]]

async function loadReplies() {
  const [res, cats] = await Promise.all([api("GET", "/api/crm/quick-replies"), api("GET", "/api/crm/quick-replies/categories")])
  if (res.ok && Array.isArray(res.data)) state.replies = res.data
  if (cats.ok && cats.data && Array.isArray(cats.data.categories)) { state.categories = cats.data.categories; migrateLocalCats() }
}

/** Todas as categorias (das respostas e as salvas, inclusive vazias), na ordem escolhida. Sem o "Sem categoria". */
function allCats() {
  const seen = []
  for (const r of state.replies) if (r.category && !seen.includes(r.category)) seen.push(r.category)
  for (const k of state.categories || []) if (!seen.includes(k.name)) seen.push(k.name)
  const order = (state.categories || []).map((k) => k.name)
  const pos = (n) => { const i = order.indexOf(n); return i === -1 ? Infinity : i }
  return seen.sort((a, b) => (pos(a) - pos(b)) || a.localeCompare(b, "pt-BR"))
}

/** As mensagens de uma categoria, na ordem em que aparecem. */
function catReplies(cat) {
  const key = cat === "Sem categoria" ? null : cat
  return state.replies.filter((r) => (r.category || null) === key)
}

/** Salva a ordem das mensagens de uma categoria (e traz pra ela as que vieram de outra). Muda na tela na hora. */
async function saveReplyOrder(cat, ids) {
  const category = cat === "Sem categoria" ? null : cat
  const set = new Set(ids)
  const moved = ids.map((id) => state.replies.find((x) => x.id === id)).filter(Boolean)
  moved.forEach((r, i) => { r.category = category; r.position = i })
  state.replies = [...state.replies.filter((r) => !set.has(r.id)), ...moved]
  render(); ensureBar()
  const res = await api("PUT", "/api/crm/quick-replies/order", { category, ids })
  if (!res.ok) {
    toast((res.data && res.data.error) || "Não consegui salvar a ordem das mensagens.")
    await loadReplies(); render(); ensureBar()
    return false
  }
  return true
}

/** Ordem da barra embaixo do campo: as favoritas primeiro, depois a ordem das categorias e das mensagens. */
function orderedReplies() {
  const cats = allCats()
  const ci = (r) => (r.category ? cats.indexOf(r.category) : Infinity)
  return state.replies
    .map((r, i) => [r, i])
    .sort(([a, ia], [b, ib]) => (Number(b.favorite) - Number(a.favorite)) || (ci(a) - ci(b)) || ((a.position || 0) - (b.position || 0)) || (ia - ib))
    .map(([r]) => r)
}

/** Salva a nova ordem das categorias (muda na tela na hora). */
async function saveCatOrder(names) {
  const order = names.filter((n) => n && n !== "Sem categoria")
  state.categories = order.map((name, position) => ({ name, position }))
  render(); ensureBar()
  const res = await api("PUT", "/api/crm/quick-replies/categories", { order })
  if (res.ok && res.data && Array.isArray(res.data.categories)) state.categories = res.data.categories
  else { toast("Não consegui salvar a ordem das categorias."); await loadReplies(); render(); ensureBar() }
}

/** As categorias vazias que antes ficavam só neste computador passam pro servidor (uma vez). */
let migratingCats = false
async function migrateLocalCats() {
  const local = prefs.extraCats || []
  if (migratingCats || !local.length) return
  migratingCats = true
  try {
    for (const name of local) if (!(state.categories || []).some((k) => k.name === name)) await api("POST", "/api/crm/quick-replies/categories", { name })
    prefs.extraCats = []
    savePrefs()
    const cats = await api("GET", "/api/crm/quick-replies/categories")
    if (cats.ok && cats.data && Array.isArray(cats.data.categories)) state.categories = cats.data.categories
    render()
  } finally { migratingCats = false }
}

/** Pergunta o que fazer com as mensagens ao excluir uma categoria. Devolve "mover", "apagar" ou null. */
function askDeleteCategory(cat, n) {
  return new Promise((resolve) => {
    const old = document.getElementById("vcrm-ed")
    if (old) old.remove()
    const root = document.createElement("div")
    root.id = "vcrm-ed"
    root.innerHTML = `<div class="ed-box" role="dialog" aria-modal="true" style="width:460px">
      <h2>Excluir a categoria ${esc(cat)}?</h2>
      <p class="ed-help" style="text-align:center;margin:-4px 0 12px">Ela tem ${n} mensage${n === 1 ? "m" : "ns"}. O que fazer com ${n === 1 ? "ela" : "elas"}?</p>
      <div class="ed-choice">
        <button type="button" data-a="mover"><b>Manter as mensagens</b><small>Só a categoria some. As mensagens vão para Sem categoria.</small></button>
        <button type="button" data-a="apagar" class="danger"><b>Apagar tudo</b><small>A categoria e as ${n} mensage${n === 1 ? "m" : "ns"}. Não dá pra desfazer.</small></button>
      </div>
      <div class="ed-row"><button type="button" class="ed-ghost" data-a="">Cancelar</button></div></div>`
    document.body.appendChild(root)
    for (const ev of ["keydown", "keyup", "keypress"]) root.addEventListener(ev, (e) => e.stopPropagation())
    const done = (v) => { root.remove(); window.removeEventListener("keydown", onKey, true); resolve(v) }
    const onKey = (e) => { if (e.key === "Escape") { e.stopImmediatePropagation(); done(null) } }
    window.addEventListener("keydown", onKey, true)
    root.addEventListener("mousedown", (e) => { if (e.target === root) done(null) })
    root.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) done(b.dataset.a || null) })
  })
}

function openReplyForm(init) {
  // Criar/editar resposta: a mesma janela do painel, aqui mesmo no WhatsApp
  const item = init && init.mode === "edit" ? state.replies.find((r) => r.id === init.id) : null
  openReplyEditor({
    item,
    text: init && init.text ? init.text : "",
    kind: init && init.kind ? init.kind : null,
    file: init && init.file ? init.file : null,
    name: init && init.name ? init.name : "",
    categories: allCats(),
    onSaved: async () => { await loadReplies(); ensureBar(); render(); toast("Resposta salva.") },
  })
}

function openReplyFormInline(init) {
  state.open = true
  state.tab = "respostas"
  rp.form = { mode: "new", type: "TEXT", id: null, name: "", category: "", shortcut: "", text: "", contactName: "", contactPhone: "", ...init }
  rp.msg = ""
  render()
}

/** Guarda o que foi digitado, pra não se perder ao trocar de tipo. */
function syncReplyForm() {
  const form = document.querySelector("#vcrm-root form[data-form='rpform']")
  if (!form || !rp.form) return
  const fd = new FormData(form)
  for (const k of ["name", "category", "shortcut", "text", "contactName", "contactPhone"]) if (fd.has(k)) rp.form[k] = String(fd.get(k))
}

function rpCard(r, i = 0, arr = [r]) {
  const compact = prefs.compact
  const arrows = state.repliesQuery.trim() ? "" :
    `<button data-rp-act="up" data-rp-id="${esc(r.id)}" title="Subir" ${i === 0 ? "disabled" : ""}>${icon("arrowup", 14)}</button>` +
    `<button data-rp-act="down" data-rp-id="${esc(r.id)}" title="Descer" ${i === arr.length - 1 ? "disabled" : ""}>${icon("arrowdown", 14)}</button>`
  const acts = `<span class="rp-actions">${arrows}
      <button data-rp-act="send" data-rp-id="${esc(r.id)}" title="Enviar do jeito que está">${icon("send", 14)}</button>${canEditBeforeSend(r) ? `
      <button data-rp-act="sendedit" data-rp-id="${esc(r.id)}" title="Editar antes de enviar (só desta vez)">${icon("penline", 14)}</button>` : ""}
      <button data-rp-act="dup" data-rp-id="${esc(r.id)}" title="Duplicar">${icon("copy", 14)}</button>
      <button data-rp-act="edit" data-rp-id="${esc(r.id)}" title="Editar">${icon("pencil", 14)}</button>
      <button data-rp-act="del" data-rp-id="${esc(r.id)}" title="Excluir">${icon("trash", 14)}</button></span>`
  const star = `<button class="rp-star ${r.favorite ? "on" : ""}" data-rp-act="fav" data-rp-id="${esc(r.id)}" title="Favorita">${icon("star", 15)}</button>`
  const tile = `<span class="rp-tile t-${r.type}">${icon(TYPE_ICON[r.type] === "paperclip" ? BAR_ICON[r.type] || "file" : TYPE_ICON[r.type] || "text", 15)}</span>`
  if (compact) {
    return `<div class="rp-card compact" draggable="true" data-rp-drag="${esc(r.id)}">${tile}<b class="rp-name">${esc(r.name)}</b>${acts}<em>${r.usageCount}×</em>${star}</div>`
  }
  const preview = r.type === "TEXT" ? esc((r.text || "").slice(0, 120)) : ""
  return `<div class="rp-card" draggable="true" data-rp-drag="${esc(r.id)}">${tile}
    <div class="rp-main"><b class="rp-name">${esc(r.name)}${r.shortcut ? ` <code>;${esc(r.shortcut)}</code>` : ""}</b>
      ${preview ? `<div class="rp-preview">${preview}</div>` : ""}
      <div class="rp-meta">${r.category ? `<span class="rp-cat" style="--h:${catHue(r.category)}">${esc(r.category)}</span>` : ""}<em>usada ${r.usageCount}×</em></div></div>
    ${star}${acts}</div>`
}

function renderReplies() {
  if (rp.form) return renderReplyForm()
  const q = state.repliesQuery.trim().toLowerCase()
  const list = state.replies.filter((r) => !q || r.name.toLowerCase().includes(q) || (r.shortcut || "").toLowerCase().includes(q) || (r.text || "").toLowerCase().includes(q) || catName(r).toLowerCase().includes(q))
  const groups = new Map()
  for (const r of list) { const c = catName(r); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(r) }
  const order = allCats()
  if (!q) for (const k of order) if (!groups.has(k)) groups.set(k, []) // categorias vazias também aparecem
  const pos = (k) => (k === "Sem categoria" ? Infinity : order.indexOf(k))
  const cats = [...groups.keys()].sort((a, b) => pos(a) - pos(b))

  const prefsBox = rp.prefsOpen ? `<div class="vc-card rp-prefs">
      <div class="vc-sec first">Preferências</div>
      <div class="rp-line"><span>Estilo dos chips</span><span class="rp-seg"><button type="button" data-rp-act="style-icon" class="${prefs.chipStyle === "icon" ? "on" : ""}">Ícone</button><button type="button" data-rp-act="style-color" class="${prefs.chipStyle === "color" ? "on" : ""}">Colorido</button></span></div>
      <label class="vc-check"><input type="checkbox" data-pref="sendDirect" ${prefs.sendDirect ? "checked" : ""}/> <span>Mensagem sai direto</span></label>
      <div class="vc-sec">Botão Pix</div>
      <label class="rp-l" for="vcrm-pixintro">Mensagem antes do Pix <span>· opcional</span></label>
      <textarea id="vcrm-pixintro" name="pixIntroText" data-pixintro-text rows="3" maxlength="1000" placeholder="Ex.: Amiga, vou te mandar a minha chave Pix 👇">${esc(pixIntroText())}</textarea>
      <button type="button" class="vc-ghost rp-emoji" data-emoji-btn data-emoji-pix title="Emojis do WhatsApp">😊 Emoji</button>
      <label class="rp-l" for="vcrm-pixkey">Sua chave Pix</label>
      <input id="vcrm-pixkey" name="pixKey" data-pixkey maxlength="140" placeholder="CPF, celular, e-mail ou chave aleatória" value="${esc(prefs.pixKey || "")}" />
      <p class="vc-hint">No botão Pix, a mensagem vai primeiro (com "digitando…") e, 2 segundos depois, a chave sozinha, pra cliente copiar fácil.</p>
    </div>` : ""

  return `<div class="rp-top">
      <div class="rp-search"><input class="vc-search" data-search placeholder="Buscar mensagem…" value="${esc(state.repliesQuery)}" /></div>
      <button class="vc-btn" data-rp-act="new">${icon("plus", 14)} Nova</button>
    </div>
    ${rp.newCat ? `<div class="rp-newcat"><input data-newcat maxlength="40" placeholder="Nome da categoria" /><button class="vc-btn" data-rp-act="savecat">Criar</button><button class="vc-ghost" data-rp-act="cancelcat">Cancelar</button></div>` : `<button class="vc-ghost rp-addcat" data-rp-act="newcat">${icon("plus", 13)} Categoria</button>`}
    <div class="rp-sub"><span>Na conversa, comece com <code>;</code> e escolha uma.</span>
      <span class="rp-tools"><button data-rp-act="import-wa" title="Importar as respostas rápidas do WhatsApp">${icon("download", 16)}</button><button data-rp-act="compact" class="${prefs.compact ? "on" : ""}" title="Lista compacta">${icon("list", 16)}</button><button data-rp-act="prefs" class="${rp.prefsOpen ? "on" : ""}" title="Preferências">${icon("settings", 16)}</button></span></div>
    ${prefsBox}
    ${rp.msg ? `<div class="vc-note">${esc(rp.msg)}</div>` : ""}
    ${cats.length ? cats.map((c) => {
      const closed = !!(prefs.collapsed && prefs.collapsed[c])
      const items = groups.get(c)
      const real = c !== "Sem categoria"
      const at = order.indexOf(c)
      const tools = (real ? `<button data-rp-act="catup" data-rp-cat="${esc(c)}" title="Subir a categoria" ${at <= 0 ? "disabled" : ""}>${icon("arrowup", 13)}</button><button data-rp-act="catdown" data-rp-cat="${esc(c)}" title="Descer a categoria" ${at >= order.length - 1 ? "disabled" : ""}>${icon("arrowdown", 13)}</button>` : "") +
        (items.length ? `<button data-rp-act="dupcat" data-rp-cat="${esc(c)}" title="Copiar categoria (com todas as mensagens)">${icon("copyplus", 13)}</button>` : "") +
        (real ? `<button class="danger" data-rp-act="delcat" data-rp-cat="${esc(c)}" title="Excluir a categoria">${icon("trash", 13)}</button>` : "")
      return `<div class="rp-group" data-rp-drop="${esc(c)}"><div class="rp-cat-head" data-rp-act="toggle" data-rp-cat="${esc(c)}"${real ? ` draggable="true" data-rp-catdrag="${esc(c)}"` : ""}>${real ? `<span class="rp-grip" title="Arraste pra mudar a ordem">${icon("grip", 13)}</span>` : ""}<i style="background:${real ? `hsl(${catHue(c)} 60% 55%)` : "var(--faint)"}"></i><b>${esc(c.toUpperCase())}</b><span>(${items.length})</span>${tools ? `<span class="rp-cat-tools">${tools}</span>` : ""}<em>${icon(closed ? "chevronright" : "chevrondown", 14)}</em></div>${closed ? "" : items.length ? items.map(rpCard).join("") : '<div class="rp-empty">Arraste uma resposta pra cá</div>'}</div>`
    }).join("") : `<p class="vc-muted">${state.replies.length ? "Nenhuma resposta encontrada." : "Você ainda não tem respostas rápidas. Clique em + Nova pra criar a primeira."}</p>`}`
}

function renderReplyForm() {
  const f = rp.form
  const isEdit = f.mode === "edit"
  const cats = allCats()
  return `<form class="vc-card rp-form" data-form="rpform">
    <div class="vc-sec first">${isEdit ? "Editar" : "Nova"} ${f.type === "CONTACT" ? "cartão de contato" : "mensagem de texto"}</div>
    ${isEdit ? "" : `<div class="rp-seg wide"><button type="button" data-rp-act="type-TEXT" class="${f.type === "TEXT" ? "on" : ""}">Texto</button><button type="button" data-rp-act="type-CONTACT" class="${f.type === "CONTACT" ? "on" : ""}">Contato</button></div>
      <p class="vc-hint">Áudio, imagem, vídeo e documento: crie pelo painel web (é preciso enviar o arquivo).</p>`}
    <label class="rp-l">Nome <b>*</b></label>
    <input name="name" maxlength="80" placeholder="Como você vai achar essa mensagem depois" value="${esc(f.name)}" required />
    <label class="rp-l">Categoria <span>· só você vê (opcional)</span></label>
    <input name="category" maxlength="40" list="rp-cats" placeholder="Ex.: Orçamentos" value="${esc(f.category)}" />
    <datalist id="rp-cats">${cats.map((c) => `<option value="${esc(c)}"></option>`).join("")}</datalist>
    ${f.type === "TEXT" ? `
      <label class="rp-l">Mensagem <b>*</b></label>
      <textarea name="text" rows="6" maxlength="4096" placeholder="Digite sua mensagem aqui…" required>${esc(f.text)}</textarea>
      <div class="rp-vars">${VAR_CHIPS.map(([t, l]) => `<button type="button" data-rp-var="${esc(t)}">${esc(l)}</button>`).join("")}</div>
      <p class="vc-hint">Clique pra inserir. O cliente recebe tudo preenchido.</p>`
    : `
      <label class="rp-l">Nome do contato <b>*</b></label>
      <input name="contactName" maxlength="100" value="${esc(f.contactName)}" required />
      <label class="rp-l">Telefone do contato <b>*</b></label>
      <input name="contactPhone" maxlength="30" placeholder="11 99999-8888" value="${esc(f.contactPhone)}" required />`}
    <label class="rp-l">Atalho <span>· opcional, digite ; e o atalho na conversa</span></label>
    <input name="shortcut" maxlength="30" placeholder="ex.: pix" value="${esc(f.shortcut)}" />
    <div class="vc-note">${esc(rp.msg)}</div>
    <div class="vc-actions"><button type="button" class="vc-ghost" data-rp-act="cancel">Cancelar</button><button class="vc-btn">Salvar</button></div>
  </form>`
}

async function onReplyAction(act, id, btn) {
  const r = id ? state.replies.find((x) => x.id === id) : null
  if (act === "new") return openReplyForm({})
  if (act === "newcat") { rp.newCat = true; render(); const i = document.querySelector("#vcrm-root [data-newcat]"); if (i) i.focus(); return }
  if (act === "cancelcat") { rp.newCat = false; return render() }
  if (act === "savecat") {
    const i = document.querySelector("#vcrm-root [data-newcat]")
    const name = (i ? i.value : "").trim().toUpperCase().slice(0, 40)
    if (!name) return toast("Escreva o nome da categoria.")
    const res = await api("POST", "/api/crm/quick-replies/categories", { name })
    if (!res.ok) return toast((res.data && res.data.error) || "Não consegui criar a categoria.")
    if (res.data && Array.isArray(res.data.categories)) state.categories = res.data.categories
    rp.newCat = false
    toast("Categoria criada. Arraste as respostas pra ela.")
    render(); ensureBar()
    return
  }
  if (act === "dupcat") {
    // Copia a categoria inteira (todas as mensagens) para uma categoria nova
    const cat = btn && btn.dataset.rpCat
    if (!cat) return
    const newName = prompt(`Copiar a categoria "${cat.toUpperCase()}" com todas as mensagens.\n\nNome da categoria nova:`, `${cat.toUpperCase()} (CÓPIA)`.slice(0, 40))
    if (newName === null) return
    toast("Copiando a categoria…")
    const res = await api("POST", "/api/crm/quick-replies/duplicate-category", { category: cat === "Sem categoria" ? null : cat, newName: newName.trim() || undefined })
    if (!res.ok) return toast((res.data && res.data.error) || "Não consegui copiar a categoria.")
    await loadReplies(); ensureBar(); render()
    return toast(`Categoria ${res.data.category} criada com ${res.data.copied} mensage${res.data.copied === 1 ? "m" : "ns"}.`)
  }
  if (act === "catup" || act === "catdown") {
    const cat = btn && btn.dataset.rpCat
    const names = allCats()
    const i = names.indexOf(cat)
    const j = act === "catup" ? i - 1 : i + 1
    if (i < 0 || j < 0 || j >= names.length) return
    ;[names[i], names[j]] = [names[j], names[i]]
    return saveCatOrder(names)
  }
  if (act === "delcat") {
    const cat = btn && btn.dataset.rpCat
    if (!cat || cat === "Sem categoria") return
    const n = state.replies.filter((r) => r.category === cat).length
    const mode = n ? await askDeleteCategory(cat, n) : "mover"
    if (!mode) return
    const res = await api("DELETE", `/api/crm/quick-replies/categories?name=${encodeURIComponent(cat)}&mensagens=${mode}`)
    if (!res.ok) return toast((res.data && res.data.error) || "Não consegui excluir a categoria.")
    await loadReplies(); ensureBar(); render()
    return toast(mode === "apagar" ? `Categoria ${cat} apagada, com ${n} mensage${n === 1 ? "m" : "ns"}.` : n ? `Categoria ${cat} apagada. ${n === 1 ? "A mensagem foi" : `As ${n} mensagens foram`} para Sem categoria.` : `Categoria ${cat} apagada.`, 5000)
  }
  if (act === "import-wa") {
    toast("Lendo as respostas rápidas do WhatsApp…")
    const r = await askBridge("qrlist", 5000)
    if (!r) return toast("Não consegui ler o WhatsApp. Aperte F5 e tente de novo.")
    openQuickReplyImport({
      items: r.quickReplies || [],
      existing: state.replies,
      empty: "Não achei respostas rápidas no seu WhatsApp. Essa lista só existe no WhatsApp Business.",
      onDone: async () => { await loadReplies(); ensureBar(); render() },
    })
    return
  }
  if (act === "cancel") { rp.form = null; rp.msg = ""; return render() }
  if (act === "compact") { prefs.compact = !prefs.compact; savePrefs(); return render() }
  if (act === "prefs") { rp.prefsOpen = !rp.prefsOpen; return render() }
  if (act === "style-icon" || act === "style-color") { prefs.chipStyle = act === "style-icon" ? "icon" : "color"; savePrefs(); ensureBar(); return render() }
  if (act === "toggle") {
    const c = btn.getAttribute("data-rp-cat")
    prefs.collapsed = prefs.collapsed || {}
    prefs.collapsed[c] = !prefs.collapsed[c]
    savePrefs()
    return render()
  }
  if (act.startsWith("type-")) { syncReplyForm(); rp.form.type = act.slice(5); return render() }
  if (!r) return
  if (act === "up" || act === "down") {
    const cat = catName(r)
    const ids = catReplies(cat).map((x) => x.id)
    const i = ids.indexOf(r.id)
    const j = act === "up" ? i - 1 : i + 1
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    return saveReplyOrder(cat, ids)
  }
  if (act === "sendedit") { state.open = false; render(); return useReply(r, { edit: true }) } // fecha o painel pra você editar no campo
  if (act === "send") { state.open = false; render(); return useReply(r) } // fecha o painel pra você ver o que o WhatsApp está fazendo
  if (act === "fav") {
    r.favorite = !r.favorite
    render()
    const res = await api("PATCH", `/api/crm/quick-replies/${r.id}`, { favorite: r.favorite })
    if (!res.ok) { r.favorite = !r.favorite; toast("Não consegui favoritar."); render() }
    ensureBar()
    return
  }
  if (act === "dup") {
    const res = await api("POST", `/api/crm/quick-replies/${r.id}/duplicate`)
    if (!res.ok) return toast((res.data && res.data.error) || "Não consegui duplicar.")
    await loadReplies(); ensureBar(); render()
    return toast("Duplicada.")
  }
  if (act === "edit") {
    return openReplyForm({ mode: "edit", id: r.id, type: r.type, name: r.name, category: r.category || "", shortcut: r.shortcut || "", text: r.text || "", contactName: r.contactName || "", contactPhone: r.contactPhone || "" })
  }
  if (act === "del") {
    if (!confirm(`Excluir a resposta "${r.name}"?`)) return
    const res = await api("DELETE", `/api/crm/quick-replies/${r.id}`)
    if (!res.ok) return toast("Não consegui excluir.")
    state.replies = state.replies.filter((x) => x.id !== r.id)
    ensureBar(); render()
    toast("Excluída.")
  }
}

async function submitReplyForm(form) {
  syncReplyForm()
  const f = rp.form
  const body = { name: f.name.trim(), category: f.category.trim() || null, shortcut: f.shortcut.trim() || null }
  if (f.type === "TEXT") body.text = f.text
  else { body.contactName = f.contactName; body.contactPhone = f.contactPhone }
  if (f.mode === "new") body.type = f.type
  rp.msg = "Salvando…"
  render()
  const res = f.mode === "edit"
    ? await api("PATCH", `/api/crm/quick-replies/${f.id}`, body)
    : await api("POST", "/api/crm/quick-replies", body)
  if (!res.ok) { rp.msg = (res.data && res.data.error) || "Não consegui salvar."; return render() }
  rp.form = null
  rp.msg = ""
  await loadReplies()
  ensureBar()
  render()
  toast("Resposta salva.")
}

function replyPreview(r) {
  if (r.type === "TEXT") return (r.text || "").slice(0, 90)
  if (r.type === "CONTACT") return `Cartão de contato: ${r.contactName || ""}`
  return r.mediaName ? `Arquivo: ${r.mediaName}` : "Anexo"
}

/** Usa uma resposta: texto vai pro campo; anexos ainda são feitos pelo painel web. */
/**
 * Mostra pra cliente "digitando…" ou "gravando áudio…" durante `ms` milissegundos
 * (o WhatsApp esquece o aviso depois de uns segundos, então a gente repete).
 */
async function simulateState(state, ms, chat) {
  if (!prefs.simulate || ms <= 0) return
  const end = Date.now() + ms
  let failed = false
  while (Date.now() < end && !failed) {
    const r = await askBridge("chatstate", 4000, { state, chat })
    if (!r || !r.ok) { failed = true; toast((r && r.erro ? r.erro : "Não consegui mostrar o digitando.") + (r && r.dbg && (r.dbg.excecao || r.dbg.candidatosEstado) ? " [" + (r.dbg.excecao || (r.dbg.candidatosEstado || []).join(",")) + "]" : ""), 12000); break }
    await new Promise((res) => setTimeout(res, Math.min(4000, Math.max(0, end - Date.now()))))
  }
  await askBridge("chatstate", 3000, { state: "paused", chat })
}

const typingMsFor = (text) => Math.max(10000, Math.min(15000, String(text || "").length * 90))

function audioSeconds(file) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file)
      const a = new Audio()
      a.preload = "metadata"
      a.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(isFinite(a.duration) ? a.duration : 0) }
      a.onerror = () => { URL.revokeObjectURL(url); resolve(0) }
      a.src = url
    } catch { resolve(0) }
  })
}

// Fila por conversa: várias respostas pra mesma cliente saem em ordem; clientes diferentes saem ao mesmo tempo.
const sendQueues = new Map()
function enqueueSend(key, job) {
  const prev = sendQueues.get(key) || Promise.resolve()
  const next = prev.catch(() => {}).then(job)
  sendQueues.set(key, next)
  next.finally(() => { if (sendQueues.get(key) === next) sendQueues.delete(key) }).catch(() => {})
  return next
}

/** Dá pra editar antes de enviar? (áudio não tem o que editar) */
function canEditBeforeSend(r) { return r.type !== "AUDIO" && r.type !== "SEQUENCE" }

async function useReply(r, opts = {}) {
  const edit = !!opts.edit // "editar antes de enviar": vai pro campo (ou pra prévia da foto) e quem envia é você
  if (r.type === "TEXT" || r.type === "CONTACT") {
    const text = r.type === "TEXT" ? renderVariables(r.text || "") : `${r.contactName || ""}: ${r.contactPhone || ""}`.trim()
    const target = state.chatKey
    const who = state.name || "a cliente"
    if (edit) {
      if (!insertIntoComposer(text)) return
      api("POST", `/api/crm/quick-replies/${r.id}/use`)
      toast("A mensagem está no campo: mude o que quiser e aperte Enter pra enviar.", 4500)
      return
    }
    // Envio direto de texto: roda em segundo plano, pra cliente certa. Você já pode abrir outra conversa.
    if (prefs.sendDirect && r.type === "TEXT" && target) {
      api("POST", `/api/crm/quick-replies/${r.id}/use`)
      toast(`Enviando para ${who}…`)
      enqueueSend(target, async () => {
        if (prefs.simulate) await simulateState("typing", typingMsFor(text), target)
        const v = await askBridge("sendtext", 20000, { chat: target, text })
        if (v && v.ok) return
        // plano B: se a conversa ainda é a aberta, escreve no campo e envia
        const now = await askBridge("chat", 1500)
        if (now && now.key === target && insertIntoComposer(text)) { await new Promise((res) => setTimeout(res, 150)); await clickSend(1500); return }
        try { await navigator.clipboard.writeText(JSON.stringify(v, null, 1)) } catch {}
        toast(`Não consegui enviar para ${who} em segundo plano. Volte na conversa e clique de novo. [${(v && v.erro) || "sem resposta"}]`, 10000)
      })
      return
    }
    if (!insertIntoComposer(text)) return
    api("POST", `/api/crm/quick-replies/${r.id}/use`)
    if (prefs.sendDirect) {
      await new Promise((res) => setTimeout(res, 150))
      await clickSend(1500)
    }
    return
  }
  if (["IMAGE", "VIDEO", "DOCUMENT", "AUDIO"].includes(r.type)) return attachFile(r, { edit })
  toast("Este tipo de resposta ainda não funciona pela extensão.")
}

function fileApi(path) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type: "file", path }, (r) => {
        const err = chrome.runtime.lastError
        resolve(r || { ok: false, status: 0, error: err ? err.message : "sem resposta" })
      })
    } catch (e) { resolve({ ok: false, status: 0, error: String(e), stale: true }) }
  })
}

/**
 * Coloca o arquivo da resposta rápida na conversa, como se você tivesse colado ele no campo
 * de mensagem. O WhatsApp abre a tela de pré-visualização; a legenda é escrita nela e QUEM
 * ENVIA É VOCÊ (Enter). Áudio entra como arquivo de áudio, ainda não como "gravado na hora".
 */
async function attachFile(r, opts = {}) {
  const edit = !!opts.edit // abre a prévia do WhatsApp (dá pra editar a foto e a legenda) e não envia sozinho
  const who = state.name || "a cliente"
  const target = state.chatKey // a conversa de quando você clicou (se trocar de conversa, o áudio vai pra ela mesmo)
  const box = getComposer()
  if (!box) { toast("Abra uma conversa pra usar esta resposta."); return }
  toast("Carregando o arquivo…")
  const res = await fileApi(`/api/crm/quick-replies/${r.id}/file`)
  if (!res.ok || !res.base64) { toast(res.stale || /invalidated|context/i.test(res.error || "") ? "A extensão foi atualizada. Dê F5 no WhatsApp e tente de novo." : `Não consegui baixar o arquivo (${res.status || res.error || "sem resposta"}). Confira a conexão.`); return }
  let file
  try {
    const bin = atob(res.base64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    file = new File([bytes], r.mediaName || "arquivo", { type: r.mediaMime || res.mime || "application/octet-stream" })
  } catch { toast("O arquivo veio com defeito."); return }

  // Áudio "como gravado na hora": manda como mensagem de voz, direto pelo WhatsApp
  if (r.type === "AUDIO" && r.asVoiceNote && !edit) {
    // a cliente vê "gravando áudio…" pelo tempo do áudio (no máximo 30 segundos)
    const secs = await audioSeconds(file)
    toast(`Enviando áudio para ${who}…`)
    // fila por conversa: roda em segundo plano, você já pode abrir outra conversa
    const v = await enqueueSend(target || "?", async () => {
      await simulateState("recording", Math.min(30, Math.round(secs)) * 1000, target)
      return askBridge("sendptt", 30000, { base64: res.base64, mime: r.mediaMime || res.mime || "audio/ogg", chat: target })
    })
    if (v && v.ok) { api("POST", `/api/crm/quick-replies/${r.id}/use`); toast("Enviado como mensagem de voz."); return }
    const nowChat = await askBridge("chat", 1500)
    if (target && nowChat && nowChat.key && nowChat.key !== target) { toast(`Não consegui enviar o áudio para ${who}. Volte na conversa e clique de novo.`, 8000); return }
    try { await navigator.clipboard.writeText(JSON.stringify(v, null, 1)) } catch {}
    const why = v && v.dbg ? "[" + (v.dbg.etapa || "") + "] " + String((v.dbg.tentativas || []).join(" | ") || v.dbg.excecao || (v.dbg.temMediaPrep === false ? "sem MediaPrep" : v.dbg.temOpaqueData === false ? "sem OpaqueData" : "")).slice(0, 220) : ""
    toast((v && v.erro ? v.erro : "Não consegui enviar como mensagem de voz.") + " Mandei como arquivo. Detalhe: " + (why || "nenhum") + (v && v.dbg && v.dbg.fonteEnvio ? " FONTE: " + String(v.dbg.fonteEnvio).slice(0, 520) : ""), 25000)
  }

  box.focus()
  let handled = false
  try {
    const dt = new DataTransfer()
    dt.items.add(file)
    handled = !box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }))
  } catch { handled = false }
  if (!handled) { toast("O WhatsApp não aceitou o arquivo colado. Use o clipe de anexo e o arquivo do painel web."); return }

  api("POST", `/api/crm/quick-replies/${r.id}/use`)
  // legenda: o WhatsApp abre a pré-visualização com o foco na legenda
  const caption = r.type === "AUDIO" || !r.text ? "" : renderVariables(r.text)
  if (prefs.sendDirect && !edit) {
    // espera a pré-visualização abrir, escreve a legenda e envia (igual ao Hotzapp)
    await new Promise((res) => setTimeout(res, 1200))
    if (caption) { try { document.execCommand("insertText", false, caption) } catch {} await new Promise((res) => setTimeout(res, 300)) }
    const sent = await clickSend(5000)
    toast(sent ? "Enviado." : "Coloquei o arquivo. Confira e envie.")
    return
  }
  if (caption) setTimeout(() => { try { document.execCommand("insertText", false, caption) } catch {} }, 1200)
  toast(edit
    ? (r.type === "DOCUMENT" ? "O documento está na prévia: mude a legenda se quiser e envie." : "A prévia está aberta: edite a foto ou a legenda e envie quando quiser.")
    : r.type === "AUDIO" ? "Áudio colocado. Confira e envie." : "Arquivo colocado. Confira a legenda e envie.", 5000)
}

// ── Barrinha lateral ao lado da conversa (atalhos pras abas) ──────────────────

const SIDE_ID = "vcrm-side"
// a barrinha começa fechada (só o necessário); a escolha de abrir/fechar fica salva em prefs.sideOpen

/**
 * O WhatsApp abriu algo que cobre a tela toda (foto ou vídeo aberto, janela de confirmação)?
 * Só nesse caso os nossos botões se escondem. Menus, a fileira de reações e balõezinhos NÃO contam:
 * esconder por causa deles era o que fazia tudo piscar.
 */
let overlayMemo = { t: 0, v: false }
function waOverlay() {
  const now = Date.now()
  if (now - overlayMemo.t < 120) return overlayMemo.v
  let v = false
  try {
    const main = document.querySelector("#main")
    if (main) {
      // só a parte da conversa que aparece na tela
      const m = main.getBoundingClientRect()
      const r = { left: Math.max(0, m.left), top: Math.max(0, m.top), right: Math.min(window.innerWidth, m.right), bottom: Math.min(window.innerHeight, m.bottom) }
      if (r.right - r.left > 80 && r.bottom - r.top > 80) {
        const pts = [[(r.left + r.right) / 2, (r.top + r.bottom) / 2], [r.left + 30, r.top + 30], [r.right - 30, r.bottom - 30]]
        v = pts.every(([x, y]) => topIsOutside(x, y, main))
      }
    }
  } catch {}
  overlayMemo = { t: now, v }
  return v
}

/** No ponto (x, y), o que está por cima (fora os nossos botões) é algo de fora da conversa? */
function topIsOutside(x, y, main) {
  for (const n of document.elementsFromPoint(x, y)) {
    if (n.closest && n.closest('[id^="vcrm-"]')) continue
    return !main.contains(n)
  }
  return false
}

/** Um menu do WhatsApp (ex.: a fileira de reações) está embaixo deste botão nosso? */
function popupUnder(el) {
  const main = document.querySelector("#main")
  if (!main) return false
  try {
    const r = el.getBoundingClientRect()
    if (r.width < 8 || r.height < 8) return false
    const xs = r.width > 60 ? [r.left + 6, r.left + r.width / 2, r.right - 6] : [r.left + r.width / 2]
    const ys = r.height > 60 ? [r.top + 6, r.top + r.height / 2, r.bottom - 6] : [r.top + r.height / 2]
    for (const x of xs) for (const y of ys) if (topIsOutside(x, y, main)) return true
  } catch {}
  return false
}

/**
 * Nossos botões que flutuam por cima do WhatsApp: com a tela toda coberta, somem; com um menu do
 * WhatsApp embaixo deles, ficam transparentes e deixam o clique passar (dá pra reagir, apagar,
 * salvar a foto). Sem mudar de tamanho nem de lugar: nada pisca.
 */
function guardFloating(el, watchPopups) {
  if (!el) return
  const full = waOverlay()
  const vis = full ? "hidden" : ""
  if (el.style.visibility !== vis) el.style.visibility = vis
  const under = !full && watchPopups && popupUnder(el)
  if (el.classList.contains("vcrm-under") !== under) el.classList.toggle("vcrm-under", under)
}

function ensureSide() {
  const main = document.querySelector("#main")
  let el = document.getElementById(SIDE_ID)
  if (!main || state.status === "no_config" || state.status === "bad_token") { if (el) el.remove(); return }
  if (!el) {
    el = document.createElement("div")
    el.id = SIDE_ID
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button")
      if (!b) return
      if (b.dataset.collapse) { prefs.sideOpen = !prefs.sideOpen; savePrefs(); return ensureSide() }
      if (b.dataset.go === "__pix") return sendMyPix()
      if (b.dataset.go === "__sched" || b.dataset.go === "__funnel") return toggleHdrPop(b.dataset.go === "__sched" ? "sched" : "funnel")
      state.open = true
      state.tab = b.dataset.go
      refresh(true)
      render()
    })
    document.body.appendChild(el)
  }
  const n = state.reminders.filter((r) => r.state !== "feito").length
  const items = [
    ...(hdrHidden ? [{ go: "__sched", icon: "alarm", label: "Agendar" }, { go: "__funnel", icon: "columns", label: "Funil" }] : []),
    { go: "lembretes", icon: "checklist", label: "Lembretes", badge: n },
    { go: "notas", icon: "note", label: "Notas" },
    { go: "conversa", icon: "user", label: "Dados" },
    { go: "cobrancas", icon: "wallet", label: "Cobrar" },
    { go: "__pix", icon: "pix", label: "Pix" },
  ]
  const html = `<button class="vs-top" data-collapse="1" title="${!prefs.sideOpen ? "Expandir" : "Recolher"}">${icon("chevron", 12)}</button>` +
    (items.map((i) => `<button data-go="${i.go}" title="${i.label}">${icon(i.icon, 18)}${i.badge ? `<b>${i.badge}</b>` : ""}<span>${i.label}</span></button>`).join(""))
  if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html }
  el.classList.toggle("vs-min", !prefs.sideOpen)
  const r = main.getBoundingClientRect()
  el.style.left = Math.round(r.left + 6) + "px"
  el.style.top = Math.round(r.top + r.height * 0.42) + "px"
  guardFloating(el, true)
}

// ── Aviso: "N clientes esperam sua resposta" ─────────────────────────────────

const WAIT_ID = "vcrm-wait"
const WAIT_MIN_MINUTES = 1 // avisa assim que a cliente espera há 1 minuto
const WAIT_MAX_HOURS = 24 // ao abrir pelo ícone: quem espera há até 24 horas
const WAIT_AUTO_MINUTES = 12 * 60 // o aviso automático só mostra quem espera há até 12 horas
let waitSnoozeUntil = 0
let waitManual = false // aberto pelo ícone da coluna (mostra até 24 h, mesmo vazio)
let waitClosed = false // depois que ela fecha o aviso, ele não volta até recarregar o WhatsApp
let waitList = []
let waitHandled = {} // conversa -> hora da última mensagem que você marcou como "já resolvi"

// A foto da cliente: se a imagem falhar em carregar, volta pra inicial do nome
document.addEventListener("error", (e) => {
  const img = e.target
  if (img && img.tagName === "IMG" && img.dataset && img.dataset.ini !== undefined) {
    const s = document.createElement("span")
    s.className = "vw-av"
    s.textContent = img.dataset.ini
    img.replaceWith(s)
  }
}, true)

const waitFmt = (mins) => (mins >= 1440 ? Math.floor(mins / 1440) + " d" : mins >= 60 ? Math.floor(mins / 60) + " h" : mins + " min")

function renderWaiting() {
  let el = document.getElementById(WAIT_ID)
  const list = waitManual ? waitList : waitList.filter((w) => w.mins <= WAIT_AUTO_MINUTES)
  const hide = (!waitManual && (!list.length || waitClosed)) || state.status === "no_config" || state.status === "bad_token"
  if (hide) { if (el) el.remove(); return }
  if (!el) {
    el = document.createElement("div")
    el.id = WAIT_ID
    el.addEventListener("click", async (e) => {
      const open = e.target.closest("[data-wait-open]")
      if (open) {
        const r = await askBridge("open", 3000, open.getAttribute("data-wait-open"))
        if (!r || !r.opened) toast("Não consegui abrir sozinho. Procure o nome na lista de conversas.")
        return
      }
      const done = e.target.closest("[data-wait-done]")
      if (done) {
        const w = waitList.find((x) => x.key === done.getAttribute("data-wait-done"))
        if (w) {
          waitHandled[w.key] = w.lastT
          chrome.storage.local.set({ vcrmHandled: waitHandled }).catch(() => {})
          waitList = waitList.filter((x) => x.key !== w.key)
          renderWaiting()
        }
        return
      }
      const act = e.target.closest("[data-wait-act]")
      if (!act) return
      if (act.getAttribute("data-wait-act") === "later") { waitClosed = true; waitManual = false; renderWaiting() }
      if (act.getAttribute("data-wait-act") === "panel" && state.apiUrl) window.open(state.apiUrl + "/dashboard/painel", "_blank")
    })
    document.body.appendChild(el)
  }
  const shown = list.slice(0, 8)
  const more = list.length - shown.length
  const html = `
    <b>${list.length ? `${list.length} ${list.length === 1 ? "cliente espera" : "clientes esperam"} sua resposta` : "Ninguém esperando resposta"}</b>
    <p>${list.length ? "Clique no nome para abrir a conversa." : "Todo mundo das últimas 24 horas já foi respondido."}</p>
    ${shown.map((w) => `
      <div class="vw-line">
        <button class="vw-row" data-wait-open="${esc(w.key)}">
          ${w.pic ? `<img class="vw-av" src="${esc(w.pic)}" data-ini="${esc((w.name || "?").trim().slice(0, 1).toUpperCase())}" alt="" />` : `<span class="vw-av">${esc((w.name || "?").trim().slice(0, 1).toUpperCase())}</span>`}
          <span class="vw-tx"><b>${esc(w.name)}</b><small>${esc(w.preview)}</small></span>
          <span class="vw-time ${w.mins < 60 ? "t1" : w.mins < 180 ? "t2" : w.mins < 360 ? "t3" : w.mins < 540 ? "t4" : "t5"}">${waitFmt(w.mins)}</span>
        </button>
        <button class="vw-done" data-wait-done="${esc(w.key)}" title="Já resolvi (volta a avisar se ela mandar outra mensagem)">${icon("check", 14)}</button>
      </div>`).join("")}
    ${more > 0 ? `<p class="vw-more">e mais ${more}</p>` : ""}
    <div class="vw-foot"><button data-wait-act="panel">Abrir o Painel do Dia</button><button data-wait-act="later">Agora não</button></div>`
  if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html }
  guardFloating(el, false)
}

/** Plano B da foto: pega a que o WhatsApp já mostra na lista de conversas, achando pelo nome. */
function photoFromList(name) {
  if (!name) return ""
  try {
    const side = document.querySelector("#pane-side")
    if (!side) return ""
    for (const t of side.querySelectorAll("span[title]")) {
      if (t.getAttribute("title") !== name) continue
      const row = t.closest('[role="listitem"], [role="row"], [data-testid="cell-frame-container"]') || t.parentElement?.parentElement?.parentElement
      const img = row && row.querySelector("img[src^='https:'], img[src^='blob:']")
      if (img) return img.getAttribute("src") || ""
    }
  } catch {}
  return ""
}

async function checkWaiting() {
  if (!document.querySelector("#app")) return
  const r = await askBridge("waiting", 5000, { minMinutes: WAIT_MIN_MINUTES, maxHours: WAIT_MAX_HOURS })
  ensureSide() // esconde/mostra a barrinha conforme tem janela aberta
  ensureHeaderBar()
  if (r && Array.isArray(r.waiting)) {
    waitList = r.waiting.filter((w) => !(waitHandled[w.key] >= w.lastT))
    for (const w of waitList) if (!w.pic) w.pic = photoFromList(w.name)
  }
  renderWaiting()
}

// ── Botões no cabeçalho da conversa: agendar, encerrar, funil (cópia do desenho do Hotzapp) ──

const HDR_ID = "vcrm-hdr"
const HPOP_ID = "vcrm-hpop"
let hdrPop = null // "sched" | "funnel" | null
let hdrHidden = false // "Deixar só na barrinha": esconde os botões do cabeçalho

/** Onde termina o NOME da conversa (os botões ficam logo depois dele, como no Hotzapp). */
function titleEnd(header) {
  const t = header.querySelector("span[dir='auto'][title]") || header.querySelector("span[title]") || header.querySelector("span[dir='auto']")
  if (!t) return null
  const box = t.getBoundingClientRect()
  let right = box.right
  try {
    const range = document.createRange()
    range.selectNodeContents(t)
    const text = range.getBoundingClientRect()
    if (text.width > 0) right = Math.min(right, text.right) // nome curto: encosta no texto; nome cortado: no fim da caixa
  } catch {}
  return right
}

function ensureHeaderBar() {
  const header = document.querySelector("#main header")
  let el = document.getElementById(HDR_ID)
  const off = !header || !state.phone || state.status === "no_config" || state.status === "bad_token" || hdrHidden
  if (off) {
    if (el) el.style.display = "none"
    if (hdrPop && (!hdrHidden || !document.getElementById(SIDE_ID))) { hdrPop = null; renderHdrPop() }
    return
  }
  if (!el) {
    el = document.createElement("div")
    el.id = HDR_ID
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button")
      if (!b) return
      if (b.dataset.h === "end") return endConversation()
      toggleHdrPop(b.dataset.h)
    })
    document.body.appendChild(el)
    document.addEventListener("click", (e) => {
      if (hdrPop && !e.target.closest(`#${HDR_ID}, #${HPOP_ID}, #${SIDE_ID}`)) { hdrPop = null; renderHdrPop() }
    }, true)
  }
  el.style.display = ""
  const cur = ((state.contact && state.contact.lists) || [])[0]
  const pill = cur
    ? `<button class="vh-pill on" data-h="funnel" title="Etapa do funil">${icon("columns", 15)}<i style="background:${esc(cur.color)}"></i><span>${esc(cur.name)}</span>${icon("chevrondown", 13)}</button>`
    : `<button class="vh-pill" data-h="funnel" title="Adicionar ao funil">${icon("columns", 15)}<span>+ Funil</span></button>`
  const html =
    `<button class="vh-round" data-h="sched" title="Agendar conversa">${icon("alarm", 17)}</button>` +
    `<button class="vh-round" data-h="end" title="Encerrar conversa">${icon("circlecheck", 17)}</button>` + pill
  if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html }

  const r = header.getBoundingClientRect()
  const end = titleEnd(header)
  const maxLeft = r.right - 330 - el.offsetWidth // não invade os ícones do próprio WhatsApp
  const left = Math.max(r.left + 120, Math.min(end == null ? r.left + 260 : end + 14, maxLeft))
  el.style.top = Math.round(r.top + (r.height - 36) / 2) + "px"
  el.style.left = Math.round(left) + "px"
  el.style.right = "auto"
  guardFloating(el, true)
  if (hdrPop) renderHdrPop()
}

function toggleHdrPop(kind) {
  hdrPop = hdrPop === kind ? null : kind
  renderHdrPop()
}

function schedPresets() {
  const now = new Date()
  const at = (days, h) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d }
  return [
    ["Daqui 1 hora", new Date(now.getTime() + 3600e3)],
    ["Hoje às 18h", at(0, 18)],
    ["Amanhã 9h", at(1, 9)],
    ["Em 3 dias", at(3, 9)],
    ["Semana que vem", at(7, 9)],
  ].filter(([, d]) => d.getTime() > now.getTime() + 60e3)
}

function renderHdrPop() {
  let pop = document.getElementById(HPOP_ID)
  const bar = document.getElementById(HDR_ID)
  const side = document.getElementById(SIDE_ID)
  const anchor = !hdrHidden && bar && bar.style.display !== "none" ? bar : side
  if (!hdrPop || !anchor) { if (pop) pop.remove(); return }
  if (!pop) {
    pop = document.createElement("div")
    pop.id = HPOP_ID
    pop.addEventListener("click", onHdrPopClick)
    pop.addEventListener("submit", onHdrPopSubmit)
    document.body.appendChild(pop)
  }
  const r = anchor.getBoundingClientRect()
  pop.style.top = Math.round(r.bottom + 8) + "px"
  pop.style.left = Math.round(anchor === side ? r.right + 8 : r.left) + "px"
  pop.style.right = "auto"
  pop.classList.toggle("funnel", hdrPop === "funnel")

  let html = ""
  if (hdrPop === "sched") {
    html = `<b>Agendar conversa</b>
      <input id="vh-text" maxlength="300" placeholder="Lembrete (opcional). Ex.: cobrar o pacote" />
      <div class="vh-chips">${schedPresets().map(([l, d]) => `<button data-sched="${d.toISOString()}">${esc(l)}</button>`).join("")}</div>
      <form data-hform="sched"><input id="vh-at" type="datetime-local" required /><button class="vc-btn sm">Agendar</button></form>`
  } else {
    const cur = ((state.contact && state.contact.lists) || [])[0]
    html = `<div class="vf-head"><b>Etapa do funil, no seu CRM</b><span>Escolha em que ponto da venda esta conversa está.</span></div>
      <div class="vf-sep"></div>
      ${state.lists.length ? state.lists.map((l) => `<button class="vf-row" data-stage="${esc(l.id)}"><i style="background:${esc(l.color)}"></i><span>${esc(l.name)}</span>${cur && cur.id === l.id ? icon("check", 16) : ""}</button>`).join("") : `<p class="vf-empty">Você ainda não tem etapas. Crie abaixo.</p>`}
      <form class="vf-new" data-hform="newlist"><input name="name" placeholder="Nova etapa" maxlength="60" /><button class="vc-btn sm">Criar</button></form>
      <div class="vf-sep"></div>
      <button class="vf-row" data-fact="out" ${cur ? "" : "disabled"}>${icon("circleminus", 16)}<span>Tirar do funil</span></button>
      <button class="vf-row" data-fact="config">${icon("settings", 16)}<span>Configurar funil</span></button>
      <div class="vf-sep"></div>
      <button class="vf-row" data-fact="hide">${icon("panelleft", 16)}<span>${hdrHidden ? "Mostrar no cabeçalho" : "Deixar só na barrinha"}</span></button>`
  }
  // No agendamento NÃO redesenha enquanto está aberto (senão o que você digitou se apaga); no funil, só se mudar.
  const sigKey = hdrPop === "sched" ? "sched" : hdrPop + html
  if (pop.dataset.sig !== sigKey) { pop.innerHTML = html; pop.dataset.sig = sigKey }
  // sempre dentro da tela: se não coubrer embaixo, sobe
  const maxTop = window.innerHeight - pop.offsetHeight - 12
  if (parseInt(pop.style.top, 10) > maxTop) pop.style.top = Math.max(8, Math.round(maxTop)) + "px"
}

async function setStage(listId) {
  const id = await ensureContact()
  if (!id) return toast("Não consegui salvar esta cliente.")
  const cur = ((state.contact && state.contact.lists) || [])[0]
  if (cur && cur.id === listId) return
  const res = cur
    ? await api("POST", "/api/crm/funnel/move", { contactId: id, fromListId: cur.id, toListId: listId })
    : await api("POST", "/api/crm/contact/tags", { phone: state.phone, name: state.name || undefined, listId, action: "add" })
  if (!res.ok) return toast("Não consegui mudar a etapa.")
  hdrPop = null // fecha o menu depois de escolher (como no Hotzapp)
  renderHdrPop()
  await refresh(true)
}

async function leaveFunnel() {
  const lists = (state.contact && state.contact.lists) || []
  for (const l of lists) await api("POST", "/api/crm/contact/tags", { phone: state.phone, listId: l.id, action: "remove" })
  hdrPop = null
  await refresh(true)
  renderHdrPop()
  toast("Tirei esta conversa do funil.")
}

async function onHdrPopClick(e) {
  const b = e.target.closest("button")
  if (!b || b.disabled) return
  if (b.dataset.sched) {
    const t = document.getElementById("vh-text")
    return scheduleChat(new Date(b.dataset.sched), t ? t.value : "")
  }
  if (b.dataset.stage) return setStage(b.dataset.stage)
  const act = b.dataset.fact
  if (act === "out") return leaveFunnel()
  if (act === "config") { if (state.apiUrl) window.open(state.apiUrl + "/dashboard/funil", "_blank"); return }
  if (act === "hide") {
    hdrHidden = !hdrHidden
    chrome.storage.local.set({ vcrmHdrHidden: hdrHidden }).catch(() => {})
    hdrPop = null
    renderHdrPop()
    ensureHeaderBar()
    ensureSide()
    toast(hdrHidden ? "Agendar e Funil agora ficam só na barrinha." : "Botões de volta no cabeçalho.")
  }
}

async function onHdrPopSubmit(e) {
  e.preventDefault()
  const form = e.target.closest("form[data-hform]")
  if (!form) return
  if (form.dataset.hform === "sched") {
    const v = document.getElementById("vh-at").value
    const d = new Date(v)
    if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) return toast("Escolha um horário no futuro.")
    const t = document.getElementById("vh-text")
    return scheduleChat(d, t ? t.value : "")
  }
  const name = String(new FormData(form).get("name") || "").trim()
  if (!name) return
  const res = await api("POST", "/api/crm/lists", { name })
  if (res.ok && res.data) { state.lists.push(res.data); await setStage(res.data.id) }
}

async function scheduleChat(due, text) {
  const id = await ensureContact()
  if (!id) return toast("Não consegui salvar esta cliente.")
  const label = (text || "").trim() || `Voltar a falar com ${firstName((state.contact && state.contact.name) || state.name) || "a cliente"}`
  const res = await api("POST", "/api/crm/reminders", { contactId: id, text: label, dueAt: due.toISOString() })
  if (!res.ok) return toast((res.data && res.data.error) || "Não consegui agendar.")
  hdrPop = null
  renderHdrPop()
  toast("Agendado para " + whenFmt(due.toISOString()))
  refresh(true)
}

/** Encerrar: some do aviso "clientes esperam sua resposta" até a cliente escrever de novo. */
function endConversation() {
  if (!state.chatKey) return toast("Não consegui identificar esta conversa.")
  waitHandled[state.chatKey] = state.lastT || Date.now()
  chrome.storage.local.set({ vcrmHandled: waitHandled }).catch(() => {})
  waitList = waitList.filter((x) => x.key !== state.chatKey)
  renderWaiting()
  toast("Conversa encerrada. Ela some do aviso até a cliente escrever de novo.")
}

// ── Barra de respostas acima do campo + atalho ";" ───────────────────────────

const BAR_ICON = { TEXT: "text", CONTACT: "user", AUDIO: "mic", IMAGE: "image", VIDEO: "film", DOCUMENT: "file" }

// ── Preferências da barra (como a engrenagem do Hotzapp) ──
const prefs = { sideOpen: false, extraCats: [], simulate: true, sendDirect: true, chipStyle: "icon", barMin: false, barCat: null, compact: false, collapsed: {} }

function savePrefs() {
  try { chrome.storage.local.set({ vcrmPrefs: prefs }).catch(() => {}) } catch {}
}

/** Cor estável por categoria (a categoria é só um texto; a cor sai do nome). */
function catHue(name) {
  let h = 0
  for (const ch of String(name || "")) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

/** Botão de enviar do WhatsApp (no campo ou na pré-visualização de arquivo). */
function findSendButton() {
  const el = document.querySelector('button[aria-label="Enviar"], [role="button"][aria-label="Enviar"], span[data-icon="send"], span[data-icon="wds-ic-send-filled"], [data-icon="send"]')
  return el ? el.closest('button, [role="button"]') || el : null
}

/** Clica em enviar assim que o botão existir (espera até `timeoutMs`). Sem botão, tenta o Enter no campo. */
async function clickSend(timeoutMs = 1500) {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    const b = findSendButton()
    if (b) { b.click(); return true }
    await new Promise((r) => setTimeout(r, 120))
  }
  const box = getComposer()
  if (!box) return false
  box.focus()
  for (const type of ["keydown", "keypress", "keyup"]) {
    box.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }))
  }
  return false
}

function barReplies() {
  let list = orderedReplies().filter((r) => r.type !== "SEQUENCE")
  if (prefs.barCat) list = list.filter((r) => (r.category || "Sem categoria") === prefs.barCat)
  return list.slice(0, 80)
}

/** Foto da conversa aberta: a mesma que o WhatsApp mostra no cabeçalho dela. */
function headerPhoto() {
  try {
    const img = document.querySelector('#main header img[src^="https:"], #main header img[src^="blob:"]')
    return img ? img.getAttribute("src") || "" : ""
  } catch { return "" }
}

/** O rodapé onde se escreve a mensagem (e não qualquer <footer> da conversa). */
function composerFooter() {
  const box = document.querySelector('#main footer [contenteditable="true"]')
  return (box && box.closest("footer")) || document.querySelector("#main footer")
}

function ensureBar() {
  const footer = composerFooter()
  let bar = document.getElementById(BAR_ID)
  if (!footer || state.status === "no_config" || state.status === "bad_token") {
    if (bar) bar.style.display = "none"
    return
  }
  if (!state.replies.length) { if (bar) bar.remove(); return }
  if (!bar) {
    bar = document.createElement("div")
    bar.id = BAR_ID
    bar.addEventListener("mousedown", (e) => e.preventDefault()) // não tira o foco do campo
    bar.addEventListener("click", onBarClick)
    // rodinha do mouse em cima das respostas: anda pros lados
    bar.addEventListener("wheel", (e) => {
      const chips = e.target.closest && e.target.closest(".vb-chips")
      if (!chips || Math.abs(e.deltaX) > Math.abs(e.deltaY) || chips.scrollWidth <= chips.clientWidth) return
      chips.scrollLeft += e.deltaY
      e.preventDefault()
    }, { passive: false })
  }
  bar.style.display = ""
  const list = barReplies()
  const chips = list.map((r) => {
    const hue = catHue(r.category || "Sem categoria")
    const tint = prefs.chipStyle === "color" ? ` style="--h:${hue}"` : ""
    // o lápis: põe a mensagem no campo (ou abre a prévia da foto/vídeo) pra você mudar antes de enviar
    const pen = canEditBeforeSend(r) ? `<i class="vb-edit" data-bar-edit="${esc(r.id)}" title="Editar antes de enviar">${icon("penline", 12)}</i>` : ""
    return `<button class="vb-chip t-${r.type}${prefs.chipStyle === "color" ? " tinted" : ""}${pen ? " has-edit" : ""}" data-bar-reply="${esc(r.id)}" title="Enviar: ${esc(replyPreview(r))}"${tint}><i class="vb-ic">${icon(r.favorite ? "star" : BAR_ICON[r.type] || "text", 13)}</i><span>${esc(r.name)}</span>${pen}</button>`
  }).join("")
  const html =
    `<button class="vb-filter${prefs.barCat ? " on" : ""}" data-bar="filter" title="Filtrar por categoria">${icon("filter", 15)}</button>` +
    `<button class="vb-chip vb-pix" data-bar="pix" title="${esc(prefs.pixKey ? "Enviar a sua chave Pix: " + prefs.pixKey : "Cadastrar a sua chave Pix")}"><i class="vb-ic">${icon("pix", 12)}</i><span>Pix</span></button>` +
    `<button class="vb-min" data-bar="min" title="${prefs.barMin ? "Mostrar respostas" : "Recolher"}">${prefs.barMin ? icon("plus", 13) : "−"}</button>` +
    (prefs.barMin ? "" : `<div class="vb-chips">${chips || '<span class="vb-none">Nenhuma resposta nesta categoria.</span>'}</div><button class="vb-next" data-bar="next" title="Mais">${icon("chevronright", 14)}</button>`)
  if (bar.dataset.sig !== html) {
    const scroll = bar.querySelector(".vb-chips") ? bar.querySelector(".vb-chips").scrollLeft : 0
    bar.innerHTML = html
    bar.dataset.sig = html
    const c = bar.querySelector(".vb-chips")
    if (c) c.scrollLeft = scroll
  }
  // Embaixo do campo de mensagem, DENTRO do rodapé do WhatsApp (o rodapé dele flutua em cima da conversa;
  // se a barra ficasse fora dele, apareceria lá em cima)
  if (bar.parentNode !== footer) footer.appendChild(bar)
  else if (footer.lastElementChild !== bar) footer.appendChild(bar)
  alignBar(bar, footer)
}

/** A caixa arredondada do campo de mensagem do WhatsApp (pra barra ficar alinhada com ela). */
let barBox = null
function composerBox(footer) {
  if (barBox && barBox.isConnected && footer.contains(barBox)) return barBox
  barBox = null
  const ed = footer.querySelector('[contenteditable="true"]')
  for (let n = ed && ed.parentElement; n && n !== footer; n = n.parentElement) {
    const cs = getComputedStyle(n)
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(cs.backgroundColor)
    const opaque = m && (m[4] === undefined || Number(m[4]) > 0.5)
    if (opaque && (parseFloat(cs.borderTopLeftRadius) || 0) >= 10) barBox = n
  }
  return barBox
}

const BAR_GAP = 8 // espaço igual em cima e embaixo da barra
function alignBar(bar, footer) {
  const box = composerBox(footer)
  let padL = 14
  let padR = 14
  let mt = 0
  if (box) {
    const b = box.getBoundingClientRect()
    const r = bar.getBoundingClientRect()
    const f = footer.getBoundingClientRect()
    if (b.width > 100 && r.width > 100) {
      // começa e termina junto com a caixa do campo de mensagem
      padL = Math.round(Math.max(0, Math.min(48, b.left - r.left)))
      padR = Math.round(Math.max(0, Math.min(48, r.right - b.right)))
      // centralizada na altura: o mesmo espaço entre o campo e a barra e entre a barra e o fim da tela
      const cur = parseFloat(bar.style.marginTop) || 0
      const natural = r.top - cur - b.bottom
      const below = BAR_GAP + Math.max(0, f.bottom - r.bottom)
      mt = Math.round(Math.max(-natural, Math.min(16, below - natural)))
    }
  }
  const pl = padL + "px", pr = padR + "px", m = mt + "px"
  if (bar.style.paddingLeft !== pl) bar.style.paddingLeft = pl
  if (bar.style.paddingRight !== pr) bar.style.paddingRight = pr
  if (bar.style.marginTop !== m) bar.style.marginTop = m
}

function closeBarMenu() { const m = document.getElementById("vcrm-barmenu"); if (m) m.remove() }

function openBarMenu(anchor) {
  closeBarMenu()
  const used = new Set(state.replies.map((r) => r.category || "Sem categoria"))
  const cats = [...allCats().filter((k) => used.has(k)), ...(used.has("Sem categoria") ? ["Sem categoria"] : [])]
  const m = document.createElement("div")
  m.id = "vcrm-barmenu"
  m.innerHTML = `<b>Mostrar na barra</b>
    <button data-cat="" class="${!prefs.barCat ? "on" : ""}">Todas</button>
    ${cats.map((c) => `<button data-cat="${esc(c)}" class="${prefs.barCat === c ? "on" : ""}"><i style="background:hsl(${catHue(c)} 60% 55%)"></i>${esc(c)}</button>`).join("")}
    <div class="vm-sep"></div>
    <label class="vm-toggle"><input type="checkbox" data-pref="sendDirect" ${prefs.sendDirect ? "checked" : ""}/> <span>Mensagem sai direto</span></label>
    <label class="vm-toggle"><input type="checkbox" data-pref="simulate" ${prefs.simulate ? "checked" : ""}/> <span>Mostrar "digitando…" e "gravando…"</span></label>
    <div class="vm-seg"><button data-style="icon" class="${prefs.chipStyle === "icon" ? "on" : ""}">Ícone</button><button data-style="color" class="${prefs.chipStyle === "color" ? "on" : ""}">Colorido</button></div>`
  m.addEventListener("mousedown", (e) => { if (e.target.tagName !== "INPUT") e.preventDefault() })
  m.addEventListener("click", (e) => {
    const b = e.target.closest("button")
    if (b && b.dataset.cat !== undefined) { prefs.barCat = b.dataset.cat || null; savePrefs(); closeBarMenu(); ensureBar(); return }
    if (b && b.dataset.style) { prefs.chipStyle = b.dataset.style; savePrefs(); openBarMenu(anchor); ensureBar(); return }
  })
  m.addEventListener("change", (e) => {
    if (e.target.matches("[data-pref='sendDirect']")) { prefs.sendDirect = e.target.checked; savePrefs() }
    if (e.target.matches("[data-pref='simulate']")) { prefs.simulate = e.target.checked; savePrefs() }
  })
  document.body.appendChild(m)
  const r = anchor.getBoundingClientRect()
  m.style.left = Math.round(r.left) + "px"
  m.style.bottom = Math.round(window.innerHeight - r.top + 8) + "px"
  setTimeout(() => document.addEventListener("click", function off(ev) {
    if (!ev.target.closest("#vcrm-barmenu, #vcrm-bar [data-bar='filter']")) { closeBarMenu(); document.removeEventListener("click", off, true) }
  }, true), 0)
}

function onBarClick(e) {
  const edit = e.target.closest("[data-bar-edit]")
  if (edit) {
    const r = state.replies.find((x) => x.id === edit.getAttribute("data-bar-edit"))
    if (r) useReply(r, { edit: true })
    return
  }
  const reply = e.target.closest("[data-bar-reply]")
  if (reply) {
    const r = state.replies.find((x) => x.id === reply.getAttribute("data-bar-reply"))
    if (r) useReply(r)
    return
  }
  const b = e.target.closest("[data-bar]")
  if (!b) return
  const k = b.dataset.bar
  if (k === "min") { prefs.barMin = !prefs.barMin; savePrefs(); return ensureBar() }
  if (k === "next") { const c = document.querySelector("#vcrm-bar .vb-chips"); if (c) c.scrollBy({ left: 320, behavior: "smooth" }); return }
  if (k === "filter") { return document.getElementById("vcrm-barmenu") ? closeBarMenu() : openBarMenu(b) }
  if (k === "pix") return sendMyPix()
}

/** A mensagem que vai antes do Pix (você digita nas Preferências). Quem tinha escolhido uma resposta rápida pra isso: o texto dela vira o ponto de partida. */
function pixIntroText() {
  if (typeof prefs.pixIntroText === "string") return prefs.pixIntroText
  const r = prefs.pixIntroId ? state.replies.find((x) => x.id === prefs.pixIntroId && x.type === "TEXT") : null
  return r ? r.text || "" : ""
}

/** Abre as Preferências das respostas rápidas no campo da chave Pix. */
function openPixPrefs() {
  state.open = true
  state.tab = "respostas"
  rp.form = null
  rp.prefsOpen = true
  render()
  const i = document.querySelector("#vcrm-root [data-pixkey]")
  if (i) { i.scrollIntoView({ block: "center" }); i.focus() }
  toast("Digite a sua chave Pix aqui. Depois é só clicar no Pix de novo.", 6000)
}

/** Manda um texto pra conversa certa, em segundo plano. Plano B: se ela ainda está aberta, escreve no campo e envia. */
async function sendTextTo(target, text) {
  const t = await askBridge("sendtext", 20000, { chat: target, text })
  if (t && t.ok) return true
  const now = await askBridge("chat", 1500)
  if (now && now.key === target && insertIntoComposer(text)) { await new Promise((res) => setTimeout(res, 150)); await clickSend(1500); return true }
  return false
}

/**
 * Botão Pix: a mensagem que você escreveu (com "digitando…" por 5 segundos), uma pausa de 2 segundos
 * e a sua chave Pix SOZINHA, como mensagem normal, pra cliente segurar em cima e copiar.
 * (O cartão do Pix com botão de copiar aparecia como "atualize o seu WhatsApp" pra quem não tem o Business.)
 */
async function sendMyPix() {
  const target = state.chatKey
  if (!target) return toast("Abra uma conversa pra mandar o Pix.")
  const key = String(prefs.pixKey || "").trim()
  if (!key) return openPixPrefs()
  const who = state.name || "a cliente"
  const introText = renderVariables(pixIntroText().trim())
  toast(introText ? `Enviando a mensagem e o Pix para ${who}…` : `Enviando seu Pix para ${who}…`)
  const v = await enqueueSend(target, async () => {
    if (introText) {
      if (prefs.simulate) await simulateState("typing", 5000, target)
      if (!(await sendTextTo(target, introText))) return { ok: false, erro: "Não consegui mandar a mensagem antes do Pix. O Pix não foi enviado." }
      await new Promise((res) => setTimeout(res, 2000)) // uma pausinha antes da chave
    }
    if (!(await sendTextTo(target, key))) return { ok: false, erro: "Não consegui mandar a chave Pix. Volte na conversa e clique de novo." }
    return { ok: true }
  })
  if (v && v.ok) return toast(`Enviado para ${who}.`)
  toast((v && v.erro) || "Não consegui enviar o Pix.", 10000)
}

function closePop() { const p = document.getElementById(POP_ID); if (p) p.remove() }

function onComposerInput(e) {
  const box = getComposer()
  if (!box || e.target !== box && !box.contains(e.target)) return
  const m = box.textContent.match(/(?:^|\s);([\p{L}\d_]*)$/u)
  if (!m) return closePop()
  const q = m[1]
  const list = matchReplies("").filter((r) => r.shortcut && r.shortcut.toLowerCase().startsWith(q.toLowerCase())).slice(0, 6)
  closePop()
  if (!list.length) return
  const pop = document.createElement("div")
  pop.id = POP_ID
  pop.innerHTML = list.map((r) => `<button data-pop="${esc(r.id)}"><code>;${esc(r.shortcut)}</code> <b>${esc(r.name)}</b>${canEditBeforeSend(r) ? `<i class="vp-edit" data-pop-edit="1" title="Editar antes de enviar">${icon("penline", 13)}</i>` : ""}<span>${esc(replyPreview(r))}</span></button>`).join("")
  pop.addEventListener("mousedown", (ev) => ev.preventDefault())
  pop.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-pop]")
    if (!b) return
    const r = state.replies.find((x) => x.id === b.getAttribute("data-pop"))
    closePop()
    if (!r) return
    for (let i = 0; i < q.length + 1; i++) document.execCommand("delete") // apaga ";atalho"
    useReply(r, { edit: !!ev.target.closest("[data-pop-edit]") })
  })
  const footer = composerFooter()
  if (footer) footer.insertBefore(pop, footer.firstChild)
  else document.body.appendChild(pop)
}

// ── "Salvar como resposta rápida" a partir de uma mensagem sua ───────────────

const MSG_BTN_ID = "vcrm-msgbtn"
const MSG_MENU_ID = "vcrm-msgmenu"
const TEXT_SEL = '[data-testid="selectable-text"], span.selectable-text'
let msgHover = null // { text }
let msgHideTimer = null

/** Texto de uma mensagem (inclui emojis, que no WhatsApp são imagens com o emoji no "alt"). */
function messageText(row) {
  const parts = []
  for (const el of row.querySelectorAll(TEXT_SEL)) {
    if (el.parentElement && el.parentElement.closest(TEXT_SEL)) continue // não repete elementos aninhados
    let t = ""
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) t += c.nodeValue
        else if (c.nodeName === "IMG" && c.alt) t += c.alt
        else if (c.nodeName === "BR") t += "\n"
        else walk(c)
      }
    }
    walk(el)
    if (t.trim()) parts.push(t.trim())
  }
  return parts.join("\n").trim()
}

function hideMsgUi() {
  const b = document.getElementById(MSG_BTN_ID)
  const m = document.getElementById(MSG_MENU_ID)
  if (b) b.style.display = "none"
  if (m) m.remove()
}
function hideMsgSoon() {
  clearTimeout(msgHideTimer)
  msgHideTimer = setTimeout(hideMsgUi, 350)
}

/** O botão de reagir (emoji) que o WhatsApp mostra ao passar o mouse numa mensagem, se existir. */
/** O retângulo do balão colorido da mensagem (e não da linha inteira, que ocupa a largura toda). */
function visibleBubbleRect(el) {
  try {
    for (const n of [el, ...el.querySelectorAll("div")].slice(0, 40)) {
      const cs = getComputedStyle(n)
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(cs.backgroundColor)
      if (!m || (m[4] !== undefined && Number(m[4]) < 0.9)) continue
      const r = n.getBoundingClientRect()
      if (r.width > 40 && r.height > 20) return r
    }
  } catch {}
  return null
}

function findReactButton(box, out) {
  try {
    const found = new Set()
    for (const sel of ['[aria-label*="eagir"]', '[aria-label*="eact"]', '[data-testid*="react"]', '[data-icon*="react"]']) {
      for (const el of box.querySelectorAll(sel)) found.add(el.closest("button, [role='button']") || el)
    }
    const list = [...found].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
    if (!list.length) return null
    // o emoji fica do lado de fora do balão: o mais à esquerda nas suas mensagens, o mais à direita nas da cliente
    list.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
    return out ? list[0] : list[list.length - 1]
  } catch {}
  return null
}

function onMsgHover(e) {
  try { onMsgHoverInner(e) } catch (err) { console.warn("[Vision] raio:", err) }
}

function onMsgHoverInner(e) {
  if (state.status === "no_config" || state.status === "bad_token" || waOverlay()) return
  const t = e.target
  if (t.closest && t.closest(`#${MSG_BTN_ID}, #${MSG_MENU_ID}`)) { clearTimeout(msgHideTimer); return }
  const main = document.querySelector("#main")
  // o WhatsApp muda os nomes das classes de tempos em tempos: tenta pela classe, depois pelo data-id, depois pela linha
  const bubbleEl = t.closest && (t.closest('[class*="message-out"], [class*="message-in"]') || t.closest("[data-id]") || t.closest('[role="row"]'))
  if (!bubbleEl || !main || !main.contains(bubbleEl) || bubbleEl.closest("header, footer, #pane-side")) return hideMsgSoon()
  if (!messageText(bubbleEl) && !bubbleEl.querySelector("img, video, audio, canvas, [data-icon]")) return hideMsgSoon() // linha vazia / separador de dia
  const row = bubbleEl.closest("[data-id]") || bubbleEl.querySelector("[data-id]") || bubbleEl
  const dataId = (row.getAttribute && row.getAttribute("data-id")) || ""
  const mr = main.getBoundingClientRect()
  const cls = String(bubbleEl.className || "")
  // suas mensagens ficam encostadas à direita da conversa, as da cliente à esquerda: a posição do balão é o que manda
  const out = (() => {
    const b0 = visibleBubbleRect(bubbleEl) || (bubbleEl.querySelector(TEXT_SEL) || bubbleEl).getBoundingClientRect()
    const centro = b0.left + b0.width / 2
    const meio = mr.left + mr.width / 2
    if (Math.abs(centro - meio) > 30) return centro > meio
    return /message-out/.test(cls) ? true : /message-in/.test(cls) ? false : /^true_/.test(dataId)
  })()
  clearTimeout(msgHideTimer)
  const bubble = bubbleEl
  const br = bubble.getBoundingClientRect()
  let b = document.getElementById(MSG_BTN_ID)
  if (!b) {
    b = document.createElement("button")
    b.id = MSG_BTN_ID
    b.title = "Salvar como resposta rápida"
    b.innerHTML = icon("zap", 16)
    b.addEventListener("mouseleave", hideMsgSoon)
    b.addEventListener("click", onMsgButtonClick)
    document.body.appendChild(b)
  }
  msgHover = { id: row.getAttribute ? row.getAttribute("data-id") || "" : "", text: messageText(bubbleEl), row }
  b.style.display = "grid"
  // do lado do emoji de reagir (que o WhatsApp mostra ao passar o mouse). O emoji fica FORA do balão:
  // se o que achei está dentro do balão, não é ele, e a gente calcula o lugar pelo balão mesmo.
  const bub = visibleBubbleRect(bubbleEl) || br
  const react = findReactButton(bubbleEl, out)
  let rr = react ? react.getBoundingClientRect() : null
  if (rr && (!rr.width || (out ? rr.right > bub.left + 4 : rr.left < bub.right - 4))) rr = null
  const sz = rr ? Math.max(20, Math.min(30, Math.round(Math.min(rr.width, rr.height) || 24))) : 24
  b.style.width = b.style.height = sz + "px"
  let left, top
  if (rr) {
    left = out ? rr.left - sz - 6 : rr.right + 6
    top = rr.top + rr.height / 2 - sz / 2
  } else {
    // emoji do WhatsApp: ~28 px de largura mais um espacinho
    left = out ? bub.left - 6 - 28 - 6 - sz : bub.right + 6 + 28 + 6
    top = bub.top + Math.min(bub.height / 2, 24) - sz / 2
  }
  b.style.left = Math.max(8, Math.round(left)) + "px"
  b.style.top = Math.round(top) + "px"
}

const MIME_EXT = { "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp3": "mp3", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/3gpp": "3gp", "application/pdf": "pdf" }
const KIND_BY_TYPE = { chat: "TEXT", image: "IMAGE", video: "VIDEO", ptt: "AUDIO", audio: "AUDIO", document: "DOCUMENT" }

async function onMsgButtonClick() {
  if (!msgHover) return
  const { id, text } = msgHover
  hideMsgUi()
  toast("Pegando a mensagem…")
  const info = await askBridge("msginfo", 3000, { id })
  // sem leitura interna: se a mensagem tem texto na tela, usa ele
  if (!info || !info.ok) { if (text) return openReplyForm({ kind: "TEXT", text }); return toast("Não consegui ler essa mensagem.") }
  const kind = KIND_BY_TYPE[info.type]
  if (!kind) return toast("Esse tipo de mensagem (figurinha, enquete, etc.) não vira resposta rápida.")
  if (kind === "TEXT") return openReplyForm({ kind: "TEXT", text: info.text || text || "" })
  const med = await askBridge("msgmedia", 40000, { id })
  if (!med || !med.ok) {
    try { await navigator.clipboard.writeText(JSON.stringify(med, null, 1)) } catch {}
    const dd = med && med.dbg ? med.dbg : {}
    return toast(((med && med.erro) || "Não consegui pegar o arquivo.") + " [" + ["jaCarregada=" + dd.jaCarregada, dd.erroDownload, "gerente=" + dd.temGerenteDownload, dd.erroGerente, "metodos=" + (dd.metodosGerente || []).join(","), "fonte=" + (dd.fonteDownload || ""), dd.excecao].filter(Boolean).join(" | ") + "]", 20000)
  }
  try {
    const bin = atob(med.base64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const mime = (med.mime || info.mime || "").split(";")[0].trim().toLowerCase()
    let name = info.filename || ""
    if (!/\.[A-Za-z0-9]{1,8}$/.test(name)) name = (kind === "AUDIO" ? "audio" : kind === "IMAGE" ? "imagem" : kind === "VIDEO" ? "video" : "documento") + "." + (MIME_EXT[mime] || "bin")
    const file = new File([bytes], name, { type: med.mime || info.mime || "application/octet-stream" })
    openReplyForm({ kind, file, text: kind === "AUDIO" ? "" : info.text || "", name: name.replace(/\.[A-Za-z0-9]{1,8}$/, "").slice(0, 60) })
  } catch { toast("O arquivo veio com defeito.") }
}

// ── Eventos do painel ────────────────────────────────────────────────────────

async function onClick(e) {
  // emoji na mensagem antes do Pix
  const emo = e.target.closest("[data-emoji-pix]")
  if (emo) {
    return toggleEmojiPicker(emo, (em) => {
      const ta = document.querySelector('#vcrm-root [name="pixIntroText"]')
      if (!ta) return
      ta.setRangeText(em, ta.selectionStart ?? ta.value.length, ta.selectionEnd ?? ta.value.length, "end")
      ta.focus()
      prefs.pixIntroText = ta.value
      savePrefs()
    })
  }
  // Respostas rápidas (cartões, botões ao passar o mouse, categorias, formulário)
  const rpEl = e.target.closest("[data-rp-act]")
  if (rpEl) return onReplyAction(rpEl.dataset.rpAct, rpEl.dataset.rpId, rpEl)
  const rpVar = e.target.closest("[data-rp-var]")
  if (rpVar) {
    const ta = document.querySelector("#vcrm-root textarea[name='text']")
    if (ta) {
      ta.focus()
      ta.setRangeText(rpVar.dataset.rpVar, ta.selectionStart, ta.selectionEnd, "end")
    }
    return
  }
  const t = e.target.closest("button")
  if (!t) return

  if (t.dataset.tab) {
    if (state.open && state.tab === t.dataset.tab) state.open = false
    else { state.open = true; state.tab = t.dataset.tab; refresh(true) }
    return render()
  }
  const act = t.dataset.act
  if (act === "close") { state.open = false; return render() }
  if (act === "diag") {
    const text = collectDiagnostic()
    try { await navigator.clipboard.writeText(text); toast("Diagnóstico copiado. Cole aqui no chat.") } catch { window.prompt("Copie este texto e cole no chat:", text) }
    return
  }
  if (act === "ad-copy") {
    // Só lê quando você clica. Não grava nada, não manda nada.
    toast("Lendo a conversa…")
    const r = await askBridge("adinfo", 6000)
    const text = JSON.stringify(r || { aviso: "não consegui ler a conversa" }, null, 1)
    try { await navigator.clipboard.writeText(text); toast("Copiado. Cole aqui no chat.") } catch { window.prompt("Copie e cole no chat:", text) }
    return
  }
  if (act === "imp-scan") return importScan()
  if (act === "imp-go") return importGo()
  if (act === "imp-all" || act === "imp-none") {
    imp.selected = act === "imp-all"
      ? new Set([...imp.scan.labels.map((l) => l.name), ...imp.scan.chats.flatMap((c) => c.labels)])
      : new Set()
    return render()
  }
  if (act === "imp-reset") { imp.phase = "idle"; imp.result = null; return render() }
  if (act === "imp-diag") {
    const s = imp.scan || {}
    const text = JSON.stringify({
      versao: "imp-diag1",
      etiquetas: (s.labels || []).length,
      conversas: (s.chats || []).length,
      semTelefone: s.semTelefone,
      grupos: s.grupos,
      comEtiqueta: (s.chats || []).filter((c) => c.labels.length).length,
      aguardando: (s.chats || []).filter((c) => c.lastFromMe === false).length,
      arquivadas: (s.chats || []).filter((c) => c.archived).length,
      ponte: s.dbg || null,
    }, null, 1)
    try { await navigator.clipboard.writeText(text); toast("Diagnóstico copiado. Cole aqui no chat.") } catch { window.prompt("Copie este texto e cole no chat:", text) }
    return
  }
  if (act === "wait-toggle") { const showing = !!document.getElementById(WAIT_ID); if (showing) { waitClosed = true; waitManual = false } else { waitClosed = false; waitManual = true } renderWaiting(); return }
  if (act === "web") { if (state.apiUrl) window.open(state.apiUrl + "/dashboard/funil", "_blank"); return }
  if (act === "toggle-lists") { const m = document.getElementById("vc-listmenu"); if (m) m.hidden = !m.hidden; return }
  if (act === "add-contact") { await ensureContact(); return refresh(true) }

  if (t.dataset.addList) return changeList(t.dataset.addList, "add")
  if (t.dataset.removeList) return changeList(t.dataset.removeList, "remove")
  if (t.dataset.reply) { const r = state.replies.find((x) => x.id === t.dataset.reply); if (r) useReply(r); return }

  if (t.dataset.remDone) {
    await api("PATCH", `/api/crm/reminders/${t.dataset.remDone}`, { action: "done" })
    return refresh(true)
  }
  if (t.dataset.remSnooze) {
    const [id, kind] = t.dataset.remSnooze.split(":")
    const d = kind === "1h" ? new Date(Date.now() + 3600e3) : new Date(tomorrow9())
    const res = await api("PATCH", `/api/crm/reminders/${id}`, { action: "snooze", until: d.toISOString() })
    if (!res.ok) toast((res.data && res.data.error) || "Não consegui adiar.")
    return refresh(true)
  }

  if (t.dataset.chargeSend) {
    const c = state.charges.find((x) => x.id === t.dataset.chargeSend)
    if (c && insertIntoComposer(chargeMessage(c))) toast("Mensagem de cobrança escrita no campo. Revise e envie.")
    return
  }
  if (t.dataset.chargePay || t.dataset.chargeCancel) {
    const id = t.dataset.chargePay || t.dataset.chargeCancel
    const action = t.dataset.chargePay ? "pay" : "cancel"
    if (action === "pay" && !confirm("Marcar como paga? Isso registra a compra e envia a conversão pro Meta.")) return
    if (action === "cancel" && !confirm("Cancelar esta cobrança?")) return
    const res = await api("PATCH", `/api/crm/charges/${id}`, { action })
    if (!res.ok) toast((res.data && res.data.error) || "Não foi possível atualizar a cobrança.")
    return refresh(true)
  }
}

async function onSubmit(e) {
  const form = e.target.closest("form[data-form]")
  if (!form) return
  e.preventDefault()
  const kind = form.dataset.form
  if (kind === "rpform") return submitReplyForm(form)
  const f = new FormData(form)
  const msg = (m) => { const el = form.querySelector("[data-msg]"); if (el) el.textContent = m }

  if (kind === "newlist") {
    const name = String(f.get("name") || "").trim()
    if (!name) return
    const res = await api("POST", "/api/crm/lists", { name })
    if (res.ok && res.data) { state.lists.push(res.data); await changeList(res.data.id, "add") }
    return
  }

  if (kind === "purchase") {
    const amount = parseFloat(f.get("amount"))
    if (!amount || amount <= 0) return msg("Informe um valor válido.")
    msg("Registrando…")
    const res = await api("POST", "/api/crm/purchase", {
      phone: state.phone,
      name: (state.contact && state.contact.name) || state.name || undefined,
      amount,
      productName: String(f.get("product") || "") || undefined,
      source: "whatsapp",
    })
    if (res.ok) { form.reset(); return refresh(true) }
    return msg((res.data && res.data.error) || "Erro ao registrar. Confira a conexão.")
  }

  const id = await ensureContact()
  if (!id) return msg("Não consegui salvar esta cliente.")

  if (kind === "note") {
    const text = String(f.get("text") || "").trim()
    if (!text) return msg("Escreva a nota.")
    const res = await api("POST", `/api/crm/contacts/${id}/notes`, { text })
    if (res.ok) { form.reset(); return refresh(true) }
    return msg((res.data && res.data.error) || "Erro ao salvar a nota.")
  }

  if (kind === "reminder") {
    const text = String(f.get("text") || "").trim()
    const at = new Date(String(f.get("at")))
    if (!text) return msg("Escreva o lembrete.")
    if (Number.isNaN(at.getTime())) return msg("Informe data e hora.")
    const res = await api("POST", "/api/crm/reminders", { contactId: id, text, dueAt: at.toISOString() })
    if (res.ok) { form.reset(); return refresh(true) }
    return msg((res.data && res.data.error) || "Erro ao criar o lembrete.")
  }

  if (kind === "charge") {
    const amount = parseFloat(f.get("amount"))
    if (!amount || amount <= 0) return msg("Informe um valor válido.")
    const res = await api("POST", "/api/crm/charges", {
      contactId: id,
      amount,
      dueDate: String(f.get("due")),
      description: String(f.get("desc") || "") || undefined,
      paymentLink: String(f.get("link") || "") || undefined,
    })
    if (res.ok) { form.reset(); return refresh(true) }
    return msg((res.data && res.data.error) || "Erro ao criar a cobrança.")
  }
}

function onInput(e) {
  if (e.target.matches("[data-pixintro-text]")) { prefs.pixIntroText = e.target.value; savePrefs(); return }
  if (e.target.matches("[data-pixkey]")) { prefs.pixKey = e.target.value.trim(); savePrefs(); ensureBar(); return }
  if (e.target.matches("[data-pref]")) {
    prefs[e.target.getAttribute("data-pref")] = e.target.checked
    savePrefs()
    return
  }
  if (e.target.matches("[data-imp-label]")) {
    const n = e.target.getAttribute("data-imp-label")
    if (e.target.checked) imp.selected.add(n)
    else imp.selected.delete(n)
    return render()
  }
  if (e.target.matches("[data-imp-opt]")) {
    imp[e.target.getAttribute("data-imp-opt")] = e.target.checked
    return render()
  }
  if (e.target.matches("[data-search]")) {
    state.repliesQuery = e.target.value
    const pos = e.target.selectionStart
    render()
    const el = document.querySelector("#vcrm-root [data-search]")
    if (el) { el.focus(); el.setSelectionRange(pos, pos) }
  }
}

// ── Dados ────────────────────────────────────────────────────────────────────

/** Garante que a cliente exista no CRM (notas e cobranças precisam disso). */
async function ensureContact() {
  if (state.contact && state.contact.contactId) return state.contact.contactId
  const name = (state.name || "").trim() || state.phone
  const res = await api("POST", "/api/crm/contacts", { name, phone: state.phone })
  return res.ok && res.data ? res.data.id : null
}

async function changeList(listId, action) {
  const res = await api("POST", "/api/crm/contact/tags", { phone: state.phone, name: state.name || undefined, listId, action })
  if (res.ok) return refresh(true)
  toast("Não foi possível mudar a lista.")
}

async function loadShared() {
  const [lists, replies, me] = await Promise.all([
    api("GET", "/api/crm/lists"),
    api("GET", "/api/crm/quick-replies"),
    api("GET", "/api/crm/me"),
  ])
  if (lists.ok && Array.isArray(lists.data)) state.lists = lists.data
  if (replies.ok && Array.isArray(replies.data)) state.replies = replies.data
  const cats = await api("GET", "/api/crm/quick-replies/categories")
  if (cats.ok && cats.data && Array.isArray(cats.data.categories)) { state.categories = cats.data.categories; migrateLocalCats() }
  if (me.ok && me.data) state.myName = me.data.name || ""
}

async function refresh(force) {
  const hasChat = !!document.querySelector("#main")
  const found = hasChat ? await resolveChat() : { phone: null, name: null }
  const phone = found.phone
  const name = found.name
  state.chatKey = found.key || ""
  state.lastT = found.lastT || 0
  const changed = phone !== state.phone
  state.phone = phone
  state.name = name
  if (!force && !changed) return

  const mine = ++seq
  let cfg
  try { cfg = await chrome.storage.local.get(["apiUrl", "token"]) } catch { return } // extensão recarregada com a aba aberta: só dar F5
  state.apiUrl = (cfg.apiUrl || "").replace(/\/+$/, "")
  if (!cfg.apiUrl || !cfg.token) { state.status = "no_config"; return render() }

  if (changed) { state.contact = null; state.detail = null; state.charges = []; state.reminders = []; state.adInfo = undefined }
  state.status = "loading"
  if (state.open) render()

  if (!state.replies.length && !state.lists.length) await loadShared()
  if (!phone) { state.status = "ok"; ensureBar(); return render() }

  const res = await api("GET", `/api/crm/contact?phone=${encodeURIComponent(phone)}&name=${encodeURIComponent(name || "")}`)
  if (mine !== seq) return // chegou resposta velha: outra conversa já foi aberta
  if (res.status === 401) { state.status = "bad_token"; return render() }
  if (!(res.ok && res.data)) { state.status = "offline"; return render() }

  state.contact = res.data
  state.detail = null
  state.charges = []
  state.reminders = []
  if (res.data.contactId) {
    const [d, ch, rem] = await Promise.all([api("GET", `/api/crm/contacts/${res.data.contactId}`), api("GET", "/api/crm/charges?status=todas"), api("GET", `/api/crm/reminders?contactId=${res.data.contactId}`)])
    if (mine !== seq) return
    if (d.ok) state.detail = d.data
    if (ch.ok && ch.data) state.charges = ch.data.charges || []
    if (rem.ok && rem.data) state.reminders = rem.data.reminders || []
  }
  state.status = "ok"
  ensureBar()
  render()
}

// ── Início ───────────────────────────────────────────────────────────────────

function startObserver() {
  const root = document.querySelector("#app") || document.body
  let timer = null
  // botões que flutuam (barrinha, cabeçalho, aviso, barra de respostas): confere no máximo a cada 180 ms
  let uiTimer = null
  let uiLast = 0
  const uiCheck = () => {
    uiTimer = null
    uiLast = Date.now()
    ensureBar(); ensureSide(); ensureHeaderBar(); renderWaiting()
    if (waOverlay()) hideMsgUi()
  }
  const scheduleUi = () => { if (!uiTimer) uiTimer = setTimeout(uiCheck, Math.max(0, 180 - (Date.now() - uiLast))) }
  const obs = new MutationObserver((muts) => {
    if (muts.every((m) => m.target.closest && m.target.closest(`#${ROOT_ID}, #${BAR_ID}, #${POP_ID}`))) return
    scheduleUi()
    clearTimeout(timer)
    timer = setTimeout(() => refresh(false), 400)
  })
  obs.observe(root, { childList: true, subtree: true })
  // janelas e menus às vezes entram direto no <body>
  new MutationObserver((muts) => {
    if (muts.every((m) => [...m.addedNodes, ...m.removedNodes].every((n) => n.id && String(n.id).startsWith("vcrm-")))) return
    scheduleUi()
  }).observe(document.body, { childList: true })
  window.addEventListener("resize", scheduleUi)
  // clicou em qualquer coisa (ex.: no emoji de reagir): o raio sai da frente na hora
  document.addEventListener("mousedown", (e) => { if (!(e.target.closest && e.target.closest(`#${MSG_BTN_ID}`))) hideMsgUi() }, true)
  document.addEventListener("mouseover", onMsgHover, true)
  document.addEventListener("input", onComposerInput, true)
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop() }, true)
  // token/URL mudaram no popup: recarrega. (Salvar preferências, "já resolvi" etc. NÃO recarrega: antes a
  // barra de respostas sumia e voltava toda vez que algo era salvo.)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area && area !== "local") return
    if (!changes || !(changes.apiUrl || changes.token)) return
    state.replies = []; state.lists = []; refresh(true)
  })
}

function init() {
  ensureRoot()
  render()
  startObserver()
  refresh(true)
  // aviso de quem espera resposta: confere ao abrir (depois que o WhatsApp carregou) e a cada minuto
  chrome.storage.local.get(["vcrmHandled", "vcrmHdrHidden", "vcrmPrefs"]).then((c) => {
    waitHandled = c.vcrmHandled || {}
    hdrHidden = !!c.vcrmHdrHidden
    if (c.vcrmPrefs) Object.assign(prefs, c.vcrmPrefs)
    ensureHeaderBar(); ensureSide(); ensureBar()
  }).catch(() => {})
  window.addEventListener("focus", () => { loadReplies().then(() => { ensureBar(); render() }).catch(() => {}) })
  setTimeout(checkWaiting, 4000)
  setInterval(checkWaiting, 5000) // lê só a memória do WhatsApp: é leve, e mantém a lista em tempo real
}

const boot = setInterval(() => {
  if (document.querySelector("#app")) { clearInterval(boot); init() }
}, 500)
