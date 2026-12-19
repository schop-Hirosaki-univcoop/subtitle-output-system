// copyright-years.mjs: フッターの著作権表記の年（vite.config.js がビルドのときに各ページへ入れる）。
const COPYRIGHT_START_YEAR = 2025;

/** 公開を始めた 2025 年から、ビルドした年まで（例: 2025 - 2026） */
export function copyrightYears(currentYear = new Date().getFullYear()) {
  return currentYear > COPYRIGHT_START_YEAR ? `${COPYRIGHT_START_YEAR} - ${currentYear}` : String(COPYRIGHT_START_YEAR);
}
