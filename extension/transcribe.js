// Transcrição de áudio: botão "Transcrever" embaixo de cada áudio que a cliente manda no WhatsApp Web.
// Caminho: a ponte (page-bridge.js) diz quais mensagens são áudio (msgtypes) e entrega o arquivo (msgmedia);
// o service worker (background.js) manda pra Groq com a sua chave (grátis, ~2.000 por dia).
// O texto fica salvo neste computador: abrir a conversa de novo não gasta outra transcrição.
// Tudo fica dentro desta função pra não misturar nomes com o content.js (os dois rodam no mesmo lugar).
;(() => {
  const BOX = "vcrm-tr"
  const STORE = "vcrmTranscripts"
  const MAX_SAVED = 400
  const VOICE = new Set(["ptt", "audio"])
  const KEY_URL = "https://console.groq.com/keys"
  const ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>'

  const types = new Map()    // data-id → { type, mine } (mine = mensagem sua)
  const tries = new Map()    // data-id → quantas vezes a ponte não achou a mensagem
  const asking = new Set()   // ids perguntados à ponte agora
  const busy = new Set()     // ids transcrevendo agora
  const errors = new Map()   // id → mensagem de erro
  const keyForm = new Map()  // id → aviso do formulário da chave ("" = sem aviso)
  let saved = {}             // id → { t: texto, at: quando }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

  // ── Ponte com a página (ids em texto pra nunca bater com os números do content.js) ──
  let seq = 0
  function bridge(kind, arg, timeoutMs) {
    return new Promise((resolve) => {
      const id = "tr-" + ++seq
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

  // ── Transcrições salvas neste computador ──
  async function loadSaved() {
    try { saved = (await chrome.storage.local.get(STORE))[STORE] || {} } catch { saved = {} }
  }
  async function remember(id, text) {
    saved[id] = { t: text, at: Date.now() }
    const ids = Object.keys(saved)
    if (ids.length > MAX_SAVED) {
      ids.sort((a, b) => saved[a].at - saved[b].at).slice(0, ids.length - MAX_SAVED).forEach((k) => delete saved[k])
    }
    try { await chrome.storage.local.set({ [STORE]: saved }) } catch {}
  }

  // ── Mensagens na tela ──
  function rows() {
    const main = document.querySelector("#main")
    if (!main) return []
    // só a mensagem de fora (a citação dentro de uma mensagem não conta)
    return [...main.querySelectorAll("[data-id]")].filter((el) => !el.parentElement || !el.parentElement.closest("[data-id]"))
  }
  // quem mandou vem da própria mensagem (a ponte); o começo do data-id ("false_") nem sempre existe mais
  async function classify(list) {
    const ids = list.map((r) => r.getAttribute("data-id")).filter((id) => id && !types.has(id) && !asking.has(id))
    if (!ids.length) return
    const batch = ids.slice(0, 80)
    batch.forEach((id) => asking.add(id))
    const r = await bridge("msgtypes", { ids: batch }, 4000)
    batch.forEach((id) => asking.delete(id))
    if (!r || !r.ok || !r.types) return
    for (const id of batch) {
      if (id in r.types) types.set(id, { type: String(r.types[id] || ""), mine: r.fromMe ? !!r.fromMe[id] : /^true_/.test(id) })
      else { const n = (tries.get(id) || 0) + 1; tries.set(id, n); if (n >= 5) types.set(id, { type: "", mine: true }) }
    }
  }

  /** O balão da mensagem: o primeiro pedaço da linha com fundo de verdade (a cor do balão). */
  function bubbleOf(row) {
    for (const el of row.querySelectorAll("div")) {
      if (el.closest(`.${BOX}`)) continue
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(getComputedStyle(el).backgroundColor)
      if (!m || (m[4] !== undefined && Number(m[4]) < 0.9)) continue
      const r = el.getBoundingClientRect()
      if (r.width > 120 && r.height > 30) return el
    }
    return null
  }

  function render(row) {
    const id = row.getAttribute("data-id") || ""
    let box = row.querySelector(`:scope > .${BOX}`)
    if (!box) {
      box = document.createElement("div")
      box.className = BOX
      box.dataset.id = id
      row.appendChild(box)
    }
    const s = saved[id]
    // fica embaixo do balão: o botão no meio dele, o texto da mesma largura
    const b = bubbleOf(row)
    if (b) {
      const br = b.getBoundingClientRect()
      const base = box.getBoundingClientRect().left - (parseFloat(box.style.marginLeft) || 0) // onde a caixa começa sem a margem
      box.style.marginLeft = Math.max(0, Math.round(br.left - base)) + "px"
      box.style.width = Math.round(s ? Math.max(br.width, 300) : br.width) + "px"
      box.style.justifyContent = s || keyForm.has(id) ? "flex-start" : "center"
    }

    const sig = s ? "t" + s.t.length + s.at : busy.has(id) ? "busy" : keyForm.has(id) ? "key" + keyForm.get(id) : errors.has(id) ? "err" + errors.get(id) : "btn"
    if (box.dataset.sig === sig) return
    box.dataset.sig = sig
    if (s) {
      box.innerHTML = `<div class="vcrm-tr-text" title="Transcrição do áudio">${ICON}<span>${s.t ? esc(s.t) : "<i>Não tem fala nesse áudio.</i>"}</span></div>`
    } else if (busy.has(id)) {
      box.innerHTML = `<button class="vcrm-tr-btn" disabled>${ICON}<span>Transcrevendo…</span></button>`
    } else if (keyForm.has(id)) {
      const aviso = keyForm.get(id)
      box.innerHTML =
        `<div class="vcrm-tr-key">` +
        `<span>${esc(aviso || "Para transcrever, cole aqui a sua chave da Groq (é grátis):")}</span>` +
        `<div class="vcrm-tr-keyrow"><input type="password" placeholder="gsk_..." autocomplete="off" spellcheck="false" />` +
        `<button class="vcrm-tr-go" data-tr="savekey">Salvar e transcrever</button></div>` +
        `<a href="${KEY_URL}" target="_blank" rel="noopener noreferrer">Pegar a chave na Groq</a>` +
        `<small>Se colar no lugar errado: clique no ícone da extensão (lá em cima no Chrome) e cole no campo "Chave da Groq".</small>` +
        `</div>`
    } else if (errors.has(id)) {
      box.innerHTML = `<div class="vcrm-tr-err"><span>${esc(errors.get(id))}</span><button class="vcrm-tr-btn" data-tr="go">${ICON}<span>Tentar de novo</span></button></div>`
    } else {
      box.innerHTML = `<button class="vcrm-tr-btn" data-tr="go" title="Transformar este áudio em texto">${ICON}<span>Transcrever</span></button>`
    }
  }

  function scan() {
    const list = rows()
    if (!list.length) return
    classify(list).then(() => {
      for (const row of rows()) {
        const id = row.getAttribute("data-id") || ""
        const info = types.get(id)
        if (info && !info.mine && VOICE.has(info.type)) render(row)
      }
    })
  }

  function friendly(res) {
    const st = res && res.status
    if (st === 429) return "Passou do limite grátis por agora. Tente de novo daqui a alguns minutos."
    if (st === 413) return "Esse áudio é grande demais para transcrever."
    if (!st) return "Não consegui falar com a Groq. Confira a internet e tente de novo."
    return `A Groq não conseguiu transcrever (erro ${st}). Tente de novo.`
  }

  async function transcribe(row, id) {
    errors.delete(id)
    keyForm.delete(id)
    // sem chave salva: pede a chave antes de baixar o áudio
    let hasKey = false
    try { hasKey = !!(await chrome.storage.local.get("groqKey")).groqKey } catch {}
    if (!hasKey) { keyForm.set(id, ""); return render(row) }
    busy.add(id)
    render(row)
    const med = await bridge("msgmedia", { id }, 40000)
    if (!med || !med.ok) {
      busy.delete(id)
      errors.set(id, (med && med.erro) || "Não consegui pegar esse áudio. Dê play nele uma vez e tente de novo.")
      return render(row)
    }
    let res = null
    try { res = await chrome.runtime.sendMessage({ type: "transcribe", base64: med.base64, mime: med.mime }) } catch { res = null }
    busy.delete(id)
    if (res && res.ok) {
      await remember(id, res.text)
    } else if (res && (res.error === "no_key" || res.status === 401)) {
      keyForm.set(id, res.status === 401 ? "Essa chave não funcionou. Confira e cole de novo:" : "")
    } else {
      errors.set(id, friendly(res))
    }
    render(row)
  }

  async function saveKey(row, id, value) {
    const key = String(value || "").trim()
    if (key.length < 20) { keyForm.set(id, "Essa chave parece incompleta. Cole a chave inteira (começa com gsk_):"); return render(row) }
    try { await chrome.storage.local.set({ groqKey: key }) } catch {}
    keyForm.delete(id)
    transcribe(row, id)
  }

  // O WhatsApp não reage a cliques e teclas dentro da caixinha da transcrição (link e campo funcionam normal)
  const inBox = (e) => e.target && e.target.closest && e.target.closest(`.${BOX}`)
  for (const ev of ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick", "contextmenu", "keyup", "keypress"]) {
    document.addEventListener(ev, (e) => { if (inBox(e)) e.stopPropagation() }, true)
  }
  // colar (Ctrl+V) no campo da chave: o WhatsApp não pode puxar pro campo de mensagem
  for (const ev of ["paste", "focusin", "focusout", "beforeinput", "input"]) {
    window.addEventListener(ev, (e) => { if (inBox(e)) e.stopImmediatePropagation() }, true)
  }
  window.addEventListener("keydown", (e) => { if (inBox(e) && e.ctrlKey) e.stopImmediatePropagation() }, true)
  // Enter no campo da chave salva (tratado aqui porque a tecla não chega até o campo)
  document.addEventListener("keydown", (e) => {
    const box = inBox(e)
    if (!box) return
    e.stopPropagation()
    if (e.key === "Enter" && e.target.matches && e.target.matches("input")) {
      e.preventDefault()
      if (box.parentElement && box.dataset.id) saveKey(box.parentElement, box.dataset.id, e.target.value)
    }
  }, true)

  // Cliques nos botões (um ouvinte só, pra todos os áudios)
  document.addEventListener("click", (e) => {
    const box = inBox(e)
    if (!box) return
    e.stopPropagation()
    const btn = e.target.closest("[data-tr]")
    if (!btn) return
    e.preventDefault()
    const row = box.parentElement
    const id = box.dataset.id
    if (!row || !id) return
    if (btn.dataset.tr === "go") transcribe(row, id)
    if (btn.dataset.tr === "savekey") saveKey(row, id, (box.querySelector("input") || {}).value)
  }, true)

  // O WhatsApp troca as mensagens da tela o tempo todo: olha de novo (no máximo a cada 0,4 s)
  let timer = null
  const schedule = () => {
    if (timer) return
    timer = setTimeout(() => { timer = null; try { scan() } catch (err) { console.warn("[Vision] transcrição:", err) } }, 400)
  }

  loadSaved().then(() => {
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true })
    schedule()
  })
})()
