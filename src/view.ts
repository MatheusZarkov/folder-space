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
	DEFAULT_SORT_ORDER,
	DEFAULT_SPACE_ICON,
	SortOrder,
	Space,
	SpaceRoot,
	VIEW_TYPE_FOLDER_SPACE,
	isWithin,
	remapPath,
	spaceRoots,
} from "./types";
import { TextInputModal, errorText, promptRename } from "./modals";
import type FolderSpacePlugin from "./main";

/** What Obsidian's internal drag manager carries while something is dragged. */
interface DragData {
	type: string;
	file?: TAbstractFile;
	files?: TAbstractFile[];
}

interface DropResult {
	action?: string;
	dropEffect?: DataTransfer["dropEffect"];
	hoverEl?: HTMLElement;
	hoverClass?: string;
}

/** Internal API, so every use has to survive it changing or going away. */
interface DragManager {
	dragFile(e: DragEvent, file: TFile): DragData;
	dragFolder(e: DragEvent, folder: TFolder): DragData;
	onDragStart(e: DragEvent, data: DragData): void;
	handleDrop(
		el: HTMLElement,
		handler: (
			e: DragEvent,
			data: DragData | null,
			isOver: boolean
		) => DropResult | undefined
	): void;
}

const CLS_DROP_TARGET = "is-being-dragged-over";
/** How long to hold a dragged file over a closed folder before it opens. */
const DRAG_EXPAND_DELAY = 750;

const byName = (a: string, b: string) =>
	a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

const FILE_ORDER: Record<SortOrder, (a: TFile, b: TFile) => number> = {
	alphabetical: (a, b) => byName(a.basename, b.basename),
	alphabeticalReverse: (a, b) => byName(b.basename, a.basename),
	byModifiedTime: (a, b) => b.stat.mtime - a.stat.mtime,
	byModifiedTimeReverse: (a, b) => a.stat.mtime - b.stat.mtime,
	byCreatedTime: (a, b) => b.stat.ctime - a.stat.ctime,
	byCreatedTimeReverse: (a, b) => a.stat.ctime - b.stat.ctime,
};

export class FolderSpaceView extends ItemView {
	plugin: FolderSpacePlugin;
	spaceId: string | null = null;
	private expanded = new Set<string>();
	private treeEl: HTMLElement | null = null;
	private renderTimer: number | null = null;
	/** Last known scroll position; the DOM forgets it on every render. */
	private scrollTop = 0;
	/** File to scroll to as soon as the view is on screen. */
	private pendingReveal: string | null = null;
	/** Opens a collapsed folder row that is already rendered. */
	private expanders = new Map<string, () => void>();
	private acceptsDrops = false;
	private dragExpand: { row: HTMLElement; timer: number } | null = null;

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
		this.revealActiveFile();
		return super.setState(state, result);
	}

	async onOpen(): Promise<void> {
		const affectsSpace = (file: TAbstractFile, oldPath?: string) => {
			const space = this.space;
			if (!space) return false;
			const roots = spaceRoots(space).map((r) => r.path);
			const inside = (p: string) => roots.some((rp) => isWithin(p, rp));
			return inside(file.path) || (oldPath ? inside(oldPath) : false);
		};
		this.registerEvent(
			this.app.vault.on("create", (f) => {
				if (affectsSpace(f)) this.scheduleRender();
			})
		);
		this.registerEvent(
			this.app.vault.on("delete", (f) => {
				for (const path of [...this.expanded]) {
					if (isWithin(path, f.path)) this.expanded.delete(path);
				}
				if (affectsSpace(f)) this.scheduleRender();
			})
		);
		this.registerEvent(
			this.app.vault.on("rename", (f, oldPath) => {
				if (affectsSpace(f, oldPath)) this.scheduleRender();
			})
		);
		this.registerEvent(
			this.app.vault.on("modify", (f) => {
				if (this.space?.sortOrder?.startsWith("byModifiedTime")) {
					if (f instanceof TFile && this.isOutOfOrder(f)) {
						this.scheduleRender();
					}
				}
			})
		);
		this.registerEvent(
			this.app.workspace.on("file-open", () => {
				this.updateActiveFile();
				this.revealActiveFile();
			})
		);
		this.render();
	}

	async onClose(): Promise<void> {
		if (this.renderTimer !== null) window.clearTimeout(this.renderTimer);
		this.cancelDragExpand();
	}

	/** Also called when the tab comes back on screen. */
	onResize(): void {
		super.onResize();
		if (this.contentEl.isShown()) this.plugin.lastSpaceId = this.spaceId;
		this.restoreScroll();
		this.scrollToPending();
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
		this.cancelDragExpand();
		this.expanders.clear();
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
		const tree = contentEl.createDiv({
			cls: "nav-files-container node-insert-event fs-tree",
		});
		this.treeEl = tree;
		tree.addEventListener("scroll", () => {
			// a hidden tab reports 0, which is not where the user left it
			if (tree.isShown()) this.scrollTop = tree.scrollTop;
		});
		this.acceptDrops(contentEl);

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
				const rootItem = tree.createDiv({
					cls: "tree-item nav-folder mod-root",
				});
				const rootChildren = rootItem.createDiv({
					cls: "tree-item-children nav-folder-children",
				});
				this.renderChildren(folder, rootChildren);
			} else {
				tree.createDiv({
					cls: "fs-missing-root",
					text: `Folder not found: ${root.path}`,
				});
			}
		}

		this.updateActiveFile();
		this.restoreScroll();
	}

	private restoreScroll(): void {
		if (this.treeEl?.isShown()) this.treeEl.scrollTop = this.scrollTop;
	}

	/** Keep folders open when they, or a folder above them, are renamed. */
	remapExpanded(oldPath: string, newPath: string): void {
		for (const path of [...this.expanded]) {
			const next = remapPath(path, oldPath, newPath);
			if (next === null) continue;
			this.expanded.delete(path);
			this.expanded.add(next);
		}
	}

	private renderHeader(space: Space, folder: TFolder | null): void {
		const header = this.contentEl.createDiv({ cls: "fs-space-header" });
		if (folder) header.setAttribute("data-fs-root", folder.path);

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
		btn("arrow-up-narrow-wide", "Change sort order", (e) => {
			const menu = new Menu();
			this.plugin.addSortItems(menu, space);
			menu.showAtMouseEvent(e);
		});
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
		if (folder) header.setAttribute("data-fs-root", folder.path);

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
		// Like the core explorer: folders first and always by name.
		folders.sort((a, b) => byName(a.name, b.name));
		files.sort(FILE_ORDER[this.space?.sortOrder ?? DEFAULT_SORT_ORDER]);
		return [...folders, ...files];
	}

	/** Whether the rows next to this file no longer match the sort order. */
	private isOutOfOrder(file: TFile): boolean {
		const list = this.findRow(file.path)?.parentElement?.parentElement;
		if (!list || !file.parent) return false;
		const shown = Array.from(list.children).map((item) =>
			item.firstElementChild?.getAttribute("data-path")
		);
		return this.sortedChildren(file.parent).some(
			(child, i) => child.path !== shown[i]
		);
	}

	private findRow(path: string): HTMLElement | null {
		return (
			this.treeEl?.querySelector<HTMLElement>(
				`[data-path="${CSS.escape(path)}"]`
			) ?? null
		);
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

		const open = () => {
			if (childrenEl) return;
			this.expanded.add(folder.path);
			expand();
			this.updateActiveFile();
			this.persistExpanded();
		};
		this.expanders.set(folder.path, open);

		selfEl.addEventListener("click", () => {
			if (!childrenEl) {
				open();
				return;
			}
			this.expanded.delete(folder.path);
			collapse();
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

	private get dragManager(): DragManager | undefined {
		return (this.app as unknown as { dragManager?: DragManager }).dragManager;
	}

	private makeDraggable(row: HTMLElement, file: TAbstractFile): void {
		row.draggable = true;
		row.addEventListener("dragstart", (e) => {
			try {
				const dm = this.dragManager;
				if (!dm) return;
				if (file instanceof TFolder) {
					dm.onDragStart(e, dm.dragFolder(e, file));
				} else if (file instanceof TFile) {
					dm.onDragStart(e, dm.dragFile(e, file));
				}
			} catch {
				// internal API: without it, dragging just does nothing
			}
		});
	}

	/** Let files and folders be dropped on any row or header of the space. */
	private acceptDrops(el: HTMLElement): void {
		if (this.acceptsDrops) return;
		try {
			this.dragManager?.handleDrop(el, (e, data, isOver) =>
				this.handleDrop(e, data, isOver)
			);
			this.acceptsDrops = true;
		} catch {
			// internal API: without it, the space just isn't a drop target
		}
	}

	private handleDrop(
		e: DragEvent,
		data: DragData | null,
		isOver: boolean
	): DropResult | undefined {
		const target = this.dropTarget(e);
		const items = target ? movableItems(data, target.folder) : [];
		if (!target || !items.length) {
			this.cancelDragExpand();
			return undefined;
		}
		if (isOver) {
			this.expandWhileDragging(target.row, target.folder);
		} else {
			this.cancelDragExpand();
			void this.moveInto(items, target.folder);
		}
		return {
			action: `Move into “${target.folder.isRoot() ? this.app.vault.getName() : target.folder.name}”`,
			dropEffect: "move",
			hoverEl: target.row,
			hoverClass: CLS_DROP_TARGET,
		};
	}

	/**
	 * The folder under the pointer and the row to highlight. A file stands for
	 * the folder it is in, and the headers stand for the folder they name.
	 */
	private dropTarget(
		e: DragEvent
	): { folder: TFolder; row: HTMLElement } | null {
		// the target can be a text node, which has no closest()
		const node = e.targetNode;
		const el = node?.instanceOf(Element) ? node : node?.parentElement;
		const hit = el?.closest("[data-path], [data-fs-root]");
		if (hit) {
			const root = hit.getAttribute("data-fs-root");
			const path = root ?? hit.getAttribute("data-path") ?? "";
			const file = this.app.vault.getAbstractFileByPath(path);
			const folder = file instanceof TFolder ? file : file?.parent;
			if (!folder) return null;
			const row =
				file === folder ? hit : this.rowOfFolder(folder.path);
			return row?.instanceOf(HTMLElement) ? { folder, row } : null;
		}
		// Empty area: only clear what it means when the space has one folder.
		const space = this.space;
		if (!space || space.extraFolders?.length) return null;
		const folder = this.app.vault.getAbstractFileByPath(space.path);
		const row = this.rowOfFolder(space.path);
		return folder instanceof TFolder && row ? { folder, row } : null;
	}

	/** A folder's own row, or its header when it is a root of the space. */
	private rowOfFolder(path: string): HTMLElement | null {
		return (
			this.contentEl.querySelector<HTMLElement>(
				`[data-fs-root="${CSS.escape(path)}"]`
			) ?? this.findRow(path)
		);
	}

	private expandWhileDragging(row: HTMLElement, folder: TFolder): void {
		if (this.dragExpand?.row === row) return;
		this.cancelDragExpand();
		this.dragExpand = {
			row,
			timer: window.setTimeout(() => {
				// the class is gone if the pointer left the space meanwhile
				if (row.hasClass(CLS_DROP_TARGET)) {
					this.expanders.get(folder.path)?.();
				}
			}, DRAG_EXPAND_DELAY),
		};
	}

	private cancelDragExpand(): void {
		if (this.dragExpand) window.clearTimeout(this.dragExpand.timer);
		this.dragExpand = null;
	}

	private async moveInto(
		items: TAbstractFile[],
		folder: TFolder
	): Promise<void> {
		const base = folder.isRoot() ? "" : folder.path + "/";
		for (const item of items) {
			try {
				await this.app.fileManager.renameFile(item, base + item.name);
			} catch (err) {
				new Notice(`Could not move “${item.name}”: ${errorText(err)}`);
			}
		}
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

	/** Asks first and follows the vault's "Deleted files" settings. */
	private async trash(file: TAbstractFile): Promise<void> {
		try {
			await this.app.fileManager.promptForDeletion(file);
		} catch (err) {
			new Notice(`Could not delete: ${errorText(err)}`);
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
			(name) => void this.addFolder(folder, name)
		).open();
	}

	private async addFolder(parent: TFolder, name: string): Promise<void> {
		const base = parent.isRoot() ? "" : parent.path + "/";
		try {
			await this.app.vault.createFolder(base + name);
			this.expanded.add(parent.path);
			this.persistExpanded();
		} catch (err) {
			new Notice(`Could not create folder: ${errorText(err)}`);
		}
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

	/** Open the folders around the active note and scroll to it. */
	revealActiveFile(): void {
		const file = this.app.workspace.getActiveFile();
		const space = this.space;
		if (!this.plugin.settings.autoReveal || !file || !space) return;
		const root = spaceRoots(space).find((r) => isWithin(file.path, r.path));
		if (!root) return;

		const closed: string[] = [];
		let folder = file.parent;
		while (folder && folder.path !== root.path) {
			if (!this.expanded.has(folder.path)) closed.push(folder.path);
			folder = folder.parent;
		}
		// outermost first, so each inner row exists when its turn comes
		for (const path of closed.reverse()) this.expanders.get(path)?.();

		this.pendingReveal = file.path;
		this.scrollToPending();
	}

	private scrollToPending(): void {
		if (!this.pendingReveal || !this.treeEl?.isShown()) return;
		const row = this.findRow(this.pendingReveal);
		this.pendingReveal = null;
		if (!row) return;
		const view = this.treeEl.getBoundingClientRect();
		const { top, bottom } = row.getBoundingClientRect();
		if (top < view.top || bottom > view.bottom) {
			row.scrollIntoView({ block: "center" });
		}
	}
}

/** The dragged items that would actually change place if dropped in `folder`. */
function movableItems(
	data: DragData | null,
	folder: TFolder
): TAbstractFile[] {
	const items =
		data?.type === "files"
			? (data.files ?? [])
			: (data?.type === "file" || data?.type === "folder") && data.file
				? [data.file]
				: [];
	return items.filter(
		(item) => item.parent !== folder && !isWithin(folder.path, item.path)
	);
}
