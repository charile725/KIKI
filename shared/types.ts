export const fits = ["緊身", "合身", "微寬鬆", "Oversized"] as const;
export type Fit = (typeof fits)[number];
// Profile preferences are independent of product labels, which may still say 貼身.
export function normalizeFit(fit: Fit | "貼身"): Fit {
  return fit === "貼身" ? "緊身" : fit;
}
export const fitDescriptions: Partial<Record<Fit, string>> = {
  緊身: "衣服貼著身體，能看出身形線條。",
  合身: "衣服順著身形，還留有一點活動空間。",
};
export interface ProductSize {
  label: string;
  chest: number;
  length: number;
  shoulder?: number;
  sleeve?: number;
  waist?: number;
  stock: number;
}
export interface Product {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  price: number;
  image: string;
  color: string;
  color_hex: string;
  colors: { name: string; hex: string }[];
  fit: Fit | "貼身";
  sizes: ProductSize[];
  tags: string[];
  description: string;
  material: string;
  sleeve_type?: "short" | "long";
  length_style?: "cropped" | "regular" | "long";
  shoulder_style?: "set-in" | "drop";
  fit_ease_adjustment?: number;
}
export interface Body {
  height: number;
  weight: number;
  shoulder?: number;
  chest?: number;
  waist?: number;
  hip?: number;
  arm?: number;
  torso?: number;
}
export interface Profile {
  user_id: string;
  display_name: string;
  fit_preference: Fit;
  personalize: boolean;
  external_ai_consent: boolean;
}
export interface Avatar extends Body {
  id: string;
  user_id: string;
  front_path: string;
  side_path: string;
  source_path?: string | null;
  created_at: string;
}
export interface GenerationResult {
  avatar?: Avatar;
  mode?: "demo" | "ai";
  pending?: boolean;
  reused?: boolean;
  generation_id?: string;
}
export interface GenerationStatus {
  id?: string;
  status: "not_found" | "processing" | "completed" | "failed" | "uncertain";
  result?: Record<string, unknown> | null;
  error?: string | null;
  safe_to_retry?: boolean;
}
export interface StudioIdentityResult {
  type: "studio-identity";
  result_path: string;
  source_path: string;
  outfit: string;
}
export interface Tryon {
  id: string;
  user_id: string;
  avatar_id: string;
  product_id: string;
  size: string;
  color: string;
  status: "processing" | "completed" | "failed";
  mode: "demo" | "ai";
  result_path: string | null;
  error: string | null;
  created_at: string;
}
export interface Outfit {
  id: string;
  user_id: string;
  tryon_id: string;
  name: string;
  created_at: string;
}
export interface Recommendation {
  product_id: string;
  reason: string;
}
export interface RecommendationResult {
  mode: "demo" | "ai";
  message: string;
  recommendations: Recommendation[];
}
export interface AppConfig {
  supabaseUrl: string;
  supabaseKey: string;
  configured: boolean;
  instantSignup?: boolean;
  modelMode?: "demo" | "ai";
  studioIdentityAvailable?: boolean;
  recommendationMode: "demo" | "ai";
  tryonMode: "demo" | "ai";
}
