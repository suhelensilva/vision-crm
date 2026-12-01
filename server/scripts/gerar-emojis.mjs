// Gera a lista de emojis do CRM (os mesmos que o WhatsApp aceita), pra extensão e pro painel web.
// Uso, na pasta server:  node scripts/gerar-emojis.mjs
// Escreve: extension/emoji-data.js e server/src/lib/emoji.ts (não edite esses dois à mão).
//
// Só entra emoji "oficial" (RGI do Unicode, conferido pelo próprio Node) e até a versão 15.0,
// que todo WhatsApp mostra. Tons de pele ficam de fora (o WhatsApp mostra o amarelo padrão).
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const root = path.resolve(server, "..")

const GROUPS = [
  { id: "carinhas", icon: "😀", label: "Carinhas", list: `
😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 🫠 😉 😊 😇 🥰 😍 🤩 😘 😗 ☺️ 😚 😙 🥲 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🫢 🫣 🤫 🤔 🫡
🤐 🤨 😐 😑 😶 🫥 😶‍🌫️ 😏 😒 🙄 😬 😮‍💨 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 😵‍💫 🤯 🤠 🥳 🥸
😎 🤓 🧐 😕 🫤 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿
💀 ☠️ 💩 🤡 👹 👺 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 🙈 🙉 🙊 💋 💯 💢 💥 💫 💦 💨 🕳️ 💬 💭 🗯️ 💤` },
  { id: "pessoas", icon: "👋", label: "Gestos e pessoas", list: `
👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 🫵 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️
💅 🤳 💪 🦾 🦵 🦶 👂 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 👅 👄 🫦 👶 🧒 👦 👧 🧑 👱 👨 🧔 👩 👱‍♀️ 🧓 👴 👵
🙍‍♀️ 🙎‍♀️ 🙅‍♀️ 🙆‍♀️ 💁‍♀️ 🙋‍♀️ 🧏‍♀️ 🙇‍♀️ 🤦‍♀️ 🤷‍♀️ 🙅 🙆 💁 🙋 🙇 🤦 🤷
👩‍⚕️ 👩‍🎓 👩‍🏫 👩‍💻 👩‍💼 👩‍🍳 👩‍🎨 👩‍🔬 👮 🕵️ 💂 👷 🤴 👸 👳 🧕 🤵 👰 🤰 🤱 👼 🎅 🤶 🦸‍♀️ 🦹‍♀️
🧙‍♀️ 🧚‍♀️ 🧛‍♀️ 🧜‍♀️ 🧝‍♀️ 🧞‍♀️ 🧟 💆‍♀️ 💇‍♀️ 🚶‍♀️ 🧍‍♀️ 🧎‍♀️ 🏃‍♀️ 💃 🕺 👯‍♀️ 🧖‍♀️ 🧘‍♀️ 🛀
👭 👫 👬 💏 💑 👪 🗣️ 👤 👥 🫂 👣` },
  { id: "amor", icon: "❤️", label: "Amor", list: `
❤️ 🧡 💛 💚 💙 💜 🩷 🩵 🩶 🖤 🤍 🤎 💔 ❤️‍🔥 ❤️‍🩹 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💌 💋 😍 🥰 😘 😻 🫶
💏 💑 👩‍❤️‍👨 👩‍❤️‍👩 👨‍❤️‍👨 👩‍❤️‍💋‍👨 💍 💐 🌹 🥀 🌷 💒 🎀 🍫 🥂 🍾` },
  { id: "mistico", icon: "🔮", label: "Místico", list: `
🔮 ✨ 🌙 🌛 🌜 🌝 🌚 🌕 🌖 🌗 🌘 🌑 🌒 🌓 🌔 ⭐ 🌟 💫 🌠 ☀️ 🌞 🪐 🌌 🌈 🕯️ 🧿 🃏 🎴 💎 🪄 🧙‍♀️ 🧚‍♀️ 🦋 🪶
🕊️ 🍀 🌿 🪷 🌸 🌺 🔥 💧 🌊 ⚡ ♾️ ⏳ ⌛ 🗝️ 🔑 🙏 🧘‍♀️ 💆‍♀️
♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ♐ ♑ ♒ ♓ ⛎` },
  { id: "natureza", icon: "🌿", label: "Natureza", list: `
🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐻‍❄️ 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🪱 🐛 🦋 🐌 🐞
🐜 🪰 🪲 🦗 🕷️ 🦂 🐢 🐍 🦎 🐙 🦑 🦐 🦞 🦀 🐡 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🦍 🐘 🦛 🦏 🐪 🦒 🦘
🐃 🐂 🐄 🐎 🐖 🐏 🐑 🦙 🐐 🦌 🐕 🐩 🐈 🐈‍⬛ 🐓 🦃 🦚 🦜 🦢 🦩 🕊️ 🐇 🦝 🦨 🦡 🦫 🦦 🦥 🐁 🐀 🐿️ 🦔
🌵 🎄 🌲 🌳 🌴 🪵 🌱 🌿 ☘️ 🍀 🎍 🪴 🎋 🍃 🍂 🍁 🍄 🐚 🪨 🌾 💐 🌷 🌹 🥀 🪷 🌺 🌸 🌼 🌻
🌎 🌍 🌏 ☄️ 🌪️ 🌤️ ⛅ 🌥️ ☁️ 🌦️ 🌧️ ⛈️ 🌩️ 🌨️ ❄️ ☃️ ⛄ 🌬️ ☔ ☂️ 🌫️` },
  { id: "comidas", icon: "🍔", label: "Comidas", list: `
🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶️ 🫑 🌽 🥕 🫒 🧄 🧅 🥔 🍠
🥐 🥯 🍞 🥖 🥨 🧀 🥚 🍳 🧈 🥞 🧇 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🫓 🥪 🥙 🧆 🌮 🌯 🫔 🥗 🥘 🫕 🥫 🍝 🍜
🍲 🍛 🍣 🍱 🥟 🦪 🍤 🍙 🍚 🍘 🍥 🥠 🥮 🍢 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🌰 🥜 🍯
🥛 🍼 🫖 ☕ 🍵 🧃 🥤 🧋 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🧉 🍾 🧊 🥄 🍴 🍽️ 🥣 🥡 🥢 🧂` },
  { id: "atividades", icon: "⚽", label: "Atividades", list: `
⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🥏 🎱 🪀 🏓 🏸 🏒 🏑 🥍 🏏 🪃 🥅 ⛳ 🪁 🏹 🎣 🤿 🥊 🥋 🎽 🛹 🛼 🛷 ⛸️ 🥌 🎿 ⛷️ 🏂
🪂 🏋️ 🤸 🤺 ⛹️ 🤾 🏌️ 🏇 🧘 🏄 🏊 🤽 🚣 🧗 🚵 🚴 🏆 🥇 🥈 🥉 🏅 🎖️ 🏵️ 🎗️ 🎫 🎟️ 🎪 🤹 🎭 🩰 🎨
🎬 🎤 🎧 🎼 🎹 🥁 🪘 🎷 🎺 🪗 🎸 🪕 🎻 🎲 ♟️ 🎯 🎳 🎮 🎰 🧩 🎉 🎊 🎈 🎁 🎀 🪅 🪆` },
  { id: "viagens", icon: "🚗", label: "Viagens", list: `
🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚐 🛻 🚚 🚛 🚜 🛴 🚲 🛵 🏍️ 🛺 🚨 🚔 🚍 🚘 🚖 🚡 🚠 🚟 🚃 🚋 🚞 🚝 🚄 🚅
🚈 🚂 🚆 🚇 🚊 🚉 ✈️ 🛫 🛬 🛩️ 💺 🛰️ 🚀 🛸 🚁 🛶 ⛵ 🚤 🛥️ 🛳️ ⛴️ 🚢 ⚓ ⛽ 🚧 🚦 🚥 🚏 🗺️ 🗿 🗽 🗼
🏰 🏯 🏟️ 🎡 🎢 🎠 ⛲ ⛱️ 🏖️ 🏝️ 🏜️ 🌋 ⛰️ 🏔️ 🗻 🏕️ ⛺ 🛖 🏠 🏡 🏘️ 🏚️ 🏗️ 🏭 🏢 🏬 🏣 🏤 🏥 🏦 🏨
🏪 🏫 🏩 💒 🏛️ ⛪ 🕌 🕍 🛕 🕋 ⛩️ 🗾 🎑 🏞️ 🌅 🌄 🌠 🎇 🎆 🌇 🌆 🏙️ 🌃 🌌 🌉 🌁` },
  { id: "objetos", icon: "💡", label: "Objetos", list: `
⌚ 📱 📲 💻 ⌨️ 🖥️ 🖨️ 🖱️ 🕹️ 💽 💾 💿 📀 📼 📷 📸 📹 🎥 📽️ 🎞️ 📞 ☎️ 📟 📠 📺 📻 🎙️ 🧭 ⏱️ ⏲️ ⏰ 🕰️
📡 🔋 🔌 💡 🔦 🕯️ 🪔 🧯 💸 💵 💴 💶 💷 🪙 💰 💳 💎 ⚖️ 🪜 🧰 🪛 🔧 🔨 🛠️ ⛏️ 🪚 🔩 ⚙️ 🧱 ⛓️ 🧲
🧨 🪓 🔪 🛡️ 🏺 🔮 🧿 💈 ⚗️ 🔭 🔬 🩹 🩺 💊 💉 🩸 🧬 🦠 🧫 🧪 🌡️ 🧹 🧺 🧻 🚽 🚿 🛁 🧼 🪥 🪒 🧽 🧴
🛎️ 🔑 🗝️ 🚪 🪑 🛋️ 🛏️ 🧸 🖼️ 🪞 🪟 🛍️ 🛒 🎁 🎈 🎏 🎀 🪄 🎊 🎉 🏮 🎐 🧧 ✉️ 📩 📨 📧 💌 📥 📤 📦 🏷️
📪 📫 📬 📭 📮 📜 📃 📄 📑 🧾 📊 📈 📉 🗒️ 🗓️ 📆 📅 🗑️ 📇 🗃️ 📋 📁 📂 🗂️ 🗞️ 📰 📓 📔 📒 📕 📗 📘
📙 📚 📖 🔖 🧷 🔗 📎 🖇️ 📐 📏 🧮 📌 📍 ✂️ 🖊️ 🖋️ ✒️ 🖌️ 🖍️ 📝 ✏️ 🔍 🔎 🔏 🔐 🔒 🔓` },
  { id: "simbolos", icon: "🔣", label: "Símbolos", list: `
✅ ☑️ ✔️ ❌ ❎ ⭕ 🛑 ⛔ 🚫 📛 ❗ ❕ ❓ ❔ ‼️ ⁉️ ⚠️ 🔞 📵 🚭 ♻️ 🔰 🔱 ⚜️ 〽️ ✳️ ❇️ ✴️ 💠 🌀 Ⓜ️ 🆗 🆕 🆓 🆒 🆙
🆘 🆚 🆔 🅰️ 🅱️ 🆎 🆑 🅾️ 🅿️ ℹ️ 🔤 🔡 🔠 🔢 #️⃣ *️⃣ 0️⃣ 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ 6️⃣ 7️⃣ 8️⃣ 9️⃣ 🔟 ➕ ➖ ➗ ✖️ 🟰 ♾️ 💲 💱
™️ ©️ ®️ 〰️ ➰ ➿ 🔚 🔙 🔛 🔝 🔜 ▶️ ⏸️ ⏯️ ⏹️ ⏺️ ⏭️ ⏮️ ⏩ ⏪ ⏫ ⏬ ◀️ 🔼 🔽 ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ↙️ ↖️ ↕️ ↔️
↪️ ↩️ ⤴️ ⤵️ 🔀 🔁 🔂 🔄 🔃 🎵 🎶 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 🟫 ⬛ ⬜ 🔺 🔻 🔸 🔹 🔶 🔷
🔳 🔲 ▪️ ▫️ ◾ ◽ ◼️ ◻️ 🔈 🔇 🔉 🔊 🔔 🔕 📣 📢 ♠️ ♣️ ♥️ ♦️ 🕐 🕑 🕒 🕓 🕔 🕕 🕖 🕗 🕘 🕙 🕚 🕛
☮️ ✝️ ☪️ 🕉️ ☸️ ✡️ 🔯 🕎 ☯️ ☦️ 🛐 ⚛️ ☢️ ☣️ 📴 📳 🈶 🈚 🈸 🈺 🈷️ 💮 🉐 ㊙️ ㊗️ 🈴 🈵 🈹 🈲 🉑 🈯 🈳 🈂️ 🈁 💹
🏧 🚾 ♿ 🛗 🛂 🛃 🛄 🛅 🚹 🚺 🚼 ⚧️ 🚻 🚮 🎦 📶 🌐 🚸 🚷 🚯 🚳 🚱` },
]

// Bandeiras: todas as oficiais, com o nome do país em português (o Brasil primeiro)
const RGI = /^\p{RGI_Emoji}$/v
const regional = (cc) => String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
const names = new Intl.DisplayNames(["pt-BR"], { type: "region" })
const NEWER = new Set(["CQ"]) // Sark: Emoji 16.0 (2024), muito celular ainda não mostra
const flags = []
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
  const cc = String.fromCharCode(a, b)
  if (NEWER.has(cc)) continue
  const f = regional(cc)
  if (RGI.test(f)) flags.push([f, names.of(cc) || cc])
}
flags.sort((x, y) => (x[1] === "Brasil" ? -1 : y[1] === "Brasil" ? 1 : x[1].localeCompare(y[1], "pt-BR")))
const special = [["🏳️", "Bandeira branca"], ["🏴", "Bandeira preta"], ["🏁", "Bandeira quadriculada"], ["🚩", "Bandeira vermelha"], ["🏳️‍🌈", "Bandeira do arco-íris"], ["🏳️‍⚧️", "Bandeira trans"], ["🏴‍☠️", "Bandeira pirata"]]
const groups = GROUPS.map((g) => ({ id: g.id, icon: g.icon, label: g.label, list: g.list.trim().split(/\s+/) }))
groups.push({
  id: "bandeiras", icon: "🏳️", label: "Bandeiras", note: "No computador algumas aparecem como letras; no WhatsApp viram a bandeira.",
  list: [...special, ...flags].map((x) => x[0]), titles: [...special, ...flags].map((x) => x[1]),
})

// Confere: só emoji oficial, sem repetir dentro da mesma categoria
let bad = 0
for (const g of groups) {
  const seen = new Set()
  for (const e of g.list) {
    if (!RGI.test(e)) { console.log(`NÃO É EMOJI OFICIAL em ${g.id}:`, e, [...e].map((c) => c.codePointAt(0).toString(16)).join(" ")); bad++ }
    if (seen.has(e)) { console.log(`REPETIDO em ${g.id}:`, e); bad++ }
    seen.add(e)
  }
}
if (bad) { console.log(bad + " problema(s). Nada foi gravado."); process.exit(1) }

const data = groups.map((g) => ({ id: g.id, icon: g.icon, label: g.label, ...(g.note ? { note: g.note } : {}), list: g.list.join(" "), ...(g.titles ? { titles: g.titles } : {}) }))
const json = JSON.stringify(data, null, 1)
const head = "// Emojis que o WhatsApp aceita, por categoria. GERADO por server/scripts/gerar-emojis.mjs: não edite à mão.\n"
fs.writeFileSync(path.join(root, "extension", "emoji-data.js"), head + "const VCRM_EMOJI = " + json + "\n", "utf8")
fs.writeFileSync(path.join(server, "src", "lib", "emoji.ts"), head +
  "export type EmojiGroup = { id: string; icon: string; label: string; note?: string; list: string; titles?: string[] }\n\n" +
  "export const EMOJI_GROUPS: EmojiGroup[] = " + json + "\n", "utf8")
const total = groups.reduce((n, g) => n + g.list.length, 0)
console.log(`ok: ${total} emojis em ${groups.length} categorias (${flags.length} bandeiras de países)`)
