var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => FolderSpacePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian6 = require("obsidian");

// src/types.ts
function spaceRoots(space) {
  var _a;
  return [
    { path: space.path, icon: space.icon, extraIndex: -1 },
    ...((_a = space.extraFolders) != null ? _a : []).map((f, i) => ({
      path: f.path,
      icon: f.icon,
      extraIndex: i
    }))
  ];
}
var DEFAULT_SETTINGS = {
  spaces: [],
  focusedPath: null
};
var VIEW_TYPE_FOLDER_SPACE = "folder-space-view";
var DEFAULT_SPACE_ICON = "folder";
function spaceIconId(space) {
  return `folder-space:${space.id}`;
}
function extraIconId(space, index) {
  return `folder-space:${space.id}:e${index}`;
}

// src/view.ts
var import_obsidian2 = require("obsidian");

// src/modals.ts
var import_obsidian = require("obsidian");
var TextInputModal = class extends import_obsidian.Modal {
  constructor(app, title, initial, cta, onSubmit) {
    super(app);
    this.title = title;
    this.value = initial;
    this.cta = cta;
    this.onSubmit = onSubmit;
  }
  onOpen() {
    this.titleEl.setText(this.title);
    const setting = new import_obsidian.Setting(this.contentEl);
    setting.addText((text) => {
      text.setValue(this.value).onChange((v) => this.value = v);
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
    new import_obsidian.Setting(this.contentEl).addButton(
      (btn) => btn.setButtonText(this.cta).setCta().onClick(() => this.submit())
    );
  }
  submit() {
    const v = this.value.trim();
    if (!v) return;
    this.close();
    this.onSubmit(v);
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ConfirmModal = class extends import_obsidian.Modal {
  constructor(app, title, body, cta, onConfirm) {
    super(app);
    this.title = title;
    this.body = body;
    this.cta = cta;
    this.onConfirm = onConfirm;
  }
  onOpen() {
    this.titleEl.setText(this.title);
    this.contentEl.createEl("p", { text: this.body });
    new import_obsidian.Setting(this.contentEl).addButton(
      (btn) => btn.setButtonText(this.cta).setWarning().onClick(() => {
        this.close();
        this.onConfirm();
      })
    ).addButton(
      (btn) => btn.setButtonText("Cancel").onClick(() => this.close())
    );
  }
  onClose() {
    this.contentEl.empty();
  }
};
var FolderSuggestModal = class extends import_obsidian.FuzzySuggestModal {
  constructor(app, placeholder, onChoose) {
    super(app);
    this.setPlaceholder(placeholder);
    this.onChoose = onChoose;
  }
  getItems() {
    return this.app.vault.getAllLoadedFiles().filter(
      (f) => f instanceof import_obsidian.TFolder && f.path !== "/"
    ).sort((a, b) => a.path.localeCompare(b.path));
  }
  getItemText(folder) {
    return folder.path;
  }
  onChooseItem(folder) {
    this.onChoose(folder);
  }
};
var SpaceSuggestModal = class extends import_obsidian.FuzzySuggestModal {
  constructor(plugin, onChoose) {
    super(plugin.app);
    this.plugin = plugin;
    this.setPlaceholder("Open space\u2026");
    this.onChoose = onChoose;
  }
  getItems() {
    return this.plugin.settings.spaces;
  }
  getItemText(space) {
    return `${space.name} (${space.path})`;
  }
  onChooseItem(space) {
    this.onChoose(space);
  }
};
function promptRename(app, file) {
  const isFile = file instanceof import_obsidian.TFile;
  new TextInputModal(
    app,
    isFile ? "Rename file" : "Rename folder",
    file.name,
    "Rename",
    async (newName) => {
      var _a;
      if (newName === file.name) return;
      const parent = (_a = file.parent) == null ? void 0 : _a.path;
      const newPath = parent && parent !== "/" ? `${parent}/${newName}` : newName;
      await app.fileManager.renameFile(file, newPath);
    }
  ).open();
}

// src/view.ts
var FolderSpaceView = class extends import_obsidian2.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.spaceId = null;
    this.expanded = /* @__PURE__ */ new Set();
    this.treeEl = null;
    this.renderTimer = null;
    this.plugin = plugin;
    this.navigation = false;
  }
  get space() {
    return this.plugin.getSpaceById(this.spaceId);
  }
  getViewType() {
    return VIEW_TYPE_FOLDER_SPACE;
  }
  getDisplayText() {
    var _a, _b;
    return (_b = (_a = this.space) == null ? void 0 : _a.name) != null ? _b : "Folder space";
  }
  getIcon() {
    const space = this.space;
    return space ? this.plugin.iconIdForSpace(space) : DEFAULT_SPACE_ICON;
  }
  getState() {
    return { spaceId: this.spaceId, expanded: [...this.expanded] };
  }
  async setState(state, result) {
    var _a;
    this.spaceId = (_a = state == null ? void 0 : state.spaceId) != null ? _a : null;
    if (Array.isArray(state == null ? void 0 : state.expanded)) {
      this.expanded = new Set(state.expanded);
    }
    this.render();
    return super.setState(state, result);
  }
  async onOpen() {
    const affectsSpace = (file, oldPath) => {
      const space = this.space;
      if (!space) return false;
      const roots = spaceRoots(space).map((r) => r.path);
      const inside = (p) => roots.some((rp) => p === rp || p.startsWith(rp + "/"));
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
  onPaneMenu(menu, source) {
    super.onPaneMenu(menu, source);
    const space = this.space;
    if (space) this.plugin.addSpaceManagementItems(menu, space);
  }
  scheduleRender() {
    if (this.renderTimer !== null) return;
    this.renderTimer = window.setTimeout(() => {
      this.renderTimer = null;
      this.render();
    }, 60);
  }
  render() {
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
    this.renderHeader(space, primary instanceof import_obsidian2.TFolder ? primary : null);
    this.treeEl = contentEl.createDiv({
      cls: "nav-files-container node-insert-event fs-tree"
    });
    for (const root of spaceRoots(space)) {
      const folder = this.app.vault.getAbstractFileByPath(root.path);
      if (root.extraIndex >= 0) {
        this.renderSectionHeader(
          space,
          root,
          folder instanceof import_obsidian2.TFolder ? folder : null
        );
      }
      if (folder instanceof import_obsidian2.TFolder) {
        const rootItem = this.treeEl.createDiv({
          cls: "tree-item nav-folder mod-root"
        });
        const rootChildren = rootItem.createDiv({
          cls: "tree-item-children nav-folder-children"
        });
        this.renderChildren(folder, rootChildren);
      } else {
        this.treeEl.createDiv({
          cls: "fs-missing-root",
          text: `Folder not found: ${root.path}`
        });
      }
    }
    this.updateActiveFile();
  }
  renderHeader(space, folder) {
    const header = this.contentEl.createDiv({ cls: "fs-space-header" });
    const titleRow = header.createDiv({ cls: "fs-space-title" });
    const iconEl = titleRow.createSpan({ cls: "fs-space-icon" });
    this.plugin.renderSpaceIcon(iconEl, space);
    titleRow.createSpan({ cls: "fs-space-name", text: space.name });
    (0, import_obsidian2.setTooltip)(titleRow, space.path);
    const actions = header.createDiv({ cls: "fs-space-actions" });
    const btn = (icon, tooltip, onClick) => {
      const el = actions.createSpan({ cls: "clickable-icon" });
      (0, import_obsidian2.setIcon)(el, icon);
      (0, import_obsidian2.setTooltip)(el, tooltip);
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
      const menu = new import_obsidian2.Menu();
      this.plugin.addSpaceManagementItems(menu, space);
      menu.showAtMouseEvent(e);
    });
  }
  /** Header shown above each additional root folder in a multi-folder space. */
  renderSectionHeader(space, root, folder) {
    var _a;
    const header = this.treeEl.createDiv({ cls: "fs-section-header" });
    const titleRow = header.createDiv({ cls: "fs-space-title" });
    const iconEl = titleRow.createSpan({ cls: "fs-space-icon" });
    this.plugin.renderRootIcon(iconEl, space, root);
    const name = (_a = root.path.split("/").pop()) != null ? _a : root.path;
    titleRow.createSpan({ cls: "fs-space-name", text: name });
    (0, import_obsidian2.setTooltip)(titleRow, root.path);
    const actions = header.createDiv({ cls: "fs-space-actions" });
    const moreBtn = actions.createSpan({ cls: "clickable-icon" });
    (0, import_obsidian2.setIcon)(moreBtn, "more-horizontal");
    (0, import_obsidian2.setTooltip)(moreBtn, "Section options");
    const openMenu = (e) => {
      e.preventDefault();
      const menu = new import_obsidian2.Menu();
      if (folder) {
        menu.addItem(
          (i) => i.setTitle("New note").setIcon("square-pen").onClick(() => void this.createNote(folder))
        );
        menu.addItem(
          (i) => i.setTitle("New folder").setIcon("folder-plus").onClick(() => this.createFolder(folder))
        );
        menu.addSeparator();
      }
      menu.addItem(
        (i) => i.setTitle("Change section icon").setIcon("image").onClick(
          () => this.plugin.promptRootIcon(space, root.extraIndex)
        )
      );
      if (folder) {
        menu.addItem(
          (i) => i.setTitle("Reveal in file explorer").setIcon("folder-open").onClick(
            () => this.plugin.revealInExplorer(root.path)
          )
        );
      }
      menu.addSeparator();
      menu.addItem(
        (i) => i.setTitle("Remove folder from space").setIcon("trash").onClick(
          () => void this.plugin.removeFolderFromSpace(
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
  sortedChildren(folder) {
    const folders = [];
    const files = [];
    for (const child of folder.children) {
      if (child instanceof import_obsidian2.TFolder) folders.push(child);
      else if (child instanceof import_obsidian2.TFile) files.push(child);
    }
    const cmp = (a, b) => a.name.localeCompare(b.name, void 0, {
      numeric: true,
      sensitivity: "base"
    });
    folders.sort(cmp);
    files.sort(cmp);
    return [...folders, ...files];
  }
  renderChildren(folder, parentEl) {
    for (const child of this.sortedChildren(folder)) {
      if (child instanceof import_obsidian2.TFolder) {
        this.renderFolder(child, parentEl);
      } else if (child instanceof import_obsidian2.TFile) {
        this.renderFile(child, parentEl);
      }
    }
  }
  renderFolder(folder, parentEl) {
    const itemEl = parentEl.createDiv({ cls: "tree-item nav-folder" });
    const selfEl = itemEl.createDiv({
      cls: "tree-item-self is-clickable mod-collapsible nav-folder-title"
    });
    selfEl.setAttribute("data-path", folder.path);
    const indicator = selfEl.createDiv({
      cls: "tree-item-icon collapse-icon nav-folder-collapse-indicator"
    });
    (0, import_obsidian2.setIcon)(indicator, "right-triangle");
    selfEl.createDiv({
      cls: "tree-item-inner nav-folder-title-content",
      text: folder.name
    });
    const isExpanded = this.expanded.has(folder.path);
    let childrenEl = null;
    const expand = () => {
      itemEl.removeClass("is-collapsed");
      indicator.removeClass("is-collapsed");
      childrenEl = itemEl.createDiv({
        cls: "tree-item-children nav-folder-children"
      });
      this.renderChildren(folder, childrenEl);
    };
    const collapse = () => {
      itemEl.addClass("is-collapsed");
      indicator.addClass("is-collapsed");
      childrenEl == null ? void 0 : childrenEl.remove();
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
  renderFile(file, parentEl) {
    const itemEl = parentEl.createDiv({ cls: "tree-item nav-file" });
    const selfEl = itemEl.createDiv({
      cls: "tree-item-self is-clickable nav-file-title"
    });
    selfEl.setAttribute("data-path", file.path);
    const label = file.extension === "md" ? file.basename : file.name;
    selfEl.createDiv({
      cls: "tree-item-inner nav-file-title-content",
      text: label
    });
    if (file.extension !== "md") {
      selfEl.createDiv({ cls: "nav-file-tag", text: file.extension });
    }
    selfEl.addEventListener("click", (e) => {
      void this.app.workspace.getLeaf(import_obsidian2.Keymap.isModEvent(e)).openFile(file);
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
  makeDraggable(row, file) {
    row.draggable = true;
    row.addEventListener("dragstart", (e) => {
      try {
        const dm = this.app.dragManager;
        if (!dm) return;
        const data = file instanceof import_obsidian2.TFolder ? dm.dragFolder(e, file) : dm.dragFile(e, file);
        dm.onDragStart(e, data);
      } catch (e2) {
      }
    });
  }
  showFolderMenu(e, folder) {
    const menu = new import_obsidian2.Menu();
    menu.addItem(
      (i) => i.setTitle("New note").setIcon("square-pen").onClick(() => void this.createNote(folder))
    );
    menu.addItem(
      (i) => i.setTitle("New folder").setIcon("folder-plus").onClick(() => this.createFolder(folder))
    );
    menu.addSeparator();
    menu.addItem(
      (i) => i.setTitle("Rename").setIcon("pencil").onClick(() => promptRename(this.app, folder))
    );
    menu.addItem(
      (i) => i.setTitle("Delete").setIcon("trash").onClick(() => void this.trash(folder))
    );
    menu.addSeparator();
    this.plugin.addFolderContextItems(menu, folder);
    this.app.workspace.trigger("file-menu", menu, folder, "folder-space");
    menu.showAtMouseEvent(e);
  }
  showFileMenu(e, file) {
    const menu = new import_obsidian2.Menu();
    menu.addItem(
      (i) => i.setTitle("Open in new tab").setIcon("file-plus").onClick(() => void this.app.workspace.getLeaf("tab").openFile(file))
    );
    menu.addSeparator();
    menu.addItem(
      (i) => i.setTitle("Rename").setIcon("pencil").onClick(() => promptRename(this.app, file))
    );
    menu.addItem(
      (i) => i.setTitle("Delete").setIcon("trash").onClick(() => void this.trash(file))
    );
    menu.addSeparator();
    this.app.workspace.trigger("file-menu", menu, file, "folder-space");
    menu.showAtMouseEvent(e);
  }
  async trash(file) {
    try {
      await this.app.fileManager.trashFile(file);
    } catch (err) {
      new import_obsidian2.Notice(`Could not delete: ${String(err)}`);
    }
  }
  async createNote(folder) {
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
  createFolder(folder) {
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
          new import_obsidian2.Notice(`Could not create folder: ${String(err)}`);
        }
      }
    ).open();
  }
  persistExpanded() {
    this.app.workspace.requestSaveLayout();
  }
  updateActiveFile() {
    if (!this.treeEl) return;
    const active = this.app.workspace.getActiveFile();
    this.treeEl.querySelectorAll(".nav-file-title").forEach((row) => {
      row.toggleClass(
        "is-active",
        !!active && row.getAttribute("data-path") === active.path
      );
    });
  }
};

// src/focus.ts
var import_obsidian3 = require("obsidian");
var CLS_HIDDEN = "fs-focus-hidden";
var CLS_ANCESTOR = "fs-focus-ancestor";
var CLS_ROOT = "fs-focus-root";
var CLS_ACTIVE = "fs-focus-active";
var BANNER_CLS = "fs-focus-banner";
var FocusManager = class {
  constructor(plugin) {
    this.observers = [];
    this.applyTimer = null;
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
  }
  get focusedPath() {
    return this.plugin.settings.focusedPath;
  }
  async setFocus(path) {
    this.plugin.settings.focusedPath = path;
    await this.plugin.saveSettings();
    if (path) this.revealInExplorer(path);
    this.applyAll();
  }
  scheduleApply() {
    if (this.applyTimer !== null) return;
    this.applyTimer = window.setTimeout(() => {
      this.applyTimer = null;
      this.applyAll();
    }, 50);
  }
  explorerLeaves() {
    return this.plugin.app.workspace.getLeavesOfType("file-explorer");
  }
  /** Expand ancestors so the focused folder actually exists in the DOM. */
  revealInExplorer(path) {
    var _a;
    const folder = this.plugin.app.vault.getAbstractFileByPath(path);
    if (!(folder instanceof import_obsidian3.TFolder)) return;
    for (const leaf of this.explorerLeaves()) {
      const view = leaf.view;
      try {
        (_a = view.revealInFolder) == null ? void 0 : _a.call(view, folder);
      } catch (e) {
      }
    }
  }
  applyAll() {
    this.disconnectObservers();
    for (const leaf of this.explorerLeaves()) {
      this.applyToExplorer(leaf);
      this.observeExplorer(leaf);
    }
  }
  applyToExplorer(leaf) {
    const container = leaf.view.containerEl;
    const focus = this.focusedPath;
    container.toggleClass(CLS_ACTIVE, !!focus);
    const titles = container.querySelectorAll("[data-path]");
    titles.forEach((titleEl) => {
      const p = titleEl.getAttribute("data-path");
      const item = titleEl.parentElement;
      if (!p || !item) return;
      item.removeClass(CLS_HIDDEN, CLS_ANCESTOR, CLS_ROOT);
      if (!focus) return;
      if (p === focus) {
        item.addClass(CLS_ROOT);
      } else if (p.startsWith(focus + "/")) {
      } else if (p === "/" || focus.startsWith(p + "/")) {
        item.addClass(CLS_ANCESTOR);
      } else {
        item.addClass(CLS_HIDDEN);
      }
    });
    this.updateBanner(leaf);
  }
  updateBanner(leaf) {
    var _a;
    const container = leaf.view.containerEl;
    const existing = container.querySelector(`.${BANNER_CLS}`);
    const focus = this.focusedPath;
    if (!focus) {
      existing == null ? void 0 : existing.remove();
      return;
    }
    const name = (_a = focus.split("/").pop()) != null ? _a : focus;
    if (existing) {
      const nameEl = existing.querySelector(".fs-focus-banner-name");
      if (nameEl) {
        nameEl.setText(name);
        (0, import_obsidian3.setTooltip)(existing, focus);
        return;
      }
      existing.remove();
    }
    const filesContainer = container.querySelector(".nav-files-container");
    if (!(filesContainer == null ? void 0 : filesContainer.parentElement)) return;
    const banner = createDiv({ cls: BANNER_CLS });
    const iconEl = banner.createSpan({ cls: "fs-focus-banner-icon" });
    (0, import_obsidian3.setIcon)(iconEl, "focus");
    banner.createSpan({ cls: "fs-focus-banner-name", text: name });
    const closeBtn = banner.createSpan({
      cls: "fs-focus-banner-close clickable-icon"
    });
    (0, import_obsidian3.setIcon)(closeBtn, "x");
    (0, import_obsidian3.setTooltip)(closeBtn, "Exit folder focus");
    closeBtn.addEventListener("click", () => void this.setFocus(null));
    (0, import_obsidian3.setTooltip)(banner, focus);
    filesContainer.parentElement.insertBefore(banner, filesContainer);
  }
  observeExplorer(leaf) {
    if (!this.focusedPath) return;
    const target = leaf.view.containerEl.querySelector(
      ".nav-files-container"
    );
    if (!target) return;
    const obs = new MutationObserver(() => {
      obs.disconnect();
      this.scheduleApply();
    });
    obs.observe(target, { childList: true, subtree: true });
    this.observers.push(obs);
  }
  disconnectObservers() {
    for (const o of this.observers) o.disconnect();
    this.observers = [];
  }
  destroy() {
    var _a;
    this.disconnectObservers();
    if (this.applyTimer !== null) window.clearTimeout(this.applyTimer);
    for (const leaf of this.explorerLeaves()) {
      const container = leaf.view.containerEl;
      container.removeClass(CLS_ACTIVE);
      (_a = container.querySelector(`.${BANNER_CLS}`)) == null ? void 0 : _a.remove();
      container.querySelectorAll(`.${CLS_HIDDEN}, .${CLS_ANCESTOR}, .${CLS_ROOT}`).forEach(
        (el) => el.removeClass(CLS_HIDDEN, CLS_ANCESTOR, CLS_ROOT)
      );
    }
  }
};

// src/iconPicker.ts
var import_obsidian4 = require("obsidian");
function buildSvg(data, defaults) {
  var _a, _b, _c, _d, _e, _f;
  const w = (_b = (_a = data.width) != null ? _a : defaults.width) != null ? _b : 16;
  const h = (_d = (_c = data.height) != null ? _c : defaults.height) != null ? _d : 16;
  const left = (_e = data.left) != null ? _e : 0;
  const top = (_f = data.top) != null ? _f : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="svg-icon" viewBox="${left} ${top} ${w} ${h}" fill="none">${data.body}</svg>`;
}
function svgToAddIconContent(svg) {
  var _a;
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg") return svg;
  const parts = ((_a = root.getAttribute("viewBox")) != null ? _a : "0 0 16 16").trim().split(/[\s,]+/).map(Number);
  const [left, top, w, h] = parts.length === 4 && parts.every((n) => isFinite(n) && !isNaN(n)) ? parts : [0, 0, 16, 16];
  const scale = 100 / Math.max(w || 1, h || 1);
  const round = (n) => Math.round(n * 1e4) / 1e4;
  const tx = (100 - (w || 1) * scale) / 2 - left * scale;
  const ty = (100 - (h || 1) * scale) / 2 - top * scale;
  return `<g fill="currentColor" transform="translate(${round(tx)}, ${round(ty)}) scale(${round(scale)})">${root.innerHTML}</g>`;
}
var IconPickerModal = class extends import_obsidian4.Modal {
  constructor(app, onChoose) {
    super(app);
    this.searchSeq = 0;
    this.onChoose = onChoose;
  }
  onOpen() {
    this.modalEl.addClass("fs-icon-picker-modal");
    this.titleEl.setText("Choose icon");
    const searchWrap = this.contentEl.createDiv({ cls: "fs-icon-search" });
    const input = searchWrap.createEl("input", {
      type: "text",
      placeholder: "Search icons (built-in + iconify.design)\u2026"
    });
    const clearBtn = searchWrap.createSpan({ cls: "clickable-icon" });
    (0, import_obsidian4.setIcon)(clearBtn, "circle-slash");
    (0, import_obsidian4.setTooltip)(clearBtn, "Remove icon (use default)");
    clearBtn.addEventListener("click", () => {
      this.close();
      this.onChoose(null);
    });
    this.statusEl = this.contentEl.createDiv({ cls: "fs-icon-status" });
    this.resultsEl = this.contentEl.createDiv({ cls: "fs-icon-grid" });
    const run = (0, import_obsidian4.debounce)(
      (q) => void this.search(q),
      300,
      true
    );
    input.addEventListener("input", () => run(input.value));
    window.setTimeout(() => input.focus(), 0);
    void this.search("");
  }
  async search(query) {
    var _a, _b, _c;
    const seq = ++this.searchSeq;
    const q = query.trim().toLowerCase();
    this.resultsEl.empty();
    this.statusEl.setText("");
    const builtIn = (0, import_obsidian4.getIconIds)().filter((id) => !id.startsWith("folder-space:")).filter((id) => q ? id.toLowerCase().includes(q) : true).slice(0, 60);
    if (builtIn.length) {
      this.renderSection("Built-in", builtIn.map((id) => ({
        label: id,
        render: (el) => (0, import_obsidian4.setIcon)(el, id),
        pick: () => ({ type: "lucide", name: id })
      })));
    }
    if (!q) {
      this.statusEl.setText(
        "Type to search thousands more icons on iconify.design."
      );
      return;
    }
    this.statusEl.setText("Searching iconify.design\u2026");
    try {
      const res = await (0, import_obsidian4.requestUrl)(
        `https://api.iconify.design/search?query=${encodeURIComponent(q)}&limit=96`
      );
      if (seq !== this.searchSeq) return;
      const ids = (_b = (_a = res.json) == null ? void 0 : _a.icons) != null ? _b : [];
      if (!ids.length) {
        this.statusEl.setText(
          builtIn.length ? "" : "No icons found."
        );
        return;
      }
      const byPrefix = /* @__PURE__ */ new Map();
      for (const id of ids) {
        const [prefix, name] = id.split(":");
        if (!prefix || !name) continue;
        const arr = (_c = byPrefix.get(prefix)) != null ? _c : [];
        arr.push(name);
        byPrefix.set(prefix, arr);
      }
      const entries = [];
      await Promise.all(
        [...byPrefix.entries()].map(async ([prefix, names]) => {
          var _a2;
          try {
            const bulk = await (0, import_obsidian4.requestUrl)(
              `https://api.iconify.design/${prefix}.json?icons=${encodeURIComponent(names.join(","))}`
            );
            const json = bulk.json;
            for (const name of names) {
              const data = (_a2 = json.icons) == null ? void 0 : _a2[name];
              if (!data) continue;
              const svg = buildSvg(data, json);
              entries.push({
                label: `${prefix}:${name}`,
                render: (el) => el.innerHTML = svg,
                pick: () => ({
                  type: "iconify",
                  name: `${prefix}:${name}`,
                  svg
                })
              });
            }
          } catch (e) {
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
    } catch (e) {
      if (seq !== this.searchSeq) return;
      this.statusEl.setText(
        "Could not reach iconify.design (offline?). Built-in icons still work."
      );
    }
  }
  renderSection(title, entries) {
    this.resultsEl.createDiv({ cls: "fs-icon-section-title", text: title });
    const grid = this.resultsEl.createDiv({ cls: "fs-icon-section" });
    for (const entry of entries) {
      const cell = grid.createDiv({ cls: "fs-icon-cell" });
      (0, import_obsidian4.setTooltip)(cell, entry.label);
      entry.render(cell);
      cell.addEventListener("click", () => {
        this.close();
        this.onChoose(entry.pick());
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/settingsTab.ts
var import_obsidian5 = require("obsidian");
var FolderSpaceSettingTab = class extends import_obsidian5.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new import_obsidian5.Setting(containerEl).setName("Folder focus").setHeading();
    const focused = this.plugin.settings.focusedPath;
    const focusSetting = new import_obsidian5.Setting(containerEl).setName("Focused folder").setDesc(
      focused ? focused : "None. Right-click a folder in the file explorer to focus it."
    );
    if (focused) {
      focusSetting.addButton(
        (btn) => btn.setButtonText("Exit focus").onClick(async () => {
          await this.plugin.focus.setFocus(null);
          this.display();
        })
      );
    }
    new import_obsidian5.Setting(containerEl).setName("Spaces").setHeading();
    if (!this.plugin.settings.spaces.length) {
      new import_obsidian5.Setting(containerEl).setDesc(
        "No spaces yet. Right-click a folder in the file explorer and choose \u201CCreate space from folder\u201D."
      );
    }
    for (const space of [...this.plugin.settings.spaces]) {
      const roots = spaceRoots(space);
      const setting = new import_obsidian5.Setting(containerEl).setName(space.name).setDesc(
        roots.length > 1 ? roots.map((r) => r.path).join("  \u2022  ") : space.path
      );
      const iconPreview = createSpan({ cls: "fs-settings-icon" });
      this.plugin.renderSpaceIcon(iconPreview, space);
      setting.nameEl.prepend(iconPreview);
      setting.addExtraButton(
        (btn) => btn.setIcon("panel-left-open").setTooltip("Open space").onClick(() => void this.plugin.openSpace(space))
      ).addExtraButton(
        (btn) => btn.setIcon("pencil").setTooltip("Rename space").onClick(() => {
          this.plugin.promptRenameSpace(space);
        })
      ).addExtraButton(
        (btn) => btn.setIcon("image").setTooltip("Change icon").onClick(() => this.plugin.promptSpaceIcon(space))
      ).addExtraButton(
        (btn) => btn.setIcon("trash").setTooltip("Remove space").onClick(() => this.plugin.promptDeleteSpace(space))
      );
    }
  }
};

// src/main.ts
var FolderSpacePlugin = class extends import_obsidian6.Plugin {
  constructor() {
    super(...arguments);
    this.settings = DEFAULT_SETTINGS;
    this.registeredIconIds = /* @__PURE__ */ new Set();
  }
  async onload() {
    await this.loadSettings();
    this.registerAllSpaceIcons();
    this.registerView(
      VIEW_TYPE_FOLDER_SPACE,
      (leaf) => new FolderSpaceView(leaf, this)
    );
    this.focus = new FocusManager(this);
    this.addSettingTab(new FolderSpaceSettingTab(this.app, this));
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file, source) => {
        if (!(file instanceof import_obsidian6.TFolder)) return;
        if (source === "folder-space") return;
        menu.addSeparator();
        this.addFolderContextItems(menu, file);
      })
    );
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        void this.handleRename(file.path, oldPath);
      })
    );
    this.addCommands();
    this.app.workspace.onLayoutReady(() => this.focus.applyAll());
  }
  onunload() {
    this.focus.destroy();
    for (const id of this.registeredIconIds) (0, import_obsidian6.removeIcon)(id);
    this.registeredIconIds.clear();
  }
  // ------------------------------------------------------------------ setup
  async loadSettings() {
    this.settings = Object.assign(
      {},
      DEFAULT_SETTINGS,
      await this.loadData()
    );
    if (!Array.isArray(this.settings.spaces)) this.settings.spaces = [];
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  addCommands() {
    this.addCommand({
      id: "open-space",
      name: "Open space",
      callback: () => {
        if (!this.settings.spaces.length) {
          new import_obsidian6.Notice(
            "No spaces yet. Right-click a folder \u2192 Create space."
          );
          return;
        }
        new SpaceSuggestModal(
          this,
          (space) => void this.openSpace(space)
        ).open();
      }
    });
    this.addCommand({
      id: "create-space",
      name: "Create space from folder",
      callback: () => new FolderSuggestModal(
        this.app,
        "Create space from folder\u2026",
        (folder) => void this.createSpace(folder)
      ).open()
    });
    this.addCommand({
      id: "focus-folder",
      name: "Focus on folder",
      callback: () => new FolderSuggestModal(
        this.app,
        "Focus on folder\u2026",
        (folder) => void this.focus.setFocus(folder.path)
      ).open()
    });
    this.addCommand({
      id: "unfocus",
      name: "Exit folder focus",
      checkCallback: (checking) => {
        if (!this.settings.focusedPath) return false;
        if (!checking) void this.focus.setFocus(null);
        return true;
      }
    });
  }
  // ------------------------------------------------------------------ icons
  registerAllSpaceIcons() {
    for (const space of this.settings.spaces) this.registerSpaceIcons(space);
  }
  registerSpaceIcons(space) {
    var _a;
    const register = (icon, id) => {
      if ((icon == null ? void 0 : icon.type) === "iconify" && icon.svg) {
        (0, import_obsidian6.addIcon)(id, svgToAddIconContent(icon.svg));
        this.registeredIconIds.add(id);
      }
    };
    register(space.icon, spaceIconId(space));
    ((_a = space.extraFolders) != null ? _a : []).forEach(
      (f, i) => register(f.icon, extraIconId(space, i))
    );
  }
  iconIdForSpace(space) {
    if (!space.icon) return DEFAULT_SPACE_ICON;
    if (space.icon.type === "lucide") return space.icon.name;
    return spaceIconId(space);
  }
  iconIdForRoot(space, root) {
    if (root.extraIndex < 0) return this.iconIdForSpace(space);
    if (!root.icon) return DEFAULT_SPACE_ICON;
    if (root.icon.type === "lucide") return root.icon.name;
    return extraIconId(space, root.extraIndex);
  }
  renderSpaceIcon(el, space) {
    (0, import_obsidian6.setIcon)(el, this.iconIdForSpace(space));
  }
  renderRootIcon(el, space, root) {
    (0, import_obsidian6.setIcon)(el, this.iconIdForRoot(space, root));
  }
  // ----------------------------------------------------------------- spaces
  getSpaceById(id) {
    var _a;
    if (!id) return null;
    return (_a = this.settings.spaces.find((s) => s.id === id)) != null ? _a : null;
  }
  getSpaceByPath(path) {
    var _a;
    return (_a = this.settings.spaces.find((s) => s.path === path)) != null ? _a : null;
  }
  async createSpace(folder) {
    const existing = this.getSpaceByPath(folder.path);
    if (existing) {
      new import_obsidian6.Notice(`A space for "${folder.path}" already exists.`);
      await this.openSpace(existing);
      return;
    }
    const space = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      name: folder.name,
      path: folder.path,
      icon: null,
      createdAt: Date.now()
    };
    this.settings.spaces.push(space);
    await this.saveSettings();
    new import_obsidian6.Notice(`Space "${space.name}" created.`);
    await this.openSpace(space);
  }
  async openSpace(space) {
    let target = null;
    for (const leaf of this.app.workspace.getLeavesOfType(
      VIEW_TYPE_FOLDER_SPACE
    )) {
      const state = leaf.getViewState().state;
      if ((state == null ? void 0 : state.spaceId) === space.id) {
        target = leaf;
        break;
      }
    }
    if (!target) {
      target = this.app.workspace.getLeftLeaf(false);
      if (!target) {
        new import_obsidian6.Notice("Could not open a sidebar tab.");
        return;
      }
      await target.setViewState({
        type: VIEW_TYPE_FOLDER_SPACE,
        active: true,
        state: { spaceId: space.id }
      });
    }
    await this.app.workspace.revealLeaf(target);
  }
  spaceLeaves(space) {
    return this.app.workspace.getLeavesOfType(VIEW_TYPE_FOLDER_SPACE).filter((leaf) => {
      const state = leaf.getViewState().state;
      return (state == null ? void 0 : state.spaceId) === space.id;
    });
  }
  refreshSpaceLeaves(space) {
    var _a;
    for (const leaf of this.spaceLeaves(space)) {
      const view = leaf.view;
      if (view instanceof FolderSpaceView) view.render();
      (_a = leaf.updateHeader) == null ? void 0 : _a.call(leaf);
    }
  }
  async renameSpace(space, name) {
    space.name = name;
    await this.saveSettings();
    this.refreshSpaceLeaves(space);
  }
  async setSpaceIcon(space, icon) {
    space.icon = icon;
    this.registerSpaceIcons(space);
    await this.saveSettings();
    this.refreshSpaceLeaves(space);
  }
  async addFolderToSpace(space, folder) {
    if (spaceRoots(space).some((r) => r.path === folder.path)) {
      new import_obsidian6.Notice(`"${folder.name}" is already in this space.`);
      await this.openSpace(space);
      return;
    }
    if (!space.extraFolders) space.extraFolders = [];
    space.extraFolders.push({ path: folder.path, icon: null });
    await this.saveSettings();
    this.refreshSpaceLeaves(space);
    new import_obsidian6.Notice(`Added "${folder.name}" to space "${space.name}".`);
    await this.openSpace(space);
  }
  async removeFolderFromSpace(space, extraIndex) {
    var _a;
    if (!((_a = space.extraFolders) == null ? void 0 : _a[extraIndex])) return;
    space.extraFolders.splice(extraIndex, 1);
    if (!space.extraFolders.length) delete space.extraFolders;
    this.registerSpaceIcons(space);
    await this.saveSettings();
    this.refreshSpaceLeaves(space);
  }
  async setRootIcon(space, extraIndex, icon) {
    var _a;
    if (extraIndex < 0) {
      await this.setSpaceIcon(space, icon);
      return;
    }
    if (!((_a = space.extraFolders) == null ? void 0 : _a[extraIndex])) return;
    space.extraFolders[extraIndex].icon = icon;
    this.registerSpaceIcons(space);
    await this.saveSettings();
    this.refreshSpaceLeaves(space);
  }
  promptRootIcon(space, extraIndex) {
    new IconPickerModal(
      this.app,
      (icon) => void this.setRootIcon(space, extraIndex, icon)
    ).open();
  }
  promptAddFolder(space) {
    new FolderSuggestModal(
      this.app,
      "Add folder to space\u2026",
      (folder) => void this.addFolderToSpace(space, folder)
    ).open();
  }
  async deleteSpace(space) {
    for (const leaf of this.spaceLeaves(space)) leaf.detach();
    this.settings.spaces = this.settings.spaces.filter(
      (s) => s.id !== space.id
    );
    await this.saveSettings();
    new import_obsidian6.Notice(`Space "${space.name}" removed.`);
  }
  promptRenameSpace(space) {
    new TextInputModal(
      this.app,
      "Rename space",
      space.name,
      "Rename",
      (name) => void this.renameSpace(space, name)
    ).open();
  }
  promptSpaceIcon(space) {
    new IconPickerModal(
      this.app,
      (icon) => void this.setSpaceIcon(space, icon)
    ).open();
  }
  promptDeleteSpace(space) {
    new ConfirmModal(
      this.app,
      "Remove space",
      `Remove the space "${space.name}"? The folder and its files are NOT deleted \u2014 only the saved space.`,
      "Remove space",
      () => void this.deleteSpace(space)
    ).open();
  }
  // ------------------------------------------------------------------ menus
  /** Items added to folder right-click menus (explorer + space views). */
  addFolderContextItems(menu, folder) {
    const space = this.getSpaceByPath(folder.path);
    if (space) {
      menu.addItem(
        (i) => i.setTitle(`Open space "${space.name}"`).setIcon(this.iconIdForSpace(space)).onClick(() => void this.openSpace(space))
      );
      menu.addItem(
        (i) => i.setTitle("Remove space").setIcon("trash").onClick(() => this.promptDeleteSpace(space))
      );
    } else {
      menu.addItem(
        (i) => i.setTitle("Create space from folder").setIcon("layout-grid").onClick(() => void this.createSpace(folder))
      );
    }
    if (this.settings.spaces.length) {
      menu.addItem(
        (i) => i.setTitle("Add folder to a space\u2026").setIcon("copy-plus").onClick(
          () => new SpaceSuggestModal(
            this,
            (sp) => void this.addFolderToSpace(sp, folder)
          ).open()
        )
      );
    }
    if (this.settings.focusedPath === folder.path) {
      menu.addItem(
        (i) => i.setTitle("Exit folder focus").setIcon("focus").onClick(() => void this.focus.setFocus(null))
      );
    } else {
      menu.addItem(
        (i) => i.setTitle("Focus on this folder").setIcon("focus").onClick(() => void this.focus.setFocus(folder.path))
      );
    }
  }
  /** Space management entries used by the view header + tab context menu. */
  addSpaceManagementItems(menu, space) {
    menu.addItem(
      (i) => i.setTitle("Rename space").setIcon("pencil").onClick(() => this.promptRenameSpace(space))
    );
    menu.addItem(
      (i) => i.setTitle("Change icon").setIcon("image").onClick(() => this.promptSpaceIcon(space))
    );
    menu.addItem(
      (i) => i.setTitle("Add folder to this space\u2026").setIcon("copy-plus").onClick(() => this.promptAddFolder(space))
    );
    menu.addSeparator();
    menu.addItem(
      (i) => i.setTitle("Focus folder in file explorer").setIcon("focus").onClick(() => void this.focus.setFocus(space.path))
    );
    menu.addItem(
      (i) => i.setTitle("Reveal in file explorer").setIcon("folder-open").onClick(() => this.revealInExplorer(space.path))
    );
    menu.addSeparator();
    menu.addItem(
      (i) => i.setTitle("Remove space").setIcon("trash").onClick(() => this.promptDeleteSpace(space))
    );
  }
  revealInExplorer(path) {
    var _a;
    const folder = this.app.vault.getAbstractFileByPath(path);
    if (!(folder instanceof import_obsidian6.TFolder)) return;
    const leaf = this.app.workspace.getLeavesOfType("file-explorer")[0];
    if (!leaf) return;
    void this.app.workspace.revealLeaf(leaf);
    const view = leaf.view;
    try {
      (_a = view.revealInFolder) == null ? void 0 : _a.call(view, folder);
    } catch (e) {
    }
  }
  // ------------------------------------------------------------------ sync
  async handleRename(newPath, oldPath) {
    var _a, _b;
    let changed = false;
    const remap = (p) => {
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
        if (space.name === oldName && space.path === newPath) {
          space.name = (_a = newPath.split("/").pop()) != null ? _a : space.name;
        }
        spaceChanged = true;
      }
      for (const extra of (_b = space.extraFolders) != null ? _b : []) {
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
};
