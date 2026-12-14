import { useLocation, useParams, useRouter } from "@tanstack/react-router";
import { useContext, useEffect } from "react";

import { api } from "@neram/convex/api";
import { toId } from "@/lib/ids";
import type { PrefetchQuery } from "@/lib/prefetch";
import { usePrefetch } from "@/lib/prefetch";
import { QueriesEnabledContext } from "@/lib/query";
import { recentProjects, rememberProject, rememberWorkspacePath } from "@/lib/recent";

const WARM_ROUTES = [
  "/_app/w/$organizationSlug/tasks",
  "/_app/w/$organizationSlug/sprints",
  "/_app/w/$organizationSlug/projects/$projectId",
  "/_app/w/$organizationSlug/activity",
] as const;

function onIdle(run: () => void) {
  if ("requestIdleCallback" in window) {
    const id = requestIdleCallback(run, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 1000);
  return () => clearTimeout(id);
}

export function WarmUp() {
  const enabled = useContext(QueriesEnabledContext);
  const params = useParams({ strict: false });
  const slug = params.organizationSlug ?? "";
  const projectId = params.projectId;
  const { pathname } = useLocation();
  const prefetch = usePrefetch();
  const router = useRouter();

  useEffect(() => {
    rememberWorkspacePath(slug, pathname);
  }, [slug, pathname]);

  useEffect(() => {
    if (slug && projectId) {
      rememberProject(slug, projectId);
    }
  }, [slug, projectId]);

  useEffect(() => {
    if (!enabled || !slug) {
      return;
    }
    return onIdle(() => {
      const projects = recentProjects(slug).flatMap((id): Array<PrefetchQuery> => {
        const projectIdArg = toId<"projects">(id);
        return [
          [api.projects.get, { projectId: projectIdArg }],
          [api.tasks.list, { projectId: projectIdArg }],
        ];
      });
      prefetch([
        [api.tasks.listAll, { assignedToMe: false }],
        [api.sprints.current, {}],
        ...projects,
      ]);
      for (const id of WARM_ROUTES) {
        void router.loadRouteChunk(router.routesById[id]);
      }
    });
  }, [enabled, slug, prefetch, router]);

  return null;
}
