import crypto from "crypto";

export function generateSlug(title: string): string {
  const baseSlug = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")   // remove special chars
    .replace(/\s+/g, "-")           // spaces → hyphen
    .replace(/-+/g, "-")            // collapse multiple hyphens
    .replace(/^-+|-+$/g, "");       // remove leading/trailing hyphen

  const randomSuffix = crypto
    .randomBytes(4)
    .toString("base64url")
    .slice(0, 6);

  return `${baseSlug}-${randomSuffix}`;
}
