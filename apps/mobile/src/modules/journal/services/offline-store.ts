import { mobileSets } from "@/modules/workout/hooks/use-pending-sets";
import { clearLocalWorkout } from "../../../../../web/src/modules/workout/set-queue";
import { Directory, File, Paths } from "expo-file-system";
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { shiftCalendarDay, type Dish, type DraftItem, type MealWarning, type components } from "@nyxara-fit/shared";

import { photosToRemove } from "./photo-retention";

type Catalog = components["schemas"]["DishCatalogExport"];
type MealDay = components["schemas"]["DailyMeals" | "MealHistoryDay"];
type MealQuery = Pick<components["schemas"]["MealSelectionInput"], "day" | "meal_type">;
type Profile = Pick<components["schemas"]["ProfileResponse"], "ui_mode"> & { timezone: string };

type Selection = Omit<components["schemas"]["MealSelectionInput"], "items"> & { items: Exclude<DraftItem, { source: "ai_estimate" | "recipe" }>[] };
type QueueMeal = { kind: "meal"; body: Selection; name: string; calories: number | null };
type QueueRepeat = { kind: "repeat"; body: components["schemas"]["RepeatMealInput"]; meal: components["schemas"]["Meal"] };
type QueuePhoto = { kind: "photo"; query: MealQuery; file: string };
type QueueReview = { kind: "review"; result: components["schemas"]["MealLog"] };
type QueueData = QueueMeal | QueueRepeat | QueuePhoto | QueueReview | { kind: "expired" } | { kind: "photoError" };
export type QueueEntry = { id: string; created: number; blocked?: boolean; warnings?: MealWarning[]; data: QueueData };
const photos = new Directory(Paths.cache, "fit-journal-photos");
let opening: Promise<SQLiteDatabase> | undefined;

// nnkienn: kho chung có phiên bản, nhật ký và hàng đợi được phân vùng theo hồ sơ
function database() {
  opening ??= openDatabaseAsync("fit-nutrition.db").then(async db => {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS catalog (slot INTEGER PRIMARY KEY, version TEXT, payload TEXT);
      CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, payload TEXT);
      CREATE TABLE IF NOT EXISTS journal (profile TEXT, day TEXT, payload TEXT, PRIMARY KEY (profile, day));
      CREATE TABLE IF NOT EXISTS queue (profile TEXT, id TEXT, created INTEGER, payload TEXT, PRIMARY KEY (profile, id));
    `);
    return db;
  }).catch(failure => {
    opening = undefined;
    throw failure;
  });
  return opening;
}

// nnkienn: dùng tên tương đối để hàng đợi còn trỏ đúng sau khi app khởi động lại
export function photoFile(name: string) {
  return new File(photos, name);
}

// nnkienn: giữ ảnh đã nén trong cache riêng của Nhật ký
export function journalPhoto(name: string, source: File) {
  photos.create({ idempotent: true, intermediates: true });
  const target = photoFile(name);
  source.move(target);
  return target;
}

// nnkienn: xóa ngay ảnh khi không còn được một tác vụ sử dụng
export function deletePhoto(file: File) {
  if (file.exists) file.delete();
}

// nnkienn: đổi ngày offline theo múi giờ hồ sơ đã lấy từ backend
export function offlineDay(timezone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  return ["year", "month", "day"].map(key => parts.find(part => part.type === key)?.value).join("-");
}

// nnkienn: chỉ thay kho cục bộ khi phiên bản do backend phát hành thay đổi
export async function saveCatalog(catalog: Catalog) {
  const db = await database();
  await db.runAsync(`
    INSERT INTO catalog VALUES (1, ?, ?) ON CONFLICT(slot) DO UPDATE SET
    version = excluded.version, payload = excluded.payload WHERE catalog.version <> excluded.version
  `, catalog.version, JSON.stringify(catalog));
}

// nnkienn: tải kho đã được backend tính đủ mọi cỡ và đơn vị
export async function readCatalog(): Promise<Catalog | undefined> {
  const row = await (await database()).getFirstAsync<{ payload: string }>("SELECT payload FROM catalog WHERE slot = 1");
  return row ? JSON.parse(row.payload) : undefined;
}

// nnkienn: tìm theo từ khóa bỏ dấu trong kho tải sẵn
function searchKey(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").trim();
}

// nnkienn: tìm trong tên và biệt danh mà backend gửi trong kho offline
export function searchOfflineDishes(dishes: Dish[], query: string) {
  const words = searchKey(query).split(/\s+/);
  return dishes.filter(item => [item.name_vi, ...item.aliases].some(name =>
    words.every(word => searchKey(name).includes(word))));
}

// nnkienn: nhớ chế độ và múi giờ để vào đúng Nhật ký khi mất mạng
export async function saveOfflineProfile(id: string, profile: Profile) {
  await (await database()).runAsync("INSERT OR REPLACE INTO profiles VALUES (?, ?)", id, JSON.stringify(profile));
}

// nnkienn: đọc cấu hình offline của phiên hiện tại
export async function readOfflineProfile(id: string): Promise<Profile | undefined> {
  const row = await (await database()).getFirstAsync<{ payload: string }>("SELECT payload FROM profiles WHERE id = ?", id);
  return row ? JSON.parse(row.payload) : undefined;
}

// nnkienn: giữ bữa đã ghi cho thao tác Ăn lại, dọn dữ liệu ngày quá cũ
export async function saveOfflineDay(profile: string, day: MealDay, today: string) {
  const db = await database();
  await db.runAsync("INSERT OR REPLACE INTO journal VALUES (?, ?, ?)", profile, day.day, JSON.stringify(day));
  await db.runAsync("DELETE FROM journal WHERE profile = ? AND day < ?", profile, shiftCalendarDay(today, -7));
}

// nnkienn: trả đúng bản chụp của ngày người dùng đang xem
export async function readOfflineDay(profile: string, day: string): Promise<MealDay | undefined> {
  const row = await (await database()).getFirstAsync<{ payload: string }>(
    "SELECT payload FROM journal WHERE profile = ? AND day = ?", profile, day,
  );
  return row ? JSON.parse(row.payload) : undefined;
}

// nnkienn: giữ thứ tự ghi kể cả nhiều tác vụ tạo trong cùng mili giây
export async function readQueue(profile: string): Promise<QueueEntry[]> {
  const rows = await (await database()).getAllAsync<{ payload: string }>(
    "SELECT payload FROM queue WHERE profile = ? ORDER BY created, rowid", profile,
  );
  return rows.map(row => JSON.parse(row.payload));
}

// nnkienn: phân biệt ghi mới với thay đổi trạng thái để giữ thứ tự và mã lần ghi
export async function putQueue(profile: string, entry: QueueEntry) {
  await (await database()).runAsync(`
    INSERT INTO queue VALUES (?, ?, ?, ?) ON CONFLICT(profile, id) DO UPDATE SET payload = excluded.payload
  `, profile, entry.id, entry.created, JSON.stringify(entry));
}

// nnkienn: xóa tác vụ hoặc bản xem trước theo đúng hồ sơ đang dùng
export async function removeQueue(profile: string, entry: QueueEntry) {
  await (await database()).runAsync("DELETE FROM queue WHERE profile = ? AND id = ?", profile, entry.id);
  if (entry.data.kind === "photo") deletePhoto(photoFile(entry.data.file));
}

// nnkienn: loại ảnh hết hạn, vượt trần hoặc đã bị hệ điều hành dọn cache
export async function prunePhotos(profile: string) {
  const queued = (await readQueue(profile)).filter((entry): entry is QueueEntry & { data: QueuePhoto } => entry.data.kind === "photo");
  const expired = new Set(photosToRemove(queued.map(entry => ({
    id: entry.id, created: entry.created, exists: photoFile(entry.data.file).exists,
  })), Date.now()));
  if (!expired.size) return;
  await putQueue(profile, { id: "expired", created: Date.now(), data: { kind: "expired" } });
  for (const entry of queued) if (expired.has(entry.id)) await removeQueue(profile, entry);
}

// nnkienn: dọn ảnh nén còn sót từ lần app bị đóng giữa lúc xử lý
export async function cleanPhotoCache() {
  const db = await database();
  const profiles = await db.getAllAsync<{ profile: string }>("SELECT DISTINCT profile FROM queue");
  for (const row of profiles) await prunePhotos(row.profile);
  const rows = await db.getAllAsync<{ payload: string }>("SELECT payload FROM queue");
  const entries = rows.map(row => JSON.parse(row.payload) as QueueEntry);
  const owned = new Set(entries.flatMap(entry => entry.data.kind === "photo" ? [entry.data.file] : []));
  if (photos.exists) for (const file of photos.list()) {
    if (file instanceof File && !owned.has(file.name)) deletePhoto(file);
  }
  const temporaries = new Directory(Paths.cache, "ImageManipulator");
  if (temporaries.exists) for (const file of temporaries.list()) {
    if (file instanceof File) deletePhoto(file);
  }
}

// nnkienn: bỏ bản chụp và hàng đợi của hồ sơ khi rời tài khoản
export async function clearOfflineProfile(profile: string) {
  clearLocalWorkout(mobileSets, profile);
  const queue = await readQueue(profile);
  const db = await database();
  await db.withExclusiveTransactionAsync(async transaction => {
    await transaction.runAsync("DELETE FROM queue WHERE profile = ?", profile);
    await transaction.runAsync("DELETE FROM journal WHERE profile = ?", profile);
    await transaction.runAsync("DELETE FROM profiles WHERE id = ?", profile);
  });
  for (const entry of queue) if (entry.data.kind === "photo") deletePhoto(photoFile(entry.data.file));
}
