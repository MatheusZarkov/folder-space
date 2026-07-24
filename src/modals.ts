import {
	App,
	FuzzySuggestModal,
	Modal,
	Setting,
	TAbstractFile,
	TFile,
	TFolder,
} from "obsidian";
import type { Space } from "./types";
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
					.setWarning()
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

export class SpaceSuggestModal extends FuzzySuggestModal<Space> {
	private readonly plugin: FolderSpacePlugin;
	private readonly onChoose: (space: Space) => void;

	constructor(plugin: FolderSpacePlugin, onChoose: (space: Space) => void) {
		super(plugin.app);
		this.plugin = plugin;
		this.setPlaceholder("Open space…");
		this.onChoose = onChoose;
	}

	getItems(): Space[] {
		return this.plugin.settings.spaces;
	}

	getItemText(space: Space): string {
		return `${space.name} (${space.path})`;
	}

	onChooseItem(space: Space): void {
		this.onChoose(space);
	}
}

/** Rename a file or folder in place, preserving links. */
export function promptRename(app: App, file: TAbstractFile): void {
	const isFile = file instanceof TFile;
	new TextInputModal(
		app,
		isFile ? "Rename file" : "Rename folder",
		file.name,
		"Rename",
		async (newName) => {
			if (newName === file.name) return;
			const parent = file.parent?.path;
			const newPath =
				parent && parent !== "/" ? `${parent}/${newName}` : newName;
			await app.fileManager.renameFile(file, newPath);
		}
	).open();
}
