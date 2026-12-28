import { App, PluginSettingTab, Setting } from "obsidian";
import { spaceRoots } from "./types";
import type FolderSpacePlugin from "./main";

export class FolderSpaceSettingTab extends PluginSettingTab {
	plugin: FolderSpacePlugin;

	constructor(app: App, plugin: FolderSpacePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** Redraw after a change made in a modal, if the tab is on screen. */
	refresh(): void {
		if (this.containerEl.isShown()) this.display();
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Reveal the open note in spaces")
			.setDesc(
				"When you open a note, expand its folders in every open space that contains it and scroll to it."
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.autoReveal)
					.onChange((value) => void this.plugin.setAutoReveal(value))
			);

		// Focused folder
		new Setting(containerEl).setName("Folder focus").setHeading();
		const focused = this.plugin.focus.focusedPath;
		const focusSetting = new Setting(containerEl)
			.setName("Focused folder")
			.setDesc(
				focused
					? focused
					: "None. Right-click a folder in the file explorer to focus it."
			);
		if (focused) {
			focusSetting.addButton((btn) =>
				btn.setButtonText("Exit focus").onClick(async () => {
					await this.plugin.focus.setFocus(null);
					this.display();
				})
			);
		}

		// Spaces
		new Setting(containerEl).setName("Spaces").setHeading();
		if (!this.plugin.settings.spaces.length) {
			new Setting(containerEl).setDesc(
				"No spaces yet. Right-click a folder in the file explorer and choose “Create space from folder”."
			);
		}

		for (const space of [...this.plugin.settings.spaces]) {
			const roots = spaceRoots(space);
			const setting = new Setting(containerEl)
				.setName(space.name)
				.setDesc(
					roots.length > 1
						? roots.map((r) => r.path).join("  •  ")
						: space.path
				);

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
		}
	}
}
