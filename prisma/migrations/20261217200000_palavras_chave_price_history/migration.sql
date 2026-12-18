-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "highest_price" DECIMAL(10,2),
ADD COLUMN     "lowest_price" DECIMAL(10,2),
ADD COLUMN     "lowest_price_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "price_history" (
    "id" BIGSERIAL NOT NULL,
    "offer_id" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "palavras_chave" (
    "id" TEXT NOT NULL,
    "termo" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "categoria" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "palavras_chave_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "price_history_offer_id_recorded_at_idx" ON "price_history"("offer_id", "recorded_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "palavras_chave_termo_key" ON "palavras_chave"("termo");

-- AddForeignKey
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

