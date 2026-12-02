<div align="center">
  <h1>⚡ VortexSys</h1>
  <p><strong>Next-Gen Windows Task Manager & Raw NTFS ($MFT) Disk Space Analyzer</strong></p>
  <p><strong>Сверхбыстрый диспетчер задач и анализатор дисков для Windows</strong></p>

  <p>
    <img src="https://shields.io" alt="Platform" />
    <img src="https://shields.io" alt="Rust" />
    <img src="https://shields.io" alt="Tauri" />
    <img src="https://shields.io" alt="Size" />
  </p>

  <p>
    <a href="#-english">English</a> •
    <a href="#-русский">Русский</a> •
    <a href="https://github.com">Download / Скачать</a> •
    <a href="https://github.io">Website / Сайт</a>
  </p>
</div>

---

## 🇬🇧 English

**VortexSys** is a lightweight native desktop utility for Windows that combines a real-time **Task Manager** with a **WizTree-style NTFS Disk Space Analyzer**.

### ✨ Key Features
* **⚡ Raw NTFS `$MFT` Engine:** Directly parses the NTFS Master File Table from the volume without slow folder traversal. Subsequent directory navigation runs in **0 ms** from RAM cache.
* **📊 Real-Time System Telemetry:** Live CPU & RAM sparkline charts, per-thread load bars, executable file paths, and instant process termination.
* **🗺️ Interactive Treemap & Top 30 Files:** Visual space allocation blocks and an instant list of the 30 largest files on any drive with one-click Explorer reveal.
* **🌐 Bilingual UI:** Instant one-click switching between **English** and **Russian**.

### 📥 Installation
Download the latest release from the **[Releases](https://github.com)** page:
* **`VortexSys.exe`** — Standalone portable executable (22.5 MB).
* **`VortexSys_1.0.0_x64-setup.exe`** — Standard Windows NSIS installer (4.22 MB).

> **Note:** Run VortexSys as **Administrator** to allow direct raw volume reading (`\\.\C:`) for the ultra-fast NTFS `$MFT` scanner.

---

## 🇷🇺 Русский

**VortexSys** — это быстрая нативная утилита для Windows, объединяющая **Диспетчер задач** с живыми графиками и **анализатор дискового пространства уровня WizTree**.

### ✨ Основные возможности
* **⚡ Прямое чтение NTFS `$MFT`:** Считывает главную файловую таблицу напрямую с тома без медленного обхода папок. Дальнейшая навигация по папкам работает за **0 мс** из кэша в оперативной памяти.
* **📊 Мониторинг в реальном времени:** Живые графики нагрузки CPU и RAM, загрузка каждого логического потока процессора, пути запуска `.exe` и снятие зависших процессов.
* **🗺️ Интерактивная Treemap-карта и Топ-30 файлов:** Наглядная карта занятого места на диске и список 30 самых тяжёлых файлов с открытием в Проводнике в один клик.
* **🌐 Двуязычный интерфейс:** Мгновенное переключение между **Русским** и **Английским** языками прямо в шапке программы.

### 📥 Установка и запуск
Скачайте актуальную версию на странице **[Releases](https://github.com)**:
* **`VortexSys.exe`** — Портативная версия (22.5 МБ), не требует установки.
* **`VortexSys_1.0.0_x64-setup.exe`** — Стандартный установщик Windows (4.22 МБ).

> **Совет:** Для работы сверхбыстрого сканера NTFS (`$MFT`) запускайте VortexSys **от имени администратора** (Windows требует повышенных прав для прямого чтения таблицы тома).
