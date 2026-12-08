import { getViteConfig } from "astro/config";
import type { ComponentProps } from "svelte";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import type { AnalyticsEvent, Media, User } from "@/lib/types";

type Views = {
  Analytics: typeof import("./Analytics.svelte").default;
  Comments: typeof import("./Comments.svelte").default;
  Conversations: typeof import("./Conversations.svelte").default;
  Friends: typeof import("./Friends.svelte").default;
  Memories: typeof import("./Memories.svelte").default;
  Overview: typeof import("./Overview.svelte").default;
  Posts: typeof import("./Posts.svelte").default;
  Realmojis: typeof import("./Realmojis.svelte").default;
  Settings: typeof import("./Settings.svelte").default;
  Terms: typeof import("./Terms.svelte").default;
  UserInfo: typeof import("./UserInfo.svelte").default;
};

let server: Awaited<ReturnType<typeof createViteServer>>;
let render: typeof import("svelte/server").render;

beforeAll(async () => {
  // Reuse Astro's Svelte compiler and aliases without an HTTP listener.
  const config = await getViteConfig(
    { server: { middlewareMode: true, ws: false } },
    { logLevel: "silent" },
  )({ command: "serve", mode: "test" });
  server = await createViteServer({ ...config, configFile: false });
  ({ render } = await server.ssrLoadModule("svelte/server"));
  // Compile all views before applying the per-test timeout to render assertions.
  await server.ssrLoadModule("/src/components/Dashboard.svelte");
}, 60_000);

afterAll(async () => {
  await server?.close();
});

async function renderView<Name extends keyof Views>(
  name: Name,
  props: ComponentProps<Views[Name]>,
) {
  const view = await server.ssrLoadModule(
    `/src/components/views/${name}.svelte`,
  );
  const { body } = render(view.default, { props });
  return body.replace(/<!--.*?-->/gs, "");
}

describe("views with missing or empty archive sections", () => {
  function showsEmptyState<Name extends keyof Views>(
    view: Name,
    props: ComponentProps<Views[Name]>,
    message: string,
  ) {
    it(`${view} shows its empty state`, async () => {
      expect(await renderView(view, props)).toContain(message);
    });
  }

  showsEmptyState("Analytics", { events: [] }, "No analytics events found");
  showsEmptyState("Comments", { comments: undefined }, "No comments found");
  showsEmptyState(
    "Conversations",
    { conversations: undefined, media: {} },
    "No conversations found",
  );
  showsEmptyState("Friends", { friends: [], requests: [] }, "No friends found");
  showsEmptyState(
    "Memories",
    { memories: undefined, media: {} },
    "No memories found",
  );
  showsEmptyState(
    "Overview",
    { data: {}, media: {}, onBrowseMemories: () => {} },
    "No posting activity yet",
  );
  showsEmptyState("Posts", { posts: [], media: {} }, "No posts found");
  showsEmptyState("Realmojis", { realmojis: undefined }, "No Realmojis found");
  showsEmptyState("Settings", {}, "No registered devices found");
  showsEmptyState("Terms", { terms: [] }, "No terms or consents found");
  showsEmptyState(
    "UserInfo",
    { user: undefined, media: {} },
    "No user profile found",
  );
});

it("Analytics renders the first page of a 200-event export", async () => {
  const events: AnalyticsEvent[] = Array.from({ length: 200 }, (_, index) => ({
    event_type: `test_event_${String(index + 1).padStart(3, "0")}`,
    event_time: Date.UTC(2024, 0, 15, 12, index),
  }));
  const html = await renderView("Analytics", { events });

  expect(html).toMatch(/Showing\s+1–50 of 200/);
  expect(html).toContain("test_event_001");
  expect(html).toContain("test_event_050");
  expect(html).not.toContain("test_event_051");
  expect(html).not.toContain("test_event_200");
});

it("Settings shows an unavailable token on a registered device", async () => {
  const html = await renderView("Settings", {
    tokens: [{ os: "iOS" }],
    privacyMode: true,
  });

  expect(html).toContain("iOS");
  expect(html).toContain("Unavailable");
  expect(html).not.toContain("undefined");
});

it("Terms links to HTTPS policies and leaves unsafe URLs unavailable", async () => {
  const html = await renderView("Terms", {
    terms: [
      {
        code: "safe_policy",
        status: "accepted",
        termUrl: "https://example.com/policy",
      },
      {
        code: "script_policy",
        status: "accepted",
        termUrl: "https://example.com/fallback",
        url: "javascript:alert(1)",
      },
      {
        code: "data_policy",
        status: "declined",
        termUrl: "data:text/html,Example",
      },
    ],
  });

  expect(html).toMatch(/<a href="https:\/\/example\.com\/policy"/);
  expect(html).not.toMatch(/href="(?:javascript|data):/i);
  expect(html).toContain("Unavailable");
  expect(html).toContain('scope="col" aria-sort="descending"');
});

it("Overview orders posting months across years and shows N/A without timing data", async () => {
  const image: Media = {
    bucket: "photos",
    height: 100,
    width: 100,
    path: "photo.jpg",
    mediaType: "image",
    mimeType: "image/jpeg",
  };
  const posts = ["2024-02-15", "2023-11-15", "2024-01-15"].map((date) => ({
    takenAt: `${date}T12:00:00Z`,
    primary: image,
    secondary: image,
  }));
  const html = await renderView("Overview", {
    data: { posts },
    media: {},
    onBrowseMemories: () => {},
  });

  expect(
    Array.from(
      html.matchAll(/title="([A-Z][a-z]+ \d{2}): 1 post"/g),
      (match) => match[1],
    ),
  ).toEqual(["Nov 23", "Jan 24", "Feb 24"]);
  expect(html).toMatch(/On-Time Posts<\/div>\s*<div[^>]*>\s*N\/A\s*<\/div>/);
});

describe("UserInfo privacy mode", () => {
  const user: User = { username: "test-user", fullname: "Test User" };
  const phoneNumber = "+1 202 555 0142";
  const deviceId = "test-device-id";

  it("masks the phone number and device ID", async () => {
    const props = { user: { ...user, phoneNumber, deviceId }, media: {} };
    const visible = await renderView("UserInfo", props);
    const hidden = await renderView("UserInfo", {
      ...props,
      privacyMode: true,
    });

    expect(visible).toContain(phoneNumber);
    expect(visible).toContain(deviceId);
    expect(hidden).not.toContain(phoneNumber);
    expect(hidden).not.toContain(deviceId);
    expect(hidden.match(/Hidden in privacy mode/g)).toHaveLength(2);
  });

  it("omits a missing device ID", async () => {
    const html = await renderView("UserInfo", { user, media: {} });

    expect(html).not.toContain("Device ID:");
    expect(html).not.toContain("undefined");
  });
});
