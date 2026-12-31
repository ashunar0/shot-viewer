import { useEffect, useEffectEvent } from "react";

/**
 * 画面のどこにフォーカスがあっても使えるキー操作。Shift と一緒に押すキーは "Shift+ArrowUp" のように書く。
 * 閉じている Select も ← → で値を変えるので、コンポーネントより先に受け取る
 */
export function useKeys(actions: Record<string, () => void>) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const action = actions[(event.shiftKey ? "Shift+" : "") + event.key];
    if (!action || event.metaKey || event.ctrlKey || event.altKey) return;
    // 開いている候補の一覧と、タブの矢印キーは、コンポーネントに任せる
    const target = event.target as Element;
    if (target.closest('[role="listbox"]')) return;
    if (event.key.startsWith("Arrow") && target.closest('[role="tablist"]')) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  });
  useEffect(() => {
    addEventListener("keydown", onKeyDown, true);
    return () => removeEventListener("keydown", onKeyDown, true);
  }, []);
}
