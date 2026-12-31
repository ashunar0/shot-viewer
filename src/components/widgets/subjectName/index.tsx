import { Badge } from "@design-css/react";
import { describeChanges, isPartial, type Subject } from "../../../domains/report/rules";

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
    <Badge size="sm" tone="warning">
      {text}
    </Badge>
  );
}
