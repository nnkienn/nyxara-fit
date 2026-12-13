"use client";

import { useEffect } from "react";

export const inviteKey = "nyxara-fit.invite";

// nnkienn: giữ mã trong đúng tab qua bước đăng ký và chuyển hướng OAuth
export function captureInvite() {
  const code = new URLSearchParams(window.location.search).get("invite");
  if (code !== null) {
    if (code) sessionStorage.setItem(inviteKey, code);
    else sessionStorage.removeItem(inviteKey);
  }
}

// nnkienn: đọc link mời trên trang giới thiệu tĩnh
export function InviteCapture() {
  useEffect(captureInvite, []);
  return null;
}
