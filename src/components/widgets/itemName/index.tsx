import type { ReportItem } from "../../../domains/report/rules";
import { WidthIcon } from "../../shared/icons";

export function ItemName({ item }: { item: ReportItem }) {
  return (
    <>
      <b>{item.component}</b>
      {item.story && ` : ${item.story}`}
    </>
  );
}

/** 画面の幅。ファイル名に書かれていなければ、画像の幅を表示する */
export function ItemWidth({ item, imageWidth }: { item: ReportItem; imageWidth?: number }) {
  const width = item.screenWidth ?? imageWidth;
  return (
    <p className="flex items-center gap-1.5 text-fg-muted">
      {width && (
        <>
          <span className="text-warning-text">
            <WidthIcon />
          </span>
          {width}px
        </>
      )}
    </p>
  );
}
