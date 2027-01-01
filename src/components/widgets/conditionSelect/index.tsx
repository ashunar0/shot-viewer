import { Select } from "@hisui-ui/react";
import { conditionLabel, kindLabels, type ReportItem, type Subject } from "../../../domains/report/rules";

type ConditionSelectProps = {
  subject: Subject;
  item: ReportItem;
  onChange: (item: ReportItem) => void;
  size?: "sm" | "md";
};

/** 差分のある条件の切り替え */
export function ConditionSelect({ subject, item, onChange, size = "sm" }: ConditionSelectProps) {
  if (subject.items.length === 1) return <span>{conditionLabel(item)}</span>;
  // コンポーネントの中で種類が混ざる場合だけ、選択肢に種類を付ける
  const isMixed = subject.items.some(({ kind }) => kind !== subject.kind);
  return (
    <div className={isMixed ? "w-64" : "w-52"}>
      <Select
        size={size}
        aria-label="条件"
        items={subject.items.map((each) => ({
          value: each.name,
          label: conditionLabel(each) + (isMixed ? `（${kindLabels[each.kind]}）` : ""),
        }))}
        value={item.name}
        onValueChange={({ value }) => {
          const next = subject.items.find((each) => each.name === value);
          if (next) onChange(next);
        }}
      />
    </div>
  );
}
