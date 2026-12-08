"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ArrowRight, ChevronLeft } from "lucide-react";
import { api, Empty, useShop } from "./shop";
import { money, type Order } from "@/lib/types";
function date(s: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Shanghai",
  }).format(new Date(s));
}
export function History({
  id,
  success = false,
}: {
  id?: string;
  success?: boolean;
}) {
  const { ready, err } = useShop();
  const [list, L] = useState<Order[] | null>(null),
    [error, E] = useState(""),
    [retry, T] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let valid = true;
    L(null);
    E("");
    const run = async () => {
      try {
        const result = id
          ? [await api<Order>("orders/" + id)]
          : (await api<{ items: Order[] }>("orders")).items;
        if (valid) L(result);
      } catch (e) {
        if (valid) E(e instanceof Error ? e.message : "读取失败");
      }
    };
    void run();
    return () => {
      valid = false;
    };
  }, [ready, id, retry]);
  const o = list?.[0];
  return (
    <>
      {id && (
        <Link href="/me" className="back">
          <ChevronLeft size={16} />
          我的订单
        </Link>
      )}
      <h1 className="rule pageTitle">
        {id ? (success ? "下单成功" : "订单详情") : "我的"}
      </h1>
      {error || err ? (
        <p className="notice">
          {error || err}{" "}
          <button onClick={() => T((n) => n + 1)}>重新读取</button>
        </p>
      ) : !list ? (
        <p>正在读取订单…</p>
      ) : !id ? (
        <>
          <h2>我的订单</h2>
          <p className="muted">
            此处展示当前浏览器的游客订单。更换浏览器或清除本站数据后，订单将不可见。
          </p>
          {!list.length ? (
            <Empty title="还没有订单" />
          ) : (
            <div className="history">
              {list.map((o) => (
                <Link
                  className="historyRow"
                  key={o.orderId}
                  href={"/orders/" + o.orderId}
                >
                  <div>
                    <small>{date(o.createdAt)} · 已提交</small>
                    <h3>
                      {o.items
                        .map((i) => i.name + " × " + i.quantity)
                        .join("、")}
                    </h3>
                    <small className="orderno">订单号 {o.orderNo}</small>
                  </div>
                  <span>
                    <b>{money(o.totalCents)}</b>
                    <small>
                      查看详情 <ArrowRight size={14} />
                    </small>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </>
      ) : o ? (
        <>
          <p className="status">
            <Check size={18} />
            订单已提交，配送待商家确认
          </p>
          <div className="orderLayout">
            <section>
              <h2>商品明细</h2>
              {o.items.map((i) => (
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
              <div className="total">
                <span>订单金额</span>
                <b>{money(o.totalCents)}</b>
              </div>
            </section>
            <aside className="summary">
              <h2>订单信息</h2>
              <small>订单编号</small>
              <p className="orderno">{o.orderNo}</p>
              <small>提交时间</small>
              <p>{date(o.createdAt)}</p>
              <small>收货信息</small>
              <p>
                {o.recipient.name}　{o.recipient.phone}
                <br />
                {o.recipient.address}
              </p>
              <Link href="/me" className="plum button">
                查看我的订单
              </Link>
              <Link href="/" className="quiet">
                返回首页
              </Link>
            </aside>
          </div>
        </>
      ) : null}
    </>
  );
}
