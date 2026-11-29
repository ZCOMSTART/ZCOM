import Community from "./community";
import { Suspense } from "react";

export default function Home() {
  return <Suspense fallback={<div className="app-shell"><div className="page-loading" role="status"><span className="loading-spinner" aria-hidden="true" />Loading...</div></div>}><Community /></Suspense>;
}
