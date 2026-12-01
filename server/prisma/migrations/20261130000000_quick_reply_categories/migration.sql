-- Categorias das respostas rápidas (ordem escolhida e categorias vazias)
CREATE TABLE IF NOT EXISTS "quick_reply_categories" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quick_reply_categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "quick_reply_categories_userId_name_key" ON "quick_reply_categories"("userId", "name");

DO $$ BEGIN
  ALTER TABLE "quick_reply_categories" ADD CONSTRAINT "quick_reply_categories_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
