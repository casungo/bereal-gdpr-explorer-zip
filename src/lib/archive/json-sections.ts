import type JSZip from "jszip";
import type { ImportWarning } from "../types";
import { ArchiveParseError, type ArchiveReadBudget } from "./limits";
import type { ValidatedValue } from "./validators";

export interface SectionResult<T> {
  value?: T;
  state: "missing" | "valid" | "invalid";
  acceptedRecords: number;
  skippedRecords: number;
}

export async function parseJsonSection<T>(
  zip: JSZip,
  path: string,
  section: string,
  validate: (value: unknown) => ValidatedValue<T> | null,
  warnings: ImportWarning[],
  readBudget: ArchiveReadBudget,
): Promise<SectionResult<T>> {
  const file = zip.file(path);
  if (!file) {
    return { state: "missing", acceptedRecords: 0, skippedRecords: 0 };
  }
  let parsed: unknown;
  try {
    const decoder = new TextDecoder();
    const chunks: string[] = [];
    await readBudget.read(file, (chunk) => {
      chunks.push(decoder.decode(chunk, { stream: true }));
    });
    chunks.push(decoder.decode());
    parsed = JSON.parse(chunks.join(""));
  } catch (error) {
    if (error instanceof ArchiveParseError) throw error;
    warnings.push({ section, code: "MALFORMED_JSON" });
    return { state: "invalid", acceptedRecords: 0, skippedRecords: 0 };
  }
  const validated = validate(parsed);
  if (!validated) {
    warnings.push({ section, code: "INVALID_SHAPE" });
    return {
      state: "invalid",
      acceptedRecords: 0,
      skippedRecords: Array.isArray(parsed) ? parsed.length : 1,
    };
  }
  if (validated.discardedRecords) {
    warnings.push({ section, code: "INVALID_RECORDS" });
  }
  const acceptedRecords = Array.isArray(validated.value)
    ? validated.value.length
    : 1;
  return {
    value: validated.value,
    state: "valid",
    acceptedRecords,
    skippedRecords: Array.isArray(parsed)
      ? Math.max(0, parsed.length - acceptedRecords)
      : 0,
  };
}
