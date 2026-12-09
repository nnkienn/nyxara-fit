import { ExercisePage } from "@/modules/exercises/pages/exercise-page";

// nnkienn: mở hướng dẫn bài từ đường dẫn của lộ trình
export default async function Page({ params, searchParams }: { params: Promise<{ exerciseId: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  const { exerciseId } = await params;
  const { from } = await searchParams;
  return <ExercisePage id={exerciseId} fromWorkout={from === "workout"} />;
}
