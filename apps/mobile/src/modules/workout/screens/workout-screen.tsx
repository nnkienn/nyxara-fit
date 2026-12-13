import { useWorkout } from "../hooks/use-workout";
import { WorkoutSession } from "../components/workout-session";

// nnkienn: nối trạng thái buổi tập với màn hình
export function WorkoutScreen() {
  const model = useWorkout();
  const { workout } = model;
  // nnkienn: ngăn bản nháp hiệp đi sang phiên bản, ngày hoặc buổi khác
  return <WorkoutSession key={`${workout?.plan_id}-${workout?.day}-${workout?.revision}`} model={model} />;
}
