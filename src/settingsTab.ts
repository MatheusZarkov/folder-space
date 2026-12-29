import {
	App,
	PluginSettingTab,
	SettingDefinitionItem,
	SettingDefinitionRender,
} from "obsidian";
import { Space, spaceRoots } from "./types";
import type FolderSpacePlugin from "./main";

export class FolderSpaceSettingTab extends PluginSettingTab {
	plugin: FolderSpacePlugin;

	constructor(app: App, plugin: FolderSpacePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** Redraw after a change made in a modal, if the tab is on screen. */
	refresh(): void {
		if (this.containerEl.isShown()) this.update();
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const focused = this.plugin.focus.focusedPath;
		return [
			{
				name: "Reveal the open note in spaces",
				desc: "When you open a note, expand its folders in every open space that contains it and scroll to it.",
				render: (setting) => {
					setting.addToggle((toggle) =>
						toggle
							.setValue(this.plugin.settings.autoReveal)
							.onChange((value) => void this.plugin.setAutoReveal(value))
					);
				},
			},
			{
				type: "group",
				heading: "Folder focus",
				items: [
					{
						name: "Focused folder",
						desc:
							focused ??
							"None. Right-click a folder in the file explorer to focus it.",
						render: (setting) => {
							if (!focused) return;
							setting.addButton((btn) =>
								btn.setButtonText("Exit focus").onClick(async () => {
									await this.plugin.focus.setFocus(null);
									this.update();
								})
							);
						},
					},
				],
			},
			{
				type: "list",
				heading: "Spaces",
				emptyState:
					"No spaces yet. Right-click a folder in the file explorer and choose “Create space from folder”.",
				items: this.plugin.settings.spaces.map((space) =>
					this.spaceDefinition(space)
				),
			},
		];
	}

	private spaceDefinition(space: Space): SettingDefinitionRender {
		return {
			name: space.name,
			desc: spaceRoots(space)
				.map((r) => r.path)
				.join("  •  "),
			render: (setting) => {
				const iconPreview = createSpan({ cls: "fs-settings-icon" });
				this.plugin.renderSpaceIcon(iconPreview, space);
				setting.nameEl.prepend(iconPreview);

				setting
					.addExtraButton((btn) =>
						btn
							.setIcon("panel-left-open")
							.setTooltip("Open space")
							.onClick(() => void this.plugin.openSpace(space))
					)
					.addExtraButton((btn) =>
						btn
							.setIcon("pencil")
							.setTooltip("Rename space")
							.onClick(() => this.plugin.promptRenameSpace(space))
					)
					.addExtraButton((btn) =>
						btn
							.setIcon("image")
							.setTooltip("Change icon")
							.onClick(() => this.plugin.promptSpaceIcon(space))
					)
					.addExtraButton((btn) =>
						btn
							.setIcon("keyboard")
							.setTooltip("Set hotkey")
							.onClick(() => this.plugin.openHotkeySettings(space))
					)
					.addExtraButton((btn) =>
						btn
							.setIcon("trash")
							.setTooltip("Remove space")
							.onClick(() => this.plugin.promptDeleteSpace(space))
					);
			},
		};
	}
}
