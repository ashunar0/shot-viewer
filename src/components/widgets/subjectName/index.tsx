import { Badge } from "@hisui-ui/react";
import { describeChanges, isPartial, kindLabels, type Subject } from "../../../domains/report/rules";

export function SubjectName({ subject }: { subject: Subject }) {
  return (
    <>
      <b>{subject.component}</b>
      {subject.state && ` : ${subject.state}`}
    </>
  );
}

/** 差分のある条件の数。一部の条件だけの場合は、色を付けて目立たせる */
export function SubjectChanges({ subject }: { subject: Subject }) {
  const text = describeChanges(subject);
  if (!text) return null;
  if (!isPartial(subject)) return <span className="text-fg-muted">{text}</span>;
  return (
    <Badge size="sm" emphasis="outline" tone="warning">
      {text}
    </Badge>
  );
}

/** 追加と削除、または差分のある条件の数。一部の条件だけが変わったことは、原因を調べる手がかりになるので表示する */
export function SubjectBadge({ subject }: { subject: Subject }) {
  const { kind, items, total } = subject;
  if (kind !== "changed") return <Badge size="sm">{kindLabels[kind]}</Badge>;
  if (!isPartial(subject)) return null;
  return (
    <Badge size="sm" emphasis="outline" tone="warning">
      {total} 条件中 {items.length} 条件
    </Badge>
  );
}
