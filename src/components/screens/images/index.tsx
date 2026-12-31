import { Badge } from "@design-css/react";
import { groupByComponent, kindLabels, kinds, type Report, type ReportItem } from "../../../domains/report/rules";
import { ImageCard } from "./imageCard";

type ImagesScreenProps = { report: Report; items: ReportItem[]; onOpen: (name: string) => void };

/** 変更のあった画像の一覧 */
export function ImagesScreen({ report, items, onOpen }: ImagesScreenProps) {
  return (
    <main className="mx-auto max-w-350 px-8 pt-10 pb-20">
      <header className="flex items-center justify-between gap-8 border-b border-border pb-6">
        <h1 className="text-2xl font-semibold">画像の比較</h1>
        <dl className="flex gap-8">
          {kinds.map((kind) => (
            <Count key={kind} label={kindLabels[kind]} value={report[kind].length} />
          ))}
          <div className="border-l border-border pl-6">
            <Count label="画像" value={items.length + report.passedCount} />
          </div>
        </dl>
      </header>
      <p className="py-7 text-center text-fg-muted">
        {items.length ? "変更前（左）と変更後（右）を比較しています。" : "差分はありません。"}
      </p>
      <div className="space-y-9">
        {[...groupByComponent(items)].map(([component, members]) => (
          <section key={component}>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              {component}
              <Badge size="sm" tone="accent">
                {members.length}
              </Badge>
            </h2>
            <div className="space-y-4">
              {members.map((item) => (
                <ImageCard key={item.name} item={item} onOpen={onOpen} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}

const Count = ({ label, value }: { label: string; value: number }) => (
  <div className="flex min-w-10 flex-col-reverse text-fg-muted">
    <dt>{label}</dt>
    <dd className="text-2xl">{value}</dd>
  </div>
);
