import { format } from "date-fns";
import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canDownloadVideo,
  detectedMediaExtension,
  downloadableVideoCount,
  prepareDownloadArtifact,
} from "./download";
import type { Media, Memory, Post } from "./types";

const primaryImage: Media = {
  bucket: "bucket",
  height: 1200,
  width: 900,
  path: "Photos/primary.jpg",
  mediaType: "image",
  mimeType: "image/jpeg",
};

const secondaryImage: Media = {
  bucket: "bucket",
  height: 1200,
  width: 900,
  path: "Photos/secondary.jpg",
  mediaType: "image",
  mimeType: "image/jpeg",
};

const btsVideo: Media = {
  bucket: "bucket",
  height: 1920,
  width: 1080,
  path: "Photos/bts.mp4",
  mediaType: "video",
  mimeType: "video/mp4",
};

const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const webpBytes = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56,
  0x50, 0x38, 0x20,
]);
const mp4Bytes = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
]);

function mockMediaFetch(blobs: Record<string, Blob>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const blob = blobs[url];
      return blob
        ? new Response(blob, { status: 200 })
        : new Response(null, { status: 404, statusText: "Not Found" });
    }),
  );
}

function containsBytes(bytes: Uint8Array, expected: number[]): boolean {
  return bytes.some((_, start) =>
    expected.every((value, offset) => bytes[start + offset] === value),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    id: "post-1",
    primary: primaryImage,
    secondary: secondaryImage,
    retakeCounter: 0,
    visibility: ["friends"],
    takenAt: "2026-01-01T12:00:00.000Z",
    ...overrides,
  };
}

function makeMemory(overrides: Partial<Memory> = {}): Memory {
  return {
    id: "memory-1",
    frontImage: primaryImage,
    backImage: secondaryImage,
    primary: primaryImage,
    secondary: secondaryImage,
    isLate: false,
    date: "2026-01-01",
    takenTime: "2026-01-01T12:00:00.000Z",
    berealMoment: "2026-01-01T12:00:00.000Z",
    ...overrides,
  };
}

describe("download video rules", () => {
  it("allows a post video only when bts media is present in the media map", () => {
    const post = makePost({ btsMedia: btsVideo });

    expect(canDownloadVideo(post, { [btsVideo.path]: "blob:video" })).toBe(
      true,
    );
    expect(canDownloadVideo(post, {})).toBe(false);
  });

  it("allows memory videos through the same bts media rule", () => {
    const memory = makeMemory({ btsMedia: btsVideo });

    expect(canDownloadVideo(memory, { [btsVideo.path]: "blob:video" })).toBe(
      true,
    );
  });

  it("rejects selections without video media", () => {
    const post = makePost();
    const fakeVideoPathImage = {
      ...btsVideo,
      mediaType: "image" as const,
      mimeType: "image/jpeg",
    };
    const invalidPost = makePost({ btsMedia: fakeVideoPathImage });

    expect(canDownloadVideo(post, { [btsVideo.path]: "blob:video" })).toBe(
      false,
    );
    expect(
      canDownloadVideo(invalidPost, {
        [fakeVideoPathImage.path]: "blob:image",
      }),
    ).toBe(false);
  });

  it("counts only posts with downloadable video media", () => {
    const posts = [
      makePost({ id: "with-video", btsMedia: btsVideo }),
      makePost({ id: "without-video" }),
      makeMemory({ id: "memory-with-video", btsMedia: btsVideo }),
    ];

    expect(
      downloadableVideoCount(posts, { [btsVideo.path]: "blob:video" }),
    ).toBe(2);
  });
});

describe("media extension detection", () => {
  it("uses actual WebP bytes even when export metadata says JPEG", async () => {
    const mislabeledWebp = {
      ...primaryImage,
      path: "Photos/primary.jpg",
      mimeType: "image/jpeg",
    };
    const webpHeader = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x20,
    ]);

    await expect(
      detectedMediaExtension(mislabeledWebp, new Blob([webpHeader])),
    ).resolves.toBe("webp");
  });

  it("uses actual JPEG bytes even when the path is misleading", async () => {
    const mislabeledJpeg = {
      ...primaryImage,
      path: "Photos/primary.webp",
      mimeType: "image/webp",
    };
    const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

    await expect(
      detectedMediaExtension(mislabeledJpeg, new Blob([jpegHeader])),
    ).resolves.toBe("jpg");
  });
});

describe("prepared download artifacts", () => {
  it("rejects a bulk selection atomically when required media is missing", async () => {
    const missingSecondary = {
      ...secondaryImage,
      path: "Photos/missing-secondary.jpg",
    };
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const folderSpy = vi.spyOn(JSZip.prototype, "folder");

    await expect(
      prepareDownloadArtifact(
        [
          makePost({ id: "complete" }),
          makePost({ id: "incomplete", secondary: missingSecondary }),
        ],
        {
          [primaryImage.path]: "blob:primary",
          [secondaryImage.path]: "blob:secondary",
        },
        "both",
        "atomic",
      ),
    ).rejects.toMatchObject({
      code: "MISSING_MEDIA",
      itemCount: 1,
      message: "Missing required image media for 1 item.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(folderSpy).not.toHaveBeenCalled();
  });

  it("rejects a missing single image before fetching an undefined URL", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      prepareDownloadArtifact([makePost()], {}, "primary", "single"),
    ).rejects.toMatchObject({ code: "MISSING_MEDIA", itemCount: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses deterministic suffixes for equal timestamps without losing posts", async () => {
    const first = makePost({ id: "first" });
    const second = makePost({ id: "second" });
    mockMediaFetch({
      "blob:primary": new Blob([jpegBytes], { type: "image/jpeg" }),
      "blob:secondary": new Blob([jpegBytes], { type: "image/jpeg" }),
    });

    const artifact = await prepareDownloadArtifact(
      [first, second],
      {
        [primaryImage.path]: "blob:primary",
        [secondaryImage.path]: "blob:secondary",
      },
      "both",
      "collisions",
    );
    const zip = await JSZip.loadAsync(await artifact.blob.arrayBuffer());
    const timestamp = format(new Date(first.takenAt), "yyyy-MM-dd-HH-mm-ss");
    const firstFolder = `${timestamp}-1`;
    const secondFolder = `${timestamp}-2`;

    expect(Object.keys(zip.files)).toEqual(
      expect.arrayContaining([
        `${firstFolder}/metadata.json`,
        `${firstFolder}/primary.jpg`,
        `${firstFolder}/secondary.jpg`,
        `${secondFolder}/metadata.json`,
        `${secondFolder}/primary.jpg`,
        `${secondFolder}/secondary.jpg`,
      ]),
    );
    expect(
      JSON.parse(
        await zip.file(`${firstFolder}/metadata.json`)!.async("string"),
      ).id,
    ).toBe("first");
    expect(
      JSON.parse(
        await zip.file(`${secondFolder}/metadata.json`)!.async("string"),
      ).id,
    ).toBe("second");
  });

  it("builds a selected-media ZIP with metadata, original extensions, sidecars, and dates", async () => {
    const post = makePost({
      caption: `Caption & <tag> "quotes" 'apostrophe' 😀`,
      location: { latitude: 45.5, longitude: 9.25 },
      btsMedia: btsVideo,
    });
    mockMediaFetch({
      "blob:primary": new Blob([jpegBytes], { type: "image/jpeg" }),
      "blob:secondary": new Blob([webpBytes], { type: "image/webp" }),
      "blob:video": new Blob([mp4Bytes], { type: "video/mp4" }),
    });

    const artifact = await prepareDownloadArtifact(
      [post],
      {
        [primaryImage.path]: "blob:primary",
        [secondaryImage.path]: "blob:secondary",
        [btsVideo.path]: "blob:video",
      },
      { primary: true, secondary: true, merged: false, video: true },
      "selected",
    );
    const zip = await JSZip.loadAsync(await artifact.blob.arrayBuffer());
    const folder = format(new Date(post.takenAt), "yyyy-MM-dd-HH-mm-ss");
    const names = Object.keys(zip.files).sort();

    expect(artifact.filename).toBe("selected.zip");
    expect(names).toEqual([
      `${folder}/`,
      `${folder}/metadata.json`,
      `${folder}/primary.jpg`,
      `${folder}/secondary.webp`,
      `${folder}/secondary.xmp`,
      `${folder}/video.mp4`,
      `${folder}/video.xmp`,
    ]);
    expect(names).not.toContain(`${folder}/merged.jpg`);
    expect(names).not.toContain(`${folder}/primary.xmp`);

    const metadata = JSON.parse(
      await zip.file(`${folder}/metadata.json`)!.async("string"),
    );
    expect(metadata).toEqual({
      id: "post-1",
      takenAt: "2026-01-01T12:00:00.000Z",
      location: { latitude: 45.5, longitude: 9.25 },
      caption: `Caption & <tag> "quotes" 'apostrophe' 😀`,
      isMemory: false,
    });
    expect(zip.file(`${folder}/primary.jpg`)!.date.getTime()).toBe(
      new Date(post.takenAt).getTime(),
    );
    for (const name of names.filter((name) => !name.endsWith("/"))) {
      expect(zip.file(name)!.date.getTime()).toBe(
        new Date(post.takenAt).getTime(),
      );
    }

    const expectedXmp = `<?xml version="1.0" encoding="UTF-8"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description
      xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
      xmlns:exif="http://ns.adobe.com/exif/1.0/"
      xmlns:xmp="http://ns.adobe.com/xap/1.0/"
      xmp:CreateDate="2026-01-01T12:00:00.000Z"
      photoshop:DateCreated="2026-01-01T12:00:00.000Z"
      exif:GPSLatitude="45,30.0000N"
      exif:GPSLongitude="009,15.0000E">
      <dc:description xmlns:dc="http://purl.org/dc/elements/1.1/">
        <rdf:Alt><rdf:li xml:lang="x-default">Caption &amp; &lt;tag&gt; &quot;quotes&quot; &apos;apostrophe&apos; 😀</rdf:li></rdf:Alt>
      </dc:description>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
`;
    expect(await zip.file(`${folder}/secondary.xmp`)!.async("string")).toBe(
      expectedXmp,
    );
    expect(await zip.file(`${folder}/video.xmp`)!.async("string")).toBe(
      expectedXmp,
    );
  });

  it("excludes unselected media from a DOM-free ZIP", async () => {
    const post = makePost({ btsMedia: btsVideo });
    mockMediaFetch({
      "blob:primary": new Blob([jpegBytes], { type: "image/jpeg" }),
    });

    const artifact = await prepareDownloadArtifact(
      [post],
      {
        [primaryImage.path]: "blob:primary",
        [secondaryImage.path]: "blob:secondary",
        [btsVideo.path]: "blob:video",
      },
      { primary: true, secondary: false, merged: false, video: false },
      "primary-only",
    );
    const zip = await JSZip.loadAsync(await artifact.blob.arrayBuffer());

    const folder = format(new Date(post.takenAt), "yyyy-MM-dd-HH-mm-ss");
    expect(Object.keys(zip.files).sort()).toEqual([
      `${folder}/`,
      `${folder}/metadata.json`,
      `${folder}/primary.jpg`,
    ]);
  });

  it("writes flat ZIP names and omits GPS from sidecars without a location", async () => {
    const post = makePost({ btsMedia: btsVideo });
    mockMediaFetch({
      "blob:primary": new Blob([webpBytes], { type: "image/webp" }),
      "blob:secondary": new Blob([jpegBytes], { type: "image/jpeg" }),
      "blob:video": new Blob([mp4Bytes], { type: "video/mp4" }),
    });
    const mediaMap = {
      [primaryImage.path]: "blob:primary",
      [secondaryImage.path]: "blob:secondary",
      [btsVideo.path]: "blob:video",
    };
    const artifact = await prepareDownloadArtifact(
      [post],
      mediaMap,
      { primary: true, secondary: true, merged: false, video: true },
      "flat",
      { flatLayout: true },
    );
    const zip = await JSZip.loadAsync(await artifact.blob.arrayBuffer());
    const prefix = format(new Date(post.takenAt), "yyyy-MM-dd-HH-mm-ss");
    expect(artifact.filename).toBe("flat.zip");
    expect(Object.keys(zip.files).sort()).toEqual(
      [
        "metadata.json",
        "primary.webp",
        "primary.xmp",
        "secondary.jpg",
        "video.mp4",
        "video.xmp",
      ].map((name) => `${prefix}_${name}`),
    );
    const xmp = await zip.file(`${prefix}_primary.xmp`)!.async("string");
    expect(xmp).not.toMatch(/exif:GPS(?:Latitude|Longitude)/);

    const single = await prepareDownloadArtifact(
      [post],
      mediaMap,
      "primary",
      "single",
      {
        flatLayout: true,
      },
    );
    expect(single.filename).toBe("single.zip");
  });

  it("formats southern and western XMP coordinates and carries rounded minutes", async () => {
    mockMediaFetch({
      "blob:video": new Blob([mp4Bytes], { type: "video/mp4" }),
    });
    const post = makePost({
      location: { latitude: -8.001, longitude: -9.9999999 },
      btsMedia: btsVideo,
    });
    const artifact = await prepareDownloadArtifact(
      [post],
      { [btsVideo.path]: "blob:video" },
      "video",
      "gps",
      { flatLayout: true },
    );
    const zip = await JSZip.loadAsync(await artifact.blob.arrayBuffer());
    const prefix = format(new Date(post.takenAt), "yyyy-MM-dd-HH-mm-ss");
    const xmp = await zip.file(`${prefix}_video.xmp`)!.async("string");
    expect(xmp).toContain('exif:GPSLatitude="08,00.0600S"');
    expect(xmp).toContain('exif:GPSLongitude="010,00.0000W"');
  });

  it("reports each prepared item and progress through ZIP generation", async () => {
    mockMediaFetch({
      "blob:primary": new Blob([jpegBytes], { type: "image/jpeg" }),
    });
    const onProgress = vi.fn();
    await prepareDownloadArtifact(
      [makePost(), makePost({ id: "second" })],
      { [primaryImage.path]: "blob:primary" },
      "primary",
      "progress",
      { onProgress },
    );
    expect(onProgress.mock.calls.slice(0, 3)).toEqual([
      [{ completed: 0, total: 2, phase: "preparing" }],
      [{ completed: 1, total: 2, phase: "preparing" }],
      [{ completed: 2, total: 2, phase: "preparing" }],
    ]);
    expect(onProgress).toHaveBeenCalledWith({
      completed: 2,
      total: 2,
      phase: "compressing",
    });
    expect(onProgress).toHaveBeenLastCalledWith({
      completed: 2,
      total: 2,
      phase: "done",
    });
  });

  it("cancels before fetching the next item and honors a pre-aborted signal", async () => {
    mockMediaFetch({
      "blob:primary": new Blob([jpegBytes], { type: "image/jpeg" }),
    });
    const controller = new AbortController();
    const mediaMap = { [primaryImage.path]: "blob:primary" };
    const onProgress = vi.fn(({ completed }) => {
      if (completed === 1) controller.abort();
    });
    await expect(
      prepareDownloadArtifact(
        [makePost(), makePost({ id: "second" })],
        mediaMap,
        "primary",
        "cancelled",
        { signal: controller.signal, onProgress },
      ),
    ).rejects.toMatchObject({
      name: "AbortError",
      message: "Download cancelled",
    });
    await expect(
      prepareDownloadArtifact(
        [makePost()],
        mediaMap,
        "primary",
        "pre-aborted",
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenCalledTimes(2);
  });

  it("preserves leading APP0, non-Exif APP1 and scan data while replacing old EXIF", async () => {
    const app0 = [0xff, 0xe0, 0, 7, 0x4a, 0x46, 0x49, 0x46, 0];
    const oldExif = [
      0xff, 0xff, 0xe1, 0, 9, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x41,
    ];
    const xmp = [0xff, 0xe1, 0, 5, 0x58, 0x4d, 0x50];
    const scan = [
      0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0xff, 0, 0xe1, 0xff, 0xd9,
    ];
    const jpeg = new Uint8Array([
      0xff,
      0xd8,
      ...app0,
      ...oldExif,
      ...xmp,
      ...oldExif,
      ...scan,
    ]);
    mockMediaFetch({
      "blob:primary": new Blob([jpeg], { type: "image/jpeg" }),
    });
    const artifact = await prepareDownloadArtifact(
      [makePost()],
      { [primaryImage.path]: "blob:primary" },
      "primary",
      "app0",
    );
    const bytes = new Uint8Array(await artifact.blob.arrayBuffer());
    const exifStart = 2 + app0.length;
    expect([...bytes.slice(0, exifStart + 2)]).toEqual([
      0xff,
      0xd8,
      ...app0,
      0xff,
      0xe1,
    ]);
    const exifLength = new DataView(bytes.buffer).getUint16(exifStart + 2);
    expect(
      new TextDecoder().decode(bytes.slice(exifStart + 4, exifStart + 10)),
    ).toBe("Exif\0\0");
    expect([...bytes.slice(exifStart + 2 + exifLength)]).toEqual([
      ...xmp,
      ...scan,
    ]);
  });

  it("embeds EXIF timestamps and GPS only when location exists", async () => {
    mockMediaFetch({
      "blob:primary": new Blob([jpegBytes], { type: "image/jpeg" }),
    });
    const locatedPost = makePost({
      location: { latitude: 45.5, longitude: 9.25 },
      caption: "A caption",
    });
    const located = await prepareDownloadArtifact(
      [locatedPost],
      { [primaryImage.path]: "blob:primary" },
      "primary",
      "located",
    );
    const locatedBytes = new Uint8Array(await located.blob.arrayBuffer());
    const expectedDate = format(
      new Date(locatedPost.takenAt),
      "yyyy:MM:dd HH:mm:ss",
    );

    expect([...locatedBytes.slice(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe1]);
    expect(new TextDecoder().decode(locatedBytes.slice(6, 12))).toBe(
      "Exif\0\0",
    );
    expect(new TextDecoder().decode(locatedBytes)).toContain(expectedDate);
    expect(containsBytes(locatedBytes, [0x90, 0x03])).toBe(true);
    expect(containsBytes(locatedBytes, [0x90, 0x04])).toBe(true);
    expect(containsBytes(locatedBytes, [0x88, 0x25])).toBe(true);
    const tiff = new DataView(locatedBytes.buffer, 12);
    const ifd0 = tiff.getUint32(4);
    const readEntry = (ifd: number, tag: number) => {
      const count = tiff.getUint16(ifd);
      for (let index = 0; index < count; index++) {
        const entry = ifd + 2 + index * 12;
        if (tiff.getUint16(entry) === tag) return entry;
      }
      throw new Error(`Missing EXIF tag ${tag.toString(16)}`);
    };
    const readAscii = (entry: number) => {
      expect(tiff.getUint16(entry + 2)).toBe(2);
      const length = tiff.getUint32(entry + 4);
      const offset = length <= 4 ? entry + 8 : tiff.getUint32(entry + 8);
      return new TextDecoder().decode(
        locatedBytes.slice(12 + offset, 12 + offset + length),
      );
    };
    expect(readAscii(readEntry(ifd0, 0x010e))).toBe("A caption\0");
    const exifIfd = tiff.getUint32(readEntry(ifd0, 0x8769) + 8);
    const expectedOffset = format(new Date(locatedPost.takenAt), "xxx");
    expect(readAscii(readEntry(exifIfd, 0x9003))).toBe(`${expectedDate}\0`);
    expect(readAscii(readEntry(exifIfd, 0x9011))).toBe(`${expectedOffset}\0`);
    expect(readAscii(readEntry(exifIfd, 0x9012))).toBe(`${expectedOffset}\0`);
    expect(located.filename).toBe("located-primary.jpg");
    expect(located.lastModified?.getTime()).toBe(
      new Date(locatedPost.takenAt).getTime(),
    );

    const unlocatedPost = makePost({ location: undefined });
    const unlocated = await prepareDownloadArtifact(
      [unlocatedPost],
      { [primaryImage.path]: "blob:primary" },
      "primary",
      "unlocated",
    );
    const unlocatedBytes = new Uint8Array(await unlocated.blob.arrayBuffer());
    expect([...unlocatedBytes.slice(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe1]);
    expect(containsBytes(unlocatedBytes, [0x88, 0x25])).toBe(false);
  });
});
