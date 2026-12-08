import JSZip from "jszip";
import { gzip } from "pako";
import { get } from "svelte/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArchiveParseError } from "../zip-parser";
import { appStore, userMessageForArchiveError } from "./app";

function file(content: BlobPart, name: string, type: string): File {
  const value = new Blob([content], { type }) as File;
  Object.defineProperty(value, "name", { value: name });
  return value;
}

describe("app import report lifecycle", () => {
  afterEach(() => {
    appStore.resetData();
    vi.restoreAllMocks();
  });

  it("sets the report with imported data and clears it on reset or failure", async () => {
    const zip = new JSZip();
    zip.file(
      "user.json",
      JSON.stringify({ username: "fixture", fullname: "Fixture User" }),
    );
    const zipFile = file(
      await zip.generateAsync({ type: "arraybuffer" }),
      "export.zip",
      "application/zip",
    );

    await appStore.loadFiles(zipFile, null);
    expect(get(appStore.report)?.sections[0]).toMatchObject({
      section: "user",
      status: "recognized",
    });
    expect(get(appStore.data)).not.toBeNull();

    appStore.resetData();
    expect(get(appStore.report)).toBeNull();

    await appStore.loadFiles(
      file("not a zip", "invalid.txt", "text/plain"),
      null,
    );
    expect(get(appStore.report)).toBeNull();
  });

  it("accepts uppercase export and analytics extensions", async () => {
    const zip = new JSZip();
    zip.file(
      "user.json",
      JSON.stringify({ username: "fixture", fullname: "Fixture User" }),
    );
    const zipFile = file(
      await zip.generateAsync({ type: "arraybuffer" }),
      "BEREAL-EXPORT.ZIP",
      "application/zip",
    );
    const analyticsFile = file(
      gzip(JSON.stringify({ event_type: "opened", event_time: 1 })),
      "ANALYTICS.JSON.GZ",
      "application/gzip",
    );

    await appStore.loadFiles(zipFile, analyticsFile);

    expect(get(appStore.data)?.user?.username).toBe("fixture");
    expect(get(appStore.data)?.analytics).toHaveLength(1);
    expect(get(appStore.error)).toBeNull();
  });

  it("loads a populated demo across every dashboard collection", () => {
    appStore.loadDemoData();
    const data = get(appStore.data);

    expect(data).not.toBeNull();
    for (const section of [
      "friends",
      "friendRequests",
      "posts",
      "memories",
      "comments",
      "realmojis",
      "conversations",
      "analytics",
      "pushTokens",
      "terms",
    ] as const) {
      expect(data?.[section]?.length, section).toBeGreaterThanOrEqual(10);
    }
    expect(Object.keys(data?.pushSettings ?? {})).toHaveLength(10);
  });
});

describe("app media and privacy lifecycle", () => {
  afterEach(() => {
    appStore.resetData();
    appStore.privacyMode.set(false);
    vi.restoreAllMocks();
  });

  async function exportFile(): Promise<File> {
    const zip = new JSZip();
    zip.file(
      "user.json",
      JSON.stringify({ username: "fixture", fullname: "Fixture User" }),
    );
    zip.file(
      "Photos/abc-def_ghijklmnopqrstuvwxyz/front.jpg",
      new Uint8Array([1]),
    );
    return file(
      await zip.generateAsync({ type: "arraybuffer" }),
      "export.zip",
      "application/zip",
    );
  }

  it("revokes aliases once and disposes the resolver before re-importing", async () => {
    const zipFile = await exportFile();
    const createUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:legacy1")
      .mockReturnValueOnce("blob:lazy1")
      .mockReturnValueOnce("blob:legacy2");
    const revokeUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    await appStore.loadFiles(zipFile, null);
    const previousResolver = get(appStore.mediaResolver);
    expect(Object.values(get(appStore.media) ?? {})).toEqual([
      "blob:legacy1",
      "blob:legacy1",
    ]);
    await expect(
      previousResolver?.resolveUrl("Photos/front.jpg"),
    ).resolves.toBe("blob:lazy1");
    await appStore.loadFiles(zipFile, null);

    expect(get(appStore.mediaResolver)).not.toBe(previousResolver);
    expect(revokeUrl.mock.calls).toEqual([["blob:lazy1"], ["blob:legacy1"]]);
    expect(revokeUrl.mock.invocationCallOrder[1]).toBeLessThan(
      createUrl.mock.invocationCallOrder[2],
    );
    await expect(
      previousResolver?.resolveUrl("Photos/front.jpg"),
    ).resolves.toBeUndefined();

    appStore.resetData();
    expect(get(appStore.mediaResolver)).toBeNull();
    expect(revokeUrl.mock.calls).toEqual([
      ["blob:lazy1"],
      ["blob:legacy1"],
      ["blob:legacy2"],
    ]);
  });

  it("releases a parse that finishes after reset", async () => {
    const zipFile = await exportFile();
    vi.spyOn(URL, "createObjectURL").mockReturnValue(
      "blob:finished-after-reset",
    );
    const revokeUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    const pending = appStore.loadFiles(zipFile, null);
    appStore.resetData();
    await pending;

    expect(get(appStore.mediaResolver)).toBeNull();
    expect(get(appStore.data)).toBeNull();
    expect(get(appStore.isLoading)).toBe(false);
    expect(revokeUrl.mock.calls).toEqual([["blob:finished-after-reset"]]);
  });

  it("provides a static demo resolver and toggles privacy mode", async () => {
    expect(get(appStore.privacyMode)).toBe(false);
    appStore.togglePrivacyMode();
    expect(get(appStore.privacyMode)).toBe(true);
    appStore.loadDemoData();
    const [path, url] = Object.entries(get(appStore.media) ?? {})[0]!;
    await expect(get(appStore.mediaResolver)?.resolveUrl(path)).resolves.toBe(
      url,
    );
    expect(get(appStore.privacyMode)).toBe(true);
    appStore.togglePrivacyMode();
    expect(get(appStore.privacyMode)).toBe(false);
  });

  it("preserves actionable parser messages and hides unexpected error details", () => {
    expect(
      userMessageForArchiveError(
        new ArchiveParseError(
          "TOO_MANY_ENTRIES",
          "The ZIP archive contains more than 20,000 entries.",
        ),
      ),
    ).toContain("20,000 entries");
    expect(
      userMessageForArchiveError(
        new ArchiveParseError(
          "INVALID_ANALYTICS",
          "Analytics data contains invalid JSON at line 3.",
        ),
      ),
    ).toContain("invalid JSON at line 3");
    expect(userMessageForArchiveError(new Error("internal detail"))).toBe(
      "An unknown error occurred during parsing.",
    );
  });
});
