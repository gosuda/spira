<script lang="ts">
	import { Link, page, router, useForm } from "@inertiajs/svelte";

	type Line = { id: string; product: string; quantity: number; price: string };

	let { order, lines, note, receipt }: {
		order: { id: string; placed: string; status: "open" | "cancelled"; total: string };
		lines: { data: readonly Line[] };
		note: string;
		receipt?: string;
	} = $props();

	const form = useForm("post", () => `/history/${order.id}/note`, () => ({ note }));
	let input: HTMLTextAreaElement;
	let loadingReceipt = $state(false);

	function showReceipt() {
		loadingReceipt = true;
		router.reload({
			only: ["receipt"],
			onFinish: () => { loadingReceipt = false; },
		});
	}
</script>

<svelte:head><title>Order #{order.id} | spira shop</title></svelte:head>

<p><Link href="/history">All orders</Link></p>
<h1>Order #{order.id}</h1>
{#if typeof page.flash?.notice === "string"}
	<p id="notice" role="status">{page.flash.notice}</p>
{/if}
<p><time datetime={order.placed}>{order.placed}</time> · {order.status}</p>
<ul>
	{#each lines.data as line (line.id)}
		<li>{line.quantity} × {line.product} at {line.price}</li>
	{:else}
		<li>No items in this order.</li>
	{/each}
</ul>
<p><strong>Total: {order.total}</strong></p>
{#if receipt}
	<pre id="receipt">{receipt}</pre>
{:else}
	<button type="button" onclick={showReceipt} disabled={loadingReceipt}>
		{loadingReceipt ? "Loading receipt…" : "Show receipt"}
	</button>
{/if}
<form onsubmit={(event) => {
	event.preventDefault();
	form.submit({ onError: () => input.focus() });
}}>
	<p><label for="note">Order note</label></p>
	<textarea
		id="note"
		name="note"
		rows="3"
		bind:this={input}
		bind:value={form.note}
		onblur={() => form.validate("note")}
		aria-invalid={form.invalid("note")}
		aria-describedby={form.errors.note ? "note-error" : "note-help"}
	></textarea>
	{#if form.errors.note}
		<p role="alert" id="note-error">{form.errors.note}</p>
	{:else}
		<p id="note-help">Use 3 to 500 characters.</p>
	{/if}
	<button type="submit" disabled={form.processing}>Save note</button>
	{#if form.recentlySuccessful}<span role="status">Note saved.</span>{/if}
</form>
{#if order.status === "open"}
	<p><Link as="button" method="post" href={`/history/${order.id}/cancel`}>Cancel order</Link></p>
{/if}

<style>
	pre { white-space: pre-wrap; overflow-wrap: anywhere; }
	textarea { box-sizing: border-box; max-width: 100%; font: inherit; }
</style>
