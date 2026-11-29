import sharp from "sharp";
import { readFile, realpath, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { ServiceError } from "./service-error.js";
import type { TryonAdapter, TryonInput } from "./tryon.js";

export function openAIImageSettings() {
  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";
  const quality = process.env.OPENAI_IMAGE_QUALITY || "high";
  if (!/^(?:gpt-image-[a-z0-9.-]+|chatgpt-image-latest)$/.test(model) ||
    !["low", "medium", "high"].includes(quality))
    throw new ServiceError(503, "圖片服務設定有誤，請聯絡管理員。", true);
  return { model, quality, size: "1024x1536" };
}

export async function garmentImage(image: string): Promise<Buffer> {
  if (!/^\/products\/[a-z0-9][a-z0-9_-]*\.(?:svg|png|jpe?g|webp)$/i.test(image))
    throw new ServiceError(400, "此商品尚未提供可試穿的服裝圖片。", true);
  const root = await realpath(resolve("public/products"));
  const path = await realpath(resolve("public", image.slice(1)));
  if (!path.startsWith(root + sep) || (await stat(path)).size > 10 * 1024 * 1024)
    throw new ServiceError(400, "商品圖片無法使用，請選擇其他商品。", true);
  return sharp(await readFile(path), { limitInputPixels: 40_000_000 })
    .rotate().resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
}

async function responseJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new ServiceError(502, "圖片服務未回傳結果，請稍後查看生成紀錄。");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 26 * 1024 * 1024) throw new ServiceError(502, "生成結果過大，請聯絡管理員協助取回。");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError(502, "生成結果尚無法讀取，請稍後查看紀錄；系統不會自動重新出圖。");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function generateOpenAIImage(prompt: string, images: Buffer[] = []): Promise<Buffer> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new ServiceError(503, "圖片生成服務尚未設定，請聯絡管理員。", true);
  const settings = openAIImageSettings();
  let body: BodyInit;
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  if (images.length) {
    const form = new FormData();
    for (const [name, value] of Object.entries({ ...settings, prompt, n: "1", output_format: "webp" })) form.set(name, value);
    for (let index = 0; index < images.length; index++) {
      const image = images[index];
      if (image.length > 10 * 1024 * 1024) throw new ServiceError(400, "照片不可超過 10 MB。", true);
      const png = await sharp(image, { limitInputPixels: 40_000_000 }).rotate()
        .resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
      form.append("image[]", new Blob([Uint8Array.from(png)], { type: "image/png" }), `reference-${index + 1}.png`);
    }
    // Earlier models expose input_fidelity; newer models preserve inputs at high fidelity by default.
    if (settings.model === "gpt-image-1.5") form.set("input_fidelity", "high");
    body = form;
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({ ...settings, prompt, n: 1, output_format: "webp" });
  }
  let response: Response;
  try {
    // One request only. Timeouts and interrupted connections never trigger automatic paid retries.
    response = await fetch(`https://api.openai.com/v1/images/${images.length ? "edits" : "generations"}`, {
      method: "POST", headers, body, signal: AbortSignal.timeout(240_000),
    });
  } catch {
    throw new ServiceError(502, "生成連線中斷，服務可能仍在處理。請稍後查看紀錄，避免重複出圖。");
  }
  const data = await responseJson(response) as {
    error?: { code?: string; type?: string };
    data?: Array<{ b64_json?: string }>;
  };
  if (!response.ok) {
    if (data.error?.type === "insufficient_quota" || /credit|billing|quota/.test(data.error?.code || ""))
      throw new ServiceError(503, "圖片服務額度不足，請聯絡管理員補足額度後再手動重試。", true);
    if (response.status === 401 || response.status === 403)
      throw new ServiceError(503, "圖片服務尚未取得授權，請管理員確認金鑰及模型權限。", true);
    if (response.status === 429)
      throw new ServiceError(429, "圖片服務目前繁忙，請稍後手動重試。", true);
    if (response.status === 400)
      throw new ServiceError(400, "這次照片或描述無法生成，請調整內容後再確認送出。", true);
    throw new ServiceError(502, "圖片服務暫時無法完成，請稍後查看紀錄；系統不會自動重新出圖。");
  }
  const encoded = data.data?.[0]?.b64_json;
  if (!encoded || encoded.length > 24 * 1024 * 1024 || encoded.length % 4 || !/^[a-z0-9+/]*={0,2}$/i.test(encoded))
    throw new ServiceError(502, "服務沒有回傳可讀取的圖片，請聯絡管理員協助確認紀錄。");
  try {
    const buffer = Buffer.from(encoded, "base64");
    const meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
    if (!["png", "jpeg", "webp"].includes(meta.format || "") || !meta.width || !meta.height || Math.min(meta.width, meta.height) < 400)
      throw new Error("Invalid image");
    // Fit the complete image into the portrait frame; never crop the person's head or feet.
    return await sharp(buffer, { limitInputPixels: 40_000_000 }).rotate()
      .resize(1008, 1792, { fit: "contain", background: "#eeece6" }).webp({ quality: 94 }).toBuffer();
  } catch {
    throw new ServiceError(502, "生成圖片無法讀取，請聯絡管理員協助取回；系統不會自動重新出圖。");
  }
}

export class OpenAITryonAdapter implements TryonAdapter {
  async generate({ photo, product, size, color, profile }: TryonInput): Promise<Buffer> {
    if (!profile.external_ai_consent) throw new ServiceError(400, "請先同意將本次照片傳送至 AI 服務。", true);
    const garment = await garmentImage(product.image);
    return generateOpenAIImage([
      "Create one photorealistic virtual clothing try-on image. IMAGE 1 is the person; IMAGE 2 is only the garment reference.",
      "Preserve the person's face, identity, hair, skin tone, expression, body proportions, pose, hands, feet, footwear, camera angle, lighting and background. Do not beautify, slim, reshape or replace the person.",
      "Replace only the relevant clothing using the reference garment. Preserve the reference neckline, seams, fabric texture, print placement, buttons, sleeve length and construction. Keep all unrelated clothing unchanged.",
      `Garment category: ${product.category}. Reference product: ${product.name}. Reference color: ${product.color}. Requested color: ${color}.`,
      color === product.color ? "Match the exact reference garment color." : "Recolor only the reference garment to the requested color, retaining its texture and construction.",
      `The selected size is ${size}; this is a styling preview, not a calibrated sizing simulation. Never change the person's body to imply an exact fit.`,
      "Show the complete person, head to toe, with space above the head and below the shoes. No extra people, accessories, text or logos. Return one portrait image.",
      "The fitting model stands naturally and comfortably, shoulders relaxed and arms loosely at the sides. Preserve this natural stance; do not introduce runway posing, crossed legs or exaggerated gestures.",
    ].join("\n"), [photo, garment]);
  }
}
