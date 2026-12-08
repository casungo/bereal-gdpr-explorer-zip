import { Inflate } from "pako";
import type { AnalyticsEvent } from "../types";
import {
  ArchiveParseError,
  MAX_ANALYTICS_UNCOMPRESSED_BYTES,
  archiveError,
} from "./limits";
import { mapAnalyticsEvent } from "./mappers";
import { isAnalyticsEvent } from "./validators";

function inflateAnalytics(buffer: ArrayBuffer): string {
  const inflater = new Inflate({ windowBits: 31 });
  const decoder = new TextDecoder();
  const segments: string[] = [];
  let expandedBytes = 0;
  inflater.onData = (chunk) => {
    expandedBytes += chunk.byteLength;
    if (expandedBytes > MAX_ANALYTICS_UNCOMPRESSED_BYTES) {
      archiveError(
        "ARCHIVE_TOO_LARGE",
        "Expanded analytics data exceeds the 512 MiB limit.",
      );
    }
    segments.push(decoder.decode(chunk, { stream: true }));
  };

  try {
    if (!inflater.push(buffer, true) || !inflater.ended || inflater.err) {
      throw new Error("Inflation did not finish");
    }
  } catch (error) {
    if (error instanceof ArchiveParseError) throw error;
    archiveError(
      "INVALID_ANALYTICS",
      "The analytics GZ file is invalid or corrupted.",
    );
  }

  segments.push(decoder.decode());
  return segments.join("");
}

export function parseAnalytics(buffer: ArrayBuffer): {
  events: AnalyticsEvent[];
  skippedRecords: number;
} {
  const text = inflateAnalytics(buffer);
  const events: AnalyticsEvent[] = [];
  let skippedRecords = 0;

  const addEvent = (value: unknown) => {
    if (isAnalyticsEvent(value)) events.push(mapAnalyticsEvent(value));
    else skippedRecords++;
  };

  if (text.trimStart().startsWith("[")) {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      // An NDJSON file can begin with a malformed line.
    }
    if (Array.isArray(value)) {
      value.forEach(addEvent);
      return { events, skippedRecords };
    }
  }

  let firstInvalidLine: number | undefined;
  let parsedLines = 0;
  let lineNumber = 0;
  let start = 0;
  while (start < text.length) {
    const newline = text.indexOf("\n", start);
    const end = newline < 0 ? text.length : newline;
    const line = text.slice(start, end).trim();
    start = end + 1;
    lineNumber++;
    if (!line) continue;

    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      firstInvalidLine ??= lineNumber;
      skippedRecords++;
      continue;
    }
    parsedLines++;
    addEvent(value);
  }

  if (firstInvalidLine !== undefined && parsedLines === 0) {
    archiveError(
      "INVALID_ANALYTICS",
      `Analytics data contains invalid JSON at line ${firstInvalidLine}.`,
    );
  }

  return { events, skippedRecords };
}
