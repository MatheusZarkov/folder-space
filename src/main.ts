import {
	Menu,
	Notice,
	Plugin,
	TFolder,
	WorkspaceLeaf,
	addIcon,
	removeIcon,
	requireApiVersion,
	setIcon,
} from "obsidian";
import {
	DEFAULT_SETTINGS,
	DEFAULT_SORT_ORDER,
	DEFAULT_SPACE_ICON,
	FolderSpaceSettings,
	Space,
	SORT_GROUPS,
	SortOrder,
	SpaceIcon,
	SpaceRoot,
	VIEW_TYPE_FOLDER_SPACE,
	extraIconId,
	remapPath,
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

const spaceCommandId = (space: Space) => `open-space-${space.id}`;
const spaceCommandName = (space: Space) => `Open space: ${space.name}`;

export default class FolderSpacePlugin extends Plugin {
	settings: FolderSpaceSettings = DEFAULT_SETTINGS;
	focus!: FocusManager;
	private settingTab!: FolderSpaceSettingTab;
	private registeredIconIds = new Set<string>();
	/** The space seen last, so a shortcut can return to it from another tab. */
	lastSpaceId: string | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.registerAllSpaceIcons();

		this.registerView(
			VIEW_TYPE_FOLDER_SPACE,
			(leaf) => new FolderSpaceView(leaf, this)
		);

		this.focus = new FocusManager(this);
		this.settingTab = new FolderSpaceSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		this.addRibbonIcon("layout-grid", "Open space", () =>
			this.openSpacePicker()
		);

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
		const data = (await this.loadData()) as Partial<FolderSpaceSettings> | null;
		this.settings = {
			...DEFAULT_SETTINGS,
			...data,
			spaces: Array.isArray(data?.spaces) ? data.spaces : [],
		};
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/** The quick picker behind the ribbon button and the "Open space" command. */
	private openSpacePicker(): void {
		if (!this.settings.spaces.length) {
			new Notice(
				"No spaces yet. Right-click a folder and choose “Create space from folder”."
			);
			return;
		}
		new SpaceSuggestModal(this, "Open space…", (space) =>
			void this.openSpace(space)
		).open();
	}

	private addCommands(): void {
		this.addCommand({
			id: "open-space",
			name: "Open space",
			callback: () => this.openSpacePicker(),
		});
		this.addCommand({
			id: "next-space",
			name: "Go to next space",
			callback: () => void this.cycleSpace(1),
		});
		this.addCommand({
			id: "previous-space",
			name: "Go to previous space",
			callback: () => void this.cycleSpace(-1),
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
				if (!this.focus.focusedPath) return false;
				if (!checking) void this.focus.setFocus(null);
				return true;
			},
		});
		for (const space of this.settings.spaces) this.addSpaceCommand(space);
	}

	/**
	 * One command per space, so each can have its own hotkey. The id never
	 * changes, so the hotkey survives renames. Adding it again updates the name.
	 */
	private addSpaceCommand(space: Space): void {
		this.addCommand({
			id: spaceCommandId(space),
			name: spaceCommandName(space),
			checkCallback: (checking) => {
				const current = this.getSpaceById(space.id);
				if (!current) return false;
				if (!checking) void this.openSpace(current);
				return true;
			},
		});
	}

	/** Move through the spaces open as tabs, in the order of the tabs. */
	private async cycleSpace(step: 1 | -1): Promise<void> {
		const open = this.app.workspace
			.getLeavesOfType(VIEW_TYPE_FOLDER_SPACE)
			.map((leaf) => ({ leaf, space: this.spaceOfLeaf(leaf) }))
			.filter(({ space }) => space !== null);
		if (!open.length) {
			this.openSpacePicker();
			return;
		}
		const shown = open.findIndex(({ leaf }) =>
			leaf.view.containerEl.isShown()
		);
		// coming from Files, Search or a closed sidebar: back to the last space
		const next =
			shown >= 0
				? (shown + step + open.length) % open.length
				: Math.max(
						0,
						open.findIndex(({ space }) => space?.id === this.lastSpaceId)
					);
		await this.app.workspace.revealLeaf(open[next].leaf);
	}

	/** Open Obsidian's hotkey settings on the command of this space. */
	openHotkeySettings(space: Space): void {
		// internal API: without it, say where to go instead
		const { setting } = this.app as unknown as {
			setting?: {
				open?: () => void;
				openTabById?: (id: string) => { setQuery?: (q: string) => void };
			};
		};
		const name = spaceCommandName(space);
		try {
			setting?.open?.();
			const tab = setting?.openTabById?.("hotkeys");
			if (tab?.setQuery) {
				tab.setQuery(`${this.manifest.name}: ${name}`);
				return;
			}
		} catch {
			// fall through to the notice
		}
		new Notice(`Go to Settings → Hotkeys and search for “${name}”.`);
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
		this.addSpaceCommand(space);
		await this.saveSettings();
		new Notice(`Space "${space.name}" created.`);
		await this.openSpace(space);
	}

	async openSpace(space: Space): Promise<void> {
		let target: WorkspaceLeaf | null = this.spaceLeaves(space)[0] ?? null;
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

	/** Reads the saved state, so it also works on tabs not loaded yet. */
	private spaceOfLeaf(leaf: WorkspaceLeaf): Space | null {
		const state = leaf.getViewState().state as
			| { spaceId?: string }
			| undefined;
		return this.getSpaceById(state?.spaceId);
	}

	spaceLeaves(space: Space): WorkspaceLeaf[] {
		return this.app.workspace
			.getLeavesOfType(VIEW_TYPE_FOLDER_SPACE)
			.filter((leaf) => this.spaceOfLeaf(leaf)?.id === space.id);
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
		this.addSpaceCommand(space);
		await this.saveSettings();
		this.refreshSpaceLeaves(space);
		this.settingTab.refresh();
	}

	async setSpaceIcon(space: Space, icon: SpaceIcon | null): Promise<void> {
		space.icon = icon;
		this.registerSpaceIcons(space);
		await this.saveSettings();
		this.refreshSpaceLeaves(space);
		this.settingTab.refresh();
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
		// Obsidian 1.7.2+. Before that the command just stops being offered.
		if (requireApiVersion("1.7.2")) this.removeCommand(spaceCommandId(space));
		await this.saveSettings();
		this.settingTab.refresh();
		new Notice(`Space "${space.name}" removed.`);
	}

	async setSortOrder(space: Space, order: SortOrder): Promise<void> {
		space.sortOrder = order;
		await this.saveSettings();
		this.refreshSpaceLeaves(space);
	}

	async setAutoReveal(value: boolean): Promise<void> {
		this.settings.autoReveal = value;
		await this.saveSettings();
		if (value) for (const view of this.spaceViews()) view.revealActiveFile();
	}

	/** Every loaded space view, whatever its space. */
	private spaceViews(): FolderSpaceView[] {
		return this.app.workspace
			.getLeavesOfType(VIEW_TYPE_FOLDER_SPACE)
			.map((leaf) => leaf.view)
			.filter((view) => view instanceof FolderSpaceView);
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
						new SpaceSuggestModal(this, "Add to space…", (sp) =>
							void this.addFolderToSpace(sp, folder)
						).open()
					)
			);
		}

		// Focusing the whole vault would mean no focus at all.
		if (folder.isRoot()) return;

		if (this.focus.focusedPath === folder.path) {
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

	addSortItems(menu: Menu, space: Space): void {
		const current = space.sortOrder ?? DEFAULT_SORT_ORDER;
		for (const group of SORT_GROUPS) {
			for (const [order, title] of group) {
				menu.addItem((i) =>
					i
						.setTitle(title)
						.setChecked(order === current)
						.onClick(() => void this.setSortOrder(space, order))
				);
			}
			menu.addSeparator();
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
				.setTitle("Set hotkey…")
				.setIcon("keyboard")
				.onClick(() => this.openHotkeySettings(space))
		);
		menu.addItem((i) =>
			i
				.setTitle("Add folder to this space…")
				.setIcon("copy-plus")
				.onClick(() => this.promptAddFolder(space))
		);
		menu.addItem((i) =>
			i
				.setTitle("Reveal the open note")
				.setIcon("gallery-vertical")
				.setChecked(this.settings.autoReveal)
				.onClick(() => void this.setAutoReveal(!this.settings.autoReveal))
		);
		menu.addSeparator();
		if (space.path !== "/") {
			menu.addItem((i) =>
				i
					.setTitle("Focus folder in file explorer")
					.setIcon("focus")
					.onClick(() => void this.focus.setFocus(space.path))
			);
		}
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
		const remap = (p: string) => remapPath(p, oldPath, newPath);

		for (const view of this.spaceViews()) view.remapExpanded(oldPath, newPath);

		for (const space of this.settings.spaces) {
			let spaceChanged = false;
			const next = remap(space.path);
			if (next !== null) {
				const oldName = oldPath.split("/").pop();
				space.path = next;
				// follow the folder's name unless the user renamed the space
				if (space.name === oldName && space.path === newPath) {
					space.name = newPath.split("/").pop() ?? space.name;
					this.addSpaceCommand(space);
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
