import JSZip from "jszip";
import { gzip } from "pako";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArchiveParseError, parseBeRealZip } from "./zip-parser";
import { MAX_ENTRY_UNCOMPRESSED_BYTES } from "./archive/limits";
import { serializeImportReport } from "./import-report";
import { APP_VERSION } from "./version";

const bucketId = "abc-def_ghijklmnopqrstuvwxyz";

function makeFile(content: BlobPart, name: string, type: string): File {
  const file = new Blob([content], { type }) as File;
  Object.defineProperty(file, "name", { value: name });
  return file;
}

interface ArchiveOptions {
  wrapperPrefix?: string;
  sections?: Record<string, unknown>;
  media?: Record<string, Uint8Array>;
  absoluteSections?: Record<string, unknown>;
  absoluteMedia?: Record<string, Uint8Array>;
  rawSections?: Record<string, string>;
  leadingDirectories?: string[];
  analyticsLines?: unknown[];
  entryCount?: number;
}

async function makeArchive({
  wrapperPrefix,
  sections = {},
  media = {},
  absoluteSections = {},
  absoluteMedia = {},
  rawSections = {},
  leadingDirectories = [],
  analyticsLines,
  entryCount = 0,
}: ArchiveOptions = {}): Promise<{ zipFile: File; gzFile: File | null }> {
  const zip = new JSZip();
  for (const path of leadingDirectories) {
    zip.folder(path);
  }
  const root = wrapperPrefix ? zip.folder(wrapperPrefix) : zip;

  if (!root) {
    throw new Error("Could not create test zip folder");
  }

  for (const [path, value] of Object.entries(sections)) {
    root.file(path, JSON.stringify(value));
  }
  for (const [path, value] of Object.entries(media)) {
    root.file(path, value);
  }
  for (const [path, value] of Object.entries(absoluteSections)) {
    zip.file(path, JSON.stringify(value));
  }
  for (const [path, value] of Object.entries(absoluteMedia)) {
    zip.file(path, value);
  }
  for (const [path, value] of Object.entries(rawSections)) {
    root.file(path, value);
  }
  for (let index = 0; index < entryCount; index++) {
    root.file(`entry-${index}`, "");
  }

  const zipBuffer = await zip.generateAsync({ type: "arraybuffer" });
  const gzFile = analyticsLines
    ? makeFile(
        gzip(analyticsLines.map((line) => JSON.stringify(line)).join("\n")),
        "analytics.json.gz",
        "application/gzip",
      )
    : null;

  return {
    zipFile: makeFile(zipBuffer, "bereal-export.zip", "application/zip"),
    gzFile,
  };
}

function withReportedSize(file: File, size: number): File {
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function user(platform: "android" | "ios" = "android") {
  return {
    id: "user-1",
    username: "alice",
    fullname: "Alice Example",
    createdAt: "2026-01-01T10:00:00.000Z",
    platform,
  };
}

function image(path: string) {
  return {
    path,
    bucket: "photos",
    height: 1200,
    width: 900,
    mediaType: "image",
    mimeType: "image/jpeg",
  };
}

describe("parseBeRealZip", () => {
  beforeEach(() => {
    let objectUrlIndex = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(
      () => `blob:media-${++objectUrlIndex}`,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parses a nested export without an analytics sidecar", async () => {
    const archive = await makeArchive({
      wrapperPrefix: "backup/bereal-export",
      sections: {
        "user.json": {
          ...user(),
          profilePicture: {
            path: `/profile-pictures/${bucketId}/avatar.jpg`,
            bucket: "profile",
            height: "100",
            width: "100",
          },
        },
        "friends.json": [
          {
            friendUsername: "bob",
            friendFullname: "Bob Example",
            createdAt: "2026-01-02T10:00:00.000Z",
          },
        ],
        "posts.json": [
          {
            id: "post-1",
            primary: image(`/Photos/${bucketId}/primary.jpg`),
            secondary: image(`Photos/${bucketId}/secondary.jpg`),
            btsMedia: {
              ...image(`Photos/${bucketId}/bts.mp4`),
              mediaType: "video",
              mimeType: "video/mp4",
            },
            takenAt: "2026-01-03T10:00:00.000Z",
          },
        ],
        "memories.json": [
          {
            id: "memory-1",
            frontImage: image(`Photos/${bucketId}/memory-front.jpg`),
            backImage: image(`Photos/${bucketId}/memory-back.jpg`),
            isLate: true,
            date: "2026-01-04",
            takenTime: "2026-01-04T10:05:00.000Z",
            berealMoment: "2026-01-04T10:00:00.000Z",
          },
        ],
      },
      media: {
        [`Photos/${bucketId}/primary.jpg`]: new Uint8Array([1]),
        [`Photos/${bucketId}/secondary.jpg`]: new Uint8Array([2]),
        [`Photos/${bucketId}/bts.mp4`]: new Uint8Array([3]),
        [`Photos/${bucketId}/memory-front.jpg`]: new Uint8Array([4]),
        [`Photos/${bucketId}/memory-back.jpg`]: new Uint8Array([5]),
        [`profile-pictures/${bucketId}/avatar.jpg`]: new Uint8Array([6]),
      },
    });

    const result = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(result.data.user?.username).toBe("alice");
    expect(result.data.friends).toHaveLength(1);
    expect(result.data.posts?.[0]).toMatchObject({
      id: "post-1",
      primary: { path: "Photos/primary.jpg" },
      secondary: { path: "Photos/secondary.jpg" },
      video: { path: "Photos/bts.mp4" },
    });
    expect(result.data.memories?.[0]).toMatchObject({
      id: "memory-1",
      primary: { path: "Photos/memory-front.jpg" },
      lateInSeconds: 300,
    });
    expect(result.media["profile-pictures/avatar.jpg"]).toBeDefined();
    expect(result.data.analytics).toEqual([]);
  });

  it("reports complete and unknown archive content without values", async () => {
    const archive = await makeArchive({
      sections: {
        "user.json": user(),
        "friends.json": [],
        "posts.json": [
          {
            id: "private-post-id",
            primary: image("Photos/primary.jpg"),
            secondary: image("Photos/secondary.jpg"),
            takenAt: "2026-01-03T10:00:00.000Z",
          },
        ],
        "private-unknown.json": { privateValue: "do-not-report" },
      },
      media: {
        "Photos/primary.jpg": new Uint8Array([1]),
        "Photos/secondary.jpg": new Uint8Array([2]),
      },
    });

    const { report } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(report).toMatchObject({
      appVersion: APP_VERSION,
      parserVersion: "1",
      recognizedMedia: 2,
      invalidMedia: 0,
      unknownJsonFiles: 1,
    });
    expect(report.sections.map(({ section }) => section)).toEqual([
      "user",
      "friends",
      "friendRequests",
      "posts",
      "memories",
      "comments",
      "realmojis",
      "pushSettings",
      "pushTokens",
      "terms",
      "conversations",
      "analytics",
    ]);
    expect(report.sections.find(({ section }) => section === "user")).toEqual({
      section: "user",
      status: "recognized",
      acceptedRecords: 1,
      skippedRecords: 0,
      warningCodes: [],
    });
    expect(
      report.sections.find(({ section }) => section === "friends"),
    ).toMatchObject({ status: "recognized", acceptedRecords: 0 });
    expect(JSON.stringify(report)).not.toContain("private-post-id");
    expect(JSON.stringify(report)).not.toContain("do-not-report");
    expect(JSON.stringify(report)).not.toContain("private-unknown");
  });

  it("distinguishes missing, malformed, and mixed optional sections", async () => {
    const archive = await makeArchive({
      sections: {
        "user.json": user(),
        "comments.json": [
          {
            id: "comment-1",
            postId: "post-1",
            userId: "user-1",
            username: "alice",
            content: "private-comment-text",
            createdAt: "2026-01-03T10:00:00.000Z",
          },
          { privateValue: "skipped-value" },
        ],
      },
      rawSections: { "friends.json": "{" },
    });

    const { report } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );
    const bySection = Object.fromEntries(
      report.sections.map((section) => [section.section, section]),
    );

    expect(bySection.friends).toEqual({
      section: "friends",
      status: "invalid",
      acceptedRecords: 0,
      skippedRecords: 0,
      warningCodes: ["MALFORMED_JSON"],
    });
    expect(bySection.comments).toEqual({
      section: "comments",
      status: "recognized",
      acceptedRecords: 1,
      skippedRecords: 1,
      warningCodes: ["INVALID_RECORDS"],
    });
    expect(bySection.memories).toMatchObject({ status: "missing" });
    expect(JSON.stringify(report)).not.toContain("private-comment-text");
    expect(JSON.stringify(report)).not.toContain("skipped-value");
  });

  it("parses flat metadata, conversations, and root media together", async () => {
    const mediaPath = `Photos/${bucketId}/flat.jpg`;
    const archive = await makeArchive({
      sections: {
        "user.json": user(),
        "conversations/thread-flat/chat_log.json": {
          messages: [
            {
              userId: "user-1",
              message: "flat message",
              createdAt: "2026-01-05T10:01:00.000Z",
            },
          ],
        },
      },
      media: { [mediaPath]: new Uint8Array([1]) },
    });

    const { data, media } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(data.user?.username).toBe("alice");
    expect(data.conversations?.[0]?.messages[0]?.content).toBe("flat message");
    expect(media[mediaPath]).toBe(media["Photos/flat.jpg"]);
  });

  it("only parses conversations beneath the selected export root", async () => {
    const archive = await makeArchive({
      wrapperPrefix: "bereal-export",
      sections: {
        "user.json": user(),
        "conversations/selected/chat_log.json": {
          messages: [
            {
              userId: "user-1",
              message: "selected conversation",
              createdAt: "2026-01-05T10:01:00.000Z",
            },
          ],
        },
      },
      absoluteSections: {
        "conversations/unrelated/chat_log.json": {
          messages: [
            {
              userId: "other-user",
              message: "unrelated conversation",
              createdAt: "2026-01-05T10:02:00.000Z",
            },
          ],
        },
      },
    });

    const { data, report } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(data.conversations).toEqual([
      expect.objectContaining({ id: "selected" }),
    ]);
    expect(data.conversations?.[0]?.messages[0]?.content).toBe(
      "selected conversation",
    );
    expect(
      report.sections.find((section) => section.section === "conversations"),
    ).toMatchObject({ acceptedRecords: 1, skippedRecords: 0 });
  });

  it("ignores media and report entries outside the selected export root", async () => {
    const archive = await makeArchive({
      wrapperPrefix: "bereal-export",
      sections: {
        "user.json": user(),
        "posts.json": [
          {
            id: "selected-post",
            primary: image("Photos/same.jpg"),
            secondary: image("Photos/same.jpg"),
            takenAt: "2026-01-05T10:00:00.000Z",
          },
        ],
      },
      media: { "Photos/same.jpg": new Uint8Array([1]) },
      absoluteSections: { "outside.json": { unrelated: true } },
      absoluteMedia: { "Photos/same.jpg": new Uint8Array([2]) },
    });

    const { media, report } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(media["Photos/same.jpg"]).toBe("blob:media-1");
    expect(report.unknownJsonFiles).toBe(0);
  });

  it("ignores a root __MACOSX directory beside a wrapped export", async () => {
    const archive = await makeArchive({
      leadingDirectories: ["__MACOSX"],
      wrapperPrefix: "bereal-export",
      sections: { "user.json": user() },
    });

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).resolves.toMatchObject({ data: { user: { username: "alice" } } });
  });

  it("does not let leading directory entries override flat metadata", async () => {
    const archive = await makeArchive({
      leadingDirectories: ["Photos", "profile-pictures"],
      sections: { "user.json": user() },
    });

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).resolves.toMatchObject({ data: { user: { username: "alice" } } });
  });

  it("rejects archives without supported metadata", async () => {
    const archive = await makeArchive({
      media: { "Photos/photo.jpg": new Uint8Array([1]) },
    });

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).rejects.toThrow("No supported BeReal metadata files were found.");
  });

  it("rejects two equally complete wrapped exports", async () => {
    const archive = await makeArchive({
      absoluteSections: {
        "export-one/user.json": user(),
        "export-two/user.json": { ...user(), username: "bob" },
      },
    });

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).rejects.toThrow(
      "Multiple BeReal export roots contain the same amount of supported metadata.",
    );
  });

  it("leaves every optional JSON section absent when the archive omits it", async () => {
    const archive = await makeArchive({
      wrapperPrefix: "bereal-export",
      sections: {
        "user.json": { username: "alice", fullname: "Alice Example" },
      },
    });
    const { data } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(data).toMatchObject({
      analytics: [],
      conversations: [],
      user: { username: "alice" },
    });
    expect(data.friends).toBeUndefined();
    expect(data.posts).toBeUndefined();
    expect(data.memories).toBeUndefined();
    expect(data.user).toMatchObject({
      username: "alice",
      createdAt: undefined,
      birthdate: undefined,
      platform: undefined,
      creationDate: undefined,
    });
  });

  it("warns about malformed optional records without including their values", async () => {
    const archive = await makeArchive({
      sections: {
        "user.json": user(),
        "friends.json": [
          {
            friendUsername: "bob",
            friendFullname: "Bob Example",
            createdAt: "2026-01-02T10:00:00.000Z",
          },
          {
            friendUsername: "private-invalid-record",
            friendFullname: "Private Invalid Record",
            createdAt: "not-a-date",
          },
        ],
        "friend-requests.json": {},
        "terms.json": [
          {
            code: "terms",
            status: "accepted",
            termUrl: "https://example.com/terms",
          },
          { code: "invalid", status: "accepted", termUrl: 42 },
        ],
      },
    });

    const result = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(result.data.friends).toHaveLength(1);
    expect(result.data.terms).toHaveLength(1);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        { section: "friends", code: "INVALID_RECORDS" },
        { section: "friendRequests", code: "INVALID_SHAPE" },
        { section: "terms", code: "INVALID_RECORDS" },
      ]),
    );
    expect(JSON.stringify(result.warnings)).not.toContain(
      "private-invalid-record",
    );
  });

  it("reports malformed optional JSON without exposing its contents", async () => {
    const archive = await makeArchive({
      sections: { "user.json": user() },
      rawSections: { "comments.json": '{"private":"unterminated"' },
    });

    const result = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(result.warnings).toContainEqual({
      section: "comments",
      code: "MALFORMED_JSON",
    });
    expect(JSON.stringify(result.warnings)).not.toContain("private");
  });

  it("rejects invalid core records instead of dereferencing null media", async () => {
    const archive = await makeArchive({
      sections: {
        "posts.json": [
          {
            primary: null,
            secondary: image("Photos/secondary.jpg"),
            takenAt: "2026-01-03T10:00:00.000Z",
          },
        ],
      },
    });

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).rejects.toMatchObject({ code: "INVALID_STRUCTURE" });
  });

  it("keeps comments without inventing an absent user or timestamp", async () => {
    const archive = await makeArchive({
      sections: {
        "posts.json": [],
        "comments.json": [{ postId: "post-1", content: "hello" }],
      },
    });

    const result = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(result.data.user).toBeUndefined();
    expect(result.data.comments).toEqual([
      { id: "comment-0", postId: "post-1", text: "hello" },
    ]);
  });

  it("distinguishes valid empty arrays and preserves numeric zero", async () => {
    const archive = await makeArchive({
      sections: {
        "posts.json": [
          {
            primary: image("Photos/primary.jpg"),
            secondary: image("Photos/secondary.jpg"),
            takenAt: "2026-01-03T10:00:00.000Z",
            retakeCounter: 0,
          },
        ],
        "friends.json": [],
        "comments.json": [],
        "terms.json": [],
      },
    });

    const result = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(result.data.posts?.[0]?.retakeCounter).toBe(0);
    expect(result.data.friends).toEqual([]);
    expect(result.data.comments).toEqual([]);
    expect(result.data.terms).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it.each([
    ["android", "Android", 2],
    ["ios", "iOS", 1],
  ] as const)("maps the %s platform", async (platform, device, platformId) => {
    const archive = await makeArchive({
      sections: { "user.json": user(platform) },
    });
    const { data } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(data.user).toMatchObject({ device, platform: platformId });
  });

  it("creates media aliases with and without bucket path segments", async () => {
    const bucketPath = `Photos/${bucketId}/bucket.jpg`;
    const plainPath = "Photos/plain.jpg";
    const archive = await makeArchive({
      wrapperPrefix: "bereal-export",
      sections: { "user.json": user() },
      media: {
        [bucketPath]: new Uint8Array([1]),
        [plainPath]: new Uint8Array([2]),
      },
    });

    const { media } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    expect(media[`bereal-export/${bucketPath}`]).toBe(media[bucketPath]);
    expect(media["Photos/bucket.jpg"]).toBe(media[bucketPath]);
    expect(media[`bereal-export/${plainPath}`]).toBe(media[plainPath]);
    expect(media[bucketPath]).not.toBe(media[plainPath]);
  });

  it("orders conversation messages from oldest to newest", async () => {
    const archive = await makeArchive({
      wrapperPrefix: "bereal-export",
      sections: {
        "user.json": user(),
        "conversations/thread-1/chat_log.json": {
          participants: [{ id: "user-1", username: "alice" }],
          messages: [
            {
              userId: "user-1",
              message: "ordinary Latin",
              createdAt: "2026-01-05T10:00:00.000Z",
            },
            {
              userId: "user-1",
              message: "你好",
              createdAt: "2026-01-05T10:01:00.000Z",
            },
            {
              userId: "user-1",
              message: "مرحبا",
              createdAt: "2026-01-05T10:02:00.000Z",
            },
            {
              userId: "user-1",
              message: "😀✨",
              createdAt: "2026-01-05T10:03:00.000Z",
            },
            {
              userId: "user-1",
              message: "",
              createdAt: "2026-01-05T10:04:00.000Z",
              media: {
                path: "conversations/shared.jpg",
                width: 640,
                height: 480,
                mediaType: "image",
              },
            },
            {
              userId: "user-1",
              message: "newer",
              createdAt: "2026-01-05T10:06:00.000Z",
            },
            {
              userId: "user-1",
              message: "older",
              createdAt: "2026-01-05T10:05:00.000Z",
            },
          ],
        },
      },
    });

    const { data } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(data.conversations?.[0]?.messages.map((m) => m.content)).toEqual([
      "ordinary Latin",
      "你好",
      "مرحبا",
      "😀✨",
      "",
      "older",
      "newer",
    ]);
    expect(data.conversations?.[0]?.messages[4]?.media).toMatchObject({
      path: "conversations/shared.jpg",
      type: "image",
    });
  });

  it("reports progress above zero and finishes at 100", async () => {
    const archive = await makeArchive({
      sections: { "user.json": user() },
      analyticsLines: [
        { event_type: "app_open", event_time: 1_704_067_200 },
        { event_type: "app_close", event_time: 1_704_067_200_000 },
      ],
    });
    const onProgress = vi.fn();

    const { data } = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      onProgress,
    );

    const updates = onProgress.mock.calls.map(([progress]) => progress.loaded);
    expect(updates[0]).toBeGreaterThan(0);
    expect(updates.at(-1)).toBe(100);
    expect(data.analytics).toEqual([
      { event_type: "app_open", event_time: 1_704_067_200 },
      { event_type: "app_close", event_time: 1_704_067_200_000 },
    ]);
  });

  it("filters malformed analytics records with a value-free warning", async () => {
    const archive = await makeArchive({
      sections: { "user.json": user() },
      analyticsLines: [
        { event_type: "app_open", event_time: 1 },
        { event_type: 42, event_time: 2, private: "do-not-report" },
      ],
    });

    const result = await parseBeRealZip(
      archive.zipFile,
      archive.gzFile,
      vi.fn(),
    );

    expect(result.data.analytics).toEqual([
      { event_type: "app_open", event_time: 1 },
    ]);
    expect(result.warnings).toContainEqual({
      section: "analytics",
      code: "INVALID_RECORDS",
    });
    expect(JSON.stringify(result.warnings)).not.toContain("do-not-report");
  });

  it("accepts compressed inputs exactly at their byte limits", async () => {
    const archive = await makeArchive({
      sections: { "user.json": user() },
      analyticsLines: [],
    });
    withReportedSize(archive.zipFile, 500 * 1024 * 1024);
    withReportedSize(archive.gzFile!, 100 * 1024 * 1024);

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).resolves.toMatchObject({ data: { user: { username: "alice" } } });
  });

  it("rejects a compressed input one byte over its limit before extraction", async () => {
    const archive = await makeArchive({
      media: { "Photos/photo.jpg": new Uint8Array([1]) },
    });
    withReportedSize(archive.zipFile, 500 * 1024 * 1024 + 1);

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).rejects.toMatchObject({ code: "INPUT_TOO_LARGE" });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("rejects an archive one entry over its limit before extraction", async () => {
    const archive = await makeArchive({ entryCount: 20_001 });

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).rejects.toMatchObject({ code: "TOO_MANY_ENTRIES" });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  }, 20_000);

  it("categorizes invalid gzip data without exposing a filename", async () => {
    const archive = await makeArchive();
    const invalidGzip = makeFile(
      "not gzip",
      "private-analytics.json.gz",
      "application/gzip",
    );

    const error = await parseBeRealZip(
      archive.zipFile,
      invalidGzip,
      vi.fn(),
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ArchiveParseError);
    expect(error).toMatchObject({ code: "INVALID_ANALYTICS" });
    expect((error as Error).message).not.toContain("private-analytics");
  });

  it("revokes object URLs when later media extraction aborts", async () => {
    const archive = await makeArchive({
      wrapperPrefix: "bereal-export",
      sections: { "user.json": user() },
      media: {
        "Photos/first.jpg": new Uint8Array([1]),
        "Photos/second.jpg": new Uint8Array([2]),
      },
    });
    vi.mocked(URL.createObjectURL)
      .mockImplementationOnce(() => "blob:created-before-failure")
      .mockImplementationOnce(() => {
        throw new Error("browser allocation failed");
      });
    const revokeObjectUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);

    await expect(
      parseBeRealZip(archive.zipFile, archive.gzFile, vi.fn()),
    ).rejects.toMatchObject({ code: "INVALID_ARCHIVE" });
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:created-before-failure");
  });

  it("rejects a non-gzip analytics sidecar", async () => {
    const archive = await makeArchive({ sections: { "user.json": user() } });

    await expect(
      parseBeRealZip(
        archive.zipFile,
        makeFile("{}", "analytics.json", "application/json"),
        vi.fn(),
      ),
    ).rejects.toThrow("Second file must be a .gz file");
  });
});

describe("archive validation and lazy media", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function analyticsFile(content: string): File {
    return makeFile(gzip(content), "analytics.json.gz", "application/gzip");
  }

  it("maps nullable options while rejecting invalid required fields", async () => {
    const date = "2026-01-05T10:00:00.000Z";
    const primary = image("Photos/front.jpg");
    const secondary = image("Photos/back.jpg");
    const post = { takenAt: date, primary, secondary };
    const memory = {
      date,
      takenTime: date,
      berealMoment: date,
      isLate: false,
      frontImage: primary,
      backImage: secondary,
      music: { track: "Track", artist: "Artist", artwork: null },
    };
    const comment = { postId: "post", content: "Comment" };
    const { zipFile } = await makeArchive({
      sections: {
        "user.json": { ...user(), phoneNumber: null },
        "posts.json": [
          { ...post, caption: null, btsMedia: null },
          { ...post, lateInSeconds: 240 },
          { ...post, primary: null },
        ],
        "memories.json": [
          memory,
          { ...memory, isLate: true },
          { ...memory, takenTime: "2026-01-05T10:00:15.000Z" },
          { ...memory, music: { track: "Track" } },
        ],
        "comments.json": [
          {
            ...comment,
            id: "c1",
            author: { id: "u1", username: "alice" },
            creationDate: date,
          },
          { ...comment, author: "bob", createdAt: date, creationDate: null },
          { ...comment, id: null, author: null },
          { ...comment, author: { id: "u2" } },
        ],
      },
    });

    const { data, report } = await parseBeRealZip(zipFile, null, vi.fn());

    expect(data.user?.phoneNumber).toBeUndefined();
    expect(data.posts).toHaveLength(2);
    expect(data.posts?.[0]?.caption).toBeUndefined();
    expect(data.posts?.[0]?.btsMedia).toBeUndefined();
    expect(data.posts?.map((record) => record.lateInSeconds)).toEqual([
      undefined,
      240,
    ]);
    expect(data.memories?.map((record) => record.lateInSeconds)).toEqual([
      undefined,
      0,
      15,
    ]);
    expect(data.memories?.[0]?.music).toStrictEqual({
      track: "Track",
      artist: "Artist",
    });
    expect(data.comments).toHaveLength(3);
    expect(data.comments?.[0]).toMatchObject({
      id: "c1",
      author: { id: "u1", username: "alice" },
      creationDate: date,
    });
    expect(data.comments?.[1]).toMatchObject({
      author: { username: "bob" },
      creationDate: date,
    });
    expect(data.comments?.[2]?.author).toBeUndefined();
    for (const section of ["posts", "memories", "comments"]) {
      expect(
        report.sections.find((record) => record.section === section),
      ).toMatchObject({
        skippedRecords: 1,
        warningCodes: ["INVALID_RECORDS"],
      });
    }
  });

  it.each([
    '[\n{"event_type":"opened","event_time":1,"city":null},\n{"event_type":42}\n]',
    '\n{"event_type":"opened","event_time":1,"city":null}\n{broken\n',
    '[\n{"event_type":"opened","event_time":1,"city":null}',
  ])("imports valid events from mixed analytics input", async (content) => {
    const { zipFile } = await makeArchive({
      sections: { "user.json": user() },
    });
    const { data, report } = await parseBeRealZip(
      zipFile,
      analyticsFile(content),
      vi.fn(),
    );

    expect(data.analytics).toStrictEqual([
      { event_type: "opened", event_time: 1 },
    ]);
    expect(
      report.sections.find(({ section }) => section === "analytics"),
    ).toMatchObject({
      acceptedRecords: 1,
      skippedRecords: 1,
      warningCodes: ["INVALID_RECORDS"],
    });
  });

  it("rejects NDJSON when every non-empty line fails JSON parsing", async () => {
    const { zipFile } = await makeArchive({
      sections: { "user.json": user() },
    });
    await expect(
      parseBeRealZip(zipFile, analyticsFile("\n{broken\n??\n"), vi.fn()),
    ).rejects.toMatchObject({
      code: "INVALID_ANALYTICS",
      message: "Analytics data contains invalid JSON at line 2.",
    });
  });

  it("imports a sidecar with parseable lines even if every event has invalid shape", async () => {
    const { zipFile } = await makeArchive({
      sections: { "user.json": user() },
    });
    const { data, warnings } = await parseBeRealZip(
      zipFile,
      analyticsFile("{}\n??"),
      vi.fn(),
    );

    expect(data.analytics).toEqual([]);
    expect(warnings).toContainEqual({
      section: "analytics",
      code: "INVALID_RECORDS",
    });
  });

  it("inflates media on request and evicts the least recently used URL across aliases", async () => {
    const createUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:first")
      .mockReturnValueOnce("blob:second")
      .mockReturnValueOnce("blob:third");
    const revokeUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const first = `Photos/${bucketId}/first.jpg`;
    const { zipFile } = await makeArchive({
      wrapperPrefix: "backup/bereal-export",
      sections: { "user.json": user() },
      media: {
        [first]: new Uint8Array([1]),
        "Photos/second.jpg": new Uint8Array([2]),
        "Photos/third.jpg": new Uint8Array([3]),
      },
    });

    const { media, mediaResolver, report } = await parseBeRealZip(
      zipFile,
      null,
      vi.fn(),
      {
        eagerMedia: false,
        cacheCapacity: 2,
      },
    );
    expect(media).toEqual({});
    expect(report.recognizedMedia).toBe(3);
    expect(createUrl).not.toHaveBeenCalled();
    const blob = await mediaResolver.resolveBlob("/Photos/first.jpg");
    expect(
      new Uint8Array((await blob?.arrayBuffer()) ?? new ArrayBuffer(0)),
    ).toEqual(new Uint8Array([1]));
    expect(createUrl).not.toHaveBeenCalled();
    expect(
      await Promise.all([
        mediaResolver.resolveUrl(first),
        mediaResolver.resolveUrl(`backup/bereal-export/${first}`),
      ]),
    ).toEqual(["blob:first", "blob:first"]);
    await mediaResolver.resolveUrl("Photos/second.jpg");
    await mediaResolver.resolveUrl("Photos/first.jpg");
    await mediaResolver.resolveUrl("Photos/third.jpg");
    expect(revokeUrl.mock.calls).toEqual([["blob:second"]]);

    mediaResolver.dispose();
    expect(revokeUrl.mock.calls).toEqual([
      ["blob:second"],
      ["blob:first"],
      ["blob:third"],
    ]);
    await expect(
      mediaResolver.resolveUrl("Photos/first.jpg"),
    ).resolves.toBeUndefined();
  });

  function fixtureZip(): JSZip {
    const zip = new JSZip();
    zip.file("user.json", JSON.stringify(user()));
    return zip;
  }

  function mockExpandedBytes(
    zip: JSZip,
    path: string,
    byteLength: number,
  ): void {
    const entry = zip.file(path)!;
    const chunk = Object.defineProperty(new Uint8Array([1]), "byteLength", {
      value: byteLength,
    });
    Object.defineProperty(entry, "internalStream", {
      value: () => {
        let onData: ((value: Uint8Array) => void) | undefined;
        let onEnd: (() => void) | undefined;
        return {
          on(event: string, callback: unknown) {
            if (event === "data") onData = callback as typeof onData;
            if (event === "end") onEnd = callback as typeof onEnd;
            return this;
          },
          resume() {
            onData?.(chunk);
            onEnd?.();
          },
          pause: vi.fn(),
        };
      },
    });
  }

  it("rejects a JSON entry whose actual expanded bytes exceed the per-entry limit", async () => {
    const zip = fixtureZip();
    mockExpandedBytes(zip, "user.json", MAX_ENTRY_UNCOMPRESSED_BYTES + 1);
    vi.spyOn(JSZip, "loadAsync").mockResolvedValueOnce(zip);

    await expect(
      parseBeRealZip(
        makeFile("", "fixture.zip", "application/zip"),
        null,
        vi.fn(),
      ),
    ).rejects.toMatchObject({ code: "ENTRY_TOO_LARGE" });
  });

  it("enforces the actual archive budget across metadata and media reads", async () => {
    const zip = fixtureZip();
    for (let index = 0; index < 4; index++) {
      const path = `Photos/${index}.jpg`;
      zip.file(path, new Uint8Array([1]));
      mockExpandedBytes(zip, path, MAX_ENTRY_UNCOMPRESSED_BYTES);
    }
    vi.spyOn(JSZip, "loadAsync").mockResolvedValueOnce(zip);

    const { mediaResolver } = await parseBeRealZip(
      makeFile("", "fixture.zip", "application/zip"),
      null,
      vi.fn(),
      { eagerMedia: false },
    );
    for (let index = 0; index < 3; index++) {
      await expect(
        mediaResolver.resolveBlob(`Photos/${index}.jpg`),
      ).resolves.toBeInstanceOf(Blob);
    }
    await expect(
      mediaResolver.resolveBlob("Photos/0.jpg"),
    ).resolves.toBeInstanceOf(Blob);
    await expect(
      mediaResolver.resolveBlob("Photos/3.jpg"),
    ).rejects.toMatchObject({ code: "ARCHIVE_TOO_LARGE" });
    mediaResolver.dispose();
  });

  it("counts unreadable media once and includes it in subsequently copied reports", async () => {
    const zip = fixtureZip();
    zip.file("Photos/damaged.jpg", new Uint8Array([1]));
    Object.defineProperty(zip.file("Photos/damaged.jpg"), "internalStream", {
      value() {
        throw new Error("Unreadable media");
      },
    });
    vi.spyOn(JSZip, "loadAsync").mockResolvedValueOnce(zip);

    const { mediaResolver, report } = await parseBeRealZip(
      makeFile("", "fixture.zip", "application/zip"),
      null,
      vi.fn(),
      { eagerMedia: false },
    );
    expect(report.invalidMedia).toBe(0);
    await expect(
      mediaResolver.resolveUrl("Photos/damaged.jpg"),
    ).resolves.toBeUndefined();
    await expect(
      mediaResolver.resolveBlob("/Photos/damaged.jpg"),
    ).resolves.toBeNull();
    await expect(
      mediaResolver.resolveBlob("Photos/missing.jpg"),
    ).resolves.toBeNull();
    expect(mediaResolver.invalidMedia).toBe(1);
    expect(JSON.parse(serializeImportReport(report))).toMatchObject({
      invalidMedia: 1,
    });
    mediaResolver.dispose();
  });
});
