<div align="center">

# Folder Space

**Give each folder its own tab in the sidebar.**

An [Obsidian](https://obsidian.md) plugin that turns any folder into a saved Space with its own file tree, or hides everything else in the file explorer while you work on one folder.

![Obsidian 1.13.0+](https://img.shields.io/badge/Obsidian-1.13.0%2B-7c3aed) ![License: MIT](https://img.shields.io/badge/license-MIT-4a9fe8)

<img src="docs/images/demo.webp" alt="A folder becomes a Space from the right-click menu, a note is dragged into a subfolder, and the picker jumps to another Space" width="100%">

[Get started](#get-started) · [Guide](#guide) · [Your data](#your-data)

</div>

---

You open the file explorer to work on one project and scroll past forty folders that have nothing to do with it. Then you do it again for the next project.

With Folder Space, each project gets a tab next to Files and Search, showing only its own files. The tabs are still there when you restart Obsidian.

## A tab for every project

Right-click a folder and choose **Create space from folder**. It opens in the left sidebar with its own tree, name and icon. You can open, create, rename, move and delete files there, and the right-click menu includes the items your other plugins add.

<img src="docs/images/space.webp" alt="A Space called Projects open in the left sidebar, next to tabs for three other Spaces" width="100%">

## Jump to any Space in two clicks

You don't have to keep every Space open. The **Open space** button in the ribbon lists all of them. Click one, or type a few letters and press Enter.

If you'd rather use the keyboard, every Space can have its own hotkey, and two more commands move to the next and the previous Space.

<img src="docs/images/picker.webp" alt="The Space picker listing Projects, Recipes, Astronomy and Japan trip, each with its icon and folder" width="100%">

## Group and sort folders your way

<table>
<tr>
<td width="50%"><img src="docs/images/folders.webp" alt="A Space called Japan trip with a second section for the Kitchen folder"></td>
<td width="50%"><img src="docs/images/sort.webp" alt="The sort menu of a Space, with name, modified time and created time"></td>
</tr>
<tr>
<td><b>Several folders in one Space.</b> Each extra folder gets its own section and icon.</td>
<td><b>A sort order for each Space.</b> Keep recipes by name and projects by last edit.</td>
</tr>
</table>

## Or hide everything else

Right-click a folder and choose **Focus on this folder**. The file explorer shows only that folder until you click the ✕ in the banner.

<img src="docs/images/focus.webp" alt="The file explorer focused on the Studies folder, with a banner and a close button at the top" width="60%">

## Find the right icon

Search Obsidian's built-in icons and the [Iconify](https://icon-sets.iconify.design/) library in one place. The icon you pick is saved in your vault, so it also works offline.

<img src="docs/images/icons.webp" alt="The icon picker with results for the word plane, from the built-in set and from Iconify" width="100%">

## Get started

You need Obsidian 1.13.0 or newer.

1. In Obsidian, go to **Settings → Community plugins → Browse** and search for **Folder Space**.
2. Click **Install**, then **Enable**.
3. Right-click a folder in the file explorer and choose **Create space from folder**.

<details>
<summary>Install by hand</summary>

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/MatheusZarkov/folder-space/releases/latest).
2. Put the files in `<your vault>/.obsidian/plugins/folder-space/`. Create the folder if it is not there.
3. Restart Obsidian, go to **Settings → Community plugins** and turn on **Folder Space**.

</details>

## Guide

### In a Space

| To do this | Do this |
| --- | --- |
| Open a file | Click it. `Ctrl`/`Cmd`+click or middle-click opens a new tab |
| Move a file or folder | Drag it onto a folder, or onto the header to move it to the top level. Hold it over a closed folder to open it |
| Link to a file | Drag it into the editor |
| Change the order of the files | The sort button in the header |
| Add another folder | **⋯ → Add folder to this space…** |
| Give the Space a hotkey | **⋯ → Set hotkey…**, then click the **+** next to its command |
| Rename the Space, change its icon or remove it | The **⋯** menu, the right-click menu of the tab, or the plugin settings |

Removing a Space never deletes the folder or its files.

### Commands

| Command | What it does |
| --- | --- |
| Open space | Opens the picker, like the ribbon button |
| Open space: *name* | Goes straight to that Space. There is one for each Space, and its hotkey stays when you rename it |
| Go to next space, Go to previous space | Moves through the Spaces that are open in the sidebar |
| Create space from folder | Pick a folder and turn it into a Space |
| Focus on folder | Pick a folder and hide everything else in the file explorer |
| Exit folder focus | Shows all files again |

None of them comes with a hotkey. You choose yours in **Settings → Hotkeys**.

### Settings

| Setting | What it does | Default |
| --- | --- | --- |
| Reveal the open note in spaces | When you open a note, expands its folders in every open Space that contains it and scrolls to it. Also in the **⋯** menu | Off |

### Themes and snippets

A Space uses the same structure and CSS classes as the core file explorer, so themes and most snippets style it too. If a snippet targets `.workspace-leaf-content[data-type="file-explorer"]`, add `[data-type="folder-space-view"]` to the selector. Plugins that draw inside the core explorer, such as folder icon plugins, don't show up in a Space.

## Your data

Folder Space reads the names, dates and folders of your files to draw the tree. It doesn't read what is inside your notes. It creates, renames, moves or deletes a file only when you ask, and deleting follows your **Deleted files** settings in Obsidian. When you move or rename a file, Obsidian updates the links to it the way it always does.

Your Spaces are saved in `.obsidian/plugins/folder-space/data.json`.

The plugin goes online only when you type in the icon picker. The search text goes to `api.iconify.design`, which sends back the icons.

## Development

```bash
npm install
npm run build
```

`npm run dev` rebuilds on every change.

Found a bug or have an idea? [Open an issue](https://github.com/MatheusZarkov/folder-space/issues).

## Credits

The focus mode comes from the idea of [Folder Focus Mode](https://github.com/grochowski/obsidian-folder-focus-mode), and Spaces from the ones in [make.md](https://www.make.md/). Folder Space is separate code and doesn't need either of them.

## License

[MIT](LICENSE)
