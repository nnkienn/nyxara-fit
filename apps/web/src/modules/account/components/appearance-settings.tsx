"use client";

import { useEffect, useState } from "react";
import { appearanceKey, appearanceModes, defaultAppearance, parseAppearance, type Appearance } from "@nyxara-fit/shared";
import { useFitCopy } from "@/i18n/copy";

// nnkienn: tùy chỉnh màu và chế độ hiển thị từ cài đặt chung trên web
export function AppearanceSettings() {
  const { t } = useFitCopy();
  const [value, setValue] = useState(defaultAppearance);
  const [error, setError] = useState(false);

  useEffect(() => {
    // nnkienn: đồng bộ các điều khiển khi thiết bị khôi phục lựa chọn hoặc tab khác đổi
    function readAppearance() {
      try { setValue(parseAppearance(localStorage.getItem(appearanceKey))); }
      catch { setError(true); }
    }
    readAppearance();
    window.addEventListener("storage", readAppearance);
    return () => window.removeEventListener("storage", readAppearance);
  }, []);

  // nnkienn: lưu và áp dụng lựa chọn cho mọi route trong cửa sổ hiện tại
  function change(next: Appearance) {
    try {
      localStorage.setItem(appearanceKey, next.mode);
      document.documentElement.dataset.fitMode = next.mode;
      setValue(next);
      setError(false);
    } catch { setError(true); }
  }

  return <div className="fit-appearance">
    <header><h3>{t.settings.colors}</h3><p className="muted">{t.settings.appearanceDevice}</p></header>
    <fieldset>
      <legend>{t.settings.colorMode}</legend>
      <div>{appearanceModes.map(mode => <label key={mode}>
        <input type="radio" name="fit-appearance-mode" checked={value.mode === mode} onChange={() => change({ ...value, mode })} />
        {t.settings.colorModes[mode]}
      </label>)}</div>
    </fieldset>
    {error && <p className="notice alert" role="alert">{t.error}</p>}
  </div>;
}
