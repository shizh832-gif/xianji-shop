import Link from "next/link";
import type { Category, Sku } from "@/lib/types";
import { money } from "@/lib/types";
import { Add } from "./shop";
export function Categories({
  list,
  active,
}: {
  list: Category[];
  active?: string;
}) {
  return (
    <div className="chips" aria-label="商品分类">
      {[{ id: "", name: "全部" }, ...list].map((c) => (
        <Link
          key={c.id}
          href={c.id ? `/products?categoryId=${c.id}` : "/products"}
          aria-current={c.id === (active ?? "") ? "page" : undefined}
        >
          {c.name}
        </Link>
      ))}
    </div>
  );
}
export const detail = (s: Sku, category?: string) =>
  `/products/${s.productId}?sku=${s.skuId}${category ? "&categoryId=" + category : ""}`;
export function Product({
  s,
  style = "",
  category,
  showStockStatus = false,
}: {
  s: Sku;
  style?: string;
  category?: string;
  showStockStatus?: boolean;
}) {
  const url = detail(s, category);
  return (
    <article className={"product " + style}>
      <Link href={url} className="photo" aria-label={`查看${s.name} ${s.spec}详情`}>
        <img src={s.imageUrl} alt={s.name} />
      </Link>
      <div className="caption">
        <Link href={url} className="productName">
          {s.name}{" "}<span className="packLabel">{s.spec}{showStockStatus && s.stockQty === 0 && (
            <span className="soldOutLabel">已售罄</span>
          )}</span>
        </Link>
        <strong className="price">{money(s.priceCents)}</strong>
        <Add sku={s} stockLabelBesideSpec={showStockStatus} />
      </div>
    </article>
  );
}
