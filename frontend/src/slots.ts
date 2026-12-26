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
		for (let iteration = 0; iteration < 32; iteration++) {
			if (!pass()) {
				break;
			}
		}
	};

	move();
	const observer = new MutationObserver(() => {
		move();
	});
	observer.observe(root, { childList: true, subtree: true });
}
