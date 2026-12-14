import { workspaceHref } from "@/lib/workspace";

const MAX_RECENT_PROJECTS = 3;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be off; the defaults still work.
  }
}

export function rememberWorkspacePath(slug: string, pathname: string) {
  if (pathname.startsWith(`/w/${slug}/`)) {
    write(`neram.lastPath:${slug}`, pathname);
  }
}

export function lastWorkspaceHref(slug: string) {
  const fallback = workspaceHref(slug);
  const path = read(`neram.lastPath:${slug}`);
  if (!path || fallback === "/" || !path.startsWith(`/w/${slug}/`)) {
    return fallback;
  }
  return path;
}

export function recentProjects(slug: string): Array<string> {
  return (read(`neram.recentProjects:${slug}`) ?? "").split(",").filter(Boolean);
}

export function rememberProject(slug: string, projectId: string) {
  const ids = [projectId, ...recentProjects(slug).filter((id) => id !== projectId)];
  write(`neram.recentProjects:${slug}`, ids.slice(0, MAX_RECENT_PROJECTS).join(","));
}
