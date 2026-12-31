import { allowAnonymous, createHandler } from "hono-kit";
import { Runs } from "#/components/screens/runs/index";
import { listRuns } from "#/domains/run/index";

export const GET = createHandler({ auth: allowAnonymous }, async (c) =>
  c.html(<Runs runs={await listRuns(c.var.deps.db)} />),
);
