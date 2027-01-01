import { RouteTabLoading } from "@/components/RouteLoading";

export default function RouteSegmentLoading() {
  return <RouteTabLoading skeleton={{ kind: "rows", label: "Loading workouts", count: 4 }} />;
}
