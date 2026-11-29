import { createClient } from "@supabase/supabase-js";

const email = process.env.DEMO_EMAIL || "demo@kiki.studio";
const password = process.env.DEMO_PASSWORD || "KikiDemo2026!";
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY || !process.env.SUPABASE_PUBLISHABLE_KEY)
  throw new Error("請先設定 SUPABASE_URL、SUPABASE_SECRET_KEY 與 SUPABASE_PUBLISHABLE_KEY。");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, options);
const { error } = await admin.auth.admin.createUser({
  email, password, email_confirm: true, user_metadata: { display_name: "KIKI 體驗者" },
});
if (error && error.code !== "email_exists" && !/already.*registered|already.*exists/i.test(error.message))
  throw new Error("體驗帳號建立失敗，請確認後端管理金鑰與 Supabase 連線。");
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, options);
const login = await db.auth.signInWithPassword({ email, password });
if (login.error) throw new Error("帳號已存在，但設定的體驗密碼無法登入。既有密碼未變更，請指定其他 DEMO_EMAIL 或正確的 DEMO_PASSWORD。");
const profile = await db.from("kiki_profiles").select("user_id").eq("user_id", login.data.user.id).single();
if (profile.error) throw new Error("帳號可登入，但個人資料尚未就緒，請確認已完成資料庫設定。");
await db.auth.signOut();
console.log(`體驗帳號已準備完成並驗證可登入：${email}`);
