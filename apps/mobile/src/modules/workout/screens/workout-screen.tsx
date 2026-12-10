import { useWorkout } from "../hooks/use-workout";
import { WorkoutSession } from "../components/workout-session";

// nnkienn: nối trạng thái buổi tập với màn hình
export function WorkoutScreen() {
  return <WorkoutSession model={useWorkout()} />;
}
