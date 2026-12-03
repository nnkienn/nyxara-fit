import { ExercisePage } from "@/modules/exercises/pages/exercise-page";

// nnkienn: mở hướng dẫn bài từ đường dẫn của lộ trình
export default async function Page({ params }: { params: Promise<{ exerciseId: string }> }) {
  const { exerciseId } = await params;
  return <ExercisePage id={exerciseId} />;
}
