import { initialStudioLook, type StudioLook } from "./studio";

export const DEMO_PROMPT = "幫我搭一套適合約會的氣質套裝";
export const EXPERIENCE_DURATION = 48_000;
export const DEMO_MODEL = {
  name: "Kiki",
  height: 168,
  shoulder: 38,
  chest: 84,
  waist: 64,
  hip: 90,
};
export const modelPhotos = [
  { id: "front", name: "正面全身照", src: "/demo-model/front.jpg" },
  { id: "side", name: "側面全身照", src: "/demo-model/side.jpg" },
  { id: "back", name: "背面全身照", src: "/demo-model/back.jpg" },
] as const;
export const dateLook: StudioLook = { top: "T03", skirt: "S03", bag: "B01" };
export interface StudioRecommendation {
  look: StudioLook;
  title: string;
  reason: string;
}
export function recommendStudio(prompt: string): StudioRecommendation | null {
  if (/約會|氣質|浪漫|晚餐|優雅/.test(prompt))
    return {
      look: dateLook,
      title: "約會的柔光套裝",
      reason:
        "陶土方領針織衫搭配香檳緞面長裙，柔和色調與裙襬線條很適合晚餐約會；再用焦糖手提包收尾。我幫你依序換上看看。",
    };
  if (/上班|通勤|開會|報告|俐落/.test(prompt))
    return {
      look: { top: "T01", skirt: "S01", bag: "B02" },
      title: "城市俐落套裝",
      reason:
        "奶油白上衣與炭灰直筒裙讓線條簡潔，墨黑半月包補上俐落感。這三件都有試穿圖，我幫你一起搭上。",
    };
  if (/週末|休閒|清爽|輕鬆|咖啡|自然/.test(prompt))
    return {
      look: { top: "T02", skirt: "S02", bag: "B03" },
      title: "週末植感套裝",
      reason:
        "用鼠尾草亞麻襯衫搭配橄欖綠 A 字裙，再加奶油編織提袋，營造自然輕鬆的週末感。",
    };
  return null;
}
export function studioMetrics(look: StudioLook) {
  return [
    {
      name: "風格協調度",
      score: look.top.slice(1) === look.skirt.slice(1) ? 96 : 86,
      text: "色彩與款式搭配",
    },
    {
      name: "輪廓平衡",
      score: look.skirt === "S03" ? 94 : look.skirt === "S02" ? 92 : 90,
      text: "上下身線條比例",
    },
    {
      name: "造型完整度",
      score: look.bag === "00" ? 72 : 95,
      text: look.bag === "00" ? "可再加一個配件" : "單品與配件到位",
    },
  ];
}
export function experienceFrame(milliseconds: number) {
  const time = Math.max(0, Math.min(EXPERIENCE_DURATION - 1, milliseconds));
  const phase =
    time < 7000
      ? "register"
      : time < 15000
        ? "photos"
        : time < 21000
          ? "generating"
          : time < 26000
            ? "ready"
            : "studio";
  const steps = [
    { at: 39000, look: { top: "T03", skirt: "S01", bag: "00" }, kind: "top" },
    { at: 40100, look: { top: "T03", skirt: "S03", bag: "00" }, kind: "skirt" },
    { at: 41200, look: dateLook, kind: "bag" },
  ] as const;
  let look: StudioLook = initialStudioLook,
    from: StudioLook = initialStudioLook;
  let change: {
    from: StudioLook;
    to: StudioLook;
    kind: "top" | "skirt" | "bag";
    progress: number;
  } | null = null;
  for (const step of steps) {
    if (time < step.at) break;
    from = look;
    look = step.look;
    change =
      time < step.at + 850
        ? { from, to: look, kind: step.kind, progress: (time - step.at) / 850 }
        : null;
  }
  return {
    time,
    phase,
    look,
    change,
    photoCount: time < 9000 ? 0 : time < 11000 ? 1 : time < 13000 ? 2 : 3,
    generation: Math.max(0, Math.min(100, Math.round((time - 15000) / 60))),
    chatOpen: time >= 30000,
    chatInput:
      time >= 36000
        ? ""
        : time >= 32000
          ? DEMO_PROMPT.slice(0, Math.floor((time - 32000) / 160))
          : "",
    chatThinking: time >= 36000 && time < 37500,
    chatSent: time >= 36000,
    chatReply: time >= 37500,
  };
}
