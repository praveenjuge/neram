import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";
import { env } from "./_generated/server";

const crons = cronJobs();

if (env.SPRINT_REPAIR_CRON !== "off") {
  crons.interval(
    "repair interrupted Sprint rollovers",
    { minutes: 5 },
    internal.sprintRollover.repair,
  );
}

export default crons;
