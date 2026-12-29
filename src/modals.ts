import {
	App,
	FuzzyMatch,
	FuzzySuggestModal,
	Modal,
	Notice,
	Setting,
	TAbstractFile,
	TFile,
	TFolder,
	renderMatches,
} from "obsidian";
import { Space, spaceRoots } from "./types";
import type FolderSpacePlugin from "./main";

/** Simple one-line text input modal (rename space, rename file, new folder…). */
export class TextInputModal extends Modal {
	private value: string;
	private readonly title: string;
	private readonly cta: string;
	private readonly onSubmit: (value: string) => void;

	constructor(
		app: App,
		title: string,
		initial: string,
		cta: string,
		onSubmit: (value: string) => void
	) {
		super(app);
		this.title = title;
		this.value = initial;
		this.cta = cta;
		this.onSubmit = onSubmit;
	}

	onOpen(): void {
		this.titleEl.setText(this.title);
		const setting = new Setting(this.contentEl);
		setting.addText((text) => {
			text.setValue(this.value).onChange((v) => (this.value = v));
			text.inputEl.addClass("fs-text-input");
			text.inputEl.addEventListener("keydown", (e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					this.submit();
				}
			});
			window.setTimeout(() => {
				text.inputEl.focus();
				text.inputEl.select();
			}, 0);
		});
		new Setting(this.contentEl).addButton((btn) =>
			btn
				.setButtonText(this.cta)
				.setCta()
				.onClick(() => this.submit())
		);
	}

	private submit(): void {
		const v = this.value.trim();
		if (!v) return;
		this.close();
		this.onSubmit(v);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export class ConfirmModal extends Modal {
	private readonly title: string;
	private readonly body: string;
	private readonly cta: string;
	private readonly onConfirm: () => void;

	constructor(
		app: App,
		title: string,
		body: string,
		cta: string,
		onConfirm: () => void
	) {
		super(app);
		this.title = title;
		this.body = body;
		this.cta = cta;
		this.onConfirm = onConfirm;
	}

	onOpen(): void {
		this.titleEl.setText(this.title);
		this.contentEl.createEl("p", { text: this.body });
		new Setting(this.contentEl)
			.addButton((btn) =>
				btn
					.setButtonText(this.cta)
					.setDestructive()
					.onClick(() => {
						this.close();
						this.onConfirm();
					})
			)
			.addButton((btn) =>
				btn.setButtonText("Cancel").onClick(() => this.close())
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export class FolderSuggestModal extends FuzzySuggestModal<TFolder> {
	private readonly onChoose: (folder: TFolder) => void;

	constructor(app: App, placeholder: string, onChoose: (folder: TFolder) => void) {
		super(app);
		this.setPlaceholder(placeholder);
		this.onChoose = onChoose;
	}

	getItems(): TFolder[] {
		return this.app.vault
			.getAllLoadedFiles()
			.filter(
				(f): f is TFolder => f instanceof TFolder && f.path !== "/"
			)
			.sort((a, b) => a.path.localeCompare(b.path));
	}

	getItemText(folder: TFolder): string {
		return folder.path;
	}

	onChooseItem(folder: TFolder): void {
		this.onChoose(folder);
	}
}

/** Quick picker with every saved space: icon, name and folders. */
export class SpaceSuggestModal extends FuzzySuggestModal<Space> {
	private readonly plugin: FolderSpacePlugin;
	private readonly onChoose: (space: Space) => void;

	constructor(
		plugin: FolderSpacePlugin,
		placeholder: string,
		onChoose: (space: Space) => void
	) {
		super(plugin.app);
		this.plugin = plugin;
		this.setPlaceholder(placeholder);
		this.emptyStateText = "No spaces found.";
		this.onChoose = onChoose;
	}

	getItems(): Space[] {
		return this.plugin.settings.spaces;
	}

	private folderText(space: Space): string {
		return spaceRoots(space)
			.map((r) => r.path)
			.join("  •  ");
	}

	getItemText(space: Space): string {
		return `${space.name} ${this.folderText(space)}`;
	}

	renderSuggestion(match: FuzzyMatch<Space>, el: HTMLElement): void {
		const space = match.item;
		const { matches } = match.match;
		el.addClass("mod-complex", "fs-space-suggestion");
		const iconEl = el.createDiv({ cls: "fs-space-icon" });
		this.plugin.renderSpaceIcon(iconEl, space);
		const content = el.createDiv({ cls: "suggestion-content" });
		renderMatches(
			content.createDiv({ cls: "suggestion-title" }),
			space.name,
			matches
		);
		const folders = this.folderText(space);
		if (folders === space.name) return; // nothing new to tell
		renderMatches(
			content.createDiv({ cls: "suggestion-note" }),
			folders,
			matches,
			-(space.name.length + 1)
		);
	}

	onChooseItem(space: Space): void {
		this.onChoose(space);
	}
}

/**
 * Rename a file or folder in place, preserving links. Like the core explorer,
 * the extension of a file is kept out of the text box so it can't be lost.
 */
export function promptRename(app: App, file: TAbstractFile): void {
	const isFile = file instanceof TFile;
	const extension = isFile && file.extension ? `.${file.extension}` : "";
	new TextInputModal(
		app,
		isFile ? "Rename file" : "Rename folder",
		isFile ? file.basename : file.name,
		"Rename",
		(value) => void rename(app, file, value + extension)
	).open();
}

async function rename(
	app: App,
	file: TAbstractFile,
	newName: string
): Promise<void> {
	if (newName === file.name) return;
	const parent = file.parent;
	const newPath =
		parent && !parent.isRoot() ? `${parent.path}/${newName}` : newName;
	try {
		await app.fileManager.renameFile(file, newPath);
	} catch (err) {
		new Notice(`Could not rename: ${errorText(err)}`);
	}
}

export function errorText(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}
