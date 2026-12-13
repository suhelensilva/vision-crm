// Roda DENTRO da página do WhatsApp Web (mundo "MAIN"), porque o telefone da
// conversa não aparece no HTML: ele só existe nos dados internos do WhatsApp.
// Aqui só LEMOS qual conversa está aberta e o número dela. Nada é alterado nem enviado.
// Fala com o content.js por eventos: "vcrm-req" (pedido) e "vcrm-res" (resposta).
//
// ⚠ PARTE FRÁGIL: nomes de módulos internos do WhatsApp mudam. Por isso tentamos
// vários caminhos e devolvemos um "debug" dizendo o que funcionou.
(() => {
  if (window.__vcrmBridge) return
  window.__vcrmBridge = true

  const req = (name) => {
    try { return window.require ? window.require(name) : null } catch { return null }
  }
  const mask = (s) => String(s == null ? "" : s).replace(/[0-9]/g, "9").slice(0, 60)
  const digits = (s) => String(s || "").replace(/\D/g, "")

  function collections() {
    for (const n of ["WAWebCollections", "WAWebChatCollection"]) {
      const m = req(n)
      if (m) return m
    }
    return null
  }

  function findActiveChat(dbg) {
    const C = collections()
    dbg.temCollections = !!C
    if (!C) return null
    const Chat = C.Chat || C
    dbg.temChat = !!Chat
    try { if (Chat.getActive) { const c = Chat.getActive(); if (c) { dbg.via = "getActive"; return c } } } catch (e) { dbg.erroGetActive = String(e).slice(0, 80) }
    const models = Chat.models || Chat._models || (Chat.getModelsArray && Chat.getModelsArray()) || []
    dbg.qtdChats = models.length
    const act = models.find((m) => m && (m.active === true || (m.getActive && m.getActive())))
    if (act) { dbg.via = "models.active"; return act }
    return null
  }

  function widOf(x) {
    if (!x) return null
    return { user: x.user || "", server: x.server || "", ser: x._serialized || "" }
  }

  function phoneFromChat(chat, dbg) {
    const id = widOf(chat.id)
    dbg.servidor = id ? id.server : null
    if (!id) return ""
    if (id.server === "g.us") return "GROUP"
    if (id.server === "c.us" && digits(id.user)) return digits(id.user)

    // conversa por LID: procurar o número real
    const tries = []
    const C = collections()
    try { if (chat.contact && chat.contact.phoneNumber) tries.push(["chat.contact.phoneNumber", widOf(chat.contact.phoneNumber)]) } catch {}
    try { if (chat.contact && chat.contact.id && chat.contact.id.server === "c.us") tries.push(["chat.contact.id", widOf(chat.contact.id)]) } catch {}
    try {
      const Contact = C && C.Contact
      const ct = Contact && Contact.get && Contact.get(chat.id)
      if (ct && ct.phoneNumber) tries.push(["Contact.get.phoneNumber", widOf(ct.phoneNumber)])
    } catch {}
    for (const mod of ["WAWebLidMigrationUtils", "WAWebApiContact", "WAWebLidPhoneMappingUtils", "WAWebLidUtils"]) {
      const M = req(mod)
      dbg["mod_" + mod] = !!M
      if (!M) continue
      for (const fn of ["getPhoneNumber", "toPn", "lidToPn", "getPhoneNumberFromLid"]) {
        try { if (typeof M[fn] === "function") { const r = M[fn](chat.id); tries.push([mod + "." + fn, widOf(r && r.user ? r : null)]) } } catch {}
      }
    }
    dbg.tentativas = tries.map(([n, w]) => n + "=" + (w && w.user ? mask(w.user) : "vazio"))
    for (const [n, w] of tries) {
      if (w && digits(w.user) && (w.server === "c.us" || !w.server)) { dbg.via = (dbg.via || "") + "+" + n; return digits(w.user) }
    }
    return ""
  }

  function answer() {
    const dbg = {}
    let phone = ""
    let name = ""
    let key = ""
    let lastT = 0
    try {
      const chat = findActiveChat(dbg)
      dbg.achouChat = !!chat
      if (chat) {
        key = serial(chat.id)
        const lm = lastMessageOf(chat)
        lastT = ((lm && lm.t) || chat.t || 0) * 1000
        phone = phoneFromChat(chat, dbg)
        name = (chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname)) || "") + ""
        dbg.chaves = Object.keys(chat).slice(0, 20)
      }
    } catch (e) { dbg.erro = String(e).slice(0, 120) }
    return { phone, name, key, lastT, dbg }
  }

  // ── Leitura em massa: etiquetas, contatos e estado das conversas ──
  const arr = (col) => {
    if (!col) return []
    try {
      if (typeof col.getModelsArray === "function") return col.getModelsArray()
      if (Array.isArray(col.models)) return col.models
      if (Array.isArray(col._models)) return col._models
    } catch {}
    return []
  }
  const serial = (w) => (w && (w._serialized || (w.user ? w.user + "@" + w.server : ""))) || String(w || "")

  function lastMessageOf(chat) {
    try {
      const msgs = chat.msgs
      if (msgs && typeof msgs.last === "function") return msgs.last()
      const list = arr(msgs)
      return list.length ? list[list.length - 1] : null
    } catch { return null }
  }

  function scan() {
    const dbg = { versao: "scan1" }
    const labelsOut = []
    const chatsOut = []
    let semTelefone = 0
    let grupos = 0
    try {
      const C = collections()
      dbg.temCollections = !!C
      if (!C) return { labels: labelsOut, chats: chatsOut, semTelefone, grupos, dbg }

      // etiquetas (WhatsApp Business) e quais conversas estão em cada uma
      const labelModels = arr(C.Label)
      dbg.temLabel = !!C.Label
      dbg.qtdEtiquetas = labelModels.length
      const labelsOfChat = new Map() // id da conversa -> [nomes]
      for (const l of labelModels) {
        const name = String(l.name || "").trim()
        if (!name) continue
        labelsOut.push({ name, color: typeof l.hexColor === "string" ? l.hexColor : undefined })
        const items = arr(l.labelItemCollection)
        for (const it of items) {
          if (it.parentType && it.parentType !== "Chat") continue
          const key = serial(it.parentId)
          if (!key) continue
          if (!labelsOfChat.has(key)) labelsOfChat.set(key, [])
          labelsOfChat.get(key).push(name)
        }
      }
      dbg.conversasComEtiqueta = labelsOfChat.size

      const chats = arr(C.Chat)
      dbg.qtdConversas = chats.length
      const sample = []
      for (const chat of chats) {
        const id = chat && chat.id
        const server = id && id.server
        if (!id) continue
        if (server === "g.us" || chat.isGroup) { grupos++; continue }
        if (server !== "c.us" && server !== "lid") continue // lista de transmissão, canal, status...
        const throwaway = {}
        const phone = phoneFromChat(chat, throwaway)
        if (!phone || phone === "GROUP") { semTelefone++; if (sample.length < 3) sample.push(throwaway.tentativas || throwaway.servidor); continue }

        const last = lastMessageOf(chat)
        const lastAtSec = (last && last.t) || chat.t || 0
        const lastFromMe = last && last.id ? !!last.id.fromMe : null
        const name = String(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname)) || "").trim()
        const myLabels = new Set([...(labelsOfChat.get(serial(id)) || [])])
        chatsOut.push({
          phone,
          name: name && !/^[+\d\s()-]+$/.test(name) ? name : "",
          labels: [...myLabels],
          unread: typeof chat.unreadCount === "number" ? Math.max(0, chat.unreadCount) : 0,
          archived: !!chat.archive,
          lastFromMe,
          lastAt: lastAtSec ? lastAtSec * 1000 : null,
        })
      }
      dbg.amostraSemTelefone = sample
    } catch (e) { dbg.erro = String(e).slice(0, 160) }
    return { labels: labelsOut, chats: chatsOut, semTelefone, grupos, dbg }
  }

  // ── Foto da cliente: tenta vários lugares onde o WhatsApp guarda ──
  const okUrl = (u) => typeof u === "string" && /^(https:|blob:|data:image)/.test(u)
  function picOf(chat, C) {
    const holders = []
    const add = (fn) => { try { const h = fn(); if (h) holders.push(h) } catch {} }
    add(() => C.ProfilePicThumb && C.ProfilePicThumb.get && C.ProfilePicThumb.get(chat.id))
    add(() => C.ProfilePicThumb && C.ProfilePicThumb.get && chat.contact && C.ProfilePicThumb.get(chat.contact.id))
    add(() => chat.contact && chat.contact.profilePicThumb)
    add(() => chat.profilePicThumb)
    add(() => { const M = req("WAWebProfilePicThumbCollection"); const P = M && (M.ProfilePicThumbCollection || M.default || M); return P && P.get && P.get(chat.id) })
    for (const h of holders) {
      for (const k of ["eurl", "img", "previewEurl", "imgFull"]) {
        if (okUrl(h[k])) return h[k]
      }
    }
    return ""
  }

  // ── Quem está esperando resposta (a última mensagem é da cliente) ──
  const TYPE_LABEL = { ptt: "Mensagem de voz", audio: "Mensagem de voz", image: "Foto", video: "Vídeo", sticker: "Figurinha", document: "Documento", location: "Localização", vcard: "Contato", gif: "GIF" }

  function waiting(minMinutes, maxHours) {
    const dbg = { versao: "wait1" }
    const out = []
    try {
      const C = collections()
      if (!C) return { waiting: out, dbg: { ...dbg, semCollections: true } }
      const now = Date.now()
      for (const chat of arr(C.Chat)) {
        const id = chat && chat.id
        const server = id && id.server
        if (!id || server === "g.us" || chat.isGroup) continue
        if (server !== "c.us" && server !== "lid") continue
        if (chat.archive) continue
        const last = lastMessageOf(chat)
        if (!last || !last.id || last.id.fromMe !== false) continue
        const t = (last.t || 0) * 1000 // só a hora da própria mensagem (a da conversa muda ao sincronizar)
        if (!t) continue
        const mins = Math.floor((now - t) / 60000)
        if (mins < minMinutes || mins > maxHours * 60) continue
        const type = String(last.type || "chat")
        // só conta mensagem de verdade da cliente: avisos do sistema, criptografia, chamadas e mensagens vazias ficam de fora
        if (last.isNotification || last.isSystemMessage || /^(e2e_notification|notification|notification_template|gp2|protocol|ciphertext|call_log|revoked|broadcast_notification|oversized|unknown)$/.test(type)) continue
        let preview = TYPE_LABEL[type] || ""
        if (!preview) {
          preview = String(last.body || last.caption || "").replace(/\s+/g, " ").slice(0, 50)
          if (!preview) continue
        }
        const pic = picOf(chat, C)
        out.push({
          key: serial(id),
          lastT: t,
          pic,
          name: String(chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname)) || "").trim() || "Contato",
          preview,
          mins,
        })
      }
      out.sort((a, b) => b.mins - a.mins)
      dbg.total = out.length
    } catch (e) { dbg.erro = String(e).slice(0, 160) }
    return { waiting: out.slice(0, 30), dbg }
  }

  // ── Abrir uma conversa pelo id ──
  function openChat(key) {
    const dbg = { versao: "open1" }
    try {
      const C = collections()
      const chat = C && arr(C.Chat).find((c) => c && c.id && serial(c.id) === key)
      dbg.achouChat = !!chat
      if (!chat) return { opened: false, dbg }
      for (const mod of ["WAWebCmd", "WAWebCmdCollection"]) {
        const M = req(mod)
        const Cmd = M && (M.Cmd || M)
        dbg["mod_" + mod] = !!Cmd
        if (!Cmd) continue
        for (const fn of ["openChatAt", "openChatBottom", "openChatFromUnread"]) {
          if (typeof Cmd[fn] === "function") {
            try { Cmd[fn](chat); dbg.via = mod + "." + fn; return { opened: true, dbg } } catch (e) { dbg["erro_" + fn] = String(e).slice(0, 80) }
          }
        }
      }
    } catch (e) { dbg.erro = String(e).slice(0, 120) }
    return { opened: false, dbg }
  }

  // ── Diagnóstico: o que a conversa guarda sobre o ANÚNCIO que a trouxe ──
  // Só LÊ. Não devolve texto de mensagem, só os nomes dos campos, os tipos e os valores que
  // parecem de anúncio (id, clique, link, origem).
  const AD_KEY = /ctwa|referral|adsource|ad_id|adid|entrypoint|conversionsource|externalad|sourceid|sourceurl|sourcetype|clid|campaign|utm|fbclid|greeting/i
  const brief = (v) => {
    if (v == null) return v
    if (typeof v === "string") return v.length > 24 ? v.slice(0, 14) + "…(" + v.length + " caracteres)" : v
    if (typeof v === "number" || typeof v === "boolean") return v
    if (Array.isArray(v)) return "lista(" + v.length + ")"
    if (typeof v === "object") return "objeto{" + Object.keys(v).slice(0, 12).join(",") + "}"
    return typeof v
  }
  function adKeys(obj, depth = 0, out = {}, prefix = "") {
    if (!obj || typeof obj !== "object" || depth > 2) return out
    let keys = []
    try { keys = Object.keys(obj) } catch {}
    for (const k of keys) {
      let v
      try { v = obj[k] } catch { continue }
      if (AD_KEY.test(k)) out[prefix + k] = brief(v)
      if (v && typeof v === "object" && !Array.isArray(v) && depth < 2 && /context|ctwa|referral|ad|source|signal/i.test(k)) adKeys(v, depth + 1, out, prefix + k + ".")
    }
    return out
  }

  function adInfo() {
    const dbg = { versao: "ad1" }
    const out = { chatKeys: {}, tipos: {}, mensagens: [], primeiras: [], banner: null, dbg }
    try {
      const chat = findActiveChat(dbg)
      if (!chat) return { ...out, erro: "nenhuma conversa aberta" }
      out.chatKeys = adKeys(chat)
      const msgs = arr(chat.msgs)
      dbg.qtdMensagensCarregadas = msgs.length
      let i = 0
      const counts = {}
      const typeKeys = {} // campos de cada TIPO de mensagem (pra achar o do aviso de anúncio)
      for (const m of msgs) {
        const t = String(m.type || "?") + (m.subtype ? "/" + m.subtype : "")
        out.tipos[t] = (out.tipos[t] || 0) + 1
        try {
          for (const k of Object.keys(m)) {
            counts[k] = (counts[k] || 0) + 1
            if (!typeKeys[t]) typeKeys[t] = new Set()
            typeKeys[t].add(k)
          }
        } catch {}
        if (i < 2) out.primeiras.push({ n: i, tipo: t, deMim: !!(m.id && m.id.fromMe) })
        const suspeitos = adKeys(m)
        const system = /notification|system|ctwa|gp2|e2e/i.test(t)
        if (Object.keys(suspeitos).length || (system && out.mensagens.length < 12)) {
          if (out.mensagens.length < 25) out.mensagens.push({ n: i, tipo: t, deMim: !!(m.id && m.id.fromMe), suspeitos })
        }
        i++
        if (i > 600) break
      }
      // Campos RAROS (aparecem em poucas mensagens): é onde costuma ficar o que é de anúncio.
      const n = msgs.length || 1
      out.camposRaros = Object.entries(counts).filter(([, c]) => c < n * 0.5).sort((a, b) => a[1] - b[1]).slice(0, 60).map(([k, c]) => k + ":" + c)
      // Campos que só existem em tipos "estranhos" (aviso/sistema), sem repetir os comuns
      const comuns = new Set(Object.keys(counts).filter((k) => counts[k] >= n * 0.5))
      out.camposPorTipoEspecial = {}
      for (const [t, set] of Object.entries(typeKeys)) {
        if (/^(chat|ptt|image|video|sticker|audio|document)$/.test(t)) continue
        out.camposPorTipoEspecial[t] = [...set].filter((k) => !comuns.has(k)).slice(0, 40)
      }
      // Campos da conversa (só os NOMES), pra ver se existe algum de origem
      try { out.camposDaConversa = Object.keys(chat).filter((k) => /entry|source|ad|ctwa|origin|referr|conversion|campaign|ref/i.test(k)).slice(0, 60) } catch {}
    } catch (e) { dbg.erro = String(e).slice(0, 160) }

    // O aviso "Esta conversa foi iniciada através de um anúncio..." na tela (texto do aviso e links dele)
    try {
      const main = document.querySelector("#main")
      if (main) {
        const hit = [...main.querySelectorAll("span, div")].find((n) => n.children.length < 4 && /an[uú]ncio|campanha|ad\b/i.test(n.textContent || "") && (n.textContent || "").length < 220 && /iniciad|veio|origem|come[cç]ou/i.test(n.textContent || ""))
        if (hit) {
          const box = hit.closest("[role='row'], [data-id], div") || hit
          out.banner = {
            texto: (hit.textContent || "").trim().slice(0, 200),
            links: [...box.querySelectorAll("a[href]")].map((a) => a.href).slice(0, 5),
            atributosData: [...new Set([...box.querySelectorAll("*")].flatMap((n) => [...n.attributes].map((a) => a.name).filter((x) => /^data-/.test(x))))].slice(0, 20),
          }
        }
      }
    } catch (e) { dbg.erroBanner = String(e).slice(0, 100) }
    return out
  }


  // ── Enviar áudio como mensagem de voz (gravada na hora), usando as peças internas do WhatsApp ──
  function findPttModules(dbg) {
    const found = { MediaPrep: null, OpaqueData: null }
    let names = []
    try { const d = req("__debug"); dbg.temDebug = !!d; if (d && d.modulesMap) names = Object.keys(d.modulesMap) } catch (e) { dbg.erroDebug = String(e).slice(0, 80) }
    dbg.totalModulos = names.length
    const cand = names.filter((n) => /Prep|Opaque|MediaData|SendMedia|SendAudio|Ptt|Waveform|MediaBlob/i.test(n))
    dbg.candidatos = cand.slice(0, 60)
    dbg.nomesOnda = names.filter((n) => /Wave|Ptt|Voice/i.test(n)).slice(0, 25)
    dbg.formasOnda = {}
    for (const n of dbg.nomesOnda.slice(0, 12)) { try { const m = req(n); if (m) dbg.formasOnda[n] = Object.keys(m).slice(0, 10) } catch {} }
    dbg.formas = {}
    for (const n of cand) {
      let m = null
      try { m = req(n) } catch {}
      if (!m) continue
      try { dbg.formas[n] = Object.keys(m).slice(0, 8) } catch {}
      const pool = [m, m.default]
      for (const k of Object.keys(m)) pool.push(m[k])
      for (const x of pool) {
        if (!x || (typeof x !== "function" && typeof x !== "object")) continue
        try {
          if (!found.MediaPrep && typeof x.prepRawMedia === "function") found.MediaPrep = x
          if (!found.OpaqueData && typeof x.createFromData === "function") found.OpaqueData = x
        } catch {}
      }
    }
    return found
  }

  // As "ondinhas" da mensagem de voz: 64 barras entre 0 e 100, tiradas do próprio áudio
  async function makeWaveform(blob, dbg) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      const ctx = new Ctx()
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer())
      try { ctx.close() } catch {}
      const data = buf.getChannelData(0)
      const bars = 64
      const size = Math.max(1, Math.floor(data.length / bars))
      const raw = new Array(bars).fill(0)
      for (let i = 0; i < bars; i++) {
        let sum = 0
        const start = i * size
        for (let j = 0; j < size; j++) sum += Math.abs(data[start + j] || 0)
        raw[i] = sum / size
      }
      const max = Math.max(...raw) || 1
      const out = new Uint8Array(bars)
      for (let i = 0; i < bars; i++) out[i] = Math.max(2, Math.min(100, Math.round((raw[i] / max) * 100)))
      dbg.segundos = Math.round(buf.duration)
      return out
    } catch (e) { dbg.erroOndas = String(e).slice(0, 80); return null }
  }

  /** A conversa que a pessoa tinha aberta quando clicou (e não a que está aberta agora). */
  function chatByKey(key, dbg) {
    if (!key) return findActiveChat(dbg)
    const C = collections()
    const chat = C && arr(C.Chat).find((c) => c && c.id && serial(c.id) === key)
    dbg.chatPorChave = !!chat
    return chat || null
  }

  async function sendPtt(arg) {
    const dbg = { versao: "ptt1" }
    try {
      const chat = chatByKey(arg.chat, dbg)
      if (!chat) return { ok: false, erro: "Abra uma conversa primeiro.", dbg }
      const bin = atob(arg.base64 || "")
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const blob = new Blob([bytes], { type: arg.mime || "audio/ogg; codecs=opus" })
      const mods = findPttModules(dbg)
      dbg.temMediaPrep = !!mods.MediaPrep
      dbg.temOpaqueData = !!mods.OpaqueData
      if (!mods.MediaPrep || !mods.OpaqueData) return { ok: false, erro: "Não achei as peças de envio de áudio neste WhatsApp.", dbg }
      dbg.etapa = "opaque"
      const od = await mods.OpaqueData.createFromData(blob, blob.type)
      let wave = await makeWaveform(blob, dbg)
      dbg.ondas = !!wave
      // o que a função de ondas do próprio WhatsApp devolve (só pra eu entender o formato)
      try {
        const WU = req("WAWebWaveformUtils")
        if (WU && typeof WU.computeWaveform === "function") {
          const Ctx = window.AudioContext || window.webkitAudioContext
          const ctx = new Ctx()
          const ab = await blob.arrayBuffer()
          const audioBuf = await ctx.decodeAudioData(ab.slice(0))
          try { ctx.close() } catch {}
          dbg.ondaWA = []
          for (const [nome, a1] of [["audioBuffer", audioBuf], ["arrayBuffer", ab], ["blob", blob], ["float32", audioBuf.getChannelData(0)]]) {
            try {
              let r = WU.computeWaveform(a1)
              if (r && typeof r.then === "function") r = await r
              const ks = r && typeof r === "object" ? Object.keys(r).slice(0, 6).join("/") : ""
              dbg.ondaWA.push(nome + "=" + typeof r + (r && r.constructor ? "(" + r.constructor.name + ")" : "") + (r && (r.length || r.byteLength) ? "[" + (r.length || r.byteLength) + "]" : "") + (ks ? "{" + ks + "}" : ""))
              if (r && (r.length >= 64 || r.byteLength >= 64) && r.length <= 192) { wave = new Uint8Array(r); dbg.usouOndaWA = nome; break }
            } catch (e) { dbg.ondaWA.push(nome + "!" + String(e && e.message || e).slice(0, 40)) }
          }
        }
      } catch (e) { dbg.erroWU = String(e).slice(0, 60) }
      try {
        const src = String(mods.MediaPrep.prepRawMedia)
        const k = src.search(/wave/i)
        dbg.fontePrep = k >= 0 ? "ACHEI wave: " + src.slice(Math.max(0, k - 160), k + 260) : "sem wave no prepRawMedia (" + src.length + " letras): " + src.slice(src.length - 260)
      } catch {}
      try {
        const d = req("__debug")
        const mm = (d && d.modulesMap) || {}
        const achados = []
        for (const n of Object.keys(mm)) {
          let src = ""
          try { const f = mm[n].factory || mm[n].fn || mm[n]; src = typeof f === "function" ? String(f) : "" } catch {}
          if (src && /waveform/i.test(src) && /ptt|audio|voice/i.test(src)) achados.push(n)
          if (achados.length >= 14) break
        }
        dbg.modsComOnda = achados
        dbg.trechos = []
        for (const n of Object.keys(mm)) {
          let src = ""
          try { const f = mm[n].factory || mm[n].fn || mm[n]; src = typeof f === "function" ? String(f) : "" } catch {}
          if (!src || !/waveform/i.test(src)) continue
          const ms = src.match(/[\w$.]{0,24}waveform[\w$]*\s*[:=]\s*[\w$.()!?&|]{1,48}/gi) || []
          if (ms.length) dbg.trechos.push(n.replace("WAWeb", "") + ": " + [...new Set(ms)].slice(0, 3).join(" ; "))
          if (dbg.trechos.length >= 14) break
        }
      } catch (e) { dbg.erroBusca = String(e).slice(0, 60) }
      dbg.etapa = "prep"
      const prep = mods.MediaPrep.prepRawMedia(od, wave ? { isPtt: true, waveform: wave } : { isPtt: true })
      dbg.etapa = "espera"
      const media = await prep.waitForPrep()
      dbg.tipoAntes = media && media.type
      try { if (media) media.type = "ptt" } catch {}
      try { if (media) media.isPtt = true } catch {}
      if (wave) {
        for (const o of [media, prep && prep._mediaData]) {
          if (!o) continue
          for (const k of ["waveform", "__x_waveform"]) { try { o[k] = wave } catch {} }
          try { if (typeof o.set === "function") o.set({ waveform: wave }) } catch {}
        }
      }
      try {
        dbg.prepKeys = Object.keys(prep || {}).slice(0, 20)
        dbg.mediaKeys = Object.keys(media || {}).slice(0, 40)
        // onde, dentro do prep, existe um campo de onda (dois níveis)
        const paths = []
        const seen = new Set()
        const walk = (o, path, depth) => {
          if (!o || typeof o !== "object" || seen.has(o) || depth > 2) return
          seen.add(o)
          let ks = []
          try { ks = Object.keys(o) } catch {}
          for (const k of ks) {
            if (/wave/i.test(k)) paths.push(path + "." + k)
            let v; try { v = o[k] } catch { continue }
            if (v && typeof v === "object") walk(v, path + "." + k, depth + 1)
          }
        }
        walk(prep, "prep", 0)
        dbg.caminhosOnda = paths.slice(0, 12)
      } catch (e) { dbg.erroCaminhos = String(e).slice(0, 60) }
      dbg.etapa = "envio"
      try { dbg.fonteEnvio = String(prep.sendToChat).slice(0, 700) } catch {}
      const wopt = wave ? { waveform: wave } : {}
      const tries = [
        { chat, options: { ...wopt } },
        { chat, options: { ...wopt }, earlyUpload: null },
        { chat, options: { ...wopt, caption: "", isCaptionByUser: false }, earlyUpload: false },
      ]
      let lastErr = null
      let sent = false
      dbg.tentativas = []
      for (const opt of tries) {
        try { await prep.sendToChat(opt); sent = true; break } catch (e) { lastErr = e; dbg.tentativas.push(String(e && e.message || e).slice(0, 90)) }
      }
      if (!sent) throw lastErr
      try {
        await new Promise((r) => setTimeout(r, 900))
        const m = lastMessageOf(chat)
        if (m) {
          const w = m.waveform !== undefined ? m.waveform : m.__x_waveform
          dbg.msgTipo = String(m.type)
          dbg.msgMime = String(m.mimetype || m.__x_mimetype || "")
          dbg.msgOnda = w ? (w.constructor && w.constructor.name) + ":" + (w.length || w.byteLength) : "sem onda na mensagem enviada"
          dbg.msgSeg = String(m.duration || m.__x_duration || "")
        }
      } catch (e) { dbg.erroMsg = String(e).slice(0, 60) }
      return { ok: true, dbg }
    } catch (e) {
      dbg.excecao = String(e && e.stack || e).slice(0, 300)
      return { ok: false, erro: "O WhatsApp recusou o envio como mensagem de voz.", dbg }
    }
  }

  // ── "digitando…" / "gravando áudio…" que a outra pessoa vê ──
  function chatStateFns(dbg) {
    let names = []
    try { const d = req("__debug"); if (d && d.modulesMap) names = Object.keys(d.modulesMap) } catch {}
    const cand = names.filter((n) => /ChatState|Presence/i.test(n))
    dbg.candidatosEstado = cand.slice(0, 20)
    const fns = {}
    for (const n of cand) {
      const m = req(n)
      if (!m) continue
      for (const x of [m, m.default].filter(Boolean)) {
        for (const k of ["sendChatStateComposing", "sendChatStateRecording", "sendChatStatePaused"]) {
          if (!fns[k] && typeof x[k] === "function") { fns[k] = x[k]; dbg["em_" + k] = n }
        }
      }
    }
    return fns
  }

  async function chatState(arg) {
    const dbg = { versao: "estado1" }
    try {
      const chat = chatByKey(arg.chat, dbg)
      if (!chat) return { ok: false, erro: "Abra uma conversa primeiro.", dbg }
      const fns = chatStateFns(dbg)
      const fn = arg.state === "recording" ? fns.sendChatStateRecording : arg.state === "paused" ? fns.sendChatStatePaused : fns.sendChatStateComposing
      if (!fn) { dbg.temFuncoes = Object.keys(fns); return { ok: false, erro: "Não achei o recurso de digitando/gravando neste WhatsApp.", dbg } }
      await fn(chat.id)
      return { ok: true, dbg }
    } catch (e) {
      dbg.excecao = String(e && e.message || e).slice(0, 160)
      return { ok: false, erro: "O WhatsApp recusou.", dbg }
    }
  }

  // ── Enviar texto pra uma conversa específica, mesmo que ela não esteja aberta ──
  async function sendText(arg) {
    const dbg = { versao: "texto1" }
    try {
      const chat = chatByKey(arg.chat, dbg)
      if (!chat) return { ok: false, erro: "Não achei a conversa.", dbg }
      let names = []
      try { const d = req("__debug"); if (d && d.modulesMap) names = Object.keys(d.modulesMap) } catch {}
      const cand = names.filter((n) => /SendText|SendMsg|AddAndSend|SendMessage/i.test(n))
      dbg.candidatos = cand.slice(0, 25)
      let fn = null
      for (const n of cand) {
        const m = req(n)
        if (!m) continue
        for (const x of [m, m.default].filter(Boolean)) {
          if (typeof x.sendTextMsgToChat === "function") { fn = x.sendTextMsgToChat; dbg.em = n; break }
        }
        if (fn) break
      }
      if (!fn) return { ok: false, erro: "Não achei o recurso de enviar texto neste WhatsApp.", dbg }
      await fn(chat, String(arg.text || ""), {})
      return { ok: true, dbg }
    } catch (e) {
      dbg.excecao = String(e && e.stack || e).slice(0, 200)
      return { ok: false, erro: "O WhatsApp recusou o envio.", dbg }
    }
  }

  // ── Ler uma mensagem da conversa (texto, foto, vídeo, áudio, documento) pra virar resposta rápida ──
  function msgById(id) {
    try {
      const C = collections()
      const M = C && C.Msg
      if (!M) return null
      let m = null
      try { m = M.get(id) } catch {}
      return m || arr(M).find((x) => x && x.id && (serial(x.id) === id || x.id.id === id || String(serial(x.id)).endsWith("_" + id))) || null
    } catch { return null }
  }

  function msgInfo(arg) {
    const dbg = { versao: "msg1" }
    const m = msgById(String(arg.id || ""))
    dbg.achou = !!m
    if (!m) return { ok: false, erro: "Não achei essa mensagem.", dbg }
    const type = String(m.type || "")
    const isText = type === "chat"
    return {
      ok: true,
      type,
      text: String((isText ? m.body : m.caption) || "").slice(0, 4096),
      mime: String(m.mimetype || m.__x_mimetype || ""),
      filename: String(m.filename || m.__x_filename || ""),
      dbg,
    }
  }

  // Tipo de várias mensagens de uma vez (a transcrição usa pra achar os áudios: "ptt" = voz, "audio" = arquivo de áudio)
  function msgTypes(arg) {
    const ids = Array.isArray(arg.ids) ? arg.ids.slice(0, 80) : []
    const types = {}
    const fromMe = {}
    for (const id of ids) {
      const m = msgById(String(id))
      if (!m) continue // ainda não carregou: pergunta de novo depois
      types[id] = String(m.type || m.__x_type || "")
      const mid = m.id || m.__x_id
      fromMe[id] = !!(mid && mid.fromMe)
    }
    return { ok: true, types, fromMe }
  }

  async function odToBlob(od) {
    if (!od) return null
    if (od instanceof Blob) return od
    for (const k of ["forceToBlob", "toBlob", "getBlob"]) {
      if (typeof od[k] === "function") { try { const r = await od[k](); if (r instanceof Blob) return r } catch {} }
    }
    for (const k of ["_blob", "blob"]) { if (od[k] instanceof Blob) return od[k] }
    return null
  }

  // objeto que aceita qualquer chamada e não faz nada (pra funções internas que exigem um "medidor")
  const noopMeter = new Proxy(function () {}, {
    get: (_t, k) => (k === "then" || k === Symbol.toPrimitive ? undefined : noopMeter),
    apply: () => noopMeter,
  })

  async function msgMedia(arg) {
    const dbg = { versao: "media1" }
    try {
      const m = msgById(String(arg.id || ""))
      if (!m) return { ok: false, erro: "Não achei essa mensagem.", dbg }
      let blob = await odToBlob(m.mediaData && m.mediaData.mediaBlob)
      dbg.jaCarregada = !!blob
      if (!blob && typeof m.downloadMedia === "function") {
        try { await m.downloadMedia({ downloadEvenIfExpensive: true, rmrReason: 1, isUserInitiated: true }) } catch (e) { dbg.erroDownload = String(e && e.message || e).slice(0, 80) }
        blob = await odToBlob(m.mediaData && m.mediaData.mediaBlob)
      }
      if (!blob) {
        const DM = req("WAWebDownloadManager")
        const mgr = DM && (DM.downloadManager || DM.default || DM)
        dbg.temGerenteDownload = !!(mgr && typeof mgr.downloadAndMaybeDecrypt === "function")
        const pk = (k) => (m[k] !== undefined ? m[k] : m["__x_" + k])
        try {
          dbg.fonteDownload = String(mgr.downloadAndMaybeDecrypt).slice(0, 520)
          const proto = Object.getPrototypeOf(mgr) || {}
          dbg.metodosGerente = [...new Set([...Object.keys(mgr), ...Object.getOwnPropertyNames(proto)])].filter((k) => /download|decrypt|fetch|media/i.test(k)).slice(0, 14)
        } catch {}
        dbg.props = {}
        for (const k of ["directPath", "encFilehash", "filehash", "mediaKey", "mediaKeyTimestamp", "clientUrl", "deprecatedMms3Url"]) dbg.props[k] = pk(k) ? 1 : 0
        dbg.tipoMsg = String(m.type || "")
        if (mgr && typeof mgr.downloadAndMaybeDecrypt === "function") {
          try {
            const pick = (k) => (m[k] !== undefined ? m[k] : m["__x_" + k])
            const buf = await mgr.downloadAndMaybeDecrypt({
              directPath: pick("directPath"), encFilehash: pick("encFilehash"), filehash: pick("filehash"),
              mediaKey: pick("mediaKey"), mediaKeyTimestamp: pick("mediaKeyTimestamp"), type: String(m.type || ""),
              mimetype: pick("mimetype"), mimeType: pick("mimetype"), size: pick("size"), filehashB64: pick("filehash"),
              signal: new AbortController().signal,
              // o WhatsApp registra o tempo do download num "medidor" interno; um medidor que não faz nada resolve
              downloadQpl: noopMeter, qpl: noopMeter, logger: noopMeter, perfLogger: noopMeter,
              isUserInitiated: true, rmrReason: 1,
            })
            if (buf) blob = new Blob([buf], { type: String(m.mimetype || m.__x_mimetype || "application/octet-stream") })
          } catch (e) { dbg.erroGerente = String(e && e.message || e).slice(0, 100) }
        }
      }
      if (!blob) return { ok: false, erro: "Não consegui pegar o arquivo dessa mensagem.", dbg }
      if (blob.size > 6 * 1024 * 1024) return { ok: false, erro: "O arquivo é maior que 4 MB (o limite das respostas rápidas).", dbg }
      const base64 = await new Promise((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result).split(",")[1] || "")
        r.onerror = () => reject(new Error("leitura"))
        r.readAsDataURL(blob)
      })
      return { ok: true, base64, mime: blob.type || String(m.mimetype || ""), size: blob.size, dbg }
    } catch (e) {
      dbg.excecao = String(e && e.stack || e).slice(0, 200)
      return { ok: false, erro: "Não consegui pegar o arquivo.", dbg }
    }
  }

  // ── As respostas rápidas que já existem no WhatsApp (Business): atalho + texto ──
  function waQuickReplies() {
    const dbg = { versao: "qr1" }
    const out = []
    try {
      const C = collections()
      let col = C && (C.QuickReply || C.QuickReplies)
      dbg.temColecao = !!col
      if (!col) {
        let names = []
        try { const d = req("__debug"); if (d && d.modulesMap) names = Object.keys(d.modulesMap) } catch {}
        dbg.modulos = names.filter((n) => /QuickReply/i.test(n)).slice(0, 15)
        for (const n of dbg.modulos) {
          const m = req(n)
          if (!m) continue
          for (const x of [m.QuickReplyCollection, m.default, m]) { if (x && (x.models || typeof x.getModelsArray === "function")) { col = x; break } }
          if (col) { dbg.via = n; break }
        }
      }
      if (col) {
        for (const q of arr(col)) {
          if (!q) continue
          const message = String(q.message !== undefined ? q.message : q.__x_message !== undefined ? q.__x_message : q.text || "")
          const shortcut = String(q.shortcut !== undefined ? q.shortcut : q.__x_shortcut || "")
          if (!message && !shortcut) continue
          out.push({ id: String(q.id && q.id.toString ? q.id.toString() : out.length), shortcut, message })
        }
        dbg.total = out.length
        if (!out.length) { try { dbg.chaves = Object.keys(arr(col)[0] || {}).slice(0, 12) } catch {} }
      }
    } catch (e) { dbg.erro = String(e).slice(0, 100) }
    return { quickReplies: out, dbg }
  }

  // ── Diagnóstico do Pix nativo: que peças e que tipos de mensagem o WhatsApp tem ──
  function pixScan() {
    const dbg = { versao: "pix1" }
    try {
      let names = []
      try { const d = req("__debug"); if (d && d.modulesMap) names = Object.keys(d.modulesMap) } catch {}
      dbg.totalModulos = names.length
      const cand = names.filter((n) => /Pix|PaymentRequest|PaymentInfo|NativeFlow|InteractiveMsg|SendInteractive|OrderMsg|BrazilPay|PayBr|PaymentBr/i.test(n))
      dbg.modulos = cand.slice(0, 40)
      dbg.formas = {}
      for (const n of cand.slice(0, 18)) { try { const m = req(n); if (m) dbg.formas[n] = Object.keys(m).slice(0, 8) } catch {} }
      // tipos "diferentes" de mensagem nas conversas (um Pix antigo teu aparece aqui)
      const comuns = new Set(["chat", "image", "video", "ptt", "audio", "document", "sticker", "location", "vcard", "multi_vcard", "e2e_notification", "notification_template", "gp2", "call_log", "revoked", "protocol", "ciphertext", "poll_creation", "poll_update", "reaction", "unknown", "notification", "oversized"])
      const C = collections()
      const tipos = {}
      if (C) {
        for (const chat of arr(C.Chat).slice(0, 80)) {
          let msgs = []
          try { msgs = arr(chat.msgs).slice(-50) } catch {}
          for (const m of msgs) {
            const t = String(m && m.type)
            if (!m || comuns.has(t) || tipos[t]) continue
            const ks = Object.keys(m).filter((k) => /native|interactive|button|pix|payment|flow|template|header|footer/i.test(k)).slice(0, 14)
            tipos[t] = { chaves: ks }
            try { if (m.nativeFlowName || m.__x_nativeFlowName) tipos[t].fluxo = String(m.nativeFlowName || m.__x_nativeFlowName) } catch {}
            try { const bp = m.nativeFlowButtons || m.__x_nativeFlowButtons || m.buttons; if (bp) tipos[t].botoes = JSON.stringify(bp).slice(0, 300) } catch {}
          }
        }
      }
      dbg.tiposDiferentes = tipos
      // por dentro dos módulos mais promissores: nomes de fluxo, funções e o começo do código delas
      dbg.detalhe = {}
      // 5ª rodada: como montar o pedido com a chave Pix
      dbg.pix5 = {}
      const dump2 = (v, depth) => {
        try {
          const o = {}
          for (const k of Object.getOwnPropertyNames(v).slice(0, 40)) {
            const x = v[k]
            o[k] = typeof x === "function" ? "fn" : (x && typeof x === "object" && depth > 0) ? dump2(x, depth - 1) : String(x).slice(0, 60)
          }
          return o
        } catch { return String(v).slice(0, 80) }
      }
      const srcOf = (m, k, n) => { try { return String(m[k]).slice(0, n).replace(/\s+/g, " ") } catch { return "" } }
      try { const m = req("WAWebUprConstants"); dbg.pix5.constantes = {}; for (const k of ["UprPaymentSettingType", "UprPaymentAccountType", "UprIdentifierType", "UprWireFields"]) dbg.pix5.constantes[k] = m && m[k] ? dump2(m[k], 1) : "sem " + k } catch (e) { dbg.pix5.constantes = "erro" }
      try {
        const B = req("WAWebUprPaymentRequestParams")
        const tent = {}
        const formas = [
          ["a", { identifierType: "EMAIL", identifierValue: "teste@exemplo.com" }],
          ["b", { accountType: "PIX", identifierType: "EMAIL", identifierValue: "teste@exemplo.com" }],
          ["c", { type: "EMAIL", value: "teste@exemplo.com" }],
          ["d", { pixKeyType: "EMAIL", pixKey: "teste@exemplo.com", merchantName: "Teste" }],
        ]
        for (const [nome, chave] of formas) {
          try { tent[nome] = JSON.stringify(B.buildUprPaymentRequestParams({ amount: null, currency: "BRL", offset: 100, paymentKeys: [chave], referenceId: "ref1" })).slice(0, 420) } catch (e) { tent[nome] = "erro: " + String(e && e.message || e).slice(0, 80) }
        }
        dbg.pix5.tentativas = tent
      } catch (e) { dbg.pix5.tentativas = "erro " + String(e).slice(0, 60) }
      const chaveMods = names.filter((n) => /PaymentKey|PixKey|SavedPix|PaymentAccount|OrderDetails|SendOrder|CreateOrder/i.test(n)).slice(0, 40)
      dbg.pix5.modulos = chaveMods
      dbg.pix5.formas = {}
      for (const n of chaveMods.slice(0, 22)) {
        try { const m = req(n); if (m) { const o = { chaves: Object.keys(m).slice(0, 10) }; for (const k of o.chaves.slice(0, 3)) if (typeof m[k] === "function") o[k] = srcOf(m, k, 260); dbg.pix5.formas[n] = o } } catch {}
      }
    } catch (e) { dbg.erro = String(e).slice(0, 100) }
    return { dbg }
  }

  // ── Mandar um Pix "copia e cola" no cartão nativo do WhatsApp (com o botão de copiar) ──
  async function sendPix(arg) {
    const dbg = { versao: "sendpix1" }
    try {
      const chat = chatByKey(arg.chat, dbg)
      if (!chat) return { ok: false, erro: "Não achei a conversa.", dbg }
      const code = String(arg.code || "").trim()
      if (!code) return { ok: false, erro: "Falta o código Pix.", dbg }
      const SM = req("WAWebSendMsgChatAction")
      const TX = req("WAWebSendTextMsgChatAction")
      const NF = req("WAWebInteractiveMessagesNativeFlowName")
      const IT = req("WAWebInteractiveMessageType")
      const MT = req("WAWebMsgType")
      const BR = req("WAWebBrPaymentRequest")
      dbg.pecas = { SM: !!SM, TX: !!TX, NF: !!NF, IT: !!IT, MT: !!MT, BR: !!BR }
      if (!SM || !TX || !NF || !IT || !MT) return { ok: false, erro: "Faltam peças do WhatsApp para o Pix.", dbg }
      const flow = NF.PAYMENT_REQUEST !== undefined ? NF.PAYMENT_REQUEST : (NF.default && NF.default.PAYMENT_REQUEST)
      const nativeFlow = IT.NATIVE_FLOW !== undefined ? IT.NATIVE_FLOW : (IT.default && IT.default.NATIVE_FLOW)
      const msgTypes = MT.MSG_TYPE || MT.default || MT
      const interactive = msgTypes.INTERACTIVE
      const ctaType = BR && BR.PaymentRequestCtaType ? BR.PaymentRequestCtaType.PIX_DYNAMIC_CODE : "pix_dynamic_code"
      dbg.valores = { flow: String(flow), nativeFlow: String(nativeFlow), interactive: String(interactive), ctaType: String(ctaType) }
      const text = String(arg.text || "Segue o Pix").slice(0, 400)
      dbg.etapa = "base"
      let data = await TX.createTextMsgData(chat, text, {})
      if (Array.isArray(data)) data = data[0]
      dbg.chavesBase = Object.keys(data || {}).slice(0, 25)
      const trace = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now())
      const params = { payment_setting: { type: ctaType, pix_dynamic_code: { code } }, payment_message_trace_id: trace, is_forwarded: false }
      Object.assign(data, {
        type: interactive,
        interactiveType: nativeFlow,
        nativeFlowName: flow,
        caption: text,
        body: "",
        interactivePayload: { messageVersion: arg.messageVersion || 1, buttons: [{ name: flow, buttonParamsJson: JSON.stringify(params) }] },
      })
      dbg.etapa = "envio"
      const r = await SM.addAndSendMsgToChat(chat, data, {})
      try { dbg.retorno = Object.keys(r || {}).slice(0, 8) } catch {}
      return { ok: true, dbg }
    } catch (e) {
      dbg.excecao = String(e && e.stack || e).slice(0, 400)
      return { ok: false, erro: "O WhatsApp recusou o Pix.", dbg }
    }
  }

  // ── Despejo COMPLETO de tudo que o WhatsApp tem sobre Pix/pagamento/pedido (uma vez só, vai pra um arquivo) ──
  function pixDump() {
    const dbg = { versao: "dump1" }
    try {
      let names = []
      try { const d = req("__debug"); if (d && d.modulesMap) names = Object.keys(d.modulesMap) } catch {}
      const cand = names.filter((n) => /Pix|Payment|Upr[A-Z]|OrderDetails|NativeFlow|InteractiveMessage|InteractiveMsg|SendMsgChatAction|SendTextMsg|AddAndSend|Biz.*Order|BrAdd/i.test(n))
      dbg.totalModulos = names.length
      dbg.modulos = cand.slice(0, 300)
      let budget = 1400000
      const fn = (f, n) => { try { return String(f).slice(0, n).replace(/\s+/g, " ") } catch { return "" } }
      const val = (v, depth) => {
        if (typeof v === "function") return "fn: " + fn(v, 1400)
        if (v && typeof v === "object") {
          if (depth <= 0) { try { return JSON.stringify(v).slice(0, 200) } catch { return String(v).slice(0, 60) } }
          const o = {}
          let ks = []
          try { ks = Object.getOwnPropertyNames(v).slice(0, 40) } catch {}
          for (const k of ks) { try { o[k] = val(v[k], depth - 1) } catch { o[k] = "?" } }
          return o
        }
        return String(v).slice(0, 120)
      }
      dbg.conteudo = {}
      for (const n of cand.slice(0, 220)) {
        if (budget < 0) { dbg.cortouEm = n; break }
        let m = null
        try { m = req(n) } catch {}
        if (!m) continue
        const o = {}
        let ks = []
        try { ks = Object.getOwnPropertyNames(m).slice(0, 40) } catch {}
        for (const k of ks) { try { o[k] = val(m[k], 2) } catch { o[k] = "?" } }
        const s = JSON.stringify(o)
        budget -= s.length
        dbg.conteudo[n] = o
      }
      // tentativas com a função do WhatsApp que monta o pedido de Pix por chave
      try {
        const B = req("WAWebUprPaymentRequestParams")
        const tent = {}
        const chaves = {
          a: { identifierType: "EMAIL", identifierValue: "teste@exemplo.com" },
          b: { accountType: "PIX", identifierType: "EMAIL", identifierValue: "teste@exemplo.com" },
          c: { type: "EMAIL", value: "teste@exemplo.com" },
          d: { pixKeyType: "EMAIL", pixKey: "teste@exemplo.com", merchantName: "Teste" },
          e: { key: "teste@exemplo.com", keyType: "EMAIL", name: "Teste" },
          f: { identifier_type: "EMAIL", identifier_value: "teste@exemplo.com", account_type: "pix" },
        }
        for (const [nome, chave] of Object.entries(chaves)) {
          try { tent[nome] = JSON.stringify(B.buildUprPaymentRequestParams({ amount: null, currency: "BRL", offset: 100, paymentKeys: [chave], referenceId: "ref1" })).slice(0, 500) } catch (e) { tent[nome] = "erro: " + String(e && e.message || e).slice(0, 100) }
        }
        dbg.tentativasChave = tent
      } catch (e) { dbg.tentativasChave = "erro " + String(e).slice(0, 80) }
      // exemplos reais de mensagens "interactive" das suas conversas (pra copiar o formato)
      try {
        const C = collections()
        const ex = []
        for (const chat of arr(C.Chat).slice(0, 120)) {
          let msgs = []
          try { msgs = arr(chat.msgs).slice(-60) } catch {}
          for (const m of msgs) {
            if (!m || String(m.type) !== "interactive") continue
            ex.push({ fluxo: String(m.nativeFlowName || m.__x_nativeFlowName || ""), tipo: String(m.interactiveType || m.__x_interactiveType || ""), payload: JSON.stringify(m.interactivePayload || m.__x_interactivePayload || null).slice(0, 900) })
            if (ex.length >= 8) break
          }
          if (ex.length >= 8) break
        }
        dbg.exemplosInteractive = ex
      } catch (e) { dbg.exemplosInteractive = "erro" }
      try { const ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/pix|payment|upr/i.test(k)) ks.push(k) } dbg.chavesLocais = ks } catch {}
    } catch (e) { dbg.erro = String(e).slice(0, 120) }
    return { dbg }
  }

  // ── O "/pix" nativo: manda a chave Pix que você já salvou no WhatsApp (cartão com botão de copiar) ──
  // NÃO USADO desde 23/11/2026: o cartão aparecia como "atualize o seu WhatsApp" pra quem não tem o
  // WhatsApp Business. O botão Pix agora manda a chave como texto (content.js, sendMyPix).
  async function sendPixKey(arg) {
    const dbg = { versao: "pixkey1" }
    try {
      const chat = chatByKey(arg.chat, dbg)
      if (!chat) return { ok: false, erro: "Não achei a conversa.", dbg }
      const SO = req("WAWebBizSendOrderAction")
      const CP = req("WAWebUserPrefsCustomPaymentMethods")
      dbg.pecas = { SO: !!SO, CP: !!CP }
      if (!SO || !CP) return { ok: false, erro: "Faltam peças do WhatsApp para o Pix.", dbg }
      let pix = null
      try { pix = CP.getPIX() } catch (e) { dbg.erroGetPix = String(e && e.message || e).slice(0, 80) }
      dbg.pixSalva = !!pix
      if (pix) { dbg.tipoChave = String(pix.key_type); dbg.chavesPix = Object.keys(pix) }
      if (!pix) return { ok: false, erro: "Seu WhatsApp não tem uma chave Pix salva (WhatsApp Business > Pagamentos).", dbg }
      dbg.fns = Object.keys(SO).filter((k) => /Pix/i.test(k))
      const tentativas = [
        ["sendPixQuickReplyMessageAndDismissTryItPixKeyPromoBanner", [chat, pix]],
        ["sendPixQuickReplyMessageAndDismissTryItPixKeyPromoBanner", [chat]],
        ["sendPixKeyPaymentInfoMessage", [chat, pix]],
        ["sendPixKeyPaymentInfoMessage", [chat.id, pix]],
      ]
      dbg.erros = []
      for (const [nome, args] of tentativas) {
        const f = SO[nome]
        if (typeof f !== "function") { dbg.erros.push(nome + ": não existe"); continue }
        try {
          const r = await f.apply(SO, args)
          dbg.usou = nome + "(" + args.length + " args)"
          try { dbg.retorno = r && typeof r === "object" ? Object.keys(r).slice(0, 8) : String(r) } catch {}
          return { ok: true, dbg }
        } catch (e) {
          dbg.erros.push(nome + "(" + args.length + "): " + String(e && e.message || e).slice(0, 120))
        }
      }
      return { ok: false, erro: "O WhatsApp recusou o envio do Pix.", dbg }
    } catch (e) {
      dbg.excecao = String(e && e.stack || e).slice(0, 300)
      return { ok: false, erro: "O WhatsApp recusou o envio do Pix.", dbg }
    }
  }

  document.addEventListener("vcrm-req", (ev) => {
    let id = ev.detail
    let kind = "chat"
    let arg = null
    try { const d = JSON.parse(ev.detail); if (d && typeof d === "object") { id = d.id; kind = d.kind || "chat"; arg = d.arg } } catch {}
    const reply = (out) => document.dispatchEvent(new CustomEvent("vcrm-res", { detail: JSON.stringify({ id, ...out }) }))
    if (kind === "sendptt") { sendPtt(arg || {}).then(reply); return }
    if (kind === "qrlist") { reply(waQuickReplies()); return }
    if (kind === "pixdump") { reply(pixDump()); return }
    if (kind === "pixscan") { reply(pixScan()); return }
    if (kind === "sendpixkey") { sendPixKey(arg || {}).then(reply); return }
    if (kind === "sendpix") { sendPix(arg || {}).then(reply); return }
    if (kind === "msginfo") { reply(msgInfo(arg || {})); return }
    if (kind === "msgtypes") { reply(msgTypes(arg || {})); return }
    if (kind === "msgmedia") { msgMedia(arg || {}).then(reply); return }
    if (kind === "sendtext") { sendText(arg || {}).then(reply); return }
    if (kind === "chatstate") { chatState(arg || {}).then(reply); return }
    const out =
      kind === "scan" ? scan()
      : kind === "waiting" ? waiting((arg && arg.minMinutes) || 60, (arg && arg.maxHours) || 72)
      : kind === "open" ? openChat(String(arg || ""))
      : kind === "adinfo" ? adInfo()
      : answer()
    document.dispatchEvent(new CustomEvent("vcrm-res", { detail: JSON.stringify({ id, ...out }) }))
  })
})()
