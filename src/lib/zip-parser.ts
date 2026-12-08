import JSZip from "jszip";
import type {
  BeRealData,
  Conversation,
  ImportWarning,
  ImportCompatibilityReport,
  ImportSectionReport,
  ImportSectionName,
  MediaMap,
  ProgressCallback,
} from "@/lib/types";
import { APP_VERSION } from "./version";
import { parseAnalytics } from "./archive/analytics";
import { parseJsonSection, type SectionResult } from "./archive/json-sections";
import {
  ArchiveParseError,
  ArchiveReadBudget,
  archiveError,
  validateArchiveSizes,
  MAX_ANALYTICS_GZIP_INPUT_BYTES,
  MAX_ZIP_INPUT_BYTES,
} from "./archive/limits";
import { mapConversation, mapExport } from "./archive/mappers";
import { MediaResolver } from "./archive/media-resolver";
import { relativeExportPath } from "./archive/paths";
import {
  isRawComment,
  isRawFriend,
  isRawFriendRequest,
  isRawMemory,
  isRawPost,
  isRawPushToken,
  isRawRealmoji,
  isRawTerm,
  isRawUser,
  validateChatLog,
  validatePushSettings,
  validateRecordArray,
} from "./archive/validators";

export { ArchiveParseError, type ArchiveErrorCode } from "./archive/limits";
export { MediaResolver } from "./archive/media-resolver";

const PROGRESS_UPDATE_INTERVAL = 5;
const EXPORT_METADATA_FILES = new Set([
  "user.json",
  "friends.json",
  "friend-requests.json",
  "posts.json",
  "memories.json",
  "comments.json",
  "realmojis.json",
  "push-settings.json",
  "push-tokens.json",
  "terms.json",
]);
const ALLOWED_MIME_TYPES = [
  "application/zip",
  "application/x-gzip",
  "application/gzip",
] as const;

function detectExportRoot(files: Record<string, JSZip.JSZipObject>): string {
  const scores = new Map<string, number>();

  for (const file of Object.values(files)) {
    if (file.dir) continue;
    const segments = file.name.split("/");
    const metadataFile = segments.at(-1);
    if (
      !metadataFile ||
      !EXPORT_METADATA_FILES.has(metadataFile) ||
      segments[0] === "__MACOSX"
    ) {
      continue;
    }
    const candidate = segments.slice(0, -1).join("/");
    scores.set(candidate, (scores.get(candidate) ?? 0) + 1);
  }

  const bestScore = Math.max(0, ...scores.values());
  if (bestScore === 0) {
    archiveError(
      "INVALID_ARCHIVE",
      "No supported BeReal metadata files were found.",
    );
  }
  const bestRoots = [...scores.entries()].filter(
    ([, score]) => score === bestScore,
  );
  if (bestRoots.length !== 1) {
    archiveError(
      "INVALID_ARCHIVE",
      "Multiple BeReal export roots contain the same amount of supported metadata.",
    );
  }
  return bestRoots[0][0];
}

async function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (
    !ALLOWED_MIME_TYPES.some(
      (type) =>
        file.type.includes(type) ||
        file.name.toLowerCase().endsWith(type.includes("zip") ? ".zip" : ".gz"),
    )
  ) {
    archiveError(
      "INVALID_FILE_TYPE",
      "Invalid file type. Expected a ZIP or GZ file.",
    );
  }

  if (typeof file.arrayBuffer === "function") {
    try {
      return await file.arrayBuffer();
    } catch {
      archiveError("INVALID_ARCHIVE", "Failed to read file.");
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () =>
      reject(new ArchiveParseError("INVALID_ARCHIVE", "Failed to read file."));
    reader.readAsArrayBuffer(file);
  });
}

function selectedConversationFiles(
  files: Record<string, JSZip.JSZipObject>,
  exportRoot: string,
): { path: string; id: string }[] {
  return Object.keys(files).flatMap((path) => {
    const relativePath = relativeExportPath(path, exportRoot);
    const match = relativePath?.match(
      /^conversations\/([^/]+)\/chat_log\.json$/,
    );
    return match ? [{ path, id: match[1] }] : [];
  });
}

async function parseConversations(
  zip: JSZip,
  conversationFiles: { path: string; id: string }[],
  warnings: ImportWarning[],
  readBudget: ArchiveReadBudget,
): Promise<Conversation[]> {
  const conversations: Conversation[] = [];
  for (const { path, id } of conversationFiles) {
    const { value } = await parseJsonSection(
      zip,
      path,
      "conversations",
      validateChatLog,
      warnings,
      readBudget,
    );
    if (value) conversations.push(mapConversation(id, value));
  }
  return conversations;
}

interface ArchiveImportOptions {
  /** Existing callers receive a synchronous media map unless they opt into lazy media. */
  eagerMedia?: boolean;
  cacheCapacity?: number;
}

export async function parseBeRealZip(
  zipFile: File,
  gzFile: File | null,
  onProgress: ProgressCallback,
  options: ArchiveImportOptions = {},
): Promise<{
  data: BeRealData;
  media: MediaMap;
  mediaResolver: MediaResolver;
  warnings: ImportWarning[];
  report: ImportCompatibilityReport;
}> {
  if (!zipFile) {
    throw new Error("A zip file is required");
  }

  if (!onProgress || typeof onProgress !== "function") {
    throw new Error("Progress callback is required");
  }

  if (!zipFile.name.toLowerCase().endsWith(".zip")) {
    archiveError("INVALID_FILE_TYPE", "First file must be a .zip file");
  }

  if (gzFile && !gzFile.name.toLowerCase().endsWith(".gz")) {
    archiveError("INVALID_FILE_TYPE", "Second file must be a .gz file");
  }

  if (zipFile.size > MAX_ZIP_INPUT_BYTES) {
    archiveError("INPUT_TOO_LARGE", "ZIP input exceeds the 500 MiB limit.");
  }

  if (gzFile && gzFile.size > MAX_ANALYTICS_GZIP_INPUT_BYTES) {
    archiveError(
      "INPUT_TOO_LARGE",
      "Analytics input exceeds the 100 MiB limit.",
    );
  }

  onProgress({ total: 100, loaded: 2, message: "Starting data parsing..." });
  onProgress({ total: 100, loaded: 5, message: "Reading files..." });
  const [zipBuffer, gzBuffer] = await Promise.all([
    readFileAsArrayBuffer(zipFile),
    gzFile ? readFileAsArrayBuffer(gzFile) : Promise.resolve(null),
  ]);

  onProgress({
    total: 100,
    loaded: 10,
    message: "Decompressing and parsing data...",
  });

  let rawZip: JSZip;
  try {
    rawZip = await JSZip.loadAsync(zipBuffer);
  } catch {
    archiveError("INVALID_ARCHIVE", "The ZIP archive is invalid or corrupted.");
  }

  validateArchiveSizes(Object.values(rawZip.files));
  const readBudget = new ArchiveReadBudget();
  const warnings: ImportWarning[] = [];
  const analytics = gzBuffer ? parseAnalytics(gzBuffer) : undefined;
  if (analytics?.skippedRecords) {
    warnings.push({ section: "analytics", code: "INVALID_RECORDS" });
  }

  const exportRoot = detectExportRoot(rawZip.files);
  const zip = exportRoot ? rawZip.folder(exportRoot)! : rawZip;
  const data: BeRealData = { analytics: analytics?.events ?? [] };

  onProgress({ total: 100, loaded: 25, message: "Parsing JSON files..." });
  const [
    userResult,
    friendsResult,
    friendRequestsResult,
    postsResult,
    memoriesResult,
    commentsResult,
    realmojisResult,
    pushSettingsResult,
    pushTokensResult,
    termsResult,
  ] = await Promise.all([
    parseJsonSection(
      zip,
      "user.json",
      "user",
      (value) => (isRawUser(value) ? { value } : null),
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "friends.json",
      "friends",
      (value) => validateRecordArray(value, isRawFriend),
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "friend-requests.json",
      "friendRequests",
      (value) => validateRecordArray(value, isRawFriendRequest),
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "posts.json",
      "posts",
      (value) => validateRecordArray(value, isRawPost),
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "memories.json",
      "memories",
      (value) => validateRecordArray(value, isRawMemory),
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "comments.json",
      "comments",
      (value) => validateRecordArray(value, isRawComment),
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "realmojis.json",
      "realmojis",
      (value) => validateRecordArray(value, isRawRealmoji),
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "push-settings.json",
      "pushSettings",
      validatePushSettings,
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "push-tokens.json",
      "pushTokens",
      (value) => validateRecordArray(value, isRawPushToken),
      warnings,
      readBudget,
    ),
    parseJsonSection(
      zip,
      "terms.json",
      "terms",
      (value) => validateRecordArray(value, isRawTerm),
      warnings,
      readBudget,
    ),
  ]);
  if (
    userResult.state !== "valid" &&
    postsResult.state !== "valid" &&
    memoriesResult.state !== "valid"
  ) {
    archiveError(
      "INVALID_STRUCTURE",
      "The export does not contain valid user, posts, or memories data.",
    );
  }

  onProgress({ total: 100, loaded: 40, message: "Mapping data structures..." });
  mapExport(data, {
    userRaw: userResult.value,
    friendsRaw: friendsResult.value,
    friendRequestsRaw: friendRequestsResult.value,
    postsRaw: postsResult.value,
    memoriesRaw: memoriesResult.value,
    commentsRaw: commentsResult.value,
    realmojisRaw: realmojisResult.value,
    pushSettings: pushSettingsResult.value,
    pushTokensRaw: pushTokensResult.value,
    termsRaw: termsResult.value,
  });

  onProgress({ total: 100, loaded: 50, message: "Parsing conversations..." });
  const conversationFiles = selectedConversationFiles(rawZip.files, exportRoot);
  data.conversations = await parseConversations(
    rawZip,
    conversationFiles,
    warnings,
    readBudget,
  );
  const conversationFileCount = conversationFiles.length;

  onProgress({ total: 100, loaded: 60, message: "Indexing media..." });
  const mediaResolver = new MediaResolver(rawZip, {
    exportRoot,
    readBudget,
    cacheCapacity: options.cacheCapacity,
  });

  const sectionReport = <T>(
    section: ImportSectionName,
    result: SectionResult<T>,
  ): ImportSectionReport => ({
    section,
    status:
      result.state === "valid"
        ? "recognized"
        : result.state === "missing"
          ? "missing"
          : "invalid",
    acceptedRecords: result.acceptedRecords,
    skippedRecords: result.skippedRecords,
    warningCodes: warnings
      .filter((warning) => warning.section === section)
      .map((warning) => warning.code),
  });
  const relativeEntries = Object.values(zip.files).flatMap((file) => {
    const name = relativeExportPath(file.name, exportRoot);
    return name === null ? [] : [{ file, name }];
  });
  const unknownJsonFiles = relativeEntries.filter(
    ({ file, name }) =>
      !file.dir &&
      name.endsWith(".json") &&
      !EXPORT_METADATA_FILES.has(name) &&
      !/^conversations\/[^/]+\/chat_log\.json$/.test(name),
  ).length;
  const analyticsWarnings = warnings
    .filter((warning) => warning.section === "analytics")
    .map((warning) => warning.code);
  const conversationWarnings = warnings
    .filter((warning) => warning.section === "conversations")
    .map((warning) => warning.code);
  const report: ImportCompatibilityReport = {
    appVersion: APP_VERSION,
    parserVersion: "1",
    sections: [
      sectionReport("user", userResult),
      sectionReport("friends", friendsResult),
      sectionReport("friendRequests", friendRequestsResult),
      sectionReport("posts", postsResult),
      sectionReport("memories", memoriesResult),
      sectionReport("comments", commentsResult),
      sectionReport("realmojis", realmojisResult),
      sectionReport("pushSettings", pushSettingsResult),
      sectionReport("pushTokens", pushTokensResult),
      sectionReport("terms", termsResult),
      {
        section: "conversations",
        status:
          conversationFileCount === 0
            ? "missing"
            : data.conversations.length > 0
              ? "recognized"
              : "invalid",
        acceptedRecords: data.conversations.length,
        skippedRecords: Math.max(
          0,
          conversationFileCount - data.conversations.length,
        ),
        warningCodes: conversationWarnings,
      },
      {
        section: "analytics",
        status: gzFile ? "recognized" : "missing",
        acceptedRecords: data.analytics?.length ?? 0,
        skippedRecords: analytics?.skippedRecords ?? 0,
        warningCodes: analyticsWarnings,
      },
    ],
    recognizedMedia: mediaResolver.recognizedMedia,
    get invalidMedia() {
      return mediaResolver.invalidMedia;
    },
    unknownJsonFiles,
  };

  let media: MediaMap = {};
  try {
    if (options.eagerMedia !== false) {
      media = await mediaResolver.materialize((completed, total) => {
        if (completed % PROGRESS_UPDATE_INTERVAL === 0 || completed === total) {
          onProgress({
            total: 100,
            loaded: 60 + Math.round((completed / total) * 39),
            message: `Extracting media ${completed}/${total}`,
          });
        }
      });
    }
    onProgress({ total: 100, loaded: 100, message: "Done!" });
  } catch (error) {
    mediaResolver.dispose();
    for (const url of new Set(Object.values(media))) URL.revokeObjectURL(url);
    if (error instanceof ArchiveParseError) throw error;
    archiveError(
      "INVALID_ARCHIVE",
      "Could not extract media from the archive.",
    );
  }

  return { data, media, mediaResolver, warnings, report };
}
