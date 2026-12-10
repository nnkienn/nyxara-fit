const navigationPaths = {
  today: "M4 10.5 12 4l8 6.5V20H4z M9 20v-7h6v7",
  workout: "M7 6v12m10-12v12M4 9v6m16-6v6M7 12h10M2 12h2m16 0h2",
  journal: "M5 4h14v16H5z M8 4v16m3-11h5m-5 4h5",
  plus: "M12 5v14M5 12h14",
  camera: "M3 7h4l2-3h6l2 3h4v13H3z M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  meal: "M4 20h4L19 9l-4-4L4 16z",
  water: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
  weight: "M4 4h16v16H4z M9 9l3 3 3-3",
  play: "M7 4v16l13-8z",
  pause: "M9 5v14m6-14v14",
  forward: "m9 5 7 7-7 7",
  arrowRight: "M4 12h15m-6-6 6 6-6 6",
  back: "m14 5-7 7 7 7",
  history: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  calendar: "M4 6h16v15H4zM4 10h16M8 3v5m8-5v5",
  plate: "M3 3v6a3 3 0 0 0 6 0V3M6 3v18M16 14h4V3c-3 2-4 6-4 11zm4 0v7",
  bowl: "M5 11h14a7 7 0 0 1-14 0zM9 7c0-2 3-2 3-4M13 7c0-2 3-2 3-4",
  menu: "M4 6h16M4 12h16M4 18h16",
  coach: "M14 5H7a4 4 0 0 0-4 4v4a4 4 0 0 0 4 4h1v4l5-4h3a4 4 0 0 0 4-4v-2M19 2v6m-3-3h6M8 10h5m-5 3h3",
  close: "m6 6 12 12M18 6 6 18",
  check: "m5 12 4 4L19 6",
  flame: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1.5 1 2.5 2.5 3 4 .5-2.5.5-4.5 0-7z",
  up: "M12 20V5m-6 6 6-6 6 6",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0z",
  eyeOff: "m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.3 5.4A11.5 11.5 0 0 1 22 12a13 13 0 0 1-3 3.8M6.3 6.3A14.1 14.1 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 4.5-1.2",
  appearance: "M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0z",
  moon: "M20.8 14.1A8.9 8.9 0 0 1 9.9 3.2 9 9 0 1 0 20.8 14.1Z",
  system: "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm8 13v4m-4 0h8",
  globe: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18m-9-9c2.3 2.5 3.5 5.5 3.5 9s-1.2 6.5-3.5 9c-2.3-2.5-3.5-5.5-3.5-9S9.7 5.5 12 3Z",
  qr: "M3 3h6v6H3z M15 3h6v6h-6z M3 15h6v6H3z M15 15h3v3h3v3m-6 0h1m5-6v-2",
  chevronDown: "m5 9 7 7 7-7",
  down: "M12 4v15m-6-6 6 6 6-6",
  account: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
} as const;

// nnkienn: biểu tượng đi kèm nhãn tác vụ trên thanh ứng dụng
export function NavIcon({ name }: { name: keyof typeof navigationPaths }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={navigationPaths[name]} /></svg>;
}
