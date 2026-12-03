export const fitRepMs = { press: 1700, rope: 780, pushup: 1560 } as const;
export type FitMove = keyof typeof fitRepMs;

const moves = ["press", "rope", "pushup"] as const satisfies readonly FitMove[];
const moveMs = 4400;
let nextStart = 0;

// nnkienn: đổi bài lúc bắt đầu và trong lúc chờ lâu, dọn bộ đếm khi yêu cầu kết thúc
export function startFitRoutine(show: (move: FitMove) => void): () => void {
  let index = nextStart;
  nextStart = (nextStart + 1) % moves.length;
  // nnkienn: chuyển sang bài kế tiếp và quay về đầu sau bài cuối
  function advance() {
    show(moves[index]);
    index = (index + 1) % moves.length;
  }
  advance();
  const timer = setInterval(advance, moveMs);
  return () => clearInterval(timer);
}
