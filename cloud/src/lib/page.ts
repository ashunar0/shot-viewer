/** 画面の HTML。別のサイトに埋め込めないようにし、重ねて表示した画面で承認を押させる攻撃を防ぐ */
export const servePage = async (assets: Fetcher, path: string, requestUrl: string) => {
  const page = await assets.fetch(new URL(path, requestUrl));
  const response = new Response(page.body, page);
  response.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  return response;
};
