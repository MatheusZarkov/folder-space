import {
	Menu,
	Notice,
	Plugin,
	TFolder,
	WorkspaceLeaf,
	addIcon,
	removeIcon,
	setIcon,
} from "obsidian";
import {
	DEFAULT_SETTINGS,
	DEFAULT_SPACE_ICON,
	FolderSpaceSettings,
	Space,
	SpaceIcon,
	SpaceRoot,
	VIEW_TYPE_FOLDER_SPACE,
	extraIconId,
	spaceIconId,
	spaceRoots,
} from "./types";
import { FolderSpaceView } from "./view";
import { FocusManager } from "./focus";
import { IconPickerModal, svgToAddIconContent } from "./iconPicker";
import {
	ConfirmModal,
	FolderSuggestModal,
	SpaceSuggestModal,
	TextInputModal,
} from "./modals";
import { FolderSpaceSettingTab } from "./settingsTab";

export default class FolderSpacePlugin extends Plugin {
	settings: FolderSpaceSettings = DEFAULT_SETTINGS;
	focus!: FocusManager;
	private registeredIconIds = new Set<string>();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.registerAllSpaceIcons();

		this.registerView(
			VIEW_TYPE_FOLDER_SPACE,
			(leaf) => new FolderSpaceView(leaf, this)
		);

		this.focus = new FocusManager(this);
		this.addSettingTab(new FolderSpaceSettingTab(this.app, this));

		// Right-click menu on folders in the core file explorer (and anywhere
		// else that fires file-menu).
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file, source) => {
				if (!(file instanceof TFolder)) return;
				if (source === "folder-space") return; // avoid duplicates in our own view
				menu.addSeparator();
				this.addFolderContextItems(menu, file);
			})
		);

		// Keep space paths and the focused path in sync with renames/moves.
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				void this.handleRename(file.path, oldPath);
			})
		);

		this.addCommands();

		this.app.workspace.onLayoutReady(() => this.focus.applyAll());
	}

	onunload(): void {
		this.focus.destroy();
		for (const id of this.registeredIconIds) removeIcon(id);
		this.registeredIconIds.clear();
	}

	// ------------------------------------------------------------------ setup

	async loadSettings(): Promise<void> {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			await this.loadData()
		);
		if (!Array.isArray(this.settings.spaces)) this.settings.spaces = [];
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private addCommands(): void {
		this.addCommand({
			id: "open-space",
			name: "Open space",
			callback: () => {
				if (!this.settings.spaces.length) {
					new Notice(
						"No spaces yet. Right-click a folder → Create space."
					);
					return;
				}
				new SpaceSuggestModal(this, (space) =>
					void this.openSpace(space)
				).open();
			},
		});
		this.addCommand({
			id: "create-space",
			name: "Create space from folder",
			callback: () =>
				new FolderSuggestModal(
					this.app,
					"Create space from folder…",
					(folder) => void this.createSpace(folder)
				).open(),
		});
		this.addCommand({
			id: "focus-folder",
			name: "Focus on folder",
			callback: () =>
				new FolderSuggestModal(
					this.app,
					"Focus on folder…",
					(folder) => void this.focus.setFocus(folder.path)
				).open(),
		});
		this.addCommand({
			id: "unfocus",
			name: "Exit folder focus",
			checkCallback: (checking) => {
				if (!this.settings.focusedPath) return false;
				if (!checking) void this.focus.setFocus(null);
				return true;
			},
		});
	}

	// ------------------------------------------------------------------ icons

	private registerAllSpaceIcons(): void {
		for (const space of this.settings.spaces) this.registerSpaceIcons(space);
	}

	registerSpaceIcons(space: Space): void {
		const register = (icon: SpaceIcon | null, id: string) => {
			if (icon?.type === "iconify" && icon.svg) {
				addIcon(id, svgToAddIconContent(icon.svg));
				this.registeredIconIds.add(id);
			}
		};
		register(space.icon, spaceIconId(space));
		(space.extraFolders ?? []).forEach((f, i) =>
			register(f.icon, extraIconId(space, i))
		);
	}

	iconIdForSpace(space: Space): string {
		if (!space.icon) return DEFAULT_SPACE_ICON;
		if (space.icon.type === "lucide") return space.icon.name;
		return spaceIconId(space);
	}

	iconIdForRoot(space: Space, root: SpaceRoot): string {
		if (root.extraIndex < 0) return this.iconIdForSpace(space);
		if (!root.icon) return DEFAULT_SPACE_ICON;
		if (root.icon.type === "lucide") return root.icon.name;
		return extraIconId(space, root.extraIndex);
	}

	renderSpaceIcon(el: HTMLElement, space: Space): void {
		setIcon(el, this.iconIdForSpace(space));
	}

	renderRootIcon(el: HTMLElement, space: Space, root: SpaceRoot): void {
		setIcon(el, this.iconIdForRoot(space, root));
	}

	// ----------------------------------------------------------------- spaces

	getSpaceById(id: string | null | undefined): Space | null {
		if (!id) return null;
		return this.settings.spaces.find((s) => s.id === id) ?? null;
	}

	getSpaceByPath(path: string): Space | null {
		return this.settings.spaces.find((s) => s.path === path) ?? null;
	}

	async createSpace(folder: TFolder): Promise<void> {
		const existing = this.getSpaceByPath(folder.path);
		if (existing) {
			new Notice(`A space for "${folder.path}" already exists.`);
			await this.openSpace(existing);
			return;
		}
		const space: Space = {
			id:
				Date.now().toString(36) +
				Math.random().toString(36).slice(2, 8),
			name: folder.name,
			path: folder.path,
			icon: null,
			createdAt: Date.now(),
		};
		this.settings.spaces.push(space);
		await this.saveSettings();
		new Notice(`Space "${space.name}" created.`);
		await this.openSpace(space);
	}

	async openSpace(space: Space): Promise<void> {
		let target: WorkspaceLeaf | null = null;
		for (const leaf of this.app.workspace.getLeavesOfType(
			VIEW_TYPE_FOLDER_SPACE
		)) {
			const state = leaf.getViewState().state as
				| { spaceId?: string }
				| undefined;
			if (state?.spaceId === space.id) {
				target = leaf;
				break;
			}
		}
		if (!target) {
			target = this.app.workspace.getLeftLeaf(false);
			if (!target) {
				new Notice("Could not open a sidebar tab.");
				return;
			}
			await target.setViewState({
				type: VIEW_TYPE_FOLDER_SPACE,
				active: true,
				state: { spaceId: space.id },
			});
		}
		await this.app.workspace.revealLeaf(target);
	}

	spaceLeaves(space: Space): WorkspaceLeaf[] {
		return this.app.workspace
			.getLeavesOfType(VIEW_TYPE_FOLDER_SPACE)
			.filter((leaf) => {
				const state = leaf.getViewState().state as
					| { spaceId?: string }
					| undefined;
				return state?.spaceId === space.id;
			});
	}

	refreshSpaceLeaves(space: Space): void {
		for (const leaf of this.spaceLeaves(space)) {
			const view = leaf.view;
			if (view instanceof FolderSpaceView) view.render();
			(leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
		}
	}

	async renameSpace(space: Space, name: string): Promise<void> {
		space.name = name;
		await this.saveSettings();
		this.refreshSpaceLeaves(space);
	}

	async setSpaceIcon(space: Space, icon: SpaceIcon | null): Promise<void> {
		space.icon = icon;
		this.registerSpaceIcons(space);
		await this.saveSettings();
		this.refreshSpaceLeaves(space);
	}

	async addFolderToSpace(space: Space, folder: TFolder): Promise<void> {
		if (spaceRoots(space).some((r) => r.path === folder.path)) {
			new Notice(`"${folder.name}" is already in this space.`);
			await this.openSpace(space);
			return;
		}
		if (!space.extraFolders) space.extraFolders = [];
		space.extraFolders.push({ path: folder.path, icon: null });
		await this.saveSettings();
		this.refreshSpaceLeaves(space);
		new Notice(`Added "${folder.name}" to space "${space.name}".`);
		await this.openSpace(space);
	}

	async removeFolderFromSpace(
		space: Space,
		extraIndex: number
	): Promise<void> {
		if (!space.extraFolders?.[extraIndex]) return;
		space.extraFolders.splice(extraIndex, 1);
		if (!space.extraFolders.length) delete space.extraFolders;
		this.registerSpaceIcons(space);
		await this.saveSettings();
		this.refreshSpaceLeaves(space);
	}

	async setRootIcon(
		space: Space,
		extraIndex: number,
		icon: SpaceIcon | null
	): Promise<void> {
		if (extraIndex < 0) {
			await this.setSpaceIcon(space, icon);
			return;
		}
		if (!space.extraFolders?.[extraIndex]) return;
		space.extraFolders[extraIndex].icon = icon;
		this.registerSpaceIcons(space);
		await this.saveSettings();
		this.refreshSpaceLeaves(space);
	}

	promptRootIcon(space: Space, extraIndex: number): void {
		new IconPickerModal(this.app, (icon) =>
			void this.setRootIcon(space, extraIndex, icon)
		).open();
	}

	promptAddFolder(space: Space): void {
		new FolderSuggestModal(
			this.app,
			"Add folder to space…",
			(folder) => void this.addFolderToSpace(space, folder)
		).open();
	}

	async deleteSpace(space: Space): Promise<void> {
		for (const leaf of this.spaceLeaves(space)) leaf.detach();
		this.settings.spaces = this.settings.spaces.filter(
			(s) => s.id !== space.id
		);
		await this.saveSettings();
		new Notice(`Space "${space.name}" removed.`);
	}

	promptRenameSpace(space: Space): void {
		new TextInputModal(
			this.app,
			"Rename space",
			space.name,
			"Rename",
			(name) => void this.renameSpace(space, name)
		).open();
	}

	promptSpaceIcon(space: Space): void {
		new IconPickerModal(this.app, (icon) =>
			void this.setSpaceIcon(space, icon)
		).open();
	}

	promptDeleteSpace(space: Space): void {
		new ConfirmModal(
			this.app,
			"Remove space",
			`Remove the space "${space.name}"? The folder and its files are NOT deleted — only the saved space.`,
			"Remove space",
			() => void this.deleteSpace(space)
		).open();
	}

	// ------------------------------------------------------------------ menus

	/** Items added to folder right-click menus (explorer + space views). */
	addFolderContextItems(menu: Menu, folder: TFolder): void {
		const space = this.getSpaceByPath(folder.path);
		if (space) {
			menu.addItem((i) =>
				i
					.setTitle(`Open space "${space.name}"`)
					.setIcon(this.iconIdForSpace(space))
					.onClick(() => void this.openSpace(space))
			);
			menu.addItem((i) =>
				i
					.setTitle("Remove space")
					.setIcon("trash")
					.onClick(() => this.promptDeleteSpace(space))
			);
		} else {
			menu.addItem((i) =>
				i
					.setTitle("Create space from folder")
					.setIcon("layout-grid")
					.onClick(() => void this.createSpace(folder))
			);
		}

		if (this.settings.spaces.length) {
			menu.addItem((i) =>
				i
					.setTitle("Add folder to a space…")
					.setIcon("copy-plus")
					.onClick(() =>
						new SpaceSuggestModal(this, (sp) =>
							void this.addFolderToSpace(sp, folder)
						).open()
					)
			);
		}

		if (this.settings.focusedPath === folder.path) {
			menu.addItem((i) =>
				i
					.setTitle("Exit folder focus")
					.setIcon("focus")
					.onClick(() => void this.focus.setFocus(null))
			);
		} else {
			menu.addItem((i) =>
				i
					.setTitle("Focus on this folder")
					.setIcon("focus")
					.onClick(() => void this.focus.setFocus(folder.path))
			);
		}
	}

	/** Space management entries used by the view header + tab context menu. */
	addSpaceManagementItems(menu: Menu, space: Space): void {
		menu.addItem((i) =>
			i
				.setTitle("Rename space")
				.setIcon("pencil")
				.onClick(() => this.promptRenameSpace(space))
		);
		menu.addItem((i) =>
			i
				.setTitle("Change icon")
				.setIcon("image")
				.onClick(() => this.promptSpaceIcon(space))
		);
		menu.addItem((i) =>
			i
				.setTitle("Add folder to this space…")
				.setIcon("copy-plus")
				.onClick(() => this.promptAddFolder(space))
		);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle("Focus folder in file explorer")
				.setIcon("focus")
				.onClick(() => void this.focus.setFocus(space.path))
		);
		menu.addItem((i) =>
			i
				.setTitle("Reveal in file explorer")
				.setIcon("folder-open")
				.onClick(() => this.revealInExplorer(space.path))
		);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle("Remove space")
				.setIcon("trash")
				.onClick(() => this.promptDeleteSpace(space))
		);
	}

	revealInExplorer(path: string): void {
		const folder = this.app.vault.getAbstractFileByPath(path);
		if (!(folder instanceof TFolder)) return;
		const leaf = this.app.workspace.getLeavesOfType("file-explorer")[0];
		if (!leaf) return;
		void this.app.workspace.revealLeaf(leaf);
		const view = leaf.view as unknown as {
			revealInFolder?: (f: TFolder) => void;
		};
		try {
			view.revealInFolder?.(folder);
		} catch {
			// internal API — best effort
		}
	}

	// ------------------------------------------------------------------ sync

	private async handleRename(
		newPath: string,
		oldPath: string
	): Promise<void> {
		let changed = false;
		const remap = (p: string): string | null => {
			if (p === oldPath) return newPath;
			if (p.startsWith(oldPath + "/"))
				return newPath + p.slice(oldPath.length);
			return null;
		};

		for (const space of this.settings.spaces) {
			let spaceChanged = false;
			const next = remap(space.path);
			if (next !== null) {
				const oldName = oldPath.split("/").pop();
				space.path = next;
				// follow the folder's name unless the user renamed the space
				if (space.name === oldName && space.path === newPath) {
					space.name = newPath.split("/").pop() ?? space.name;
				}
				spaceChanged = true;
			}
			for (const extra of space.extraFolders ?? []) {
				const en = remap(extra.path);
				if (en !== null) {
					extra.path = en;
					spaceChanged = true;
				}
			}
			if (spaceChanged) {
				changed = true;
				this.refreshSpaceLeaves(space);
			}
		}

		if (this.settings.focusedPath) {
			const next = remap(this.settings.focusedPath);
			if (next !== null) {
				this.settings.focusedPath = next;
				changed = true;
			}
		}

		if (changed) {
			await this.saveSettings();
			this.focus.scheduleApply();
		}
	}
}
