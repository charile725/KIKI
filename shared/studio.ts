// KIKI 試穿體驗系列：展示價格，不代表 Supabase 中的庫存或可結帳商品。
export type StudioCategory = "top" | "skirt" | "bag";
export interface StudioItem {
  id: string;
  category: StudioCategory;
  name: string;
  price: number;
  detail: string;
}
export interface StudioLook {
  top: string;
  skirt: string;
  bag: string;
}
export const studioItems: StudioItem[] = [
  {
    id: "T01",
    category: "top",
    name: "奶油白羅紋上衣",
    price: 890,
    detail: "柔軟羅紋・圓領短袖",
  },
  {
    id: "T02",
    category: "top",
    name: "鼠尾草亞麻襯衫",
    price: 1680,
    detail: "輕盈亞麻・寬版短袖",
  },
  {
    id: "T03",
    category: "top",
    name: "陶土方領針織衫",
    price: 1280,
    detail: "細緻針織・俐落方領",
  },
  {
    id: "S01",
    category: "skirt",
    name: "炭灰直筒中長裙",
    price: 1880,
    detail: "直筒輪廓・日常通勤",
  },
  {
    id: "S02",
    category: "skirt",
    name: "橄欖綠 A 字裙",
    price: 1680,
    detail: "自然展開・中長裙襬",
  },
  {
    id: "S03",
    category: "skirt",
    name: "香檳緞面長裙",
    price: 1980,
    detail: "柔和光澤・流動垂墜",
  },
  {
    id: "B01",
    category: "bag",
    name: "焦糖日常手提包",
    price: 2680,
    detail: "短提把・溫暖棕色",
  },
  {
    id: "B02",
    category: "bag",
    name: "墨黑半月包",
    price: 2980,
    detail: "弧形輪廓・極簡墨黑",
  },
  {
    id: "B03",
    category: "bag",
    name: "奶油編織提袋",
    price: 2280,
    detail: "編織紋理・輕鬆週末",
  },
];
export const studioLooks = [
  { name: "城市裡的從容", top: "T01", skirt: "S01", bag: "B01" },
  { name: "慢一點的日常", top: "T02", skirt: "S02", bag: "B02" },
  { name: "午後的柔光", top: "T03", skirt: "S03", bag: "B03" },
];
export const initialStudioLook: StudioLook = {
  top: "T01",
  skirt: "S01",
  bag: "00",
};
export const studioFile = (look: StudioLook) =>
  `${look.top}_${look.skirt}_${look.bag}.jpg`;
export const studioImages = studioItems
  .filter((i) => i.category === "top")
  .flatMap((top) =>
    studioItems
      .filter((i) => i.category === "skirt")
      .map((skirt) => studioFile({ top: top.id, skirt: skirt.id, bag: "00" })),
  )
  .concat(
    studioLooks.flatMap((look) =>
      studioItems
        .filter((i) => i.category === "bag")
        .map((bag) => studioFile({ ...look, bag: bag.id })),
    ),
  );
export function validStudioLook(look: StudioLook): boolean {
  return studioImages.includes(studioFile(look));
}
export function studioLink(look: StudioLook): string {
  return `/try-on?${new URLSearchParams({ top: look.top, skirt: look.skirt, bag: look.bag })}`;
}
export const studioMoney = (price: number) =>
  `NT$ ${price.toLocaleString("zh-TW")}`;
