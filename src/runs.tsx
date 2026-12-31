// 実行の一覧。cloud/ だけで使い、npx shot-viewer のビルドには含めない
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Alert } from "@design-css/react";
import "./app.css";
import { RunsScreen } from "./components/screens/runs";
import type { RunSummary } from "./domains/report/rules";

function Runs() {
  const [runs, setRuns] = useState<RunSummary[] | "failed">();
  useEffect(() => {
    fetchRuns().then(setRuns, (error) => {
      console.error(error);
      setRuns("failed");
    });
  }, []);
  if (!runs) return null;
  if (runs === "failed") {
    return (
      <Alert tone="danger" role="alert" className="m-8">
        実行の一覧を読み込めません
      </Alert>
    );
  }
  return <RunsScreen runs={runs} />;
}

async function fetchRuns(): Promise<RunSummary[]> {
  const response = await fetch("/runs.json");
  if (!response.ok) throw new Error(`runs.json: ${response.status}`);
  return response.json();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Runs />
  </StrictMode>,
);
