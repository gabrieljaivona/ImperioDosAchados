// Destino no site: src/app/api/revalidate/route.ts
// Portado do Landing_Page_ImperioTechLabs, sem o `?secret=` na URL (token em
// query string acaba em log de proxy/CDN; o bot sempre manda Bearer).
import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { COUPONS_TAG, PRODUCTS_TAG } from "@/lib/cache-tags";

/**
 * Webhook do bot Python: chamado depois que ele grava ofertas direto no Neon,
 * para o site refletir as mudanças sem esperar os 300 s do cache.
 *
 *   POST /api/revalidate
 *   Authorization: Bearer <SITE_API_TOKEN>
 *
 * Corpo opcional: {"tags": ["products"]} revalida só essas tags.
 * Sem corpo, revalida "products" e "coupons".
 */

export const dynamic = "force-dynamic";

const ALLOWED_TAGS = [PRODUCTS_TAG, COUPONS_TAG] as const;
type AllowedTag = (typeof ALLOWED_TAGS)[number];

const MAX_BODY_BYTES = 1024;

function sha256(value: string) {
  return createHash("sha256").update(value).digest();
}

/** Comparação em tempo constante (hash antes para igualar o tamanho dos buffers). */
function tokenMatches(received: string, expected: string) {
  return timingSafeEqual(sha256(received), sha256(expected));
}

function receivedToken(req: NextRequest) {
  const header = req.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}

function isAllowedTag(tag: unknown): tag is AllowedTag {
  return typeof tag === "string" && (ALLOWED_TAGS as readonly string[]).includes(tag);
}

/** Lê `tags` do corpo, se houver. `null` = corpo inválido ou grande demais. */
async function requestedTags(req: NextRequest): Promise<AllowedTag[] | null> {
  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) return null;

  const raw = (await req.text()).trim();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return null;
  if (!raw) return [...ALLOWED_TAGS];

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }

  const tags = (body as { tags?: unknown } | null)?.tags;
  if (tags === undefined) return [...ALLOWED_TAGS];
  if (!Array.isArray(tags) || tags.length === 0 || !tags.every(isAllowedTag)) return null;
  return [...new Set(tags)];
}

const noStore = { "Cache-Control": "no-store" };

export async function POST(req: NextRequest) {
  const expected = process.env.SITE_API_TOKEN;
  if (!expected) {
    console.error("[api/revalidate] SITE_API_TOKEN não configurado");
    return NextResponse.json(
      { revalidated: false, error: "Revalidação não configurada" },
      { status: 500, headers: noStore }
    );
  }

  if (!tokenMatches(receivedToken(req), expected)) {
    return NextResponse.json(
      { revalidated: false, error: "Não autorizado" },
      { status: 401, headers: noStore }
    );
  }

  const tags = await requestedTags(req);
  if (!tags) {
    return NextResponse.json(
      {
        revalidated: false,
        error: `Corpo inválido. Use {"tags": [${ALLOWED_TAGS.map((t) => `"${t}"`).join(", ")}]} ou envie sem corpo.`,
      },
      { status: 400, headers: noStore }
    );
  }

  // expire: 0 → a próxima visita já busca do banco (sem servir o cache antigo),
  // que é o "instantâneo" que o bot espera. Com "max", o primeiro visitante
  // ainda veria a versão antiga enquanto a nova carrega em segundo plano.
  for (const tag of tags) revalidateTag(tag, { expire: 0 });

  return NextResponse.json({ revalidated: true, tags, now: Date.now() }, { headers: noStore });
}
