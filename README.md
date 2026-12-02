<div align="center">
  <h1>⚡ VortexSys v2.1.0</h1>
  <p><strong>Next-Gen Windows System Engine: Task Manager, Raw NTFS ($MFT) Disk Analyzer, Hardware Specs, Junk Cleaner & Startup Radar</strong></p>
  <p><strong>Системный комбайн для Windows: Диспетчер задач, NTFS ($MFT) анализатор дисков, Комплектующие ПК, Очистка мусора и Радар автозагрузки</strong></p>

  <p>
    <img src="https://shields.io" alt="Platform" />
    <img src="https://shields.io" alt="Rust" />
    <img src="https://shields.io" alt="Tauri" />
    <img src="https://shields.io" alt="License" />
  </p>

  <p>
    <a href="#-english">🇬🇧 English</a> •
    <a href="#-русский">🇷🇺 Русский</a> •
    <a href="https://dani4kayt.github.io/VortexSys/">🌐 Website / Сайт</a> •
    <a href="https://github.com/Dani4kaYT/VortexSys/releases/tag/2.1.0">📦 Releases v2.1.0</a>
  </p>
</div>

---

## 🇬🇧 English

**VortexSys** is a fast, lightweight native desktop utility for Windows built with **Rust**, **Tauri v2**, and **React**.

### ✨ Key Features
* **📊 Real-Time Task Manager & Network Monitor:** Live CPU, RAM, per-thread load bars, and Download/Upload network speed sparklines (`KB/s` / `MB/s`).
* **⚡ Raw NTFS `$MFT` Disk Analyzer:** Direct Master File Table volume parsing with `0 ms` RAM-cached folder navigation, interactive Treemap, Top-30 largest files, and safe file deletion.
* **🖥️ Hardware Specifications:** Full PC build summary — CPU model & cores, GPU with accurate 64-bit VRAM detection, RAM capacity & speed, motherboard, BIOS, storage drives, and one-click clipboard copy.
* **🧹 Smart Junk Cleaner:** One-click scanning and cleanup for `%TEMP%`, `Windows\Temp`, Windows Update download cache, and CrashDumps.
* **🛡️ Startup & Security Radar:** Scans Windows Registry (`HKCU/HKLM Run`) and Startup folder, flagging suspicious scripts and broken shortcuts.
* **🛠️ Windows Quick Tools:** One-click DNS cache flush, Windows Explorer restart, Task Scheduler, Services, Registry Editor, and System Information.

### 📥 Downloads (v2.1.0)

| Package | Description | Download |
| :--- | :--- | :--- |
| **Portable (`.exe`)** | Standalone executable — no installation required | [Download VortexSys.exe](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.1.0) |
| **Installer (NSIS)** | Standard Windows installer with Desktop & Start Menu shortcuts | [Download Setup (.exe)](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.1.0) |
| **Windows Package (MSI)** | Official `.msi` installer package for Windows Installer | [Download MSI (.msi)](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.1.0) |

> [!IMPORTANT]
> Run **VortexSys** as **Administrator** to enable direct raw NTFS (`$MFT`) volume parsing and full system cache cleanup.

---

## 🇷🇺 Русский

**VortexSys** — быстрая нативная утилита для Windows на базе **Rust**, **Tauri v2** и **React**.

### ✨ Основные возможности
* **📊 Живой Диспетчер задач и мониторинг Сети:** Графики CPU, RAM, нагрузка каждого логического потока и скорость скачивания/отдачи интернета (`КБ/с` / `МБ/с`).
* **⚡ Прямой анализатор дисков NTFS `$MFT`:** Мгновенное чтение файловой таблицы тома, навигация по папкам за `0 мс` из RAM-кэша, карта Treemap, Топ-30 тяжёлых файлов и безопасное удаление.
* **🖥️ Комплектующие ПК:** Подробная сводка о железе — процессор, видеокарта с точным 64-битным определением VRAM, объём и частота ОЗУ, материнская плата, BIOS, накопители и копирование конфига в один клик.
* **🧹 Умная очистка мусора:** Поиск и удаление `%TEMP%`, `Windows\Temp`, кэша Центра обновлений Windows и дампов сбоев.
* **🛡️ Автозагрузка и Радар безопасности:** Проверка реестра (`HKCU/HKLM Run`) и папки автозагрузки на подозрительные скрипты и битые ярлыки.
* **🛠️ Быстрые инструменты Windows:** Сброс DNS-кэша, перезапуск Проводника, Планировщик заданий, Службы, Редактор реестра и Сведения о системе.

### 📥 Скачать (v2.1.0)

| Вариант | Описание | Ссылка |
| :--- | :--- | :--- |
| **Portable (`.exe`)** | Портативная версия — запускается сразу без установки | [Скачать VortexSys.exe](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.1.0) |
| **Установщик (NSIS)** | Стандартный установщик с ярлыком на Рабочий стол и в «Пуск» | [Скачать установщик (.exe)](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.1.0) |
| **Пакет Windows (MSI)** | Официальный установочный пакет `.msi` | [Скачать MSI (.msi)](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.1.0) |

> [!IMPORTANT]
> Запускайте **VortexSys** от имени **администратора**, чтобы работали сверхбыстрое прямое чтение таблицы NTFS (`$MFT`) и полная очистка системного кэша.
