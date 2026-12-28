import {
	App,
	Modal,
	debounce,
	getIconIds,
	requestUrl,
	setIcon,
	setTooltip,
} from "obsidian";
import type { SpaceIcon } from "./types";

interface IconifyIconData {
	body: string;
	width?: number;
	height?: number;
	left?: number;
	top?: number;
}

interface IconifyPrefixResponse {
	prefix: string;
	icons: Record<string, IconifyIconData>;
	width?: number;
	height?: number;
}

/** Build a normalized standalone SVG string from iconify icon data. */
function buildSvg(data: IconifyIconData, defaults: IconifyPrefixResponse): string {
	const w = data.width ?? defaults.width ?? 16;
	const h = data.height ?? defaults.height ?? 16;
	const left = data.left ?? 0;
	const top = data.top ?? 0;
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" class="svg-icon" ` +
		`viewBox="${left} ${top} ${w} ${h}" fill="none">${data.body}</svg>`
	);
}

/**
 * Parse SVG markup without running anything in it: the icons come from the
 * internet, so scripts and event handlers are dropped.
 */
function parseSvg(svg: string): SVGElement | null {
	const root = new DOMParser().parseFromString(svg, "image/svg+xml")
		.documentElement as unknown as SVGElement;
	if (root.nodeName !== "svg") return null;
	root.querySelectorAll("script, foreignObject").forEach((el) => el.remove());
	for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
		for (const { name } of Array.from(el.attributes)) {
			if (/^on/i.test(name)) el.removeAttribute(name);
		}
	}
	return root;
}

/**
 * Obsidian's addIcon() injects the registered string as innerHTML of an
 * `<svg viewBox="0 0 100 100">` wrapper, so a full nested <svg> renders at the
 * wrong scale. Convert a standalone SVG into a scale-corrected <g> instead.
 */
export function svgToAddIconContent(svg: string): string {
	const root = parseSvg(svg);
	if (!root) return "";
	const parts = (root.getAttribute("viewBox") ?? "0 0 16 16")
		.trim()
		.split(/[\s,]+/)
		.map(Number);
	const [left, top, w, h] =
		parts.length === 4 && parts.every((n) => isFinite(n) && !isNaN(n))
			? parts
			: [0, 0, 16, 16];
	const scale = 100 / Math.max(w || 1, h || 1);
	const round = (n: number) => Math.round(n * 10000) / 10000;
	const tx = (100 - (w || 1) * scale) / 2 - left * scale;
	const ty = (100 - (h || 1) * scale) / 2 - top * scale;
	const serializer = new XMLSerializer();
	const body = Array.from(root.childNodes)
		.map((node) => serializer.serializeToString(node))
		.join("");
	return (
		`<g fill="currentColor" transform="translate(${round(tx)}, ${round(ty)}) scale(${round(scale)})">` +
		`${body}</g>`
	);
}

/**
 * Icon picker: searches Obsidian's built-in (lucide) icons locally and
 * icon-sets.iconify.design remotely.
 */
export class IconPickerModal extends Modal {
	private readonly onChoose: (icon: SpaceIcon | null) => void;
	private resultsEl!: HTMLElement;
	private statusEl!: HTMLElement;
	private searchSeq = 0;

	constructor(app: App, onChoose: (icon: SpaceIcon | null) => void) {
		super(app);
		this.onChoose = onChoose;
	}

	onOpen(): void {
		this.modalEl.addClass("fs-icon-picker-modal");
		this.titleEl.setText("Choose icon");

		const searchWrap = this.contentEl.createDiv({ cls: "fs-icon-search" });
		const input = searchWrap.createEl("input", {
			type: "text",
			placeholder: "Search icons (built-in + iconify.design)…",
		});
		const clearBtn = searchWrap.createSpan({ cls: "clickable-icon" });
		setIcon(clearBtn, "circle-slash");
		setTooltip(clearBtn, "Remove icon (use default)");
		clearBtn.addEventListener("click", () => {
			this.close();
			this.onChoose(null);
		});

		this.statusEl = this.contentEl.createDiv({ cls: "fs-icon-status" });
		this.resultsEl = this.contentEl.createDiv({ cls: "fs-icon-grid" });

		const run = debounce(
			(q: string) => void this.search(q),
			300,
			true
		);
		input.addEventListener("input", () => run(input.value));
		window.setTimeout(() => input.focus(), 0);

		void this.search("");
	}

	private async search(query: string): Promise<void> {
		const seq = ++this.searchSeq;
		const q = query.trim().toLowerCase();
		this.resultsEl.empty();
		this.statusEl.setText("");

		// Built-in lucide icons — instant, offline.
		const builtIn = getIconIds()
			.filter((id) => !id.startsWith("folder-space:"))
			.filter((id) => (q ? id.toLowerCase().includes(q) : true))
			.slice(0, 60);
		if (builtIn.length) {
			this.renderSection("Built-in", builtIn.map((id) => ({
				label: id,
				render: (el: HTMLElement) => setIcon(el, id),
				pick: (): SpaceIcon => ({ type: "lucide", name: id }),
			})));
		}

		if (!q) {
			this.statusEl.setText(
				"Type to search thousands more icons on iconify.design."
			);
			return;
		}

		this.statusEl.setText("Searching iconify.design…");
		try {
			const res = await requestUrl(
				`https://api.iconify.design/search?query=${encodeURIComponent(q)}&limit=96`
			);
			if (seq !== this.searchSeq) return;
			const { icons: ids = [] } = res.json as { icons?: string[] };
			if (!ids.length) {
				this.statusEl.setText(
					builtIn.length ? "" : "No icons found."
				);
				return;
			}

			// Fetch icon bodies in bulk, grouped by prefix.
			const byPrefix = new Map<string, string[]>();
			for (const id of ids) {
				const [prefix, name] = id.split(":");
				if (!prefix || !name) continue;
				const arr = byPrefix.get(prefix) ?? [];
				arr.push(name);
				byPrefix.set(prefix, arr);
			}

			const entries: {
				label: string;
				render: (el: HTMLElement) => void;
				pick: () => SpaceIcon;
			}[] = [];

			await Promise.all(
				[...byPrefix.entries()].map(async ([prefix, names]) => {
					try {
						const bulk = await requestUrl(
							`https://api.iconify.design/${prefix}.json?icons=${encodeURIComponent(names.join(","))}`
						);
						const json = bulk.json as IconifyPrefixResponse;
						for (const name of names) {
							const data = json.icons?.[name];
							if (!data) continue;
							const svg = buildSvg(data, json);
							entries.push({
								label: `${prefix}:${name}`,
								render: (el) => {
									const icon = parseSvg(svg);
									if (icon) el.appendChild(el.doc.importNode(icon, true));
								},
								pick: () => ({
									type: "iconify",
									name: `${prefix}:${name}`,
									svg,
								}),
							});
						}
					} catch {
						// skip failed prefix
					}
				})
			);

			if (seq !== this.searchSeq) return;
			this.statusEl.setText("");
			if (entries.length) {
				entries.sort((a, b) => a.label.localeCompare(b.label));
				this.renderSection("Iconify", entries);
			} else if (!builtIn.length) {
				this.statusEl.setText("No icons found.");
			}
		} catch {
			if (seq !== this.searchSeq) return;
			this.statusEl.setText(
				"Could not reach iconify.design (offline?). Built-in icons still work."
			);
		}
	}

	private renderSection(
		title: string,
		entries: {
			label: string;
			render: (el: HTMLElement) => void;
			pick: () => SpaceIcon;
		}[]
	): void {
		this.resultsEl.createDiv({ cls: "fs-icon-section-title", text: title });
		const grid = this.resultsEl.createDiv({ cls: "fs-icon-section" });
		for (const entry of entries) {
			const cell = grid.createDiv({ cls: "fs-icon-cell" });
			setTooltip(cell, entry.label);
			entry.render(cell);
			cell.addEventListener("click", () => {
				this.close();
				this.onChoose(entry.pick());
			});
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
