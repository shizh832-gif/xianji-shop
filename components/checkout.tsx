"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ChevronLeft } from "lucide-react";
import { api, ApiError, useShop } from "./shop";
import { money, type Quote, type Recipient, type Cart } from "@/lib/types";
function newSubmissionKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Private LAN HTTP still provides getRandomValues on browsers without randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}
const initial = { name: "", phone: "", address: "" };
type Attempt = { key: string; quoteToken: string; recipient: Recipient };
export function Checkout() {
  const { ready, err, refresh } = useShop();
  const router = useRouter();
  const [quote, Q] = useState<Quote | null>(null),
    [r, R] = useState<Recipient>(initial),
    [errors, E] = useState<Record<string, string>>({}),
    [notice, N] = useState(""),
    [busy, B] = useState(false),
    [attempt, A] = useState<Attempt | null>(null);
  const lock = useRef(false),
    loaded = useRef(false);
  async function load() {
    try {
      const c = await api<Cart>("cart");
      const q = await api<Quote>("checkout/preview", "POST", {
        version: c.version,
      });
      Q(q);
    } catch (e) {
      Q(null);
      N(e instanceof Error ? e.message : "无法获取报价");
    }
  }
  useEffect(() => {
    if (!ready || loaded.current) return;
    loaded.current = true;
    try {
      const form = sessionStorage.getItem("fresh.draft"),
        pending = sessionStorage.getItem("fresh.attempt");
      if (form) R(JSON.parse(form));
      if (pending) {
        const a: Attempt = JSON.parse(pending);
        A(a);
        R(a.recipient);
        N("上次提交结果待确认，可按原内容重试。");
      }
    } catch {}
    void load();
  }, [ready]);
  function edit(k: keyof Recipient, v: string) {
    const data = { ...r, [k]: v };
    R(data);
    sessionStorage.setItem("fresh.draft", JSON.stringify(data));
    E({ ...errors, [k]: "" });
  }
  async function send(e: FormEvent) {
    e.preventDefault();
    if (lock.current || (!quote && !attempt)) return;
    lock.current = true;
    B(true);
    N("");
    const a = attempt ?? {
      key: newSubmissionKey(),
      quoteToken: quote!.quoteToken,
      recipient: r,
    };
    A(a);
    sessionStorage.setItem("fresh.attempt", JSON.stringify(a));
    try {
      const o = await api<{ orderId: string }>(
        "orders",
        "POST",
        { quoteToken: a.quoteToken, recipient: a.recipient },
        { "Idempotency-Key": a.key },
      );
      sessionStorage.removeItem("fresh.draft");
      sessionStorage.removeItem("fresh.attempt");
      await refresh();
      router.replace("/orders/" + o.orderId + "?submitted=1");
    } catch (e) {
      if (e instanceof ApiError && e.code !== "RETRY_LATER") {
        A(null);
        sessionStorage.removeItem("fresh.attempt");
        if (e.code === "INVALID_INPUT") {
          E(e.details.fieldErrors ?? {});
          N(e.message);
        } else if (e.code === "PRICE_CHANGED") {
          const diffs = e.details.items as {
            name: string;
            oldPriceCents: number;
            newPriceCents: number;
          }[];
          N(
            diffs
              .map(
                (i) =>
                  `${i.name} ${money(i.oldPriceCents)} → ${money(i.newPriceCents)}`,
              )
              .join("，") +
              `。新合计 ${money(e.details.totalCents)}，请核对后再次提交。`,
          );
          await load();
        } else if (e.code === "QUOTE_EXPIRED") {
          N(e.message);
          await load();
        } else {
          Q(null);
          N(e.message);
          await refresh();
        }
      } else {
        N("提交结果待确认，请用原内容重试。");
      }
    } finally {
      B(false);
      lock.current = false;
    }
  }
  return (
    <>
      <Link className="back" href="/cart">
        <ChevronLeft size={16} />
        返回购物车
      </Link>
      <h1 className="rule">确认订单</h1>
      {(notice || err) && (
        <p role="alert" className="notice">
          {notice || err}
        </p>
      )}
      {!quote && !attempt ? (
        <p className="muted">
          {notice ? (
            <Link href="/cart">返回购物车调整商品 →</Link>
          ) : (
            "正在核对本次采购…"
          )}
        </p>
      ) : (
        <form className="orderLayout" noValidate onSubmit={send}>
          <section className="formBody">
            <h2>收货信息</h2>
            {process.env.NEXT_PUBLIC_TEAM_REVIEW === "1" && <button type="button" className="reviewFill" disabled={!!attempt} onClick={()=>{
              const sample={name:"评审访客",phone:"00000000",address:"评审示例路 8 号"};
              R(sample); E({}); N(""); sessionStorage.setItem("fresh.draft",JSON.stringify(sample));
            }}>填入示例收货信息</button>}
            {(["name", "phone", "address"] as const).map((k, i) => (
              <label className="formField" key={k}>
                <span>
                  {["收货人", "联系电话", "详细地址"][i]} <em>*</em>
                </span>
                {k === "address" ? (
                  <textarea
                    required
                    autoComplete="street-address"
                    maxLength={300}
                    value={r[k]}
                    disabled={!!attempt}
                    placeholder="省市区、街道和门牌号"
                    onChange={(e) => edit(k, e.target.value)}
                  />
                ) : (
                  <input
                    required
                    type={k === "phone" ? "tel" : "text"}
                    maxLength={k === "name" ? 60 : 20}
                    autoComplete={k === "name" ? "name" : "tel"}
                    value={r[k]}
                    disabled={!!attempt}
                    placeholder={
                      k === "name" ? "收货人姓名" : "用于确认配送的电话号码"
                    }
                    onChange={(e) => edit(k, e.target.value)}
                  />
                )}{" "}
                {errors[k] && (
                  <small role="alert" className="warning">
                    {errors[k]}
                  </small>
                )}
              </label>
            ))}
            <div className="delivery">
              <h3>配送说明</h3>
              <p>配送范围及送达时间需商家确认。请保持联系电话畅通。</p>
            </div>
          </section>
          <aside className="summary">
            <h2>本次采购</h2>
            {quote?.items.map((i) => (
              <div className="receiptLine" key={i.skuId}>
                <div>
                  <b>{i.name}</b>
                  <small>
                    {i.spec} · {money(i.priceCents)} × {i.quantity}
                  </small>
                </div>
                <b>{money(i.subtotalCents)}</b>
              </div>
            ))}
            {quote && (
              <div className="total">
                <span>合计</span>
                <b>{money(quote.totalCents)}</b>
              </div>
            )}
            <button className="plum button" disabled={busy}>
              {busy ? "正在提交" : attempt ? "按原内容重试" : "提交订单"}
              {!busy && <Check size={16} />}
            </button>
            <span className="quiet">提交即下单，无需支付</span>
          </aside>
        </form>
      )}
    </>
  );
}
