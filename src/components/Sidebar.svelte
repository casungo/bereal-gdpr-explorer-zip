<script lang="ts">
  import { Eye, EyeOff, FileCheckCorner, LogOut } from "@lucide/svelte";
  import { TABS, isValidTabId, type TabId } from "@/lib/navigation";
  import BrandLogo from "@/components/BrandLogo.svelte";
  import ThemeToggle from "@/components/ui/ThemeToggle.svelte";
  import { APP_DISCLAIMER, APP_NAME } from "@/lib/brand";
  import { APP_VERSION } from "@/lib/version";

  let {
    activeTab,
    setActiveTab,
    resetData,
    counts,
    privacyMode,
    onTogglePrivacyMode,
    onShowReport,
  }: {
    activeTab: string;
    setActiveTab: (id: TabId) => void;
    resetData: () => void;
    counts: Record<TabId, number | undefined>;
    privacyMode: boolean;
    onTogglePrivacyMode: () => void;
    onShowReport?: () => void;
  } = $props();

  const [overviewTab, ...mainTabs] = TABS;
  const currentTab = $derived(isValidTabId(activeTab) ? activeTab : "overview");
</script>

<aside
  class="flex min-h-full w-72 flex-col bg-base-100 text-base-content shadow-[1px_0_0_oklch(0_0_0/0.06)]"
>
  <div class="p-4">
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-3">
        <BrandLogo class="size-10" />
        <div class="min-w-0">
          <p class="truncate text-base font-bold tracking-tight">
            {APP_NAME}
          </p>
          <p class="text-xs text-base-content/60 tabular-nums">
            Private archive · v{APP_VERSION}
          </p>
        </div>
      </div>
      <ThemeToggle />
    </div>
  </div>

  <nav aria-label="Archive sections" class="flex-1 overflow-y-auto px-4 py-2">
    <div class="mb-4">
      <button
        class="btn w-full justify-start gap-3 {currentTab === overviewTab.id
          ? 'btn-primary'
          : 'btn-ghost'}"
        aria-current={currentTab === overviewTab.id ? "page" : undefined}
        onclick={() => setActiveTab(overviewTab.id)}
      >
        <overviewTab.icon class="w-5 h-5" />
        {overviewTab.label}
      </button>
    </div>

    <div class="divider my-3 opacity-60"></div>

    <ul class="menu menu-vertical w-full gap-1 p-0">
      {#each mainTabs as tab}
        <li>
          <button
            class={[
              "w-full justify-start gap-3",
              currentTab === tab.id
                ? "active"
                : !counts[tab.id] && "text-base-content/65",
            ]}
            aria-current={currentTab === tab.id ? "page" : undefined}
            onclick={() => setActiveTab(tab.id)}
          >
            <tab.icon class="w-5 h-5" />
            <span class="flex-1">{tab.label}</span>
            {#if counts[tab.id] !== undefined}
              <span class="badge badge-sm badge-ghost tabular-nums">
                {counts[tab.id]}
              </span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
    <div class="divider my-3 opacity-60"></div>
    <button
      type="button"
      class="btn btn-ghost btn-sm w-full justify-start gap-3"
      aria-pressed={privacyMode}
      onclick={onTogglePrivacyMode}
    >
      {#if privacyMode}<EyeOff class="size-5" />{:else}<Eye
          class="size-5"
        />{/if}
      Privacy Mode
    </button>
    {#if onShowReport}
      <button
        type="button"
        class="btn btn-ghost btn-sm w-full justify-start gap-3"
        onclick={onShowReport}
      >
        <FileCheckCorner class="size-5" />
        Import report
      </button>
    {/if}
  </nav>

  <div class="space-y-2 p-4 shadow-[0_-1px_0_oklch(0_0_0/0.06)]">
    <p
      class="px-1 pb-1 text-center text-[0.6875rem] leading-relaxed text-base-content/55"
    >
      {APP_DISCLAIMER}
    </p>
    <a
      href="https://ko-fi.com/G2G11QJ91M"
      target="_blank"
      rel="noopener noreferrer"
      class="btn btn-outline btn-sm w-full"
    >
      Support on Ko-fi
    </a>
    <button
      class="btn btn-ghost w-full justify-start gap-3 text-error clear-data-btn"
      onclick={resetData}
    >
      <LogOut class="w-5 h-5" />
      Clear Data
    </button>
  </div>
</aside>

<style>
  .menu li button.active {
    background-color: color-mix(
      in oklch,
      var(--color-primary) 16%,
      transparent
    );
    color: var(--color-primary);
  }

  .menu li button:hover:not(.active) {
    background-color: var(--color-base-300);
  }

  .clear-data-btn:hover {
    background-color: color-mix(in oklch, var(--color-error) 14%, transparent);
  }
</style>
