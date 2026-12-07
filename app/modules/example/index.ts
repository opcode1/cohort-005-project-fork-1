import { slugify } from "./lib/impl";

/** A URL slug for a title: lowercase words joined by hyphens. */
export function toSlug(title: string): string {
  return slugify(title);
}
