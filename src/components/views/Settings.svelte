<script lang="ts">
  import SortableHeader from "@/components/ui/SortableHeader.svelte";
  import EmptyState from "@/components/ui/EmptyState.svelte";
  import type { PushSettings, PushToken } from "@/lib/types";
  import { createSortableData } from "@/lib/sortable.svelte.ts";
  import { exportToCsv } from "@/lib/export";
  import { Bell, Download, Smartphone } from "@lucide/svelte";

  interface Props {
    settings?: PushSettings;
    tokens?: PushToken[];
    privacyMode?: boolean;
  }

  let { settings, tokens = [], privacyMode = false }: Props = $props();

  const tokensSortable = createSortableData<PushToken>(() => tokens);

  function handleExport() {
    const dataToExport = tokensSortable.sortedItems.map((token) => ({
      os: token.os,
      clientVersion: token.clientVersion,
      language: token.language,
      timezone: token.timezone,
      token:
        privacyMode && token.token ? "Hidden in privacy mode" : token.token,
    }));
    exportToCsv(dataToExport, "registered_devices.csv");
  }
</script>

<div class="grid gap-6">
  <div class="card bg-base-100 shadow-xl">
    <div class="card-body">
      <h2 class="card-title">Push Notification Settings</h2>
      <p class="text-base-content/70 mb-4">
        Your saved notification preferences.
      </p>

      {#if settings && Object.keys(settings).length > 0}
        <div class="space-y-4">
          {#each Object.entries(settings) as [key, value]}
            <div
              class="flex items-center justify-between p-3 rounded-lg bg-base-200/50"
            >
              <label for={key} class="capitalize cursor-pointer"
                >{key.replace(/_/g, " ")}</label
              >
              <input
                type="checkbox"
                id={key}
                checked={Boolean(value)}
                disabled
                class="toggle toggle-primary"
              />
            </div>
          {/each}
        </div>
      {:else}
        <EmptyState icon={Bell} title="No push notification settings found" />
      {/if}
    </div>
  </div>

  <div class="card bg-base-100 shadow-xl">
    <div class="card-body">
      <div class="flex flex-wrap justify-between items-center gap-3 mb-4">
        <div>
          <h2 class="card-title">Registered Devices</h2>
          <p class="text-base-content/70">
            Devices that have been registered to receive push notifications.
          </p>
        </div>
        <button
          class="btn btn-outline btn-sm"
          onclick={handleExport}
          disabled={tokens.length === 0}
        >
          <Download class="w-4 h-4 mr-2" />
          Export CSV
        </button>
      </div>

      {#if tokens.length > 0}
        <div class="hidden overflow-x-auto md:block">
          <table class="table table-zebra w-full">
            <thead>
              <tr>
                <SortableHeader
                  label="OS"
                  direction={tokensSortable.getSortDirection("os")}
                  onSort={() => tokensSortable.requestSort("os")}
                />
                <SortableHeader
                  label="Version"
                  direction={tokensSortable.getSortDirection("clientVersion")}
                  onSort={() => tokensSortable.requestSort("clientVersion")}
                />
                <SortableHeader
                  label="Language"
                  direction={tokensSortable.getSortDirection("language")}
                  onSort={() => tokensSortable.requestSort("language")}
                />
                <SortableHeader
                  label="Timezone"
                  direction={tokensSortable.getSortDirection("timezone")}
                  onSort={() => tokensSortable.requestSort("timezone")}
                />
                {#if privacyMode}
                  <th scope="col">Token</th>
                {:else}
                  <SortableHeader
                    label="Token"
                    direction={tokensSortable.getSortDirection("token")}
                    onSort={() => tokensSortable.requestSort("token")}
                  />
                {/if}
              </tr>
            </thead>
            <tbody>
              {#each tokensSortable.sortedItems as token}
                <tr>
                  <td class="font-medium">{token.os}</td>
                  <td>{token.clientVersion}</td>
                  <td>{token.language}</td>
                  <td>{token.timezone}</td>
                  <td class="text-xs text-base-content/70">
                    {@render deviceToken(token.token, true)}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <div class="grid gap-3 md:hidden">
          {#each tokensSortable.sortedItems as token}
            <article class="rounded-lg border border-base-300 p-3">
              <h3 class="font-semibold">{token.os || "Unknown OS"}</h3>
              <dl
                class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm wrap-anywhere"
              >
                <dt>Version</dt>
                <dd>{token.clientVersion || "Unknown"}</dd>
                <dt>Language</dt>
                <dd>{token.language || "Unknown"}</dd>
                <dt>Timezone</dt>
                <dd>{token.timezone || "Unknown"}</dd>
                <dt>Token</dt>
                <dd>{@render deviceToken(token.token, false)}</dd>
              </dl>
            </article>
          {/each}
        </div>
      {:else}
        <EmptyState icon={Smartphone} title="No registered devices found" />
      {/if}
    </div>
  </div>
</div>

{#snippet deviceToken(token: string | undefined, compact: boolean)}
  {#if !token}
    Unavailable
  {:else if privacyMode}
    Hidden in privacy mode
  {:else if compact && token.length > 20}
    <span class="tooltip tooltip-left font-mono" data-tip={token}
      >{token.slice(0, 20)}…</span
    >
  {:else}
    <span class="font-mono">{token}</span>
  {/if}
{/snippet}
