import { useEffect, useState } from "react";

export type View = "1up" | "2up";
export type Route = { image?: string; view: View };

export function routeHref({ image, view }: Route) {
  if (!image) return "/";
  return `/?${new URLSearchParams({ image, ...(view === "1up" && { view }) })}`;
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
