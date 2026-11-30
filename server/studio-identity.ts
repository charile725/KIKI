import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import sharp from "sharp";
import type { Avatar } from "../shared/types.js";
import { studioFile, validStudioLook } from "../shared/studio.js";
import { modelMode, modelProvider, modelSettings, requireModelService } from "./model.js";
import { generateOpenAIImage } from "./openai-image.js";
import { generateGeminiImage } from "./gemini-tryon.js";
import { fingerprint, imageHash } from "./generation-jobs.js";
import { ServiceError } from "./service-error.js";

export const studioIdentitySchema = z.object({
  top: z.string().max(3), skirt: z.string().max(3), bag: z.string().max(3),
  consent: z.boolean().default(false), confirmed: z.boolean().default(false),
  request_id: z.uuid().optional(),
}).refine(validStudioLook, { message: "請選擇有效的示範穿搭。" });

export function studioIdentitySource(avatar: Avatar): string | null {
  const path = avatar.source_path || avatar.front_path;
  return path.startsWith(`${avatar.user_id}/photos/`) &&
    /^[a-zA-Z0-9-]+\/photos\/[a-zA-Z0-9-]+\.(?:jpg|jpeg|png|webp)$/.test(path) ? path : null;
}

export async function studioIdentityInput(photo: Buffer, look: { top: string; skirt: string; bag: string }, sourcePath: string) {
  if (!validStudioLook(look)) throw new ServiceError(400, "請選擇有效的示範穿搭。", true);
  if (photo.length > 10 * 1024 * 1024) throw new ServiceError(400, "照片不可超過 10 MB。", true);
  const meta = await sharp(photo, { limitInputPixels: 40_000_000 }).metadata();
  if (!["jpeg", "png", "webp"].includes(meta.format || "") || !meta.width || !meta.height || Math.min(meta.width, meta.height) < 400)
    throw new ServiceError(400, "請提供至少 400 × 400 的 JPG、PNG 或 WebP 照片。", true);
  const outfit = await readFile(resolve("public/try-on", studioFile(look)));
  const hash = fingerprint({ version: 1, type: "studio-identity", source: sourcePath, photo: imageHash(photo), outfit: imageHash(outfit), settings: modelSettings() });
  return { hash, photo, outfit };
}

export async function generateStudioIdentity(input: { photo: Buffer; outfit: Buffer }): Promise<Buffer> {
  if (modelMode() !== "ai") throw new ServiceError(503, "臉孔同步服務尚未啟用，請稍後再試。", true);
  requireModelService();
  const prompt = [
    "Edit IMAGE 2, the full-body studio outfit photograph. IMAGE 1 is ONLY the identity reference uploaded by the user.",
    "Replace the studio model's face with the identity from IMAGE 1. Preserve the reference person's facial features, skin tone and recognizable identity. Blend the face naturally with the target head angle and lighting. Do not beautify or change age.",
    "Preserve IMAGE 2's exact clothing, neckline, seams, fabric, colors, accessories, bag, pose, body proportions, hair framing, camera framing, lighting and background. Do not copy clothing or background from IMAGE 1. Do not change the studio model's body to imply the user's measurements.",
    "Return exactly one photorealistic full-body portrait with the entire head and shoes visible. No text, logos, extra people or extra accessories.",
  ].join("\n");
  if (modelProvider() === "openai") return generateOpenAIImage(prompt, [input.photo, input.outfit]);
  const images = await Promise.all([input.photo, input.outfit].map(async photo => ({
    type: "image" as const, mime_type: "image/jpeg",
    data: (await sharp(photo, { limitInputPixels: 40_000_000 }).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 95 }).toBuffer()).toString("base64"),
  })));
  return generateGeminiImage(prompt, images);
}
