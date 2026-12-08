<script lang="ts">
  import { Search, X } from "@lucide/svelte";
  import { TABS, type TabId } from "@/lib/navigation";
  import type { BeRealData } from "@/lib/types";

  let {
    data,
    isOpen = $bindable(false),
    onSelect,
  }: {
    data: BeRealData;
    isOpen?: boolean;
    onSelect: (tab: TabId) => void;
  } = $props();

  type Result = { label: string; tab: TabId };
  const labels = new Map<TabId, string>(
    TABS.map(({ id, label }) => [id, label]),
  );
  const titleId = $props.id();

  let dialog = $state<HTMLDialogElement>();
  let searchInput: HTMLInputElement;
  let query = $state("");
  let resultList: HTMLUListElement;

  const results = $derived.by(() => {
    const search = query.trim().toLowerCase();
    const matches: Result[] = TABS.filter(
      ({ id, label }) =>
        label.toLowerCase().includes(search) || id.includes(search),
    ).map(({ id, label }) => ({ label, tab: id }));

    if (!search) return matches;

    function add(tab: TabId, items: Iterable<string | undefined>) {
      const shown = new Set<string>();
      for (const label of items) {
        if (!label || shown.has(label) || !label.toLowerCase().includes(search))
          continue;
        matches.push({ label, tab });
        shown.add(label);
        if (shown.size === 5) break;
      }
    }

    add(
      "friends",
      (data.friends ?? []).map(({ fullname, username }) =>
        [fullname, username].filter(Boolean).join(" · "),
      ),
    );
    add(
      "posts",
      (data.posts ?? []).map(({ caption }) => caption),
    );
    add(
      "memories",
      (data.memories ?? []).map(({ caption }) => caption),
    );
    add(
      "comments",
      (data.comments ?? []).map(({ text }) => text),
    );
    add("conversations", conversationMatches(search));
    return matches;
  });

  function* conversationMatches(search: string) {
    for (const { participants, messages } of data.conversations ?? []) {
      const names = participants
        .map(({ username }) => username)
        .filter(Boolean)
        .join(", ");
      if (names.toLowerCase().includes(search)) {
        yield names;
      } else {
        const message = messages.find(({ content }) =>
          content.toLowerCase().includes(search),
        );
        if (message)
          yield names ? `${names} · ${message.content}` : message.content;
      }
    }
  }

  $effect(() => {
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      query = "";
      dialog.showModal();
      searchInput.focus();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  });

  function handleShortcut(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.repeat ||
      !(event.ctrlKey || event.metaKey) ||
      event.altKey ||
      event.shiftKey ||
      event.key.toLowerCase() !== "k" ||
      (!isOpen && document.querySelector("dialog[open]:modal"))
    )
      return;

    event.preventDefault();
    isOpen = !isOpen;
  }

  function select(tab: TabId) {
    isOpen = false;
    onSelect(tab);
  }

  function navigateResults(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = Array.from(resultList.querySelectorAll("button"));
    if (!buttons.length) return;

    event.preventDefault();
    const index = buttons.findIndex(
      (button) => button === document.activeElement,
    );
    const next = event.key === "ArrowDown" ? index + 1 : index - 1;
    if (next < 0 && index >= 0) searchInput.focus();
    else buttons.at(next < 0 ? -1 : next % buttons.length)?.focus();
  }
</script>

<svelte:window onkeydown={handleShortcut} />

<dialog
  bind:this={dialog}
  class="modal"
  aria-labelledby={titleId}
  onclose={() => {
    if (!dialog?.open) isOpen = false;
  }}
  onkeydown={navigateResults}
>
  <div class="modal-box flex max-h-[80dvh] flex-col overflow-hidden p-4 sm:p-6">
    <div class="mb-3 flex items-center justify-between gap-3">
      <h2 id={titleId} class="text-xl font-semibold">Search archive</h2>
      <button
        type="button"
        class="btn btn-ghost btn-sm btn-circle"
        aria-label="Close archive search"
        onclick={() => (isOpen = false)}
      >
        <X class="size-4" />
      </button>
    </div>
    <form
      onsubmit={(event) => {
        event.preventDefault();
        if (results[0]) select(results[0].tab);
      }}
    >
      <label class="input w-full">
        <Search class="size-4 shrink-0" />
        <input
          bind:this={searchInput}
          bind:value={query}
          type="search"
          aria-label="Search archive"
          placeholder="Tabs, friends, captions, comments, conversations"
        />
      </label>
    </form>
    {#if results.length === 0}
      <p class="mt-4 text-sm text-base-content/70" role="status">
        No matches found.
      </p>
    {/if}
    <ul
      bind:this={resultList}
      class="menu mt-3 min-h-0 w-full flex-nowrap overflow-y-auto p-0"
      aria-label="Search results"
    >
      {#each results as result}
        <li class="w-full">
          <button
            type="button"
            class="w-full"
            onclick={() => select(result.tab)}
          >
            <span class="min-w-0 flex-1 truncate" title={result.label}
              >{result.label}</span
            >
            {#if result.label !== labels.get(result.tab)}
              <span class="text-xs text-base-content/70"
                >{labels.get(result.tab)}</span
              >
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  </div>
  <form method="dialog" class="modal-backdrop">
    <button aria-label="Close archive search" tabindex="-1">Close</button>
  </form>
</dialog>
