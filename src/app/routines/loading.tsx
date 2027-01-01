import { RouteTabLoading } from "@/components/RouteLoading";

export default function RouteSegmentLoading() {
  return <RouteTabLoading skeleton={{ kind: "cards", label: "Loading routines", count: 3 }} />;
}
