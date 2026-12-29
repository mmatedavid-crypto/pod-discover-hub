import { stripHtml } from "@/lib/text";
import { isHungarianishPlainPublicText } from "../../supabase/functions/_shared/public-text-language";

export function isHungarianishPublicText(text?: string | null): boolean {
  const raw = stripHtml(text || "").replace(/\s+/g, " ").trim();
  return isHungarianishPlainPublicText(raw);
}

export function sanitizeHungarianPublicText(text?: string | null): string {
  const clean = stripHtml(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return isHungarianishPublicText(clean) ? clean : "";
}
