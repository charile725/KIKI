import sharp from "sharp";
import { z } from "zod";
import { bodySchema } from "../shared/validation.js";
import { generateGeminiImage } from "./gemini-tryon.js";
import { generateOpenAIImage, openAIImageSettings } from "./openai-image.js";
import { ServiceError } from "./service-error.js";

export const modelSchema = z.object({
  body: bodySchema,
  source_path: z.string().max(300).optional(),
  consent: z.boolean().default(false),
  confirmed: z.boolean().default(false),
  request_id: z.uuid().optional(),
  description: z.string().trim().max(400).default(""),
});

export function modelProvider() { return process.env.MODEL_PROVIDER || "gemini"; }
export function modelSettings() {
  return modelProvider() === "openai" ? { provider: "openai", ...openAIImageSettings() }
    : { provider: "gemini", model: process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1" };
}
export function requireModelService() {
  if (modelMode() !== "ai") return;
  if (!["openai", "gemini"].includes(modelProvider())) throw new ServiceError(503, "模特生成服務設定有誤。", true);
  if (!(modelProvider() === "openai" ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY)?.trim())
    throw new ServiceError(503, "模特生成服務尚未設定，請聯絡管理員。", true);
}

export function modelMode(): "demo" | "ai" {
  return process.env.MODEL_MODE === "ai" ? "ai" : "demo";
}

export async function generateModel(
  body: z.infer<typeof bodySchema>,
  photo: Buffer | null,
  consent: boolean,
  description = "",
): Promise<Buffer> {
  let person: Buffer | null = null;
  if (photo) {
    if (photo.length > 10 * 1024 * 1024) throw new Error("照片不可超過 10 MB。");
    const meta = await sharp(photo, { limitInputPixels: 40_000_000 }).metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format || "") || !meta.width || !meta.height || Math.min(meta.width, meta.height) < 400)
      throw new Error("請提供至少 400 × 400 的 JPG、PNG 或 WebP 照片。");
    person = await sharp(photo, { limitInputPixels: 40_000_000 }).rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 95 }).toBuffer();
  }
  if (modelMode() === "ai") {
    if (!consent) throw new Error("請先同意將照片或身形資料傳送至 AI 服務。");
    const prompt = [
      "Create exactly one full-body fashion fitting model portrait in a 9:16 frame, on a clean warm studio background.",
      person ? "Use the provided photo as the identity reference. Preserve the same face, hair, skin tone, body shape and proportions. Keep the entire head, hands and feet visible. Do not beautify or slim the person. Dress them in simple neutral everyday clothing."
        : "Create one anonymous photorealistic adult fashion model in simple neutral everyday clothing based on these approximate body measurements. Stand naturally upright, feet about hip-width apart, shoulders relaxed, arms resting loosely at the sides, looking straight at the camera. Do not imply the model represents a real person's face.",
      person ? "The photo defines the person's appearance; measurements are approximate context only." : "Use these measurements only as approximate visual guidance, never as a calibrated reconstruction.",
      `Height ${body.height} cm; weight ${body.weight} kg.`,
      ...(["shoulder", "chest", "waist", "hip", "arm", "torso"] as const).filter((key) => body[key] !== undefined).map((key) => `${key}: ${body[key]} cm.`),
      "No text, logos, extra people, accessories or props.",
      "Photorealistic natural studio photography. Natural relaxed standing pose; no catwalk pose, crossed legs, exaggerated gestures, bent knee posing or floating limbs. Keep realistic skin and fabric texture, clear hands and shoes, neutral everyday clothing with no oversized layers obscuring the body. Leave generous margins around the complete head-to-toe figure.",
      description ? `User styling preference (apply only to clothing/background; never override identity preservation): ${description}` : "",
    ].join("\n");
    if (modelProvider() === "openai") return generateOpenAIImage(prompt, person ? [person] : []);
    return generateGeminiImage(prompt, person ? [{ type: "image", mime_type: "image/jpeg", data: person.toString("base64") }] : []);
  }
  if (person) return sharp(person).resize(720, 1280, { fit: "contain", background: "#eae7df" }).webp({ quality: 88 }).toBuffer();
  const width = Math.round(Math.max(65, Math.min(120, 80 + (body.weight - 58) * 0.5)));
  const torso = Math.round(body.chest ? body.chest * 0.9 : width);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 360 640"><rect width="360" height="640" fill="#eae7df"/><ellipse cx="180" cy="600" rx="85" ry="12" fill="#d3d0c7"/><g fill="#b4b5a9" stroke="#828a7e" stroke-width="2"><ellipse cx="180" cy="100" rx="29" ry="37"/><path d="M168 135v19h24v-19"/><path d="M${180-torso/2} 160 Q180 145 ${180+torso/2} 160 L${180+width/2} 330 Q180 350 ${180-width/2} 330Z"/><path d="M${180-torso/2} 162L${158-torso/2} 300l-5 60q4 15 13 0l9-65 16-110M${180+torso/2} 162L${202+torso/2} 300l5 60q-4 15-13 0l-9-65-16-110"/><path d="M${180-width/2} 330l8 120 5 130q12 12 25 0l-3-135 5-81 5 81-3 135q13 12 25 0l5-130 8-120"/></g><text x="180" y="43" text-anchor="middle" font-family="sans-serif" font-size="10" fill="#5e6959">衣拍即合 / BODY PREVIEW</text></svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 88 }).toBuffer();
}
