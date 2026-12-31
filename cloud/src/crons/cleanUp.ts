import { createCron } from "hono-kit";
import { deleteExpiredRuns, deleteImages } from "#/domains/run/index";

/** 保存期間が過ぎた実行と、使われなくなった画像を削除する */
export const cron = createCron({ schedule: "0 18 * * *" }, async ({ deps, now }) => {
  const { db, images, repositories } = deps;
  const runs = await deleteExpiredRuns(db, repositories, now);
  const imageCount = await deleteImages(db, images, now);
  console.log(JSON.stringify({ kind: "clean-up", runs, images: imageCount }));
});
