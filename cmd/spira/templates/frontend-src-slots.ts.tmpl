export function installSlotMover(root: ParentNode = document): void {
	const pass = (): boolean => {
		let installed = false;
		for (const template of Array.from(
			root.querySelectorAll<HTMLTemplateElement>("template[data-spira-slot]"),
		)) {
			const id = template.dataset.spiraSlot;
			if (id === undefined) {
				continue;
			}
			const slot = Array.from(
				root.querySelectorAll<HTMLElement>("spira-slot"),
			).find((candidate) => candidate.getAttribute("id") === id);
			if (slot === undefined) {
				continue;
			}
			for (const child of Array.from(slot.childNodes)) {
				child.remove();
			}
			slot.append(...Array.from(template.content.childNodes));
			installed = true;
			template.remove();
		}
		return installed;
	};

	const move = (): void => {
		// 1024 bounds one synchronous drain: a 64-deep chain needs 64 installing passes (plus a final empty pass), so this resolves it with headroom. The observer below is attached before the first move(), so if a longer chain ever hits the cap, the mutations from this drain re-trigger move() and it converges on the next observer turn.
		for (let iteration = 0; iteration < 1024; iteration++) {
			if (!pass()) {
				break;
			}
		}
	};

	const observer = new MutationObserver(() => {
		move();
	});
	observer.observe(root, { childList: true, subtree: true });
	move();
}
