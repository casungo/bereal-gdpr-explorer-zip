<script lang="ts">
  import type { Snippet } from "svelte";
  import { Menu, Search } from "@lucide/svelte";
  import BrandLogo from "@/components/BrandLogo.svelte";

  let {
    sidebarOpen = $bindable(false),
    title,
    children,
    sidebar,
    onOpenSearch,
  }: {
    sidebarOpen: boolean;
    title: string;
    children: Snippet;
    sidebar: Snippet;
    onOpenSearch: () => void;
  } = $props();
</script>

<div class="drawer lg:drawer-open">
  <input
    id="drawer-toggle"
    type="checkbox"
    class="drawer-toggle"
    bind:checked={sidebarOpen}
  />

  <div class="drawer-content flex flex-col">
    <header
      class="navbar h-16 w-full gap-2 bg-base-100/90 shadow-[0_1px_0_oklch(0_0_0/0.06)] backdrop-blur-xl lg:px-8"
    >
      <button
        type="button"
        class="btn btn-square btn-ghost lg:hidden"
        aria-label="Open navigation menu"
        aria-expanded={sidebarOpen}
        aria-controls="dashboard-sidebar"
        onclick={() => (sidebarOpen = !sidebarOpen)}
      >
        <Menu class="size-6" />
      </button>
      <div class="flex min-w-0 flex-1 items-center gap-3">
        <BrandLogo class="size-8 shrink-0 lg:hidden" />
        <h1 class="text-xl font-semibold">{title}</h1>
      </div>
      <button
        type="button"
        class="btn btn-ghost btn-sm shrink-0"
        aria-label="Search archive"
        aria-keyshortcuts="Control+K Meta+K"
        onclick={onOpenSearch}
      >
        <Search class="size-4" />
        <span class="hidden sm:inline">Search</span>
      </button>
    </header>

    <main class="flex-1 bg-base-200 p-4 md:p-8">
      <div class="mx-auto max-w-[96rem]">
        {@render children()}
      </div>
    </main>
  </div>

  <div id="dashboard-sidebar" class="drawer-side z-50">
    <label for="drawer-toggle" aria-label="close sidebar" class="drawer-overlay"
    ></label>
    {@render sidebar()}
  </div>
</div>

<style>
  main {
    min-height: calc(100vh - 3.5rem);
  }
</style>
