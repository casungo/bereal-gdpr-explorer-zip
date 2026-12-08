import { describe, expect, it } from "vitest";
import { safeExternalUrl } from "./url";

describe("safeExternalUrl", () => {
  it.each([
    ["http://example.test/track", "http://example.test/track"],
    [" HTTPS://Example.Test ", "https://example.test/"],
    [
      "https://example.test/a b?quality=1#track",
      "https://example.test/a%20b?quality=1#track",
    ],
    ["https://例.example/", "https://xn--fsq.example/"],
  ])("accepts absolute HTTP(S) URLs", (value, expected) => {
    expect(safeExternalUrl(value)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    " ",
    "/relative/path",
    "//example.test/path",
    "example.test",
    "https://",
    "http://invalid host/",
    "javascript:void(0)",
    " JaVa\tScRiPt:void(0)",
    "data:text/plain,test",
    "vbscript:msgbox(1)",
    "blob:https://example.test/object",
    "file:///tmp/track",
    "ftp://example.test/track",
    "mailto:user@example.test",
  ])(
    "rejects missing, invalid, relative, or unsupported values (%s)",
    (value) => {
      expect(safeExternalUrl(value)).toBeNull();
    },
  );
});
