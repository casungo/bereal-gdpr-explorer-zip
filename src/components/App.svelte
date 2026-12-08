<script lang="ts">
  import DataLoader from "@/components/DataLoader.svelte";
  import Dashboard from "@/components/Dashboard.svelte";
  import { appStore } from "@/lib/stores/app";

  const { data, media, report } = appStore;
</script>

{#if $data && $media}
  <Dashboard
    data={$data}
    media={$media}
    report={$report}
    resetData={appStore.resetData}
  />
{:else}
  <DataLoader />
{/if}
