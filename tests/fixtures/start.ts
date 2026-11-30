import { createSupabaseFixture } from "./supabase";
// Match the API process's test-only service key for generation-history cleanup.
process.env.SUPABASE_SECRET_KEY = "sb_secret_e2e_only";
createSupabaseFixture().server.listen(54329, "127.0.0.1", () =>
  console.log("TEST ONLY Supabase contract fixture http://127.0.0.1:54329"),
);
