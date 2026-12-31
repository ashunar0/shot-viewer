import { useEffect, useEffectEvent } from "react";

/** 画面のどこにフォーカスがあっても使えるキー操作 */
export function useKeys(actions: Record<string, () => void>) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const action = actions[event.key];
    // 1 up / 2 up の切り替えの矢印キーなど、コンポーネントが使ったキーには反応しない
    if (!action || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    action();
  });
  useEffect(() => {
    addEventListener("keydown", onKeyDown);
    return () => removeEventListener("keydown", onKeyDown);
  }, []);
}
