// nnkienn: nhận mã một lần từ liên kết hồ sơ do Nyxara Fit phát hành
export function managedQrToken(hash: string): string | undefined {
  const token = new URLSearchParams(hash.slice(1)).get("code");
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

// nnkienn: chỉ đọc mã trong QR đăng nhập, không mở trang hoặc gửi dữ liệu đến địa chỉ trong ảnh
export function readManagedQr(value: string): string | undefined {
  try {
    const url = new URL(value);
    const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol === "https:" || local) && ["/managed-login", "/en/managed-login"].includes(url.pathname)) {
      return managedQrToken(url.hash);
    }
  } catch {
    return undefined;
  }
}
