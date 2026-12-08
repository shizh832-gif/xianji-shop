import { Pool, type PoolClient } from "pg";
import type { Sku, CartItem, Cart, Category } from "./types";
const g = globalThis as typeof globalThis & { groceryPool?: Pool };
export function pool() {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL is required");
  return (g.groceryPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 8,
  }));
}
async function attempt<T>(work: (c: PoolClient) => Promise<T>) {
  const c = await pool().connect();
  try {
    await c.query("BEGIN");
    const result = await work(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export const fields = `s.id AS "skuId",p.id AS "productId",p.category_id AS "categoryId",p.name,p.image_url AS "imageUrl",s.spec,s.unit,s.price_cents AS "priceCents",CASE WHEN s.is_listed THEN s.stock_qty ELSE 0 END AS "stockQty"`;
const catalog = `FROM skus s JOIN products p ON p.id=s.product_id`;
export async function home() {
  const [cat, rec] = await Promise.all([
    pool().query<Category>(
      "SELECT id,name FROM categories ORDER BY sort_order,id",
    ),
    pool().query<Sku>(
      `SELECT ${fields} ${catalog} WHERE s.is_listed AND s.recommend_rank IS NOT NULL ORDER BY s.recommend_rank,s.id`,
    ),
  ]);
  return { categories: cat.rows, recommended: rec.rows };
}
export async function catalogPage(
  category: string | null,
  limit: number,
  cursor: string | null,
) {
  const rows = (
    await pool().query<Sku & { sort: number }>(
      `SELECT ${fields},p.sort_order AS sort ${catalog} WHERE s.is_listed AND ($1::uuid IS NULL OR p.category_id=$1) AND ($2::uuid IS NULL OR (p.sort_order,s.id)>(SELECT p2.sort_order,s2.id FROM skus s2 JOIN products p2 ON p2.id=s2.product_id WHERE s2.id=$2)) ORDER BY p.sort_order,s.id LIMIT $3`,
      [category, cursor, limit + 1],
    )
  ).rows;
  return {
    items: rows.slice(0, limit),
    nextCursor: rows.length > limit ? rows[limit - 1].skuId : null,
  };
}
export async function variants(id: string) {
  return (
    await pool().query<Sku>(
      `SELECT ${fields} ${catalog} WHERE p.id=$1 AND s.is_listed ORDER BY s.recommend_rank NULLS LAST,s.id`,
      [id],
    )
  ).rows;
}
export async function bump(c: PoolClient, id: string) {
  await c.query("UPDATE guests SET cart_version=cart_version+1 WHERE id=$1", [
    id,
  ]);
}
export async function cart(c: PoolClient, id: string): Promise<Cart> {
  const reset = await c.query(
    "UPDATE cart_items i SET selected=false FROM skus s WHERE i.guest_id=$1 AND i.sku_id=s.id AND i.selected AND (NOT s.is_listed OR s.stock_qty=0)",
    [id],
  );
  if (reset.rowCount) await bump(c, id);
  const version = Number(
    (await c.query("SELECT cart_version FROM guests WHERE id=$1", [id])).rows[0]
      .cart_version,
  );
  const items = (
    await c.query<CartItem>(
      `SELECT ${fields},i.quantity,i.selected ${catalog} JOIN cart_items i ON i.sku_id=s.id WHERE i.guest_id=$1 ORDER BY p.sort_order,s.id`,
      [id],
    )
  ).rows.map((i) => ({
    ...i,
    subtotalCents: i.quantity * i.priceCents,
    availability:
      i.stockQty === 0
        ? "soldOut"
        : i.quantity > i.stockQty
          ? "insufficient"
          : "available",
  }));
  const chosen = items.filter((i) => i.selected);
  return {
    version,
    items,
    totalQty: items.reduce((s, i) => s + i.quantity, 0),
    selectedQty: chosen.reduce((s, i) => s + i.quantity, 0),
    selectedTotalCents: chosen.reduce((s, i) => s + i.subtotalCents, 0),
    canCheckout:
      chosen.length > 0 && chosen.every((i) => i.availability === "available"),
  };
}

export async function transaction<T>(work: (c: PoolClient) => Promise<T>) {
  for (let n = 0; ; n++) {
    try {
      return await attempt(work);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (n >= 2 || !["40001", "40P01"].includes(code ?? "")) throw e;
      await new Promise((r) => setTimeout(r, 15 * (n + 1)));
    }
  }
}
