import { useEffect, useState } from "react";

export type View = "1up" | "2up";
export type Route = { image?: string; view: View };

// 手元では /、Cloudflare では /runs/<ID> で開く。比較結果と画像も、この下から読む
const base = location.pathname.replace(/\/?$/, "/");
export const dataUrl = (path: string) => new URL(`${base}${path}`, location.origin).href;

export function routeHref({ image, view }: Route) {
  if (!image) return location.pathname;
  return `${location.pathname}?${new URLSearchParams({ image, ...(view === "1up" && { view }) })}`;
}

function readRoute(): Route {
  const query = new URLSearchParams(location.search);
  return { image: query.get("image") ?? undefined, view: query.get("view") === "1up" ? "1up" : "2up" };
}

/** 表示する画像と並べ方を、URL で持つ */
export function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const update = () => setRoute(readRoute());
    addEventListener("popstate", update);
    return () => removeEventListener("popstate", update);
  }, []);
  const navigate = (next: Route, { replace = false } = {}) => {
    history[replace ? "replaceState" : "pushState"](null, "", routeHref(next));
    setRoute(next);
  };
  return [route, navigate] as const;
}
