import { get, writable, type Writable } from "svelte/store";
import { demoData, demoMedia } from "../demo-data";
import type { BeRealData, ImportCompatibilityReport, MediaMap } from "../types";
import {
  ArchiveParseError,
  MediaResolver,
  parseBeRealZip,
} from "../zip-parser";

type ProgressInfo = { total: number; loaded: number; message: string };

interface AppStore {
  data: Writable<BeRealData | null>;
  media: Writable<MediaMap | null>;
  mediaResolver: Writable<MediaResolver | null>;
  privacyMode: Writable<boolean>;
  report: Writable<ImportCompatibilityReport | null>;
  isLoading: Writable<boolean>;
  progress: Writable<ProgressInfo>;
  error: Writable<string | null>;
  loadFiles: (zipFile: File, gzFile: File | null) => Promise<void>;
  loadDemoData: () => void;
  resetData: () => void;
  togglePrivacyMode: () => void;
}

export function userMessageForArchiveError(error: unknown): string {
  return error instanceof ArchiveParseError
    ? error.message
    : "An unknown error occurred during parsing.";
}

function releaseMedia(
  media: MediaMap | null,
  resolver: MediaResolver | null,
): void {
  resolver?.dispose();
  const urls = new Set(Object.values(media ?? {}));
  for (const url of urls) {
    if (typeof url === "string" && url.startsWith("blob:"))
      URL.revokeObjectURL(url);
  }
}

function createAppStore(): AppStore {
  const data = writable<BeRealData | null>(null);
  const media = writable<MediaMap | null>(null);
  const mediaResolver = writable<MediaResolver | null>(null);
  const privacyMode = writable(false);
  const report = writable<ImportCompatibilityReport | null>(null);
  const isLoading = writable(false);
  const progress = writable<ProgressInfo>({
    total: 100,
    loaded: 0,
    message: "",
  });
  const error = writable<string | null>(null);
  let importId = 0;

  async function loadFiles(zipFile: File, gzFile: File | null): Promise<void> {
    resetData();
    const currentImport = importId;
    if (!zipFile) {
      error.set("Please select a ZIP file.");
      return;
    }

    if (!zipFile.name.toLowerCase().endsWith(".zip")) {
      error.set("Please select a valid ZIP file.");
      return;
    }

    if (gzFile && !gzFile.name.toLowerCase().endsWith(".gz")) {
      error.set("Please select a valid GZ file.");
      return;
    }

    isLoading.set(true);
    progress.set({ total: 100, loaded: 0, message: "Starting..." });

    try {
      const result = await parseBeRealZip(zipFile, gzFile, (update) => {
        if (currentImport === importId) progress.set(update);
      });

      if (currentImport !== importId) {
        releaseMedia(result.media, result.mediaResolver);
        return;
      }

      report.set(result.report);
      mediaResolver.set(result.mediaResolver);
      media.set(result.media);
      data.set(result.data);
    } catch (e) {
      if (currentImport === importId) error.set(userMessageForArchiveError(e));
    } finally {
      if (currentImport === importId) isLoading.set(false);
    }
  }

  function resetData(): void {
    importId++;
    releaseMedia(get(media), get(mediaResolver));
    data.set(null);
    media.set(null);
    mediaResolver.set(null);
    report.set(null);
    isLoading.set(false);
    error.set(null);
    progress.set({ total: 100, loaded: 0, message: "" });
  }

  function loadDemoData(): void {
    resetData();
    mediaResolver.set(MediaResolver.fromMap(demoMedia));
    media.set(demoMedia);
    data.set(demoData);
  }

  function togglePrivacyMode(): void {
    privacyMode.update((enabled) => !enabled);
  }

  return {
    data,
    media,
    mediaResolver,
    privacyMode,
    report,
    isLoading,
    progress,
    error,
    loadFiles,
    loadDemoData,
    resetData,
    togglePrivacyMode,
  };
}

export const appStore = createAppStore();
