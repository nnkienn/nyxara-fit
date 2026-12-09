// nnkienn: dùng cùng chấm tiến độ tuần ở Hôm nay và khi hoàn tất buổi
export function WorkoutWeekDots({ completed, goal }: { completed: number; goal: number }) {
  return <div className="fit-workout-week-dots" aria-hidden="true">
    {Array.from({ length: goal }, (_, index) => <span key={index} data-done={index < completed || undefined} />)}
  </div>;
}
