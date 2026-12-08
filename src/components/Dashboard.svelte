<script lang="ts">
  import { onMount } from "svelte";
  import DashboardLayout from "@/components/DashboardLayout.svelte";
  import Sidebar from "@/components/Sidebar.svelte";
  import CommandPalette from "@/components/ui/CommandPalette.svelte";
  import { TABS, isValidTabId, type TabId } from "@/lib/navigation";
  import { appStore } from "@/lib/stores/app";

  import Overview from "@/components/views/Overview.svelte";
  import UserInfo from "@/components/views/UserInfo.svelte";
  import Friends from "@/components/views/Friends.svelte";
  import Posts from "@/components/views/Posts.svelte";
  import Memories from "@/components/views/Memories.svelte";
  import Comments from "@/components/views/Comments.svelte";
  import Realmojis from "@/components/views/Realmojis.svelte";
  import Settings from "@/components/views/Settings.svelte";
  import Terms from "@/components/views/Terms.svelte";
  import Conversations from "@/components/views/Conversations.svelte";
  import Analytics from "@/components/views/Analytics.svelte";
  import ImportReport from "@/components/ui/ImportReport.svelte";
  import type {
    BeRealData,
    ImportCompatibilityReport,
    MediaMap,
  } from "@/lib/types";

  let {
    data,
    media,
    report,
    resetData,
  }: {
    data: BeRealData;
    media: MediaMap;
    report: ImportCompatibilityReport | null;
    resetData: () => void;
  } = $props();

  const { privacyMode, togglePrivacyMode } = appStore;
  let activeTab: TabId = $state("overview");
  let sidebarOpen = $state(false);
  let paletteOpen = $state(false);
  let reportDismissed = $state(false);
  let reportRequested = $state(false);

  const reportHasWarnings = $derived(
    report !== null &&
      (report.unknownJsonFiles > 0 ||
        report.invalidMedia > 0 ||
        report.sections.some(
          ({ status, warningCodes }) =>
            status === "invalid" || warningCodes.length > 0,
        )),
  );

  const counts = $derived<Record<TabId, number | undefined>>({
    overview: undefined,
    user: data.user ? 1 : undefined,
    friends:
      data.friends || data.friendRequests
        ? (data.friends?.length ?? 0) + (data.friendRequests?.length ?? 0)
        : undefined,
    posts: data.posts?.length,
    memories: data.memories?.length,
    comments: data.comments?.length,
    realmojis: data.realmojis?.length,
    conversations: data.conversations?.length,
    analytics: data.analytics?.length,
    settings:
      data.pushSettings || data.pushTokens
        ? Object.keys(data.pushSettings ?? {}).length +
          (data.pushTokens?.length ?? 0)
        : undefined,
    terms: data.terms?.length,
  });

  function readTabFromHash() {
    const hash = window.location.hash.slice(1);
    activeTab = isValidTabId(hash) ? hash : "overview";
    sidebarOpen = false;
  }

  onMount(() => {
    readTabFromHash();
    window.addEventListener("hashchange", readTabFromHash);
    return () => window.removeEventListener("hashchange", readTabFromHash);
  });

  $effect(() => {
    if (report === null) return;

    function confirmBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }

    window.addEventListener("beforeunload", confirmBeforeUnload);
    return () =>
      window.removeEventListener("beforeunload", confirmBeforeUnload);
  });

  function setActiveTab(tab: TabId) {
    activeTab = tab;
    sidebarOpen = false;
    if (window.location.hash !== `#${tab}`) window.location.hash = tab;
  }

  function showReport() {
    reportDismissed = false;
    reportRequested = true;
    sidebarOpen = false;
  }

  function dismissReport() {
    reportDismissed = true;
    reportRequested = false;
  }
</script>

<DashboardLayout
  bind:sidebarOpen
  onOpenSearch={() => (paletteOpen = true)}
  title={TABS.find((t) => t.id === activeTab)?.label ?? "Dashboard"}
>
  {#snippet sidebar()}
    <Sidebar
      {activeTab}
      {setActiveTab}
      {resetData}
      {counts}
      privacyMode={$privacyMode}
      onTogglePrivacyMode={togglePrivacyMode}
      onShowReport={report ? showReport : undefined}
    />
  {/snippet}

  {#if report && !reportDismissed && (reportRequested || activeTab === "overview" || reportHasWarnings)}
    <ImportReport {report} onDismiss={dismissReport} />
  {/if}

  {#if !data || !media}
    <div class="flex items-center justify-center h-full">
      <div class="text-center">
        <div class="loading loading-spinner loading-lg"></div>
        <p class="mt-4">This export did not contain supported BeReal data.</p>
      </div>
    </div>
  {:else if activeTab === "overview"}
    <Overview
      {data}
      {media}
      onBrowseMemories={() => setActiveTab("memories")}
    />
  {:else if activeTab === "user"}
    <UserInfo user={data.user} {media} privacyMode={$privacyMode} />
  {:else if activeTab === "friends"}
    <Friends friends={data.friends} requests={data.friendRequests} />
  {:else if activeTab === "posts"}
    {#if data.posts}
      <Posts posts={data.posts} {media} comments={data.comments} />
    {:else}
      <div class="card bg-base-100 shadow-xl">
        <div class="card-body">
          <h2 class="card-title">Posts</h2>
          <p>This export does not include posts.</p>
        </div>
      </div>
    {/if}
  {:else if activeTab === "memories"}
    <Memories memories={data.memories} {media} />
  {:else if activeTab === "comments"}
    <Comments
      comments={data.comments}
      user={data.user}
      posts={data.posts}
      {media}
    />
  {:else if activeTab === "realmojis"}
    <Realmojis realmojis={data.realmojis} {media} />
  {:else if activeTab === "conversations"}
    <Conversations
      conversations={data.conversations}
      user={data.user}
      {media}
    />
  {:else if activeTab === "analytics"}
    <Analytics events={data.analytics} privacyMode={$privacyMode} />
  {:else if activeTab === "settings"}
    <Settings
      settings={data.pushSettings}
      tokens={data.pushTokens}
      privacyMode={$privacyMode}
    />
  {:else if activeTab === "terms"}
    <Terms terms={data.terms} />
  {/if}
</DashboardLayout>

<CommandPalette {data} bind:isOpen={paletteOpen} onSelect={setActiveTab} />
