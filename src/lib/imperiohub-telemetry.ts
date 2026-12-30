/**
 * Telemetria anônima de cliques para o ImperioHub Admin (POST /api/ingest/click).
 * Roda em paralelo ao Meta Pixel, nunca lança erro nem atrasa a navegação.
 * LGPD: não incluir IP, User-Agent, cookies, e-mail ou outro dado pessoal no payload.
 */
const CLICK_URL = process.env.NEXT_PUBLIC_IMPERIOHUB_CLICK_URL?.trim();

/** Slug cadastrado no ImperioHub Admin (prisma/seed.ts). */
const PROJECT_SLUG = "imperio-achados";
const DEDUPE_MS = 400;
/** A API rejeita (400) preços a partir deste valor. */
const PRICE_LIMIT = 1e8;

const HUB_STORES = [
  "kabum",
  "amazon",
  "aliexpress",
  "shopee",
  "mercadolivre",
  "magalu",
] as const;

export type HubStore = (typeof HUB_STORES)[number] | "other";
export type HubEventType = "offer" | "coupon" | "vip_group" | "guide_cta";

const STORE_ALIASES = new Map<string, HubStore>([
  ["amzn", "amazon"],
  ["ali", "aliexpress"],
  ["mercadolibre", "mercadolivre"],
  ["meli", "mercadolivre"],
  ["ml", "mercadolivre"],
  ["magazineluiza", "magalu"],
]);

export interface HubClick {
  eventType: HubEventType;
  /** Nome, slug ou domínio da loja; sem loja (ex.: grupo VIP), vai como "other". */
  store?: string | null;
  itemId?: string | null;
  itemTitle?: string | null;
  price?: number | null;
}

/** Converte nome ou domínio da loja para os valores aceitos pelo ImperioHub. */
export function normalizeStore(raw?: string | null): HubStore {
  const key = (raw ?? "")
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const alias = STORE_ALIASES.get(key);
  if (alias) return alias;
  if (key.includes("mercadolibre")) return "mercadolivre";
  if (key.includes("magazineluiza")) return "magalu";
  return HUB_STORES.find((store) => key.includes(store)) ?? "other";
}

/** Corta no limite da API sem deixar meio emoji no fim; vazio vira undefined (omitido no JSON). */
function clip(value: string | null | undefined, max: number) {
  const text = value?.trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, "");
  return text || undefined;
}

let lastKey = "";
let lastAt = 0;

/** Evita envio duplicado do mesmo clique quando há handlers aninhados. */
function isDuplicate(key: string) {
  const now = Date.now();
  const duplicate = key === lastKey && now - lastAt < DEDUPE_MS;
  if (!duplicate) {
    lastKey = key;
    lastAt = now;
  }
  return duplicate;
}

/** Envia o clique em fire-and-forget. Sem a URL configurada, não faz nada. */
export function trackHubClick({ eventType, store, itemId, itemTitle, price }: HubClick) {
  if (!CLICK_URL || typeof window === "undefined") return;

  try {
    if (isDuplicate(`${eventType}:${itemId ?? itemTitle ?? ""}`)) return;

    const validPrice =
      typeof price === "number" && price > 0 && price < PRICE_LIMIT;

    const body = JSON.stringify({
      projectSlug: PROJECT_SLUG,
      store: normalizeStore(store),
      eventType,
      itemId: clip(itemId, 128),
      itemTitle: clip(itemTitle, 140),
      price: validPrice ? price : undefined,
      sourcePath: clip(window.location.pathname, 160),
      utmSource: clip(
        new URLSearchParams(window.location.search).get("utm_source"),
        64,
      ),
    });

    // text/plain evita o preflight CORS.
    const type = "text/plain;charset=UTF-8";
    if (navigator.sendBeacon?.(CLICK_URL, new Blob([body], { type }))) return;

    fetch(CLICK_URL, {
      method: "POST",
      headers: { "Content-Type": type },
      body,
      keepalive: true,
      mode: "cors",
    }).catch(() => {});
  } catch {
    // Telemetria nunca pode afetar o clique do usuário.
  }
}
