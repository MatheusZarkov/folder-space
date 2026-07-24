import {
	ItemView,
	Keymap,
	Menu,
	Notice,
	TAbstractFile,
	TFile,
	TFolder,
	ViewStateResult,
	WorkspaceLeaf,
	setIcon,
	setTooltip,
} from "obsidian";
import {
	DEFAULT_SPACE_ICON,
	Space,
	SpaceRoot,
	VIEW_TYPE_FOLDER_SPACE,
	spaceRoots,
} from "./types";
import { TextInputModal, promptRename } from "./modals";
import type FolderSpacePlugin from "./main";

export class FolderSpaceView extends ItemView {
	plugin: FolderSpacePlugin;
	spaceId: string | null = null;
	private expanded = new Set<string>();
	private treeEl: HTMLElement | null = null;
	private renderTimer: number | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: FolderSpacePlugin) {
		super(leaf);
		this.plugin = plugin;
		this.navigation = false;
	}

	get space(): Space | null {
		return this.plugin.getSpaceById(this.spaceId);
	}

	getViewType(): string {
		return VIEW_TYPE_FOLDER_SPACE;
	}

	getDisplayText(): string {
		return this.space?.name ?? "Folder space";
	}

	getIcon(): string {
		const space = this.space;
		return space ? this.plugin.iconIdForSpace(space) : DEFAULT_SPACE_ICON;
	}

	getState(): Record<string, unknown> {
		return { spaceId: this.spaceId, expanded: [...this.expanded] };
	}

	async setState(
		state: { spaceId?: string; expanded?: string[] },
		result: ViewStateResult
	): Promise<void> {
		this.spaceId = state?.spaceId ?? null;
		if (Array.isArray(state?.expanded)) {
			this.expanded = new Set(state.expanded);
		}
		this.render();
		return super.setState(state, result);
	}

	async onOpen(): Promise<void> {
		const affectsSpace = (file: TAbstractFile, oldPath?: string) => {
			const space = this.space;
			if (!space) return false;
			const roots = spaceRoots(space).map((r) => r.path);
			const inside = (p: string) =>
				roots.some((rp) => p === rp || p.startsWith(rp + "/"));
			return inside(file.path) || (oldPath ? inside(oldPath) : false);
		};
		this.registerEvent(
			this.app.vault.on("create", (f) => {
				if (affectsSpace(f)) this.scheduleRender();
			})
		);
		this.registerEvent(
			this.app.vault.on("delete", (f) => {
				if (affectsSpace(f)) this.scheduleRender();
			})
		);
		this.registerEvent(
			this.app.vault.on("rename", (f, oldPath) => {
				if (affectsSpace(f, oldPath)) this.scheduleRender();
			})
		);
		this.registerEvent(
			this.app.workspace.on("file-open", () => this.updateActiveFile())
		);
		this.render();
	}

	onPaneMenu(menu: Menu, source: string): void {
		super.onPaneMenu(menu, source);
		const space = this.space;
		if (space) this.plugin.addSpaceManagementItems(menu, space);
	}

	scheduleRender(): void {
		if (this.renderTimer !== null) return;
		this.renderTimer = window.setTimeout(() => {
			this.renderTimer = null;
			this.render();
		}, 60);
	}

	render(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("folder-space-view");

		const space = this.space;
		if (!space) {
			const empty = contentEl.createDiv({ cls: "fs-empty-state" });
			empty.createEl("p", { text: "This space no longer exists." });
			empty.createEl("button", { text: "Close" }).addEventListener(
				"click",
				() => this.leaf.detach()
			);
			return;
		}

		const primary = this.app.vault.getAbstractFileByPath(space.path);
		this.renderHeader(space, primary instanceof TFolder ? primary : null);

		// Mirror the core file explorer's DOM exactly so themes and CSS
		// snippets that target the native file tree apply here too.
		this.treeEl = contentEl.createDiv({
			cls: "nav-files-container node-insert-event fs-tree",
		});

		// The primary folder renders directly under the header (unchanged look);
		// each additional folder gets its own labelled section below it.
		for (const root of spaceRoots(space)) {
			const folder = this.app.vault.getAbstractFileByPath(root.path);
			if (root.extraIndex >= 0) {
				this.renderSectionHeader(
					space,
					root,
					folder instanceof TFolder ? folder : null
				);
			}
			if (folder instanceof TFolder) {
				const rootItem = this.treeEl.createDiv({
					cls: "tree-item nav-folder mod-root",
				});
				const rootChildren = rootItem.createDiv({
					cls: "tree-item-children nav-folder-children",
				});
				this.renderChildren(folder, rootChildren);
			} else {
				this.treeEl.createDiv({
					cls: "fs-missing-root",
					text: `Folder not found: ${root.path}`,
				});
			}
		}

		this.updateActiveFile();
	}

	private renderHeader(space: Space, folder: TFolder | null): void {
		const header = this.contentEl.createDiv({ cls: "fs-space-header" });

		const titleRow = header.createDiv({ cls: "fs-space-title" });
		const iconEl = titleRow.createSpan({ cls: "fs-space-icon" });
		this.plugin.renderSpaceIcon(iconEl, space);
		titleRow.createSpan({ cls: "fs-space-name", text: space.name });
		setTooltip(titleRow, space.path);

		const actions = header.createDiv({ cls: "fs-space-actions" });
		const btn = (
			icon: string,
			tooltip: string,
			onClick: (e: MouseEvent) => void
		) => {
			const el = actions.createSpan({ cls: "clickable-icon" });
			setIcon(el, icon);
			setTooltip(el, tooltip);
			el.addEventListener("click", onClick);
			return el;
		};

		if (folder) {
			btn("square-pen", "New note", () => void this.createNote(folder));
			btn("folder-plus", "New folder", () => this.createFolder(folder));
		}
		btn("chevrons-down-up", "Collapse all", () => {
			this.expanded.clear();
			this.persistExpanded();
			this.render();
		});
		btn("more-horizontal", "More options", (e) => {
			const menu = new Menu();
			this.plugin.addSpaceManagementItems(menu, space);
			menu.showAtMouseEvent(e);
		});
	}

	/** Header shown above each additional root folder in a multi-folder space. */
	private renderSectionHeader(
		space: Space,
		root: SpaceRoot,
		folder: TFolder | null
	): void {
		const header = this.treeEl!.createDiv({ cls: "fs-section-header" });

		const titleRow = header.createDiv({ cls: "fs-space-title" });
		const iconEl = titleRow.createSpan({ cls: "fs-space-icon" });
		this.plugin.renderRootIcon(iconEl, space, root);
		const name = root.path.split("/").pop() ?? root.path;
		titleRow.createSpan({ cls: "fs-space-name", text: name });
		setTooltip(titleRow, root.path);

		const actions = header.createDiv({ cls: "fs-space-actions" });
		const moreBtn = actions.createSpan({ cls: "clickable-icon" });
		setIcon(moreBtn, "more-horizontal");
		setTooltip(moreBtn, "Section options");

		const openMenu = (e: MouseEvent) => {
			e.preventDefault();
			const menu = new Menu();
			if (folder) {
				menu.addItem((i) =>
					i
						.setTitle("New note")
						.setIcon("square-pen")
						.onClick(() => void this.createNote(folder))
				);
				menu.addItem((i) =>
					i
						.setTitle("New folder")
						.setIcon("folder-plus")
						.onClick(() => this.createFolder(folder))
				);
				menu.addSeparator();
			}
			menu.addItem((i) =>
				i
					.setTitle("Change section icon")
					.setIcon("image")
					.onClick(() =>
						this.plugin.promptRootIcon(space, root.extraIndex)
					)
			);
			if (folder) {
				menu.addItem((i) =>
					i
						.setTitle("Reveal in file explorer")
						.setIcon("folder-open")
						.onClick(() =>
							this.plugin.revealInExplorer(root.path)
						)
				);
			}
			menu.addSeparator();
			menu.addItem((i) =>
				i
					.setTitle("Remove folder from space")
					.setIcon("trash")
					.onClick(() =>
						void this.plugin.removeFolderFromSpace(
							space,
							root.extraIndex
						)
					)
			);
			menu.showAtMouseEvent(e);
		};

		moreBtn.addEventListener("click", openMenu);
		header.addEventListener("contextmenu", openMenu);
	}

	private sortedChildren(folder: TFolder): TAbstractFile[] {
		const folders: TFolder[] = [];
		const files: TFile[] = [];
		for (const child of folder.children) {
			if (child instanceof TFolder) folders.push(child);
			else if (child instanceof TFile) files.push(child);
		}
		const cmp = (a: TAbstractFile, b: TAbstractFile) =>
			a.name.localeCompare(b.name, undefined, {
				numeric: true,
				sensitivity: "base",
			});
		folders.sort(cmp);
		files.sort(cmp);
		return [...folders, ...files];
	}

	private renderChildren(folder: TFolder, parentEl: HTMLElement): void {
		for (const child of this.sortedChildren(folder)) {
			if (child instanceof TFolder) {
				this.renderFolder(child, parentEl);
			} else if (child instanceof TFile) {
				this.renderFile(child, parentEl);
			}
		}
	}

	private renderFolder(folder: TFolder, parentEl: HTMLElement): void {
		const itemEl = parentEl.createDiv({ cls: "tree-item nav-folder" });
		const selfEl = itemEl.createDiv({
			cls: "tree-item-self is-clickable mod-collapsible nav-folder-title",
		});
		selfEl.setAttribute("data-path", folder.path);

		const indicator = selfEl.createDiv({
			cls: "tree-item-icon collapse-icon nav-folder-collapse-indicator",
		});
		setIcon(indicator, "right-triangle");
		selfEl.createDiv({
			cls: "tree-item-inner nav-folder-title-content",
			text: folder.name,
		});

		const isExpanded = this.expanded.has(folder.path);
		let childrenEl: HTMLElement | null = null;

		const expand = () => {
			itemEl.removeClass("is-collapsed");
			indicator.removeClass("is-collapsed");
			childrenEl = itemEl.createDiv({
				cls: "tree-item-children nav-folder-children",
			});
			this.renderChildren(folder, childrenEl);
		};
		const collapse = () => {
			itemEl.addClass("is-collapsed");
			indicator.addClass("is-collapsed");
			childrenEl?.remove();
			childrenEl = null;
		};

		if (isExpanded) expand();
		else collapse();

		selfEl.addEventListener("click", () => {
			if (this.expanded.has(folder.path)) {
				this.expanded.delete(folder.path);
				collapse();
			} else {
				this.expanded.add(folder.path);
				expand();
			}
			this.persistExpanded();
		});

		selfEl.addEventListener("contextmenu", (e) => {
			e.preventDefault();
			this.showFolderMenu(e, folder);
		});

		this.makeDraggable(selfEl, folder);
	}

	private renderFile(file: TFile, parentEl: HTMLElement): void {
		const itemEl = parentEl.createDiv({ cls: "tree-item nav-file" });
		const selfEl = itemEl.createDiv({
			cls: "tree-item-self is-clickable nav-file-title",
		});
		selfEl.setAttribute("data-path", file.path);

		const label = file.extension === "md" ? file.basename : file.name;
		selfEl.createDiv({
			cls: "tree-item-inner nav-file-title-content",
			text: label,
		});
		if (file.extension !== "md") {
			selfEl.createDiv({ cls: "nav-file-tag", text: file.extension });
		}

		selfEl.addEventListener("click", (e) => {
			void this.app.workspace
				.getLeaf(Keymap.isModEvent(e))
				.openFile(file);
		});
		selfEl.addEventListener("auxclick", (e) => {
			if (e.button === 1) {
				void this.app.workspace.getLeaf("tab").openFile(file);
			}
		});
		selfEl.addEventListener("contextmenu", (e) => {
			e.preventDefault();
			this.showFileMenu(e, file);
		});

		this.makeDraggable(selfEl, file);
	}

	private makeDraggable(row: HTMLElement, file: TAbstractFile): void {
		row.draggable = true;
		row.addEventListener("dragstart", (e) => {
			// dragManager is internal API; degrade gracefully if it changes
			try {
				const dm = (this.app as unknown as {
					dragManager?: {
						dragFile: (e: DragEvent, f: TFile) => unknown;
						dragFolder: (e: DragEvent, f: TFolder) => unknown;
						onDragStart: (e: DragEvent, data: unknown) => void;
					};
				}).dragManager;
				if (!dm) return;
				const data =
					file instanceof TFolder
						? dm.dragFolder(e, file)
						: dm.dragFile(e, file as TFile);
				dm.onDragStart(e, data);
			} catch {
				// ignore
			}
		});
	}

	private showFolderMenu(e: MouseEvent, folder: TFolder): void {
		const menu = new Menu();
		menu.addItem((i) =>
			i
				.setTitle("New note")
				.setIcon("square-pen")
				.onClick(() => void this.createNote(folder))
		);
		menu.addItem((i) =>
			i
				.setTitle("New folder")
				.setIcon("folder-plus")
				.onClick(() => this.createFolder(folder))
		);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle("Rename")
				.setIcon("pencil")
				.onClick(() => promptRename(this.app, folder))
		);
		menu.addItem((i) =>
			i
				.setTitle("Delete")
				.setIcon("trash")
				.onClick(() => void this.trash(folder))
		);
		menu.addSeparator();
		this.plugin.addFolderContextItems(menu, folder);
		this.app.workspace.trigger("file-menu", menu, folder, "folder-space");
		menu.showAtMouseEvent(e);
	}

	private showFileMenu(e: MouseEvent, file: TFile): void {
		const menu = new Menu();
		menu.addItem((i) =>
			i
				.setTitle("Open in new tab")
				.setIcon("file-plus")
				.onClick(() => void this.app.workspace.getLeaf("tab").openFile(file))
		);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle("Rename")
				.setIcon("pencil")
				.onClick(() => promptRename(this.app, file))
		);
		menu.addItem((i) =>
			i
				.setTitle("Delete")
				.setIcon("trash")
				.onClick(() => void this.trash(file))
		);
		menu.addSeparator();
		this.app.workspace.trigger("file-menu", menu, file, "folder-space");
		menu.showAtMouseEvent(e);
	}

	private async trash(file: TAbstractFile): Promise<void> {
		try {
			await this.app.fileManager.trashFile(file);
		} catch (err) {
			new Notice(`Could not delete: ${String(err)}`);
		}
	}

	private async createNote(folder: TFolder): Promise<void> {
		const base = folder.path === "/" ? "" : folder.path + "/";
		let name = "Untitled";
		let n = 0;
		while (this.app.vault.getAbstractFileByPath(`${base}${name}.md`)) {
			n++;
			name = `Untitled ${n}`;
		}
		const file = await this.app.vault.create(`${base}${name}.md`, "");
		this.expanded.add(folder.path);
		this.persistExpanded();
		await this.app.workspace.getLeaf(false).openFile(file);
	}

	private createFolder(folder: TFolder): void {
		new TextInputModal(
			this.app,
			"New folder",
			"",
			"Create",
			async (name) => {
				const base = folder.path === "/" ? "" : folder.path + "/";
				try {
					await this.app.vault.createFolder(base + name);
					this.expanded.add(folder.path);
					this.persistExpanded();
				} catch (err) {
					new Notice(`Could not create folder: ${String(err)}`);
				}
			}
		).open();
	}

	private persistExpanded(): void {
		this.app.workspace.requestSaveLayout();
	}

	private updateActiveFile(): void {
		if (!this.treeEl) return;
		const active = this.app.workspace.getActiveFile();
		this.treeEl
			.querySelectorAll<HTMLElement>(".nav-file-title")
			.forEach((row) => {
				row.toggleClass(
					"is-active",
					!!active && row.getAttribute("data-path") === active.path
				);
			});
	}
}
