"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Trash2, ArrowRight } from "lucide-react";
import { useShop, Empty } from "./shop";
import { money } from "@/lib/types";
export function CartPage() {
  const { cart, ready, busy, err, refresh, mutate } = useShop();
  const [remove, R] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (remove) dialog.current?.showModal();
    else dialog.current?.close();
  }, [remove]);
  const i = cart.items.find((s) => s.skuId === remove);
  return (
    <>
      <h1 className="rule pageTitle">购物车</h1>
      {err ? (
        <p className="notice">
          {err} <button onClick={refresh}>重新读取</button>
        </p>
      ) : !ready ? (
        <p role="status">正在整理购物车…</p>
      ) : !cart.items.length ? (
        <Empty
          title="购物车还是空的"
          description="从一盒番茄开始，挑选今天的食材。"
        />
      ) : (
        <div className="orderLayout">
          <section>
            <div className="listHead">
              <label>
                <input
                  type="checkbox"
                  checked={
                    cart.items.some((i) => i.availability === "available") &&
                    cart.items
                      .filter((i) => i.availability === "available")
                      .every((i) => i.selected)
                  }
                  disabled={busy}
                  onChange={(e) =>
                    mutate("cart/selection", "PATCH", {
                      version: cart.version,
                      selected: e.target.checked,
                    })
                  }
                />
                全选可购商品
              </label>
              <span>共 {cart.totalQty} 件</span>
            </div>
            {cart.items.map((s) => (
              <article className="cartRow" key={s.skuId}>
                <input
                  type="checkbox"
                  aria-label={"选择" + s.name + s.spec}
                  disabled={!s.stockQty || busy}
                  checked={s.selected}
                  onChange={(e) =>
                    mutate("cart/items/" + s.skuId, "PATCH", {
                      selected: e.target.checked,
                      version: cart.version,
                    })
                  }
                />
                <Link href={`/products/${s.productId}?sku=${s.skuId}`}>
                  <img src={s.imageUrl} alt={s.name} />
                </Link>
                <div>
                  <strong>{s.name}</strong>
                  <p className="muted">
                    {s.spec} · {money(s.priceCents)}/{s.unit}
                  </p>
                  {s.availability !== "available" && (
                    <small className="warning">
                      {s.stockQty ? `仅剩 ${s.stockQty} ${s.unit}` : "已售罄"}
                    </small>
                  )}
                  <div className="stepper">
                    <button
                      disabled={busy || s.quantity <= 1}
                      aria-label={"减少" + s.name}
                      onClick={() =>
                        mutate("cart/items/" + s.skuId, "PATCH", {
                          quantity: Math.min(
                            s.quantity - 1,
                            s.stockQty || s.quantity - 1,
                          ),
                          version: cart.version,
                        })
                      }
                    >
                      <Minus size={14} />
                    </button>
                    <span>{s.quantity}</span>
                    <button
                      disabled={busy || s.quantity >= s.stockQty}
                      aria-label={"增加" + s.name}
                      onClick={() =>
                        mutate("cart/items/" + s.skuId, "PATCH", {
                          quantity: s.quantity + 1,
                          version: cart.version,
                        })
                      }
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
                <div className="rowEnd">
                  <b>{money(s.subtotalCents)}</b>
                  <button
                    aria-label={"移除" + s.name}
                    className="iconBtn"
                    onClick={() => R(s.skuId)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            ))}
          </section>
          <aside className="summary">
            <h2>本次采购</h2>
            <div className="pair">
              <span>已选商品</span>
              <span>{cart.selectedQty} 件</span>
            </div>
            <div className="total">
              <span>合计</span>
              <b>{money(cart.selectedTotalCents)}</b>
            </div>
            {cart.canCheckout ? (
              <Link className="plum button" href="/checkout">
                去下单 <ArrowRight size={16} />
              </Link>
            ) : (
              <button className="plum button" disabled>
                去下单
              </button>
            )}
            <Link className="quiet" href="/products">
              继续挑选
            </Link>
          </aside>
        </div>
      )}
      <dialog ref={dialog} onCancel={() => R("")}>
        <h2>移除{i?.name}？</h2>
        <p>该规格将从购物车移除。</p>
        <div className="actions">
          <button onClick={() => R("")}>保留</button>
          <button
            className="plum"
            onClick={async () => {
              if (i)
                await mutate("cart/items/" + i.skuId, "DELETE", undefined, {
                  "If-Match": `"${cart.version}"`,
                });
              R("");
            }}
          >
            确认移除
          </button>
        </div>
      </dialog>
    </>
  );
}
