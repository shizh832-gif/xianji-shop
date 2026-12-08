"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useRef,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { Plus, Check, ShoppingBasket, ArrowRight } from "lucide-react";
import type { Cart, Sku } from "@/lib/types";
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public details: Record<string, any> = {},
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const r = await fetch("/api/v1/" + path, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const v = await r.json();
  if (!r.ok) throw new ApiError(v.code, v.message, v.details);
  return v;
}
const blank: Cart = {
  version: 0,
  items: [],
  totalQty: 0,
  selectedQty: 0,
  selectedTotalCents: 0,
  canCheckout: false,
};
const ctx = createContext<{
  cart: Cart;
  ready: boolean;
  err: string;
  busy: boolean;
  refresh: () => Promise<void>;
  notify: (s: string) => void;
  mutate: (
    p: string,
    m: string,
    b?: unknown,
    h?: Record<string, string>,
  ) => Promise<boolean>;
} | null>(null);
export const useShop = () => useContext(ctx)!;
let first: Promise<Cart> | undefined;
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [cart, setCart] = useState(blank),
    [ready, R] = useState(false),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [toast, T] = useState("");
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notify = useCallback((s: string) => {
    T(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => T(""), 2800);
  }, []);
  const refresh = useCallback(async () => {
    try {
      first ??= api<Cart>("cart");
      const state = await first;
      first = undefined;
      setCart(state);
      R(true);
      E("");
    } catch (e) {
      first = undefined;
      E(e instanceof Error ? e.message : "读取失败");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const focus = () => {
      void refresh();
    };
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [refresh]);
  function mutate(
    p: string,
    m: string,
    b?: unknown,
    h?: Record<string, string>,
  ) {
    const task = chain.current.then(async () => {
      B(true);
      try {
        const v = await api<Cart>(p, m, b, h);
        setCart(v);
        E("");
        return true;
      } catch (e) {
        notify(e instanceof Error ? e.message : "操作未完成，请重试");
        await refresh();
        return false;
      } finally {
        B(false);
      }
    });
    chain.current = task;
    return task;
  }
  const links = [
    ["/", "首页"],
    ["/products", "商品列表"],
    ["/cart", "购物车"],
    ["/me", "我的"],
  ];
  return (
    <ctx.Provider value={{ cart, ready, busy, err, refresh, notify, mutate }}>
      <div className="shell">
        <header>
          <Link href="/" className="brand">
            <img src="/food/brand.webp" alt="鲜集" />
          </Link>
          <nav aria-label="主导航">
            {links.map(([url, label]) => {
              const active =
                url === "/"
                  ? path === "/"
                  : path.startsWith(url) ||
                    (url === "/cart" && path === "/checkout") ||
                    (url === "/me" && path.startsWith("/orders"));
              return (
                <Link
                  href={url}
                  key={url}
                  aria-current={active ? "page" : undefined}
                >
                  {label}
                  {url === "/cart" && cart.totalQty > 0 && (
                    <sup>{cart.totalQty}</sup>
                  )}
                </Link>
              );
            })}
          </nav>
        </header>
        <main>{children}</main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
        </div>
      )}
    </ctx.Provider>
  );
}
export function Add({ sku, full = false, stockLabelBesideSpec = false }: { sku: Sku; full?: boolean; stockLabelBesideSpec?: boolean }) {
  const { mutate, notify, ready, cart } = useShop();
  const [adding, A] = useState(false);
  const limit =
    (cart.items.find((i) => i.skuId === sku.skuId)?.quantity ?? 0) >=
    sku.stockQty;
  return (
    <button
      type="button"
      className={"plum add " + (full ? "wide" : "")}
      aria-label={sku.stockQty === 0 ? `${sku.name} ${sku.spec}已售罄` : `加入购物车：${sku.name} ${sku.spec}`}
      disabled={!ready || adding || sku.stockQty === 0}
      onClick={async () => {
        if (limit) {
          notify(`最多可买 ${sku.stockQty} ${sku.unit}，购物车已达上限`);
          return;
        }
        A(true);
        if (await mutate("cart/items", "POST", { skuId: sku.skuId }))
          notify(`已加入购物车 · ${sku.name}`);
        A(false);
      }}
    >
      {sku.stockQty === 0 && !stockLabelBesideSpec ? (
        "已售罄"
      ) : (
        <>
          <Plus strokeWidth={1.6} />
          {full ? "加入购物车" : null}
        </>
      )}
    </button>
  );
}
export function Empty({
  title,
  description,
  link = "/products",
  label = "去逛逛",
}: {
  title: string;
  description?: string;
  link?: string;
  label?: string;
}) {
  return (
    <section className="empty">
      <ShoppingBasket size={42} strokeWidth={1.2} />
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      <Link className="plum button" href={link}>
        {label}
        <ArrowRight size={16} />
      </Link>
    </section>
  );
}
