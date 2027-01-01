import { NextResponse } from "next/server";
import { z } from "zod";

/**
 * Strips control characters and lone surrogates (both rejected by Postgres TEXT/JSONB)
 * and trims. Single-line by default; `multiline` keeps newlines and tabs.
 */
export function cleanText(raw: string, multiline = false): string {
  const wellFormed = raw.replace(/\r\n?/g, "\n").replace(/\p{Cs}/gu, "");
  return multiline
    ? wellFormed.replace(/[^\P{Cc}\n\t]/gu, "").trim()
    : wellFormed.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim();
}

/** Required single-line string, sanitized, 1..max characters. */
export function requiredText(max: number) {
  return z
    .string()
    .max(max)
    .transform((s) => cleanText(s))
    .refine((s) => s.length > 0, "must not be empty");
}

/** Optional string; null, missing and blank all become undefined. */
export function optionalText(max: number, multiline = false) {
  return z
    .string()
    .max(max)
    .nullish()
    .transform((s) => (s ? cleanText(s, multiline) || undefined : undefined));
}

/** Client-visible identifier: safe in URLs, query strings and primary keys. */
export const idSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, "must be 1-64 letters, digits, '_' or '-'");

/** A real calendar day as YYYY-MM-DD (rejects 2026-02-30). */
export const calendarDateSchema = z.string().refine((s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === s;
}, "must be a valid YYYY-MM-DD date");

/**
 * Maps errors so an offline-queueing client can tell them apart: 400 means the payload is
 * wrong (do not retry), 500 means the server failed (retry).
 */
export function errorResponse(err: unknown, context: string): NextResponse {
  if (err instanceof z.ZodError) {
    const issues = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    const [first] = issues;
    return NextResponse.json(
      { error: first.path ? `${first.path}: ${first.message}` : first.message, issues },
      { status: 400 },
    );
  }
  if (err instanceof SyntaxError) {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  console.error(`[${context}]`, err);
  return NextResponse.json({ error: `${context} failed` }, { status: 500 });
}
