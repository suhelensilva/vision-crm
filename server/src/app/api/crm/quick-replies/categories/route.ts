import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { getAuthUser } from "@/lib/crm-auth"
import { normalizeCategory } from "@/lib/quick-replies"

/**
 * Categorias das respostas rápidas: a ordem escolhida (setas/arrastar), as categorias vazias e
 * excluir uma categoria. Usada pela extensão (token) e pelo painel (login).
 * "SEM CATEGORIA" não é uma categoria de verdade: fica sempre por último e não sai.
 */
const NO_CATEGORY = "SEM CATEGORIA"
const valid = (v: string | null): v is string => !!v && v.length <= 40 && v !== NO_CATEGORY

function list(userId: string) {
  return prisma.quickReplyCategory.findMany({
    where: { userId },
    orderBy: [{ position: "asc" }, { name: "asc" }],
    select: { name: true, position: true },
  })
}

// GET -> { categories: [{ name, position }] } na ordem escolhida
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req)
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  return NextResponse.json({ categories: await list(user.id) })
}

// POST { name } -> cria uma categoria (vazia), no fim da lista
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req)
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const parsed = z.object({ name: z.string().max(60) }).safeParse(await req.json().catch(() => null))
  const name = parsed.success ? normalizeCategory(parsed.data.name) : null
  if (!valid(name)) return NextResponse.json({ error: "Nome de categoria inválido (até 40 letras)." }, { status: 400 })
  const last = await prisma.quickReplyCategory.aggregate({ where: { userId: user.id }, _max: { position: true } })
  await prisma.quickReplyCategory.upsert({
    where: { userId_name: { userId: user.id, name } },
    update: {},
    create: { userId: user.id, name, position: (last._max.position ?? -1) + 1 },
  })
  return NextResponse.json({ categories: await list(user.id) }, { status: 201 })
}

// PUT { order: ["VENDAS", "PÓS-VENDA", ...] } -> nova ordem (as que não vierem vão pro fim)
export async function PUT(req: NextRequest) {
  const user = await getAuthUser(req)
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const parsed = z.object({ order: z.array(z.string().max(60)).max(300) }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos" }, { status: 400 })
  const names = [...new Set(parsed.data.order.map((n) => normalizeCategory(n)).filter(valid))]
  const rest = (await list(user.id)).map((c) => c.name).filter((n) => !names.includes(n))
  const all = [...names, ...rest]
  await prisma.$transaction(
    all.map((name, position) =>
      prisma.quickReplyCategory.upsert({
        where: { userId_name: { userId: user.id, name } },
        update: { position },
        create: { userId: user.id, name, position },
      }),
    ),
  )
  return NextResponse.json({ categories: await list(user.id) })
}

// DELETE ?name=VENDAS&mensagens=mover|apagar
//   mover  -> a categoria some e as mensagens dela vão para "Sem categoria"
//   apagar -> a categoria e as mensagens dela são apagadas (os arquivos vão junto)
export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req)
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const name = normalizeCategory(req.nextUrl.searchParams.get("name"))
  if (!valid(name)) return NextResponse.json({ error: "Categoria inválida." }, { status: 400 })
  const mode = req.nextUrl.searchParams.get("mensagens") === "apagar" ? "apagar" : "mover"
  const [replies] = await prisma.$transaction([
    mode === "apagar"
      ? prisma.quickReply.deleteMany({ where: { userId: user.id, category: name } })
      : prisma.quickReply.updateMany({ where: { userId: user.id, category: name }, data: { category: null } }),
    prisma.quickReplyCategory.deleteMany({ where: { userId: user.id, name } }),
  ])
  return NextResponse.json({ mode, count: replies.count, categories: await list(user.id) })
}
