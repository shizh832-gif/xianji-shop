export type Sku = {
  skuId: string;
  productId: string;
  categoryId: string;
  name: string;
  imageUrl: string;
  spec: string;
  unit: string;
  priceCents: number;
  stockQty: number;
};
export type Category = { id: string; name: string };
export type CartItem = Sku & {
  quantity: number;
  selected: boolean;
  subtotalCents: number;
  availability: string;
};
export type Cart = {
  version: number;
  items: CartItem[];
  totalQty: number;
  selectedQty: number;
  selectedTotalCents: number;
  canCheckout: boolean;
};
export type Quote = {
  items: CartItem[];
  quoteToken: string;
  expiresAt: string;
  totalCents: number;
};
export type Recipient = { name: string; phone: string; address: string };
export type Order = {
  orderId: string;
  orderNo: string;
  createdAt: string;
  totalCents: number;
  recipient: Recipient;
  items: {
    skuId: string;
    name: string;
    spec: string;
    unit: string;
    priceCents: number;
    quantity: number;
    subtotalCents: number;
  }[];
};
export const money = (n: number) => "¥" + (n / 100).toFixed(2);
