export const RADAR_TIMEZONE = "Europe/Budapest";

export function budapestDay(value: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: RADAR_TIMEZONE }).format(value);
}

export function isPublicationDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Shift a calendar date, independently of the browser timezone and DST. */
export function shiftPublicationDay(value: string, days: number): string {
  if (!isPublicationDay(value)) throw new Error("Érvénytelen nap");
  const parsed = new Date(`${value}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function formatRadarTime(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString("hu-HU", {
    timeZone: RADAR_TIMEZONE, dateStyle: "medium", timeStyle: "short",
  }) : "—";
}

export interface DailyTopRow {
  rank: number;
  youtube_video_id: string;
  podcast_title: string;
  podcast_slug: string;
  episode_title: string;
  episode_slug: string | null;
  published_at: string;
  observed_at: string;
  view_count: number;
  measurement_age_seconds: number;
  source_type: "rss" | "youtube";
  source_url: string;
}

export interface DailyEdition {
  publication_day: string;
  finalizes_at: string;
  measurement_window_closed: boolean;
  eligible_count: number;
  measured_count: number;
  waiting_count: number;
  missed_count: number;
  pending_classification_count: number;
  revision: number;
  edition_saved_at: string | null;
  previous_editions: { revision: number; saved_at: string; measured_count: number }[];
  rows: DailyTopRow[];
}

export function dailyEditionLabel(edition: Pick<DailyEdition, "measurement_window_closed" | "missed_count">): string {
  if (!edition.measurement_window_closed) return "Előzetes lista";
  return edition.missed_count > 0 ? "Mérési ablak lezárult · hiányzó mérések" : "Mérési ablak lezárult";
}
