"use client";

import { useEffect, useState } from "react";
import { appearanceKey, appearanceModes, defaultAppearance, parseAppearance, type AppearanceMode } from "@nyxara-fit/shared";
import { useFitCopy } from "@/i18n/copy";
import { HeaderDropdown } from "./header-dropdown";
import { NavIcon } from "./nav-icon";

const modeIcons = { system: "system", light: "appearance", dark: "moon" } as const;

// nnkienn: chọn giao diện web trước khi đăng nhập hoặc trong cài đặt tài khoản
export function AppearanceControl({ compact = false }: { compact?: boolean }) {
  const { t } = useFitCopy();
  const [value, setValue] = useState(defaultAppearance);
  const [error, setError] = useState(false);

  useEffect(() => {
    // nnkienn: đồng bộ các điều khiển khi thiết bị khôi phục lựa chọn hoặc tab khác đổi
    function readAppearance(event?: StorageEvent) {
      if (event && event.key !== appearanceKey && event.key !== null) return;
      try { setValue(parseAppearance(localStorage.getItem(appearanceKey))); }
      catch { setError(true); }
    }
    readAppearance();
    window.addEventListener("storage", readAppearance);
    return () => window.removeEventListener("storage", readAppearance);
  }, []);

  // nnkienn: lưu và áp dụng lựa chọn cho mọi route trong cửa sổ hiện tại
  function change(mode: AppearanceMode) {
    try {
      localStorage.setItem(appearanceKey, mode);
      document.documentElement.dataset.fitMode = mode;
      setValue({ mode });
      setError(false);
      return true;
    } catch {
      setError(true);
      return false;
    }
  }

  if (compact) return <HeaderDropdown label={`${t.settings.colorMode} (${t.settings.colorModes[value.mode]})`}
    trigger={<NavIcon name={modeIcons[value.mode]} />}>
    {close => <>
      {appearanceModes.map(mode => <button key={mode} type="button" className="header-dropdown-option"
        aria-pressed={mode === value.mode} onClick={() => { if (change(mode)) close(); }}>
        <NavIcon name={modeIcons[mode]} />
        <span>{t.settings.colorModes[mode]}</span>
        {mode === value.mode && <NavIcon name="check" />}
      </button>)}
      {error && <p className="notice alert" role="alert">{t.error}</p>}
    </>}
  </HeaderDropdown>;

  return <div className="fit-appearance">
    <header><h3>{t.settings.colors}</h3><p className="muted">{t.settings.appearanceDevice}</p></header>
    <fieldset>
      <legend>{t.settings.colorMode}</legend>
      <div>{appearanceModes.map(mode => <label key={mode}>
        <input type="radio" name="fit-appearance-mode" checked={value.mode === mode} onChange={() => change(mode)} />
        {t.settings.colorModes[mode]}
      </label>)}</div>
    </fieldset>
    {error && <p className="notice alert" role="alert">{t.error}</p>}
  </div>;
}
