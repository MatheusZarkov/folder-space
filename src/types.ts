export interface SpaceIcon {
	/** "lucide" = built-in Obsidian icon id; "iconify" = fetched SVG from iconify.design */
	type: "lucide" | "iconify";
	/** lucide icon id, or iconify "prefix:name" */
	name: string;
	/** normalized SVG markup (iconify only) */
	svg?: string;
}

/** Same ids and behavior as the core file explorer. */
export type SortOrder =
	| "alphabetical"
	| "alphabeticalReverse"
	| "byModifiedTime"
	| "byModifiedTimeReverse"
	| "byCreatedTime"
	| "byCreatedTimeReverse";

export const DEFAULT_SORT_ORDER: SortOrder = "alphabetical";

/** Menu entries, grouped the way the core file explorer groups them. */
export const SORT_GROUPS: [SortOrder, string][][] = [
	[
		["alphabetical", "File name (A to Z)"],
		["alphabeticalReverse", "File name (Z to A)"],
	],
	[
		["byModifiedTime", "Modified time (new to old)"],
		["byModifiedTimeReverse", "Modified time (old to new)"],
	],
	[
		["byCreatedTime", "Created time (new to old)"],
		["byCreatedTimeReverse", "Created time (old to new)"],
	],
];

/** An extra root folder added to a space beyond its primary folder. */
export interface SpaceFolder {
	path: string;
	icon: SpaceIcon | null;
}

export interface Space {
	id: string;
	name: string;
	path: string;
	icon: SpaceIcon | null;
	/** Additional root folders shown as their own sections below the primary. */
	extraFolders?: SpaceFolder[];
	/** File order inside this space; missing = by name, A to Z. */
	sortOrder?: SortOrder;
	createdAt: number;
}

/** A resolved root of a space: the primary (extraIndex -1) or an extra. */
export interface SpaceRoot {
	path: string;
	icon: SpaceIcon | null;
	/** index into space.extraFolders, or -1 for the primary root */
	extraIndex: number;
}

/** All root folders of a space, primary first. */
export function spaceRoots(space: Space): SpaceRoot[] {
	return [
		{ path: space.path, icon: space.icon, extraIndex: -1 },
		...(space.extraFolders ?? []).map((f, i) => ({
			path: f.path,
			icon: f.icon,
			extraIndex: i,
		})),
	];
}

export interface FolderSpaceSettings {
	spaces: Space[];
	focusedPath: string | null;
	/** Expand and scroll to the open note inside spaces. */
	autoReveal: boolean;
}

export const DEFAULT_SETTINGS: FolderSpaceSettings = {
	spaces: [],
	focusedPath: null,
	autoReveal: false,
};

/** True when `path` is `folderPath` itself or anything below it. */
export function isWithin(path: string, folderPath: string): boolean {
	return (
		folderPath === "/" ||
		path === folderPath ||
		path.startsWith(folderPath + "/")
	);
}

/**
 * Where `path` ends up after `oldPath` was renamed to `newPath`, or null when
 * the rename does not touch it.
 */
export function remapPath(
	path: string,
	oldPath: string,
	newPath: string
): string | null {
	if (path === oldPath) return newPath;
	if (path.startsWith(oldPath + "/"))
		return newPath + path.slice(oldPath.length);
	return null;
}

export const VIEW_TYPE_FOLDER_SPACE = "folder-space-view";

export const DEFAULT_SPACE_ICON = "folder";

export function spaceIconId(space: Space): string {
	return `folder-space:${space.id}`;
}

export function extraIconId(space: Space, index: number): string {
	return `folder-space:${space.id}:e${index}`;
}
