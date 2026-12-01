import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { getAuthUser } from "@/lib/crm-auth"
import { normalizeCategory } from "@/lib/quick-replies"

const body = z.object({
  category: z.string().max(60).nullable(), // null = "Sem categoria"
  ids: z.array(z.string().min(1).max(60)).min(1).max(500),
})

// PUT /api/crm/quick-replies/order { category, ids: [...] }
// As mensagens ficam nessa categoria, nessa ordem (a primeira em cima). Serve pra arrumar a ordem
// dentro da categoria e pra levar uma mensagem pra outra categoria já no lugar certo.
export async function PUT(req: NextRequest) {
  const user = await getAuthUser(req)
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos" }, { status: 400 })
  let category = normalizeCategory(parsed.data.category)
  if (category === "SEM CATEGORIA") category = null
  if (category && category.length > 40) return NextResponse.json({ error: "Categoria com até 40 caracteres" }, { status: 400 })

  const ids = [...new Set(parsed.data.ids)]
  const owned = await prisma.quickReply.count({ where: { userId: user.id, id: { in: ids } } })
  if (owned !== ids.length) return NextResponse.json({ error: "Alguma mensagem não foi encontrada. Atualize a tela." }, { status: 404 })

  await prisma.$transaction(
    ids.map((id, position) => prisma.quickReply.update({ where: { id }, data: { category, position } })),
  )
  return NextResponse.json({ ok: true, category, count: ids.length })
}
