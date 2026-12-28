import { TFolder, WorkspaceLeaf, setIcon, setTooltip } from "obsidian";
import { isWithin } from "./types";
import type FolderSpacePlugin from "./main";

const CLS_HIDDEN = "fs-focus-hidden";
const CLS_ANCESTOR = "fs-focus-ancestor";
const CLS_ROOT = "fs-focus-root";
const CLS_ACTIVE = "fs-focus-active";
const BANNER_CLS = "fs-focus-banner";

/**
 * Hides everything in the core file explorer except the focused folder and its
 * descendants, and shows a small banner with an exit button.
 */
export class FocusManager {
	private plugin: FolderSpacePlugin;
	private observers: MutationObserver[] = [];
	private applyTimer: number | null = null;

	constructor(plugin: FolderSpacePlugin) {
		this.plugin = plugin;
		plugin.registerEvent(
			plugin.app.workspace.on("layout-change", () => this.scheduleApply())
		);
		plugin.registerEvent(
			plugin.app.vault.on("create", () => this.scheduleApply())
		);
		plugin.registerEvent(
			plugin.app.vault.on("rename", () => this.scheduleApply())
		);
		plugin.registerEvent(
			plugin.app.vault.on("delete", (file) => {
				const saved = plugin.settings.focusedPath;
				if (saved && isWithin(saved, file.path)) {
					void this.setFocus(null);
				}
			})
		);
	}

	/**
	 * The focused folder, or null when nothing is focused. A saved folder that
	 * is not in the vault (not synced yet, deleted while Obsidian was closed)
	 * counts as no focus, because focusing it would hide every file.
	 */
	get focusedPath(): string | null {
		const saved = this.plugin.settings.focusedPath;
		if (!saved) return null;
		const folder = this.plugin.app.vault.getAbstractFileByPath(saved);
		return folder instanceof TFolder && !folder.isRoot() ? saved : null;
	}

	async setFocus(path: string | null): Promise<void> {
		this.plugin.settings.focusedPath = path;
		await this.plugin.saveSettings();
		if (path) this.revealInExplorer(path);
		this.applyAll();
	}

	scheduleApply(): void {
		if (this.applyTimer !== null) return;
		this.applyTimer = window.setTimeout(() => {
			this.applyTimer = null;
			this.applyAll();
		}, 50);
	}

	private explorerLeaves(): WorkspaceLeaf[] {
		return this.plugin.app.workspace.getLeavesOfType("file-explorer");
	}

	/** Expand ancestors so the focused folder actually exists in the DOM. */
	private revealInExplorer(path: string): void {
		const folder = this.plugin.app.vault.getAbstractFileByPath(path);
		if (!(folder instanceof TFolder)) return;
		for (const leaf of this.explorerLeaves()) {
			const view = leaf.view as unknown as {
				revealInFolder?: (f: TFolder) => void;
			};
			try {
				view.revealInFolder?.(folder);
			} catch {
				// internal API — best effort only
			}
		}
	}

	applyAll(): void {
		this.disconnectObservers();
		for (const leaf of this.explorerLeaves()) {
			this.applyToExplorer(leaf);
			this.observeExplorer(leaf);
		}
	}

	private applyToExplorer(leaf: WorkspaceLeaf): void {
		const container = leaf.view.containerEl;
		const focus = this.focusedPath;
		container.toggleClass(CLS_ACTIVE, !!focus);

		const titles = container.querySelectorAll<HTMLElement>("[data-path]");
		titles.forEach((titleEl) => {
			const p = titleEl.getAttribute("data-path");
			const item = titleEl.parentElement;
			if (!p || !item) return;
			item.removeClass(CLS_HIDDEN, CLS_ANCESTOR, CLS_ROOT);
			if (!focus) return;
			if (p === focus) {
				item.addClass(CLS_ROOT);
			} else if (p.startsWith(focus + "/")) {
				// descendant — visible
			} else if (p === "/" || focus.startsWith(p + "/")) {
				item.addClass(CLS_ANCESTOR);
			} else {
				item.addClass(CLS_HIDDEN);
			}
		});

		this.updateBanner(leaf);
	}

	private updateBanner(leaf: WorkspaceLeaf): void {
		const container = leaf.view.containerEl;
		const existing = container.querySelector(`.${BANNER_CLS}`);
		const focus = this.focusedPath;

		if (!focus) {
			existing?.remove();
			return;
		}

		const name = focus.split("/").pop() ?? focus;
		if (existing) {
			const nameEl = existing.querySelector(".fs-focus-banner-name");
			if (nameEl) {
				nameEl.setText(name);
				setTooltip(existing as HTMLElement, focus);
				return;
			}
			existing.remove();
		}

		const filesContainer = container.querySelector(".nav-files-container");
		if (!filesContainer?.parentElement) return;

		const banner = createDiv({ cls: BANNER_CLS });
		const iconEl = banner.createSpan({ cls: "fs-focus-banner-icon" });
		setIcon(iconEl, "focus");
		banner.createSpan({ cls: "fs-focus-banner-name", text: name });
		const closeBtn = banner.createSpan({
			cls: "fs-focus-banner-close clickable-icon",
		});
		setIcon(closeBtn, "x");
		setTooltip(closeBtn, "Exit folder focus");
		closeBtn.addEventListener("click", () => void this.setFocus(null));
		setTooltip(banner, focus);
		filesContainer.parentElement.insertBefore(banner, filesContainer);
	}

	private observeExplorer(leaf: WorkspaceLeaf): void {
		if (!this.focusedPath) return;
		const target = leaf.view.containerEl.querySelector(
			".nav-files-container"
		);
		if (!target) return;
		const obs = new MutationObserver(() => {
			// new nodes rendered (lazy expand) — re-apply visibility
			obs.disconnect();
			this.scheduleApply();
		});
		obs.observe(target, { childList: true, subtree: true });
		this.observers.push(obs);
	}

	private disconnectObservers(): void {
		for (const o of this.observers) o.disconnect();
		this.observers = [];
	}

	destroy(): void {
		this.disconnectObservers();
		if (this.applyTimer !== null) window.clearTimeout(this.applyTimer);
		for (const leaf of this.explorerLeaves()) {
			const container = leaf.view.containerEl;
			container.removeClass(CLS_ACTIVE);
			container.querySelector(`.${BANNER_CLS}`)?.remove();
			container
				.querySelectorAll(`.${CLS_HIDDEN}, .${CLS_ANCESTOR}, .${CLS_ROOT}`)
				.forEach((el) =>
					el.removeClass(CLS_HIDDEN, CLS_ANCESTOR, CLS_ROOT)
				);
		}
	}
}
