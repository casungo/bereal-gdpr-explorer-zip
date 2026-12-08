import type JSZip from "jszip";

const MEBIBYTE = 1024 * 1024;
const GIBIBYTE = 1024 * MEBIBYTE;
export const MAX_ZIP_INPUT_BYTES = 500 * MEBIBYTE;
export const MAX_ANALYTICS_GZIP_INPUT_BYTES = 100 * MEBIBYTE;
export const MAX_ARCHIVE_ENTRIES = 20_000;
export const MAX_ENTRY_UNCOMPRESSED_BYTES = 512 * MEBIBYTE;
export const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 2 * GIBIBYTE;
export const MAX_ANALYTICS_UNCOMPRESSED_BYTES = 512 * MEBIBYTE;
export type ArchiveErrorCode =
  | "INVALID_FILE_TYPE"
  | "INPUT_TOO_LARGE"
  | "TOO_MANY_ENTRIES"
  | "ENTRY_TOO_LARGE"
  | "ARCHIVE_TOO_LARGE"
  | "INVALID_ARCHIVE"
  | "INVALID_ANALYTICS"
  | "INVALID_STRUCTURE";

export class ArchiveParseError extends Error {
  constructor(
    public readonly code: ArchiveErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ArchiveParseError";
  }
}

export function archiveError(code: ArchiveErrorCode, message: string): never {
  throw new ArchiveParseError(code, message);
}

interface ZipObjectWithDeclaredSize extends JSZip.JSZipObject {
  _data?: { uncompressedSize?: number };
}

function declaredUncompressedSize(entry: JSZip.JSZipObject): number | null {
  const size = (entry as ZipObjectWithDeclaredSize)._data?.uncompressedSize;
  return typeof size === "number" && Number.isSafeInteger(size) && size >= 0
    ? size
    : null;
}

export function validateArchiveSizes(
  archiveEntries: JSZip.JSZipObject[],
): void {
  if (archiveEntries.length > MAX_ARCHIVE_ENTRIES) {
    archiveError(
      "TOO_MANY_ENTRIES",
      "The ZIP archive contains more than 20,000 entries.",
    );
  }

  let declaredArchiveBytes = 0;
  for (const entry of archiveEntries) {
    if (entry.dir) continue;
    const declaredBytes = declaredUncompressedSize(entry);
    if (declaredBytes === null) continue;
    if (declaredBytes > MAX_ENTRY_UNCOMPRESSED_BYTES) {
      archiveError(
        "ENTRY_TOO_LARGE",
        "A ZIP entry exceeds the 512 MiB expanded limit.",
      );
    }
    declaredArchiveBytes += declaredBytes;
    if (declaredArchiveBytes > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
      archiveError(
        "ARCHIVE_TOO_LARGE",
        "The ZIP archive exceeds the 2 GiB expanded limit.",
      );
    }
  }
}

interface StreamedZipEntry extends JSZip.JSZipObject {
  // JSZip exposes internalStream at runtime, but omits it from its declarations.
  internalStream(
    type: "uint8array",
  ): JSZip.JSZipStreamHelper<Uint8Array<ArrayBuffer>>;
}

export class ArchiveReadBudget {
  private readonly expandedBytes = new WeakMap<JSZip.JSZipObject, number>();
  private totalBytes = 0;

  async read(
    entry: JSZip.JSZipObject,
    consume: (chunk: Uint8Array<ArrayBuffer>) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    signal?.throwIfAborted();

    return new Promise((resolve, reject) => {
      const stream = (entry as StreamedZipEntry).internalStream("uint8array");
      let entryBytes = 0;
      let stopped = false;

      const stop = (error: unknown) => {
        if (stopped) return;
        stopped = true;
        stream.pause();
        signal?.removeEventListener("abort", abort);
        reject(error);
      };
      const abort = () => stop(signal?.reason);

      signal?.addEventListener("abort", abort, { once: true });
      stream
        .on("data", (chunk) => {
          if (stopped) {
            stream.pause();
            return;
          }
          try {
            entryBytes += chunk.byteLength;
            this.count(entry, entryBytes);
            consume(chunk);
          } catch (error) {
            stop(error);
          }
        })
        .on("error", stop)
        .on("end", () => {
          signal?.removeEventListener("abort", abort);
          resolve();
        })
        .resume();
    });
  }

  private count(entry: JSZip.JSZipObject, entryBytes: number): void {
    // An entry may be read again after URL eviction or for a download.
    const previousBytes = this.expandedBytes.get(entry) ?? 0;
    if (entryBytes > previousBytes) {
      this.expandedBytes.set(entry, entryBytes);
      this.totalBytes += entryBytes - previousBytes;
    }
    if (entryBytes > MAX_ENTRY_UNCOMPRESSED_BYTES) {
      archiveError(
        "ENTRY_TOO_LARGE",
        "A ZIP entry exceeds the 512 MiB expanded limit.",
      );
    }
    if (this.totalBytes > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
      archiveError(
        "ARCHIVE_TOO_LARGE",
        "The ZIP archive exceeds the 2 GiB expanded limit.",
      );
    }
  }
}
