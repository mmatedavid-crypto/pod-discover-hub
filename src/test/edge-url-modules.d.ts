// App typechecking also includes Vitest's imports of shared Edge helpers.
// Reuse the installed SDK types for this exact Deno URL; Vitest mocks its runtime.
declare module "https://esm.sh/@supabase/supabase-js@2.45.0" {
  export { createClient } from "@supabase/supabase-js";
}
