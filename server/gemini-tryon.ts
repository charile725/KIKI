import sharp from "sharp";
import { readFile, realpath, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { z } from "zod";
import type { TryonAdapter, TryonInput } from "./tryon.js";

// Official REST contract checked 2026-11-23:
// https://aistudio.google.com/docs/image-generation
// https://aistudio.google.com/api-reference/interactions-api/create-interaction
const endpoint = "https://generativelanguage.googleapis.com/v1beta/interactions";
const maxImageBytes = 10 * 1024 * 1024;
const maxResponseBytes = 26 * 1024 * 1024;
const maxBase64Length = 24 * 1024 * 1024;
const resultSchema = z.object({
  status: z.literal("completed"),
  steps: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({
      type: z.string(),
      data: z.string().max(maxBase64Length).optional(),
      mime_type: z.string().optional(),
    })).optional(),
  })).max(1000),
});

async function garmentReference(image: string): Promise<Buffer> {
  if (!/^\/products\/[a-z0-9][a-z0-9_-]*\.(?:svg|png|jpe?g|webp)$/i.test(image))
    throw new Error("商品素材必須是專案內的服裝圖片。");
  const root = await realpath(resolve("public", "products"));
  const path = await realpath(resolve("public", image.slice(1)));
  if (!path.startsWith(root + sep))
    throw new Error("商品素材不在支援的圖片清單中。");
  if ((await stat(path)).size > maxImageBytes)
    throw new Error("商品素材超過 10 MB，請先縮小圖片。");
  return sharp(await readFile(path), { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
}

async function boundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("AI 服務沒有回傳內容。");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxResponseBytes) throw new Error("AI 回傳的圖片過大。");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("AI 服務回傳格式錯誤，請重新嘗試。");
  }
}

/** Ready-to-configure inference adapter, not a trained or calibrated sizing model. */
export class GeminiTryonAdapter implements TryonAdapter {
  async generate({ photo, product, size, color, profile }: TryonInput): Promise<Buffer> {
    if (!profile.external_ai_consent)
      throw new Error("請先在衣櫃設定授權將照片傳送至外部 AI 服務。");
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) throw new Error("尚未設定 Gemini 試穿服務，請設定後端 GEMINI_API_KEY。");
    const model = process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1";
    if (!/^[a-z][a-z0-9.-]{1,100}$/.test(model))
      throw new Error("Gemini 圖片模型名稱格式不正確。");
    if (!photo.length || photo.length > maxImageBytes)
      throw new Error("人物照片須為 10 MB 以內的 JPG、PNG 或 WebP。");
    if (color !== product.color)
      throw new Error("此顏色尚未提供對應商品實拍圖，請先選擇商品圖片的原色。");

    let person: Buffer;
    try {
      const meta = await sharp(photo, { limitInputPixels: 40_000_000 }).metadata();
      if (!["jpeg", "png", "webp"].includes(meta.format || "")) throw new Error("Unsupported photo");
      person = await sharp(photo, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 92 })
        .toBuffer();
    } catch {
      throw new Error("人物照片無法讀取，請重新上傳 JPG、PNG 或 WebP。");
    }
    const garment = await garmentReference(product.image);
    const prompt = [
      "Virtual clothing try-on / identity-preserving image edit. Return exactly one photorealistic image.",
      "IMAGE 1 is the person and the edit target. IMAGE 2 is the garment product reference, not a person.",
      "Replace only the relevant garment on the person with the garment from IMAGE 2.",
      "Preserve the person's exact face, identity, hair, skin tone, body shape, body proportions, expression, posture, hands, feet and footwear.",
      "Keep the same person scale, horizontal and vertical placement, camera angle, lighting and background. Never beautify, slim, enlarge, re-pose or replace the person.",
      "Preserve all clothing outside the garment being replaced. Match the reference garment's material, seams, neckline, sleeve design, color and details.",
      "No text, brand lettering, accessories, extra people or props. Do not crop the head, hands or feet. Use a 9:16 portrait frame; extend empty background rather than crop or reshape the person if necessary.",
      `Garment category: ${product.category}. Selected product reference: ${product.name}. Original reference color: ${product.color}.`,
      `Saved size label: ${size}. This is a styling preview, not a calibrated size simulation. Do not alter the person's body or invent exact fit measurements from the label.`,
    ].join("\n");

    return generateGeminiImage(prompt, [
      { type: "image", mime_type: "image/jpeg", data: person.toString("base64") },
      { type: "image", mime_type: "image/png", data: garment.toString("base64") },
    ]);
  }
}

export async function generateGeminiImage(
  prompt: string,
  images: Array<{ type: "image"; mime_type: string; data: string }> = [],
): Promise<Buffer> {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) throw new Error("尚未設定模特生成服務，請設定後端 GEMINI_API_KEY。");
    const model = process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1";
    if (!/^[a-z][a-z0-9.-]{1,100}$/.test(model)) throw new Error("Gemini 圖片模型名稱格式不正確。");
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
          "Api-Revision": "2026-05-20",
        },
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({
          model,
          store: false,
          input: [
            { type: "text", text: prompt },
            ...images,
          ],
          response_format: { type: "image", mime_type: "image/png", aspect_ratio: "9:16", image_size: "1K" },
        }),
      });
    } catch {
      throw new Error("Gemini 試穿連線失敗或逾時，請稍後重試。");
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (response.status === 401 || response.status === 403)
        throw new Error("Gemini 試穿服務授權失敗，請確認後端金鑰與模型存取權。");
      if (response.status === 429)
        throw new Error("Gemini 試穿目前額度不足或太繁忙，請稍後重試。");
      throw new Error("Gemini 試穿服務目前無法完成，請稍後重試。");
    }
    const parsed = resultSchema.safeParse(await boundedJson(response));
    if (!parsed.success) throw new Error("AI 試穿尚未完成或回傳格式不正確，請重試。");
    // output_image is an SDK helper. Raw REST images are inside model_output steps.
    const image = parsed.data.steps
      .filter((step) => step.type === "model_output")
      .flatMap((step) => step.content || [])
      .filter((part) => part.type === "image")
      .at(-1);
    if (!image?.data || !["image/png", "image/jpeg", "image/webp"].includes(image.mime_type || ""))
      throw new Error("AI 沒有回傳可用的試穿圖片，請重試。");
    if (image.data.length % 4 || !/^[a-z0-9+/]*={0,2}$/i.test(image.data))
      throw new Error("AI 試穿圖片編碼不正確，請重試。");
    try {
      const buffer = Buffer.from(image.data, "base64");
      const meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
      const expected: Record<string, string> = { "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp" };
      if (meta.format !== expected[image.mime_type!] || !meta.width || !meta.height ||
        Math.min(meta.width, meta.height) < 400 || Math.abs(meta.width / meta.height - 9 / 16) > 0.03)
        throw new Error("Invalid generated image");
      return await sharp(buffer, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(1400, 1800, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 88 })
        .toBuffer();
    } catch {
      throw new Error("AI 回傳的試穿圖片無法讀取或比例不正確，請重試。");
    }
}
