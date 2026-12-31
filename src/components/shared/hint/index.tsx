import type { ReactElement } from "react";
import { Tooltip } from "@design-css/react";

/** ボタンの説明と、使えるキーを表示する */
export function Hint({ text, keyName, children }: { text: string; keyName?: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Content>{keyName ? `${text} [${keyName}]` : text}</Tooltip.Content>
    </Tooltip.Root>
  );
}
