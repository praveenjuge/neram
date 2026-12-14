import type { VadivamIcon } from "vadivam-react";
import { createElement, useSyncExternalStore } from "react";

import { DEFAULT_PROJECT_ICON, PROJECT_ICON_NAMES } from "@/lib/project-icon-names";
import type { ProjectIconName } from "@/lib/project-icon-names";

export {
  DEFAULT_PROJECT_ICON,
  getProjectIconLabel,
  PROJECT_ICON_NAMES,
  type ProjectIconName,
  randomProjectIcon,
} from "@/lib/project-icon-names";

// The ~150 project icons are a separate chunk, loaded the first time any
// project icon renders, so pages that show none don't download them.
let iconSet: Record<ProjectIconName, VadivamIcon> | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function loadIcons() {
  loading ??= import("@/lib/project-icon-set").then((mod) => {
    iconSet = mod.PROJECT_ICONS;
    for (const listener of listeners) {
      listener();
    }
  });
  return loading;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void loadIcons();
  return () => listeners.delete(listener);
}

/** Start loading the icons early, e.g. when the app shell mounts. */
export function preloadProjectIcons() {
  void loadIcons();
}

function isIconName(name: string | undefined): name is ProjectIconName {
  return (PROJECT_ICON_NAMES as ReadonlyArray<string>).includes(name ?? "");
}

/**
 * Render a project's icon by name, falling back to the default icon. Until the
 * icon set has loaded, an empty box of the same size holds its place.
 */
export function ProjectIcon({ className, name }: { className?: string; name?: string }) {
  const icons = useSyncExternalStore(
    subscribe,
    () => iconSet,
    () => null,
  );
  if (!icons) {
    return (
      <svg
        aria-hidden="true"
        className={["vadivam", className].filter(Boolean).join(" ")}
        height={24}
        viewBox="0 0 24 24"
        width={24}
      />
    );
  }
  return createElement(icons[isIconName(name) ? name : DEFAULT_PROJECT_ICON], {
    className,
  });
}
