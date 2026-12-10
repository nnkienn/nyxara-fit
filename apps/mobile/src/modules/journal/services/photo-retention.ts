const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
const maxPhotos = 20;

// nnkienn: giữ tối đa 20 ảnh còn dùng được, ưu tiên ảnh mới nhất
export function photosToRemove(
  oldestFirst: readonly { id: string; created: number; exists: boolean }[],
  now: number,
) {
  const usable = oldestFirst.filter(photo => photo.exists && photo.created > now - maxAgeMs);
  const keep = new Set(usable.slice(-maxPhotos).map(photo => photo.id));
  return oldestFirst.filter(photo => !keep.has(photo.id)).map(photo => photo.id);
}
