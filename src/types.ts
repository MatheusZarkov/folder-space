export interface SpaceIcon {
	/** "lucide" = built-in Obsidian icon id; "iconify" = fetched SVG from iconify.design */
	type: "lucide" | "iconify";
	/** lucide icon id, or iconify "prefix:name" */
	name: string;
	/** normalized SVG markup (iconify only) */
	svg?: string;
}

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
}

export const DEFAULT_SETTINGS: FolderSpaceSettings = {
	spaces: [],
	focusedPath: null,
};

export const VIEW_TYPE_FOLDER_SPACE = "folder-space-view";

export const DEFAULT_SPACE_ICON = "folder";

export function spaceIconId(space: Space): string {
	return `folder-space:${space.id}`;
}

export function extraIconId(space: Space, index: number): string {
	return `folder-space:${space.id}:e${index}`;
}
