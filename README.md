<div align="center">
  <h1>⚡ VortexSys v2.2.1</h1>
  <p><strong>Ultra-Fast Windows System Engine: Task Manager, Raw NTFS ($MFT) Disk Analyzer, Hardware Specs, Junk Cleaner & Network Radar</strong></p>
  <p><strong>Сверхбыстрый системный комбайн для Windows: Диспетчер задач, NTFS ($MFT) анализатор дисков, Комплектующие ПК, Очистка мусора и Радар сети</strong></p>

  <p>
    <img src="https://shields.io" alt="Platform" />
    <img src="https://shields.io" alt="Rust" />
    <img src="https://shields.io" alt="Tauri" />
    <img src="https://shields.io" alt="Languages" />
    <img src="https://shields.io" alt="Total Downloads" />
  </p>

  <p>
    <a href="#-english">🇬🇧 English</a> •
    <a href="#-русский">🇷🇺 Русский</a> •
    <a href="https://dani4kayt.github.io/VortexSys/">🌐 Official Website</a> •
    <a href="https://github.com/Dani4kaYT/VortexSys/releases/tag/2.2.1">📦 Download Latest Release</a>
  </p>
</div>

---

### 📸 Screenshots / Скриншоты интерфейса

| Task Manager & Live Telemetry | NTFS `$MFT` Disk Analyzer & Treemap |
| :---: | :---: |
| <img src="screen-processes.png" alt="Task Manager" width="420" /> | <img src="screen-disk.png" alt="Disk Analyzer" width="420" /> |

| Hardware Specs (64-bit VRAM) | Ping Radar, IP Flags & Speedtest |
| :---: | :---: |
| <img src="screen-hardware.png" alt="Hardware Specs" width="420" /> | <img src="screen-tools.png" alt="Network Radar & Speedtest" width="420" /> |

---

## 🇬🇧 English

**VortexSys** is a lightweight, native all-in-one system utility for Windows built with **Rust**, **Tauri v2**, and **React** — combining the best features of *Process Explorer*, *WizTree*, *CPU-Z*, and *BleachBit* in a single ~10 MB app.

### ✨ Key Features
* **📊 Real-Time Task Manager & Network Monitor:** Live CPU, RAM, per-thread load bars, and Download/Upload network speed sparklines (`KB/s` / `MB/s`).
* **⚡ Raw NTFS `$MFT` Disk Analyzer:** Direct Master File Table volume parsing (`\\.\C:`) with `0 ms` RAM-cached folder navigation, interactive Treemap, Top-30 largest files, and safe deletion with preview.
* **🖥️ Hardware Specifications:** Full PC build summary — CPU model & cores, GPU with accurate 64-bit VRAM detection, RAM capacity & speed, motherboard, BIOS, storage drives, and one-click clipboard copy.
* **🧹 Smart Junk Cleaner with Preview:** Inspect exact file lists before deleting `%TEMP%`, `Windows\Temp`, Windows Update download cache, and CrashDumps.
* **🌐 Ping Radar, IP Country Flags & Built-in Speedtest:** Live latency check (`ms`) for Cloudflare, Google, Steam, and Discord, one-click download Speedtest (`Mbps`), plus Local & Public IP copy with automatic offline SVG country flags.
* **🛡️ Startup & Security Radar:** Scans Windows Registry (`HKCU/HKLM Run`) and Startup folder, flagging suspicious scripts and broken shortcuts.
* **📌 Windows System Tray & Quick Tools:** Minimizes smoothly to the Windows System Tray on close, plus one-click DNS flush, Explorer restart, Task Scheduler, Services, Registry Editor, System Info, and **RU / EN / ES** localization.

### 📥 Downloads

| Package | Description | Download |
| :--- | :--- | :--- |
| **Portable (`.exe`)** | Standalone executable — no installation required | [Download from Releases](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.2.1) |
| **Installer (NSIS)** | Standard Windows installer with Desktop & Start Menu shortcuts | [Download from Releases](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.2.1) |
| **Windows Package (MSI)** | Official `.msi` installer package for Windows Installer | [Download from Releases](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.2.1) |

> [!IMPORTANT]
> Run **VortexSys** as **Administrator** to enable direct raw NTFS (`$MFT`) volume parsing and full system cache cleanup.

> [!NOTE]
> **Windows SmartScreen Notice:** Because **VortexSys** is a free, independent open-source project without a paid commercial EV certificate, Windows SmartScreen may show a warning on first launch (*More info → Run anyway*). You can inspect the complete Rust & React source code right in this repository or build it yourself.

---

## 🇷🇺 Русский

**VortexSys** — быстрый нативный системный комбайн для Windows на базе **Rust**, **Tauri v2** и **React**, объединяющий возможности *Диспетчера задач*, *WizTree*, *CPU-Z* и *очистки системы* в одном лёгком приложении.

### ✨ Основные возможности
* **📊 Живой Диспетчер задач и мониторинг Сети:** Графики CPU, RAM, нагрузка каждого логического потока и скорость скачивания/отдачи интернета (`КБ/с` / `МБ/с`).
* **⚡ Прямой анализатор дисков NTFS `$MFT`:** Мгновенное чтение файловой таблицы тома (`\\.\C:`), навигация по папкам за `0 мс` из RAM-кэша, карта Treemap, Топ-30 тяжёлых файлов и безопасное удаление с предпросмотром.
* **🖥️ Комплектующие ПК:** Подробная сводка о железе — процессор, видеокарта с точным 64-битным определением VRAM, объём и частота ОЗУ, материнская плата, BIOS, накопители и копирование конфига в один клик.
* **🧹 Умная очистка мусора с предпросмотром:** Просмотр точного списка файлов перед удалением `%TEMP%`, `Windows\Temp`, кэша Центра обновлений Windows и дампов сбоев.
* **🌐 Радар Пинга, флаги IP и встроенный Speedtest:** Замер задержки (`мс`) до Cloudflare, Google, Steam и Discord, тест скорости скачивания (`Мбит/с`), а также копирование локального и внешнего IP с автоматическим SVG-флагом страны.
* **🛡️ Автозагрузка и Радар безопасности:** Проверка реестра (`HKCU/HKLM Run`) и папки автозагрузки на подозрительные скрипты и битые ярлыки.
* **📌 Системный трей и быстрые утилиты:** Сворачивание в системный трей Windows при закрытии окна, сброс DNS, перезапуск Проводника, Планировщик, Службы, Реестр, Сведения о системе и 3 языка (**RU / EN / ES**).

### 📥 Скачать

| Вариант | Описание | Ссылка |
| :--- | :--- | :--- |
| **Portable (`.exe`)** | Портативная версия — запускается сразу без установки | [Скачать в Releases](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.2.1) |
| **Установщик (NSIS)** | Стандартный установщик с ярлыком на Рабочий стол и в «Пуск» | [Скачать в Releases](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.2.1) |
| **Пакет Windows (MSI)** | Официальный установочный пакет `.msi` | [Скачать в Releases](https://github.com/Dani4kaYT/VortexSys/releases/tag/2.2.1m) |

> [!IMPORTANT]
> Запускайте **VortexSys** от имени **администратора**, чтобы работали сверхбыстрое прямое чтение таблицы NTFS (`$MFT`) и полная очистка системного кэша.

> [!NOTE]
> **Про предупреждение Windows SmartScreen:** Поскольку **VortexSys** — бесплатный независимый проект с открытым исходным кодом без платной коммерческой цифровой подписи, при первом запуске Windows может показать окно защиты (*Подробнее → Выполнить в любом случае*). Весь исходный код полностью открыт в этом репозитории и доступен для проверки и самостоятельной сборки.
