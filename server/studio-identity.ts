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
  const path = avatar.front_path;
  return path.startsWith(`${avatar.user_id}/`) &&
    /^[a-zA-Z0-9-]+\/(?:photos|results)\/[a-zA-Z0-9-]+\.(?:jpg|jpeg|png|webp)$/.test(path) ? path : null;
}

export async function studioIdentityInput(photo: Buffer, look: { top: string; skirt: string; bag: string }, sourcePath: string) {
  if (!validStudioLook(look)) throw new ServiceError(400, "請選擇有效的示範穿搭。", true);
  if (photo.length > 10 * 1024 * 1024) throw new ServiceError(400, "照片不可超過 10 MB。", true);
  const meta = await sharp(photo, { limitInputPixels: 40_000_000 }).metadata();
  if (!["jpeg", "png", "webp"].includes(meta.format || "") || !meta.width || !meta.height || Math.min(meta.width, meta.height) < 400)
    throw new ServiceError(400, "請提供至少 400 × 400 的 JPG、PNG 或 WebP 照片。", true);
  const outfit = await readFile(resolve("public/try-on", studioFile(look)));
  const hash = fingerprint({ version: 2, type: "studio-identity", source: sourcePath, photo: imageHash(photo), outfit: imageHash(outfit), settings: modelSettings() });
  return { hash, photo, outfit };
}

export async function generateStudioIdentity(input: { photo: Buffer; outfit: Buffer }): Promise<Buffer> {
  if (modelMode() !== "ai") throw new ServiceError(503, "個人分身試穿暫時無法使用，請稍後再試。", true);
  requireModelService();
  const prompt = [
    "Edit IMAGE 1, the user's already established full-body avatar. IMAGE 2 is ONLY the reference for the currently selected complete outfit.",
    "Dress the avatar from IMAGE 1 in the complete outfit from IMAGE 2. Preserve IMAGE 1's identity, facial features, skin tone, hair, body proportions, pose and framing. Do not replace the avatar with the studio model. Do not beautify or change age.",
    "Copy IMAGE 2's exact clothing, neckline, seams, fabric, colors, accessories and bag onto the avatar. Include every selected garment and bag; if IMAGE 2 has no bag, do not add one. Adapt garment drape naturally to the avatar while preserving product details. Do not keep clothing or accessories from IMAGE 1.",
    "Return exactly one photorealistic full-body portrait with the entire head and shoes visible. No text, logos, extra people or extra accessories.",
  ].join("\n");
  if (modelProvider() === "openai") return generateOpenAIImage(prompt, [input.photo, input.outfit]);
  const images = await Promise.all([input.photo, input.outfit].map(async photo => ({
    type: "image" as const, mime_type: "image/jpeg",
    data: (await sharp(photo, { limitInputPixels: 40_000_000 }).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 95 }).toBuffer()).toString("base64"),
  })));
  return generateGeminiImage(prompt, images);
}
