import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@design-css/react";
import { ImageScreen } from "./components/screens/image";
import { ImagesScreen } from "./components/screens/images";
import { listItems, type Report } from "./domains/report/rules";
import { useRoute } from "./lib/useRoute";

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
  const response = await fetch("/report.json");
  if (!response.ok) throw new Error(`report.json: ${response.status}`);
  return response.json();
}

function Screens({ report }: { report: Report }) {
  const [route, navigate] = useRoute();
  const items = useMemo(() => listItems(report), [report]);
  const index = items.findIndex((item) => item.name === route.image);
  const item = items[index];

  // 一覧に戻ったときに、最後に表示した画像のカードが見える位置までスクロールする
  const lastName = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (item) lastName.current = item.name;
    else if (lastName.current) document.getElementById(lastName.current)?.scrollIntoView({ block: "nearest" });
  }, [item]);

  const move = (step: number) => {
    const next = items[index + step];
    // 履歴を増やさないので、ブラウザの「戻る」で一覧に戻れる
    if (next) navigate({ ...route, image: next.name }, { replace: true });
  };
  return (
    <>
      {/* 読み込んだ画像とスクロールの位置を残すため、1 件の画面を表示している間も消さない */}
      <div hidden={!!item}>
        <ImagesScreen report={report} items={items} onOpen={(image) => navigate({ image, view: "2up" })} />
      </div>
      {item && (
        <ImageScreen
          item={item}
          position={index + 1}
          total={items.length}
          view={route.view}
          onViewChange={(view) => navigate({ ...route, view }, { replace: true })}
          onMove={move}
          onBack={() => navigate({ view: "2up" })}
        />
      )}
    </>
  );
}
