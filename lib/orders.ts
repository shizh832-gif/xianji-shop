import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { PoolClient } from "pg";
import { cart, bump } from "./store";
import type { Cart, Recipient, Order } from "./types";
export class Fault extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
export const uuid = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);
export const hash = (v: string) => createHash("sha256").update(v).digest();
export const bad = (msg = "请检查提交的内容") =>
  new Fault(422, "INVALID_INPUT", msg);
export const changed = () =>
  new Fault(409, "CART_CHANGED", "购物车已更新，请重新核对。");
const stock = (id: string, qty: number, n: number) =>
  new Fault(409, "STOCK_CHANGED", `库存已变动，仅剩 ${n} 份。`, {
    skuId: id,
    requestedQty: qty,
    availableQty: n,
  });
export { stock };
function sign(v: string) {
  const k = process.env.QUOTE_SECRET;
  if (!k) throw Error("QUOTE_SECRET required");
  return createHmac("sha256", k).update(v).digest("base64url");
}
export function preview(id: string, state: Cart) {
  const chosen = state.items.filter((i) => i.selected);
  if (!chosen.length) throw new Fault(409, "EMPTY_SELECTION", "请先选择商品");
  for (const i of chosen)
    if (i.quantity > i.stockQty) throw stock(i.skuId, i.quantity, i.stockQty);
  const exp = Date.now() + 600000;
  const body = Buffer.from(
    JSON.stringify({
      id,
      version: state.version,
      exp,
      items: chosen.map((i) => [i.skuId, i.quantity, i.priceCents]),
    }),
  ).toString("base64url");
  return {
    quoteToken: body + "." + sign(body),
    expiresAt: new Date(exp).toISOString(),
    items: chosen,
    totalCents: state.selectedTotalCents,
  };
}
export function recipient(raw: Partial<Recipient> = {}) {
  const clean = (s: unknown) => (typeof s === "string" ? s.trim() : "");
  const r = {
    name: clean(raw?.name),
    phone: clean(raw?.phone),
    address: clean(raw?.address),
  };
  const fieldErrors: Record<string, string> = {};
  if (!r.name || r.name.length > 60)
    fieldErrors.name = "请填写收货人姓名（最多 60 字）";
  if (
    !/^[\d+()\s-]{6,20}$/.test(r.phone) ||
    r.phone.replace(/\D/g, "").length < 6
  )
    fieldErrors.phone = "请填写有效的联系电话";
  if (!r.address || r.address.length > 300)
    fieldErrors.address = "请填写详细收货地址（最多 300 字）";
  if (Object.keys(fieldErrors).length)
    throw new Fault(422, "INVALID_INPUT", "请补全收货信息", { fieldErrors });
  return r;
}
export async function submit(
  c: PoolClient,
  id: string,
  key: string,
  token: string,
  r: Recipient,
) {
  if (!uuid(key) || typeof token !== "string") throw bad();
  const digest = hash(JSON.stringify([token, r.name, r.phone, r.address]));
  const old = (
    await c.query(
      "SELECT id,order_no,total_cents,request_hash FROM orders WHERE guest_id=$1 AND idempotency_key=$2",
      [id, key],
    )
  ).rows[0];
  if (old) {
    if (!old.request_hash.equals(digest))
      throw new Fault(409, "KEY_REUSED", "本次提交内容已改变，请重新确认");
    return {
      status: 200,
      data: {
        orderId: old.id,
        orderNo: old.order_no,
        totalCents: Number(old.total_cents),
      },
    };
  }
  const [body, sig, ...rest] = token.split(".");
  const expected = sign(body);
  if (
    rest.length ||
    !sig ||
    Buffer.byteLength(sig) !== expected.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    throw new Fault(400, "INVALID_QUOTE", "报价无效");
  const q = JSON.parse(Buffer.from(body, "base64url").toString()) as {
    id: string;
    version: number;
    exp: number;
    items: [string, number, number][];
  };
  if (q.id !== id) throw new Fault(400, "INVALID_QUOTE", "报价无效");
  if (q.exp < Date.now())
    throw new Fault(409, "QUOTE_EXPIRED", "报价已到期，请再次核对");
  await c.query(
    "SELECT id FROM skus WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE",
    [q.items.map((i) => i[0])],
  );
  const st = await cart(c, id);
  for (const [sku, qty] of q.items) {
    const i = st.items.find((row) => row.skuId === sku);
    if (i && i.stockQty < qty) throw stock(sku, qty, i.stockQty);
  }
  const chosen = st.items.filter((i) => i.selected);
  if (
    st.version !== q.version ||
    chosen.length !== q.items.length ||
    chosen.some(
      (i, j) => i.skuId !== q.items[j][0] || i.quantity !== q.items[j][1],
    )
  )
    throw changed();
  const diffs = chosen.flatMap((i, j) =>
    i.priceCents === q.items[j][2]
      ? []
      : [
          {
            skuId: i.skuId,
            name: i.name,
            oldPriceCents: q.items[j][2],
            newPriceCents: i.priceCents,
          },
        ],
  );
  if (diffs.length)
    throw new Fault(409, "PRICE_CHANGED", "商品价格发生变化，请重新确认", {
      items: diffs,
      totalCents: st.selectedTotalCents,
    });
  const orderId = randomUUID(),
    orderNo = "F" + orderId.replaceAll("-", "");
  await c.query(
    "INSERT INTO orders(id,order_no,guest_id,idempotency_key,request_hash,total_cents,recipient_name,recipient_phone,recipient_address) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      orderId,
      orderNo,
      id,
      key,
      digest,
      st.selectedTotalCents,
      r.name,
      r.phone,
      r.address,
    ],
  );
  for (const i of chosen) {
    const result = await c.query(
      "UPDATE skus SET stock_qty=stock_qty-$2 WHERE id=$1 AND stock_qty>=$2",
      [i.skuId, i.quantity],
    );
    if (!result.rowCount) throw stock(i.skuId, i.quantity, 0);
    await c.query("INSERT INTO order_items VALUES($1,$2,$3,$4,$5,$6,$7)", [
      orderId,
      i.skuId,
      i.name,
      i.spec,
      i.unit,
      i.priceCents,
      i.quantity,
    ]);
  }
  await c.query(
    "DELETE FROM cart_items WHERE guest_id=$1 AND sku_id=ANY($2::uuid[])",
    [id, chosen.map((i) => i.skuId)],
  );
  await bump(c, id);
  return {
    status: 201,
    data: { orderId, orderNo, totalCents: st.selectedTotalCents },
  };
}
export async function orders(
  c: PoolClient,
  guest: string,
  id?: string,
): Promise<Order[]> {
  const data = (
    await c.query(
      `SELECT o.id AS "orderId",order_no AS "orderNo",created_at AS "createdAt",total_cents::float8 AS "totalCents",json_build_object('name',recipient_name,'phone',recipient_phone,'address',recipient_address) recipient,(SELECT json_agg(json_build_object('skuId',sku_id,'name',product_name,'spec',spec,'unit',unit,'priceCents',unit_price_cents,'quantity',quantity,'subtotalCents',quantity::bigint*unit_price_cents) ORDER BY sku_id) FROM order_items WHERE order_id=o.id) items FROM orders o WHERE guest_id=$1 AND ($2::uuid IS NULL OR o.id=$2) ORDER BY created_at DESC`,
      [guest, id ?? null],
    )
  ).rows;
  return data;
}
