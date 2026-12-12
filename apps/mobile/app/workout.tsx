import Home from "@/modules/home/screens/home-screen";
import { WorkoutScreen } from "@/modules/workout/screens/workout-screen";

// nnkienn: chỉ mở buổi tập sau khi hoàn tất sàng lọc và có lộ trình
export default function WorkoutRoute() {
  return <Home workout={<WorkoutScreen />} />;
}
