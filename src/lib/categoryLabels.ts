import { slugify } from "./slug";
import { CATEGORY_TO_HU } from "../../supabase/functions/_shared/category-labels";
export { categoryLabel } from "../../supabase/functions/_shared/category-labels";

export function categoryHref(category?: string | null): string {
  if (!category) return "/kategoriak";
  return `/kategoria/${CATEGORY_TO_HU[category]?.slug || slugify(category)}`;
}
