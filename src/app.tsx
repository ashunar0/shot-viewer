import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@design-css/react";
import { ImageScreen } from "./components/screens/image";
import { ImagesScreen } from "./components/screens/images";
import { defaultItem, summarize, type Report, type ReportItem, type Subject } from "./domains/report/rules";
import { dataUrl, useRoute } from "./lib/useRoute";

export function App() {
  const [report, setReport] = useState<Report | "failed">();
  useEffect(() => {
    fetchReport().then(setReport, (error) => {
      console.error(error);
      setReport("failed");
    });
  }, []);
  if (!report) return null;
  if (report === "failed") {
    return (
      <Alert tone="danger" role="alert" className="m-8">
        比較結果を読み込めません
      </Alert>
    );
  }
  return <Screens report={report} />;
}

async function fetchReport(): Promise<Report> {
  const response = await fetch(dataUrl("report.json"));
  if (!response.ok) throw new Error(`report.json: ${response.status}`);
  return response.json();
}

/** コンポーネントごとの、選択中の条件。キーは Subject の id */
type Selection = Record<string, ReportItem>;

function Screens({ report }: { report: Report }) {
  const [route, navigate] = useRoute();
  const summary = useMemo(() => summarize(report), [report]);
  const { subjects } = summary;
  const index = subjects.findIndex(({ items }) => items.some(({ name }) => name === route.image));
  const subject = subjects[index];
  const item = subject?.items.find(({ name }) => name === route.image);

  const [selection, setSelection] = useState<Selection>({});
  const itemOf = (target: Subject) => selection[target.id] ?? defaultItem(target);

  // 1 件の画面で選択した条件を一覧にも反映し、一覧に戻ったときに、見ていたカードの位置に移動する
  const lastId = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (subject && item) {
      setSelection((current) => ({ ...current, [subject.id]: item }));
      lastId.current = subject.id;
    } else if (lastId.current) {
      document.getElementById(lastId.current)?.scrollIntoView();
      lastId.current = undefined;
    }
  }, [subject, item]);

  // 履歴を増やさないので、ブラウザの「戻る」で一覧に戻れる
  const show = (next: ReportItem) => navigate({ ...route, image: next.name }, { replace: true });
  const move = (step: number) => {
    const next = subjects[index + step];
    if (!next) return;
    const same = next.items.find(({ condition }) => condition === item?.condition);
    show(same ?? itemOf(next));
  };
  return (
    <>
      {/* 読み込んだ画像を残すため、1 件の画面を表示している間も消さない */}
      <div hidden={!!item}>
        <ImagesScreen
          summary={summary}
          run={report.run}
          isVisible={!item}
          itemOf={itemOf}
          onSelect={(target, next) => setSelection({ ...selection, [target.id]: next })}
          onOpen={({ name }) => navigate({ image: name, view: "2up" })}
        />
      </div>
      {subject && item && (
        <ImageScreen
          subject={subject}
          item={item}
          position={index + 1}
          total={subjects.length}
          view={route.view}
          onViewChange={(view) => navigate({ ...route, view }, { replace: true })}
          onSelect={show}
          onMove={move}
          onBack={() => navigate({ view: "2up" })}
        />
      )}
    </>
  );
}
