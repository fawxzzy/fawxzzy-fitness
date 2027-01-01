import { RouteTabLoading } from "@/components/RouteLoading";

export default function RouteSegmentLoading() {
  return <RouteTabLoading skeleton={{ kind: "cards", label: "Loading today", count: 2 }} />;
}
