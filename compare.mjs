/** 2 つのフォルダの、同じ名前の画像を reg-cli で比べる */
export async function compareImages({ after, before, diff, json, matchingThreshold, thresholdPixel }) {
  const { compare } = await import("reg-cli").catch((error) => {
    if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
    throw new Error("reg-cli がインストールされていません。reg-cli を devDependencies に追加してください");
  });
  await new Promise((resolve, reject) => {
    compare({ actualDir: after, expectedDir: before, diffDir: diff, json, matchingThreshold, thresholdPixel })
      .on("complete", resolve)
      .on("error", reject);
  });
}
