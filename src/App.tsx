import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  HardDrive,
  Cpu,
  MemoryStick,
  Search,
  Trash2,
  FolderOpen,
  ArrowUpDown,
  ChevronRight,
  ArrowLeft,
  FileText,
  Folder,
  RefreshCw,
  Layers,
  Zap,
  Globe,
  Volume2,
  VolumeX,
  Wifi,
  ShieldAlert,
  ShieldCheck,
  Palette,
  Power,
  Monitor,
  Sparkles,
  Wrench,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  Eye,
  X,
} from "lucide-react";

interface ProcessInfo {
  pid: number;
  name: string;
  cpu_usage: number;
  memory_mb: number;
  exe_path: string;
  status: string;
}

interface DiskInfo {
  name: string;
  mount_point: string;
  total_gb: number;
  available_gb: number;
  file_system: string;
}

interface SystemStats {
  total_cpu: number;
  cpu_cores: number[];
  total_memory_gb: number;
  used_memory_gb: number;
  net_rx_kbps: number;
  net_tx_kbps: number;
  uptime_sec: number;
  host_name: string;
  os_version: string;
  processes: ProcessInfo[];
  disks: DiskInfo[];
}

interface FileNode {
  name: string;
  path: string;
  size: number;
  is_dir: boolean;
  files_count: number;
}

interface ScanResult {
  root_path: string;
  engine: string;
  total_size: number;
  total_files: number;
  total_dirs: number;
  duration_ms: number;
  children: FileNode[];
  top_files: FileNode[];
}

interface StartupItem {
  id: string;
  name: string;
  command: string;
  source: string;
  reg_key: string;
  status_type: "clean" | "suspicious" | "broken";
}

interface JunkCategory {
  id: string;
  name_ru: string;
  name_en: string;
  path: string;
  size_bytes: number;
  files_count: number;
}

interface HardwareSpecs {
  cpu_brand: string;
  cpu_cores_phys: number;
  cpu_threads: number;
  cpu_freq_mhz: number;
  gpu_name: string;
  gpu_vram_gb: number;
  ram_total_gb: number;
  ram_speed_mhz: string;
  motherboard: string;
  bios_version: string;
  os_name: string;
  host_name: string;
}

interface DeleteModalState {
  title: string;
  subtitle: string;
  items: FileNode[];
  totalSize: number;
  confirmLabel: string;
  isPreviewOnly?: boolean;
  onConfirm?: () => Promise<void>;
}

interface NetworkDiagnostics {
  local_ip: string;
  public_ip: string;
  country_code: string;
  country_name: string;
  targets: { name: string; host: string; ping_ms: number }[];
}

type Lang = "ru" | "en" | "es";
type SoundType = "click" | "scan" | "done" | "kill";
type ThemeId = "cyan" | "emerald" | "crimson";
type TabId = "processes" | "disk" | "hardware" | "cleaner" | "startup" | "tools";

const THEMES: Record<
  ThemeId,
  {
    name: string;
    dot: string;
    accentText: string;
    accentBg: string;
    accentBorder: string;
    activeTab: string;
    primaryBtn: string;
    barFill: string;
    sparkCpu: string;
    sparkRam: string;
    sparkNet: string;
  }
> = {
  cyan: {
    name: "Cyber Cyan",
    dot: "bg-cyan-400",
    accentText: "text-cyan-400",
    accentBg: "bg-cyan-500/15",
    accentBorder: "border-cyan-500/40",
    activeTab: "bg-cyan-600/15 text-cyan-300 border border-cyan-500/35 shadow-sm",
    primaryBtn: "bg-cyan-600 hover:bg-cyan-500 text-white",
    barFill: "bg-cyan-500",
    sparkCpu: "#6366f1",
    sparkRam: "#06b6d4",
    sparkNet: "#10b981",
  },
  emerald: {
    name: "Matrix Emerald",
    dot: "bg-emerald-400",
    accentText: "text-emerald-400",
    accentBg: "bg-emerald-500/15",
    accentBorder: "border-emerald-500/40",
    activeTab: "bg-emerald-600/15 text-emerald-300 border border-emerald-500/35 shadow-sm",
    primaryBtn: "bg-emerald-600 hover:bg-emerald-500 text-white",
    barFill: "bg-emerald-500",
    sparkCpu: "#10b981",
    sparkRam: "#34d399",
    sparkNet: "#06b6d4",
  },
  crimson: {
    name: "Crimson Pulse",
    dot: "bg-rose-500",
    accentText: "text-rose-400",
    accentBg: "bg-rose-500/15",
    accentBorder: "border-rose-500/40",
    activeTab: "bg-rose-600/15 text-rose-300 border border-rose-500/35 shadow-sm",
    primaryBtn: "bg-rose-600 hover:bg-rose-500 text-white",
    barFill: "bg-rose-500",
    sparkCpu: "#f43f5e",
    sparkRam: "#a855f7",
    sparkNet: "#38bdf8",
  },
};

const TRANSLATIONS = {
  ru: {
    subtitle: "NTFS MFT & System Engine",
    tabProcesses: "Диспетчер задач",
    tabDisk: "Анализатор дисков",
    tabHardware: "Комплектующие",
    hwTitle: "Конфигурация и комплектующие ПК",
    hwDesc: "Подробная аппаратная сводка: процессор, видеокарта, оперативная память, материнская плата и накопители.",
    copySpecs: "Скопировать конфиг",
    copiedSpecs: "Скопировано!",
    hwCpu: "Процессор (CPU)",
    hwGpu: "Видеокарта (GPU)",
    hwRam: "Оперативная память (RAM)",
    hwBoard: "Материнская плата и BIOS",
    hwStorage: "Установленные накопители",
    tabCleaner: "Очистка мусора",
    tabStartup: "Автозагрузка и Радар",
    tabTools: "Инструменты Windows",
    drives: "Накопители",
    free: "Свободно",
    gb: "ГБ",
    mb: "МБ",
    cpuTitle: "Процессор (CPU)",
    ramTitle: "Память (RAM)",
    netTitle: "Сеть (Rx / Tx)",
    threadsTitle: "Потоки CPU",
    activeProcs: "Процессов",
    threadTooltip: "Поток",
    searchPlaceholder: "Поиск по имени процесса или PID...",
    sortBy: "Сортировка:",
    sortMemory: "Память (RAM)",
    sortCpu: "Процессор (CPU)",
    colProcess: "Процесс",
    colMemory: "Память",
    colActions: "Действия",
    openLocation: "Открыть расположение файла",
    killProcess: "Завершить процесс",
    killFailed: (name: string) =>
      `Не удалось завершить процесс ${name}. Возможно, он защищен системой.`,
    diskBtn: "Диск",
    sizeLabel: "Размер:",
    instant: "⚡ Мгновенно (0 мс)",
    sec: "сек",
    rescanTooltip: "Перечитать таблицу $MFT с диска",
    scanErrorPrefix: "Ошибка сканирования:",
    scanningTitle: "Прямое чтение NTFS Master File Table ($MFT)...",
    scanningDesc: "Считываем индекс всех файлов напрямую с тома без обхода папок",
    emptyTitle: "Выберите диск сверху для мгновенного MFT-сканирования",
    emptyDesc:
      "Движок напрямую считает главную файловую таблицу NTFS ($MFT) за пару секунд и построит интерактивную карту всего диска.",
    subTabTree: "Папки и карта (Treemap)",
    subTabTop: "Топ-30 гигантских файлов",
    colName: "Имя",
    colShare: "Доля",
    colSize: "Размер",
    openInExplorer: "Открыть в Проводнике",
    deleteItem: "Удалить безвозвратно",
    confirmDelete: (name: string) =>
      `Вы уверены, что хотите безвозвратно удалить «${name}»? Это действие нельзя отменить.`,
    treemapTitle: "Визуальная карта пространства (Топ-12)",
    colFile: "Файл",
    colPath: "Путь",
    colOpen: "Действия",
    soundOn: "Звук включен",
    soundOff: "Звук выключен",
    themeTooltip: "Сменить цветовую тему",
    startupTitle: "Автозагрузка Windows и Радар безопасности",
    startupDesc:
      "Проверка записей реестра (HKCU/HKLM Run) и папки автозагрузки на подозрительные скрипты и битые ярлыки.",
    refreshStartup: "Обновить список",
    suspiciousBadge: "Подозрительный путь",
    brokenBadge: "Битая запись (файл удалён)",
    cleanBadge: "Проверено",
    removeStartup: "Удалить из автозагрузки",
    confirmRemoveStartup: (name: string) =>
      `Удалить «${name}» из автозагрузки Windows?`,
    noStartupItems: "Записи автозагрузки не найдены",
    uptimeLabel: "Аптайм:",
    cleanerTitle: "Умная очистка временных файлов и кэша",
    cleanerDesc:
      "Безопасное удаление системного мусора, кэша обновлений Windows и отчётов о сбоях.",
    scanJunkBtn: "Сканировать мусор",
    cleanAllBtn: "Очистить всё",
    cleanOneBtn: "Очистить",
    freedToast: (sz: string) => `Очищено: ${sz}`,
    filesCount: "файлов",
    toolsTitle: "Быстрые системные инструменты и твики Windows",
    toolsDesc:
      "Мгновенный запуск полезных системных команд и консолей администрирования в один клик.",
    byteUnits: ["Б", "КБ", "МБ", "ГБ", "ТБ"],
  },
  en: {
    subtitle: "NTFS MFT & System Engine",
    tabProcesses: "Task Manager",
    tabDisk: "Disk Analyzer",
    tabHardware: "Hardware Specs",
    hwTitle: "PC Hardware Specifications",
    hwDesc: "Detailed hardware summary: processor, graphics card, memory, motherboard, and storage drives.",
    copySpecs: "Copy Specs",
    copiedSpecs: "Copied!",
    hwCpu: "Processor (CPU)",
    hwGpu: "Graphics Card (GPU)",
    hwRam: "Memory (RAM)",
    hwBoard: "Motherboard & BIOS",
    hwStorage: "Storage Drives",
    tabCleaner: "Junk Cleaner",
    tabStartup: "Startup & Radar",
    tabTools: "Windows Tools",
    drives: "Storage Drives",
    free: "Free",
    gb: "GB",
    mb: "MB",
    cpuTitle: "Processor (CPU)",
    ramTitle: "Memory (RAM)",
    netTitle: "Network (Rx / Tx)",
    threadsTitle: "CPU Threads",
    activeProcs: "Processes",
    threadTooltip: "Thread",
    searchPlaceholder: "Search by process name or PID...",
    sortBy: "Sort by:",
    sortMemory: "Memory (RAM)",
    sortCpu: "Processor (CPU)",
    colProcess: "Process",
    colMemory: "Memory",
    colActions: "Actions",
    openLocation: "Open file location",
    killProcess: "End task",
    killFailed: (name: string) =>
      `Failed to terminate ${name}. It may be protected by the system.`,
    diskBtn: "Drive",
    sizeLabel: "Size:",
    instant: "⚡ Instant (0 ms)",
    sec: "sec",
    rescanTooltip: "Re-read $MFT table from disk",
    scanErrorPrefix: "Scan error:",
    scanningTitle: "Reading NTFS Master File Table ($MFT) directly...",
    scanningDesc: "Parsing file index directly from volume without folder traversal",
    emptyTitle: "Select a drive above for instant MFT scanning",
    emptyDesc:
      "The engine directly parses the NTFS Master File Table ($MFT) in seconds and builds an interactive space map of the entire drive.",
    subTabTree: "Folders & Map (Treemap)",
    subTabTop: "Top 30 Largest Files",
    colName: "Name",
    colShare: "Share",
    colSize: "Size",
    openInExplorer: "Open in Explorer",
    deleteItem: "Delete permanently",
    confirmDelete: (name: string) =>
      `Are you sure you want to permanently delete "${name}"? This action cannot be undone.`,
    treemapTitle: "Visual Space Map (Top 12)",
    colFile: "File",
    colPath: "Path",
    colOpen: "Actions",
    soundOn: "Sound On",
    soundOff: "Sound Off",
    themeTooltip: "Switch color theme",
    startupTitle: "Windows Startup & Security Radar",
    startupDesc:
      "Scans registry keys (HKCU/HKLM Run) and the Startup folder for suspicious scripts and broken shortcuts.",
    refreshStartup: "Refresh list",
    suspiciousBadge: "Suspicious path",
    brokenBadge: "Broken (file missing)",
    cleanBadge: "Verified",
    removeStartup: "Remove from startup",
    confirmRemoveStartup: (name: string) =>
      `Remove "${name}" from Windows Startup?`,
    noStartupItems: "No startup items found",
    uptimeLabel: "Uptime:",
    cleanerTitle: "Smart Temporary Files & Cache Cleaner",
    cleanerDesc:
      "Safely removes system temp files, Windows Update download cache, and application crash dumps.",
    scanJunkBtn: "Scan Junk",
    cleanAllBtn: "Clean All",
    cleanOneBtn: "Clean",
    freedToast: (sz: string) => `Freed: ${sz}`,
    filesCount: "files",
    toolsTitle: "Quick System Tools & Windows Tweaks",
    toolsDesc:
      "One-click launch for essential Windows maintenance commands and admin consoles.",
    byteUnits: ["B", "KB", "MB", "GB", "TB"],
  },
  es: {
    subtitle: "NTFS MFT & System Engine",
    tabProcesses: "Administrador de tareas",
    tabDisk: "Analizador de disco",
    tabHardware: "Componentes de PC",
    hwTitle: "Especificaciones de Hardware",
    hwDesc: "Resumen detallado del equipo: procesador, tarjeta gráfica, memoria, placa base y unidades.",
    copySpecs: "Copiar config",
    copiedSpecs: "¡Copiado!",
    hwCpu: "Procesador (CPU)",
    hwGpu: "Tarjeta gráfica (GPU)",
    hwRam: "Memoria (RAM)",
    hwBoard: "Placa base y BIOS",
    hwStorage: "Unidades de almacenamiento",
    tabCleaner: "Limpiador de basura",
    tabStartup: "Inicio y Radar",
    tabTools: "Herramientas Windows",
    drives: "Unidades",
    free: "Libre",
    gb: "GB",
    mb: "MB",
    cpuTitle: "Procesador (CPU)",
    ramTitle: "Memoria (RAM)",
    netTitle: "Red (Rx / Tx)",
    threadsTitle: "Hilos de CPU",
    activeProcs: "Procesos",
    threadTooltip: "Hilo",
    searchPlaceholder: "Buscar por nombre de proceso o PID...",
    sortBy: "Ordenar:",
    sortMemory: "Memoria (RAM)",
    sortCpu: "Procesador (CPU)",
    colProcess: "Proceso",
    colMemory: "Memoria",
    colActions: "Acciones",
    openLocation: "Abrir ubicación del archivo",
    killProcess: "Finalizar tarea",
    killFailed: (name: string) => `No se pudo finalizar ${name}. Puede estar protegido por el sistema.`,
    diskBtn: "Disco",
    sizeLabel: "Tamaño:",
    instant: "⚡ Instantáneo (0 ms)",
    sec: "seg",
    rescanTooltip: "Volver a leer la tabla $MFT del disco",
    scanErrorPrefix: "Error de escaneo:",
    scanningTitle: "Leyendo tabla NTFS ($MFT) directamente...",
    scanningDesc: "Analizando índice de archivos directamente del volumen sin recorrer carpetas",
    emptyTitle: "Seleccione un disco arriba para escaneo MFT instantáneo",
    emptyDesc: "El motor lee directamente la tabla maestra de archivos NTFS ($MFT) en segundos y crea un mapa visual del disco.",
    subTabTree: "Carpetas y Mapa (Treemap)",
    subTabTop: "Top 30 archivos más grandes",
    colName: "Nombre",
    colShare: "Cuota",
    colSize: "Tamaño",
    openInExplorer: "Abrir en el Explorador",
    deleteItem: "Eliminar permanentemente",
    confirmDelete: (name: string) => `¿Seguro que deseas eliminar permanentemente "${name}"? Esta acción no se puede deshacer.`,
    treemapTitle: "Mapa visual de espacio (Top 12)",
    colFile: "Archivo",
    colPath: "Ruta",
    colOpen: "Acciones",
    soundOn: "Sonido activado",
    soundOff: "Sonido silenciado",
    themeTooltip: "Cambiar tema de color",
    startupTitle: "Inicio de Windows y Radar de seguridad",
    startupDesc: "Analiza el registro (HKCU/HKLM Run) y la carpeta Inicio en busca de scripts sospechosos o accesos rotos.",
    refreshStartup: "Actualizar lista",
    suspiciousBadge: "Ruta sospechosa",
    brokenBadge: "Roto (archivo no existe)",
    cleanBadge: "Verificado",
    removeStartup: "Quitar del inicio",
    confirmRemoveStartup: (name: string) => `¿Quitar "${name}" del inicio de Windows?`,
    noStartupItems: "No se encontraron elementos de inicio",
    uptimeLabel: "Tiempo activo:",
    cleanerTitle: "Limpiador inteligente de archivos temporales",
    cleanerDesc: "Elimina de forma segura archivos temporales, caché de Windows Update y volcados de errores.",
    scanJunkBtn: "Escanear basura",
    cleanAllBtn: "Limpiar todo",
    cleanOneBtn: "Limpiar",
    freedToast: (sz: string) => `Liberado: ${sz}`,
    filesCount: "archivos",
    toolsTitle: "Herramientas rápidas y ajustes de Windows",
    toolsDesc: "Acceso en un clic a comandos esenciales de mantenimiento y consolas administrativas.",
    byteUnits: ["B", "KB", "MB", "GB", "TB"],
  },
};
function CountryFlag({ code }: { code: string }) {
  const c = code.toLowerCase();
  if (c === "ru") {
    return (
      <svg viewBox="0 0 3 2" className="w-4 h-3 rounded-[2px] inline-block shrink-0 shadow-sm">
        <rect width="3" height="2" fill="#fff" />
        <rect y="0.66" width="3" height="1.34" fill="#0039a6" />
        <rect y="1.33" width="3" height="0.67" fill="#d52b1e" />
      </svg>
    );
  }
  if (c === "by") {
    return (
      <svg viewBox="0 0 6 3" className="w-4 h-3 rounded-[2px] inline-block shrink-0 shadow-sm">
        <rect width="6" height="2" fill="#ce1720" />
        <rect y="2" width="6" height="1" fill="#007c30" />
        <rect width="1" height="3" fill="#fff" />
      </svg>
    );
  }
  if (c === "de") {
    return (
      <svg viewBox="0 0 5 3" className="w-4 h-3 rounded-[2px] inline-block shrink-0 shadow-sm">
        <rect width="5" height="1" fill="#000" />
        <rect y="1" width="5" height="1" fill="#dd0000" />
        <rect y="2" width="5" height="1" fill="#ffce00" />
      </svg>
    );
  }
  if (c === "nl") {
    return (
      <svg viewBox="0 0 3 2" className="w-4 h-3 rounded-[2px] inline-block shrink-0 shadow-sm">
        <rect width="3" height="0.67" fill="#ae1c28" />
        <rect y="0.67" width="3" height="0.67" fill="#fff" />
        <rect y="1.33" width="3" height="0.67" fill="#21468b" />
      </svg>
    );
  }
  if (c === "fi") {
    return (
      <svg viewBox="0 0 18 11" className="w-4 h-3 rounded-[2px] inline-block shrink-0 shadow-sm">
        <rect width="18" height="11" fill="#fff" />
        <rect x="5" width="3" height="11" fill="#003580" />
        <rect y="4" width="18" height="3" fill="#003580" />
      </svg>
    );
  }
  if (c === "kz") {
    return (
      <svg viewBox="0 0 2 1" className="w-4 h-3 rounded-[2px] inline-block shrink-0 shadow-sm">
        <rect width="2" height="1" fill="#00afca" />
        <circle cx="1" cy="0.5" r="0.22" fill="#fec50c" />
      </svg>
    );
  }
  if (c === "us" || c === "gb") {
    return (
      <svg viewBox="0 0 3 2" className="w-4 h-3 rounded-[2px] inline-block shrink-0 shadow-sm">
        <rect width="3" height="2" fill="#b22234" />
        <rect y="0.4" width="3" height="0.3" fill="#fff" />
        <rect y="1.0" width="3" height="0.3" fill="#fff" />
        <rect y="1.6" width="3" height="0.3" fill="#fff" />
        <rect width="1.3" height="1.1" fill="#3c3b6e" />
      </svg>
    );
  }
  return (
    <span className="px-1 py-0.2 rounded bg-slate-800 border border-slate-700 text-[9px] font-bold uppercase text-slate-200">
      {code}
    </span>
  );
}

function formatBytes(bytes: number, units: string[]): string {
  if (bytes === 0) return `0 ${units[0]}`;
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i > 1 ? 2 : 0)} ${units[i]}`;
}

function formatSpeed(kbps: number, lang: Lang): string {
  if (kbps >= 1024) {
    return `${(kbps / 1024).toFixed(1)} ${lang === "ru" ? "МБ/с" : "MB/s"}`;
  }
  return `${kbps.toFixed(0)} ${lang === "ru" ? "КБ/с" : "KB/s"}`;
}

function formatUptime(sec: number, lang: Lang): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return lang === "ru" ? `${h}ч ${m}м` : `${h}h ${m}m`;
}

function formatDriveName(name: string, lang: Lang): string {
  if (!name) return "";
  if (name.trim().toLowerCase() === "локальный диск") {
    if (lang === "en") return "Local Disk";
    if (lang === "es") return "Disco local";
  }
  return name;
}
function Sparkline({
  data,
  color,
  maxVal = 100,
}: {
  data: number[];
  color: string;
  maxVal?: number;
}) {
  const points = data
    .map((val, idx) => {
      const x = (idx / Math.max(data.length - 1, 1)) * 100;
      const y = 100 - Math.min(Math.max((val / Math.max(maxVal, 1)) * 100, 0), 100);
      return `${x},${y}`;
    })
    .join(" ");

  const safeId = color.replace("#", "");

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-12 overflow-visible">
      <defs>
        <linearGradient id={`grad-${safeId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <polygon points={`0,100 ${points} 100,100`} fill={`url(#grad-${safeId})`} />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        vectorEffect="non-scaling-stroke"
        points={points}
      />
    </svg>
  );
}

const TREEMAP_COLORS = [
  "from-indigo-600/80 to-indigo-800/80 border-indigo-400/40",
  "from-cyan-600/80 to-cyan-800/80 border-cyan-400/40",
  "from-emerald-600/80 to-emerald-800/80 border-emerald-400/40",
  "from-amber-600/80 to-amber-800/80 border-amber-400/40",
  "from-rose-600/80 to-rose-800/80 border-rose-400/40",
  "from-violet-600/80 to-violet-800/80 border-violet-400/40",
  "from-sky-600/80 to-sky-800/80 border-sky-400/40",
];

const QUICK_TOOLS = [
  {
    id: "flush_dns",
    titleRu: "Очистить DNS-кэш",
    titleEn: "Flush DNS Cache",
    titleEs: "Limpiar caché DNS",
    descRu: "Сбрасывает кэш сетевых адресов (ipconfig /flushdns) для исправления проблем с сайтами.",
    descEn: "Clears local DNS resolver cache (ipconfig /flushdns) to fix connection issues.",
    descEs: "Borra la caché DNS local (ipconfig /flushdns) para solucionar problemas de red.",
  },
  {
    id: "restart_explorer",
    titleRu: "Перезапустить Проводник",
    titleEn: "Restart Windows Explorer",
    titleEs: "Reiniciar Explorador",
    descRu: "Мгновенно перезагружает панель задач и рабочий стол без перезагрузки ПК.",
    descEn: "Instantly restarts taskbar and desktop shell without rebooting.",
    descEs: "Reinicia al instante la barra de tareas y el escritorio sin reiniciar el PC.",
  },
  {
    id: "taskschd",
    titleRu: "Планировщик заданий",
    titleEn: "Task Scheduler",
    titleEs: "Programador de tareas",
    descRu: "Открывает системный планировщик для проверки скрытых фоновых задач.",
    descEn: "Opens Windows Task Scheduler to inspect background triggers.",
    descEs: "Abre el Programador de tareas de Windows para revisar procesos ocultos.",
  },
  {
    id: "services",
    titleRu: "Службы Windows",
    titleEn: "Windows Services",
    titleEs: "Servicios de Windows",
    descRu: "Управление системными службами и фоновыми драйверами (services.msc).",
    descEn: "Manage system services and background daemons (services.msc).",
    descEs: "Administra servicios del sistema y controladores en segundo plano.",
  },
  {
    id: "regedit",
    titleRu: "Редактор реестра",
    titleEn: "Registry Editor",
    titleEs: "Editor del Registro",
    descRu: "Прямой запуск системного редактора реестра Windows (regedit.exe).",
    descEn: "Direct launch of the Windows Registry Editor (regedit.exe).",
    descEs: "Inicio directo del Editor del Registro de Windows (regedit.exe).",
  },
  {
    id: "msinfo",
    titleRu: "Сведения о системе",
    titleEn: "System Information",
    titleEs: "Información del sistema",
    descRu: "Подробная сводка об оборудовании, BIOS, драйверах и компонентах ПК.",
    descEn: "Detailed hardware, BIOS, driver, and component diagnostics.",
    descEs: "Diagnóstico detallado de hardware, BIOS, controladores y componentes.",
  },
];

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem("vortexsys_lang");
    return saved === "en" || saved === "es" ? saved : "ru";
  });

  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const saved = localStorage.getItem("vortexsys_theme");
    return saved === "emerald" || saved === "crimson" ? saved : "cyan";
  });

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("vortexsys_sound");
    return saved !== "false";
  });

  const theme = THEMES[themeId];
  const t = TRANSLATIONS[lang];
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playSound = useCallback(
    (type: SoundType, forcePlay = false) => {
      if (!soundEnabled && !forcePlay) return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          ctx.resume();
        }

        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === "click") {
          osc.type = "sine";
          osc.frequency.setValueAtTime(680, now);
          osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
          osc.start(now);
          osc.stop(now + 0.05);
        } else if (type === "scan") {
          osc.type = "triangle";
          osc.frequency.setValueAtTime(360, now);
          osc.frequency.exponentialRampToValueAtTime(840, now + 0.14);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
          osc.start(now);
          osc.stop(now + 0.16);
        } else if (type === "done") {
          osc.type = "sine";
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.setValueAtTime(780, now + 0.07);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          osc.start(now);
          osc.stop(now + 0.19);
        } else if (type === "kill") {
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(260, now);
          osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
          osc.start(now);
          osc.stop(now + 0.16);
        }
      } catch {
        // ignore
      }
    },
    [soundEnabled]
  );

  const cycleTheme = () => {
    playSound("click");
    const order: ThemeId[] = ["cyan", "emerald", "crimson"];
    const next = order[(order.indexOf(themeId) + 1) % order.length];
    setThemeId(next);
    localStorage.setItem("vortexsys_theme", next);
  };

  const toggleLanguage = () => {
    playSound("click");
    const order: Lang[] = ["ru", "en", "es"]; const next = order[(order.indexOf(lang) + 1) % order.length];
    setLang(next);
    localStorage.setItem("vortexsys_lang", next);
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    localStorage.setItem("vortexsys_sound", String(next));
    if (next) {
      playSound("click", true);
    }
  };

  const [activeTab, setActiveTab] = useState<TabId>("processes");
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>(Array(30).fill(0));
  const [ramHistory, setRamHistory] = useState<number[]>(Array(30).fill(0));
  const [netHistory, setNetHistory] = useState<number[]>(Array(30).fill(0));

  const [procSearch, setProcSearch] = useState("");
  const [sortBy, setSortBy] = useState<"memory" | "cpu">("memory");

  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [pathHistory, setPathHistory] = useState<string[]>([]);
  const [diskSubTab, setDiskSubTab] = useState<"tree" | "topfiles">("tree");

  const [startupItems, setStartupItems] = useState<StartupItem[]>([]);
  const [isStartupLoading, setIsStartupLoading] = useState(false);

  const [junkList, setJunkList] = useState<JunkCategory[]>([]);
  const [isJunkScanning, setIsJunkScanning] = useState(false);
  const [freedNotice, setFreedNotice] = useState<string | null>(null);
  const [toolNotice, setToolNotice] = useState<string | null>(null);
  const [hwSpecs, setHwSpecs] = useState<HardwareSpecs | null>(null);
  const [isHwLoading, setIsHwLoading] = useState(false);
  const [copiedHw, setCopiedHw] = useState(false);
  const [deleteModal, setDeleteModal] = useState<DeleteModalState | null>(null);
  const [isModalLoading, setIsModalLoading] = useState(false);
  const [netDiag, setNetDiag] = useState<NetworkDiagnostics | null>(null);
  const [isPinging, setIsPinging] = useState(false);
  const [speedMbps, setSpeedMbps] = useState<number | null>(null);
  const [isSpeedTesting, setIsSpeedTesting] = useState(false);

  const runSpeedtest = async () => {
    playSound("scan");
    setIsSpeedTesting(true);
    try {
      const mbps = await invoke<number>("run_speedtest");
      setSpeedMbps(mbps);
      playSound("done");
    } catch (e) {
      alert(String(e));
    } finally {
      setIsSpeedTesting(false);
    }
  };

  const runPingTest = useCallback(async () => {
    playSound("scan");
    setIsPinging(true);
    try {
      const res = await invoke<NetworkDiagnostics>("check_network_ping");
      setNetDiag(res);
      playSound("done");
    } finally {
      setIsPinging(false);
    }
  }, [playSound]);

  const openJunkModal = async (cat: JunkCategory, previewOnly: boolean) => {
    playSound("click");
    const catTitle = lang === "ru" ? ({ user_temp: "Временные файлы (%TEMP%)", win_temp: "Системный Temp (Windows\\Temp)", wu_cache: "Кэш обновлений Windows", crash_dumps: "Дампы сбоев (CrashDumps)" }[cat.id] || cat.name_en) : lang === "es" ? ({ user_temp: "Temporales (%TEMP%)", win_temp: "Temp del sistema", wu_cache: "Caché Windows Update", crash_dumps: "Volcados (CrashDumps)" }[cat.id] || cat.name_en) : cat.name_en;
    setIsModalLoading(true);
    setDeleteModal({
      title: previewOnly ? (lang === "ru" ? "Содержимое категории" : lang === "es" ? "Contenido" : "Category Contents") : (lang === "ru" ? "Подтверждение удаления" : lang === "es" ? "Confirmar eliminación" : "Confirm Deletion"),
      subtitle: `${catTitle} (${cat.path})`,
      items: [],
      totalSize: cat.size_bytes,
      confirmLabel: lang === "ru" ? "Удалить безвозвратно" : lang === "es" ? "Eliminar" : "Delete Permanently",
      isPreviewOnly: previewOnly,
      onConfirm: async () => {
        playSound("kill");
        const freed = await invoke<number>("clean_junk_category", { path: cat.path });
        setFreedNotice(t.freedToast(formatBytes(freed, t.byteUnits)));
        setDeleteModal(null);
        handleScanJunk();
      },
    });
    try {
      const files = await invoke<FileNode[]>("preview_junk_category", { path: cat.path });
      setDeleteModal((prev) => (prev ? { ...prev, items: files } : null));
    } finally {
      setIsModalLoading(false);
    }
  };

  const openCleanAllModal = async () => {
    playSound("click");
    const nonEmpty = junkList.filter((c) => c.size_bytes > 0);
    if (nonEmpty.length === 0) return;
    setIsModalLoading(true);
    setDeleteModal({
      title: lang === "ru" ? "Подтверждение удаления" : lang === "es" ? "Confirmar eliminación" : "Confirm Deletion",
      subtitle: t.cleanAllBtn,
      items: [],
      totalSize: nonEmpty.reduce((acc, c) => acc + c.size_bytes, 0),
      confirmLabel: lang === "ru" ? "Удалить безвозвратно" : lang === "es" ? "Eliminar" : "Delete Permanently",
      onConfirm: async () => {
        playSound("kill");
        let totalFreed = 0;
        for (const cat of nonEmpty) totalFreed += await invoke<number>("clean_junk_category", { path: cat.path });
        setFreedNotice(t.freedToast(formatBytes(totalFreed, t.byteUnits)));
        setDeleteModal(null);
        handleScanJunk();
      },
    });
    try {
      const allItems: FileNode[] = [];
      for (const cat of nonEmpty) allItems.push(...(await invoke<FileNode[]>("preview_junk_category", { path: cat.path })));
      allItems.sort((a, b) => b.size - a.size);
      setDeleteModal((prev) => (prev ? { ...prev, items: allItems } : null));
    } finally {
      setIsModalLoading(false);
    }
  };

  const loadHardware = useCallback(async () => {
    setIsHwLoading(true);
    try {
      const res = await invoke<HardwareSpecs>("get_hardware_specs");
      setHwSpecs(res);
    } catch (e) {
      console.error(e);
    } finally {
      setIsHwLoading(false);
    }
  }, []);

  const handleCopySpecs = () => {
    if (!hwSpecs) return;
    playSound("click");
    const text = [
      `PC: ${hwSpecs.host_name} (${hwSpecs.os_name})`,
      `CPU: ${hwSpecs.cpu_brand} (${hwSpecs.cpu_cores_phys}C/${hwSpecs.cpu_threads}T @ ${hwSpecs.cpu_freq_mhz} MHz)`,
      `GPU: ${hwSpecs.gpu_name}${hwSpecs.gpu_vram_gb > 0 ? ` (${hwSpecs.gpu_vram_gb} GB)` : ""}`,
      `RAM: ${Math.round(hwSpecs.ram_total_gb)} GB (${hwSpecs.ram_speed_mhz})`,
      `Motherboard: ${hwSpecs.motherboard} (BIOS: ${hwSpecs.bios_version})`,
    ].join("\n");
    navigator.clipboard.writeText(text);
    setCopiedHw(true);
    setTimeout(() => setCopiedHw(false), 2500);
  };

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const data = await invoke<SystemStats>("get_system_stats");
        setStats(data);
        setCpuHistory((prev) => [...prev.slice(1), data.total_cpu]);
        const ramPct = (data.used_memory_gb / Math.max(data.total_memory_gb, 1)) * 100;
        setRamHistory((prev) => [...prev.slice(1), ramPct]);
        setNetHistory((prev) => [...prev.slice(1), data.net_rx_kbps + data.net_tx_kbps]);
      } catch (e) {
        console.error(e);
      }
    };

    fetchStats();
    const timer = setInterval(fetchStats, 1200);
    return () => clearInterval(timer);
  }, []);

  const loadStartup = useCallback(async () => {
    setIsStartupLoading(true);
    try {
      const items = await invoke<StartupItem[]>("get_startup_items");
      setStartupItems(items);
    } catch (e) {
      console.error(e);
    } finally {
      setIsStartupLoading(false);
    }
  }, []);

  const handleScanJunk = useCallback(async () => {
    playSound("scan");
    setIsJunkScanning(true);
    setFreedNotice(null);
    try {
      const res = await invoke<JunkCategory[]>("scan_junk");
      setJunkList(res);
      playSound("done");
    } catch (e) {
      console.error(e);
    } finally {
      setIsJunkScanning(false);
    }
  }, [playSound]);

  useEffect(() => {
    if (activeTab === "hardware" && !hwSpecs) {
      loadHardware();
    } else if (activeTab === "startup") {
      loadStartup();
    } else if (activeTab === "cleaner" && junkList.length === 0) {
      handleScanJunk();
    }
  }, [activeTab, loadStartup, handleScanJunk, junkList.length]);



  const handleRunTool = async (toolId: string) => {
    playSound("click");
    try {
      const msg = await invoke<string>("run_quick_tool", { toolId });
      setToolNotice(msg);
      playSound("done");
      setTimeout(() => setToolNotice(null), 3500);
    } catch (e) {
      alert(String(e));
    }
  };

  const handleKillProcess = async (pid: number, name: string) => {
    playSound("kill");
    const ok = await invoke<boolean>("kill_process", { pid });
    if (!ok) {
      alert(t.killFailed(name));
    }
  };

  const handleScan = async (targetPath: string, addToHistory = true, forceRefresh = false) => {
    playSound(targetPath.length <= 3 || forceRefresh ? "scan" : "click");
    setIsScanning(true);
    setScanError(null);
    try {
      const res = await invoke<ScanResult>("scan_directory", { targetPath, forceRefresh });
      setScanResult(res);
      if (res.duration_ms > 0) {
        playSound("done");
      }
      if (addToHistory) {
        setPathHistory((prev) =>
          prev[prev.length - 1] === targetPath ? prev : [...prev, targetPath]
        );
      }
    } catch (err) {
      setScanError(String(err));
    } finally {
      setIsScanning(false);
    }
  };

  const handleDeleteDiskItem = (item: FileNode) => {
    playSound("click");
    setDeleteModal({
      title: lang === "ru" ? "Подтверждение удаления" : lang === "es" ? "Confirmar eliminación" : "Confirm Deletion",
      subtitle: item.path,
      items: [item],
      totalSize: item.size,
      confirmLabel: lang === "ru" ? "Удалить безвозвратно" : lang === "es" ? "Eliminar" : "Delete Permanently",
      onConfirm: async () => {
        playSound("kill");
        try {
          await invoke<boolean>("delete_disk_item", { path: item.path });
          setDeleteModal(null);
          if (scanResult) handleScan(scanResult.root_path, false, false);
        } catch (err) { alert(String(err)); }
      },
    });
  };

  const handleRemoveStartup = async (item: StartupItem) => {
    if (!window.confirm(t.confirmRemoveStartup(item.name))) return;
    playSound("kill");
    try {
      await invoke<boolean>("remove_startup_item", {
        regKey: item.reg_key,
        name: item.name,
        command: item.command,
      });
      loadStartup();
    } catch (err) {
      alert(String(err));
    }
  };

  const handleGoBack = () => {
    if (pathHistory.length <= 1) return;
    playSound("click");
    const nextHistory = pathHistory.slice(0, -1);
    setPathHistory(nextHistory);
    handleScan(nextHistory[nextHistory.length - 1], false, false);
  };

  const coresCount = Math.max(stats?.cpu_cores.length || 1, 1);

  const filteredProcesses = useMemo(() => {
    if (!stats) return [];
    return stats.processes
      .filter(
        (p) =>
          p.name.toLowerCase().includes(procSearch.toLowerCase()) ||
          String(p.pid).includes(procSearch)
      )
      .sort((a, b) =>
        sortBy === "memory" ? b.memory_mb - a.memory_mb : b.cpu_usage - a.cpu_usage
      )
      .slice(0, 120);
  }, [stats, procSearch, sortBy]);

  const ramPercent = stats
    ? ((stats.used_memory_gb / Math.max(stats.total_memory_gb, 1)) * 100).toFixed(1)
    : "0";

  const maxNet = Math.max(...netHistory, 256);
  const totalJunkBytes = junkList.reduce((acc, c) => acc + c.size_bytes, 0);

  return (
    <div className="flex h-screen w-screen bg-[#090d16] text-slate-200 select-none">
      {/* Левый сайдбар */}
      <aside className="w-64 bg-[#0d1322] border-r border-slate-800/80 flex flex-col justify-between p-4">
        <div>
          <div className="flex items-center justify-between px-1 py-2 mb-4">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-xl bg-slate-900 border ${theme.accentBorder} flex items-center justify-center shadow-lg shrink-0`}
              >
                <svg viewBox="0 0 64 64" className="w-6 h-6">
                  <path
                    d="M8 34 H18 L24 16 L32 48 L40 24 L45 34 H56"
                    fill="none"
                    stroke="#06b6d4"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="font-bold text-base tracking-tight text-white">VortexSys</h1>
                  
                </div>
                <p className="text-[10px] text-slate-400">{t.subtitle}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 mb-4">
            <button
              onClick={cycleTheme}
              title={`${t.themeTooltip}: ${theme.name}`}
              className="py-1.5 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <span className={`w-2.5 h-2.5 rounded-full ${theme.dot}`} />
              <Palette className="w-3.5 h-3.5 text-slate-400" />
            </button>

            <button
              onClick={toggleSound}
              title={soundEnabled ? t.soundOn : t.soundOff}
              className={`py-1.5 px-2 rounded-lg border text-xs flex items-center justify-center transition cursor-pointer ${
                soundEnabled
                  ? "bg-slate-900/90 hover:bg-slate-800 border-slate-800 text-emerald-400"
                  : "bg-slate-950 hover:bg-slate-900 border-slate-800/60 text-slate-500"
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={toggleLanguage}
              title="Switch language / Сменить язык"
              className={`py-1.5 px-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs font-bold ${theme.accentText} flex items-center justify-center gap-1 transition cursor-pointer`}
            >
              <Globe className="w-3 h-3" />
              {lang.toUpperCase()}
            </button>
          </div>

          <nav className="space-y-1">
            <button
              onClick={() => {
                playSound("click");
                setActiveTab("processes");
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                activeTab === "processes"
                  ? theme.activeTab
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <Activity className="w-4 h-4" />
              {t.tabProcesses}
            </button>

            <button
              onClick={() => {
                playSound("click");
                setActiveTab("disk");
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                activeTab === "disk"
                  ? theme.activeTab
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <HardDrive className="w-4 h-4" />
              {t.tabDisk}
            </button>
            <button
              onClick={() => {
                playSound("click");
                setActiveTab("hardware");
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                activeTab === "hardware"
                  ? theme.activeTab
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <Cpu className="w-4 h-4" />
              {t.tabHardware}
            </button>

            <button
              onClick={() => {
                playSound("click");
                setActiveTab("cleaner");
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                activeTab === "cleaner"
                  ? theme.activeTab
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <Sparkles className="w-4 h-4" />
              {t.tabCleaner}
            </button>

            <button
              onClick={() => {
                playSound("click");
                setActiveTab("startup");
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                activeTab === "startup"
                  ? theme.activeTab
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <Power className="w-4 h-4" />
              {t.tabStartup}
            </button>

            <button
              onClick={() => {
                playSound("click");
                setActiveTab("tools");
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                activeTab === "tools"
                  ? theme.activeTab
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <Wrench className="w-4 h-4" />
              {t.tabTools}
            </button>
          </nav>
        </div>

        {/* Нижний блок */}
        <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
            {t.drives}
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
            {stats?.disks.map((d) => {
              const used = d.total_gb - d.available_gb;
              const pct = Math.min((used / Math.max(d.total_gb, 1)) * 100, 100);
              const displayDriveName = formatDriveName(d.name, lang);
              return (
                <div
                  key={d.mount_point}
                  onClick={() => {
                    setActiveTab("disk");
                    setPathHistory([d.mount_point]);
                    handleScan(d.mount_point, false, false);
                  }}
                  className="p-2 rounded-xl bg-slate-900/80 border border-slate-800/80 hover:border-cyan-500/40 cursor-pointer transition-all"
                >
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-200 truncate">
                      {d.mount_point} {displayDriveName && `(${displayDriveName})`}
                    </span>
                    <span className="text-slate-400 ml-1">{pct.toFixed(0)}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        pct > 85 ? "bg-rose-500" : theme.barFill
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                    <span>
                      {t.free} {d.available_gb.toFixed(1)} {t.gb}
                    </span>
                    <span className={theme.accentText}>{d.file_system}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {stats && (
            <div className="p-2 rounded-xl bg-slate-950/80 border border-slate-800/70 text-[11px] text-slate-400 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-300 font-medium truncate">
                <Monitor className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">{stats.host_name}</span>
              </div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>{t.uptimeLabel}</span>
                <span className="font-mono text-slate-300">
                  {formatUptime(stats.uptime_sec, lang)}
                </span>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Основная рабочая область */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {activeTab === "processes" && (
          <div className="flex-1 flex flex-col p-6 overflow-hidden gap-4">
            <div className="grid grid-cols-4 gap-3.5">
              <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1.5 text-indigo-400 text-xs font-medium">
                    <Cpu className="w-4 h-4" /> {t.cpuTitle}
                  </div>
                  <span className="text-xl font-bold text-white">
                    {stats?.total_cpu.toFixed(1)}%
                  </span>
                </div>
                <Sparkline data={cpuHistory} color={theme.sparkCpu} />
              </div>

              <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-1">
                  <div className={`flex items-center gap-1.5 ${theme.accentText} text-xs font-medium`}>
                    <MemoryStick className="w-4 h-4" /> {t.ramTitle}
                  </div>
                  <div className="text-right">
                    <span className="text-xl font-bold text-white">{ramPercent}%</span>
                    <p className="text-[10px] text-slate-400">
                      {stats?.used_memory_gb.toFixed(1)} / {stats?.total_memory_gb.toFixed(1)} {t.gb}
                    </p>
                  </div>
                </div>
                <Sparkline data={ramHistory} color={theme.sparkRam} />
              </div>

              <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-medium">
                    <Wifi className="w-4 h-4" /> {t.netTitle}
                  </div>
                  <div className="text-right font-mono text-[11px]">
                    <div className="text-emerald-300">
                      ↓ {formatSpeed(stats?.net_rx_kbps || 0, lang)}
                    </div>
                    <div className="text-slate-400">
                      ↑ {formatSpeed(stats?.net_tx_kbps || 0, lang)}
                    </div>
                  </div>
                </div>
                <Sparkline data={netHistory} color={theme.sparkNet} maxVal={maxNet} />
              </div>

              <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-amber-400">
                    {t.threadsTitle} ({stats?.cpu_cores.length || 0})
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {t.activeProcs}: {stats?.processes.length || 0}
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1 items-end h-12 pt-1">
                  {stats?.cpu_cores.map((load, idx) => (
                    <div
                      key={idx}
                      title={`${t.threadTooltip} #${idx + 1}: ${load.toFixed(0)}%`}
                      className="h-full bg-slate-800/80 rounded-sm flex items-end overflow-hidden"
                    >
                      <div
                        className={`w-full ${theme.barFill} transition-all duration-300`}
                        style={{ height: `${Math.max(load, 6)}%` }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 bg-[#0d1322] border border-slate-800/80 p-3 rounded-2xl">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={t.searchPlaceholder}
                  value={procSearch}
                  onChange={(e) => setProcSearch(e.target.value)}
                  className="w-full bg-slate-900/90 border border-slate-700/60 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 mr-1">{t.sortBy}</span>
                <button
                  onClick={() => {
                    playSound("click");
                    setSortBy("memory");
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                    sortBy === "memory"
                      ? theme.primaryBtn
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <ArrowUpDown className="w-3.5 h-3.5" /> {t.sortMemory}
                </button>
                <button
                  onClick={() => {
                    playSound("click");
                    setSortBy("cpu");
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                    sortBy === "cpu"
                      ? theme.primaryBtn
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <ArrowUpDown className="w-3.5 h-3.5" /> {t.sortCpu}
                </button>
              </div>
            </div>

            <div className="flex-1 bg-[#0d1322] border border-slate-800/80 rounded-2xl overflow-hidden flex flex-col">
              <div className="overflow-y-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-900/90 sticky top-0 z-10 text-xs uppercase text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4 font-semibold">{t.colProcess}</th>
                      <th className="py-3 px-4 font-semibold w-24">PID</th>
                      <th className="py-3 px-4 font-semibold w-28">CPU</th>
                      <th className="py-3 px-4 font-semibold w-32">{t.colMemory}</th>
                      <th className="py-3 px-4 font-semibold text-right w-32">{t.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50 text-sm">
                    {filteredProcesses.map((proc) => {
                      const normalizedCpu = proc.cpu_usage / coresCount;
                      return (
                        <tr
                          key={proc.pid}
                          className="hover:bg-slate-800/40 transition-colors group"
                        >
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-100">{proc.name}</div>
                            {proc.exe_path && (
                              <div className="text-[11px] text-slate-500 truncate max-w-md">
                                {proc.exe_path}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-400">
                            {proc.pid}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-md text-xs font-medium ${
                                normalizedCpu > 20
                                  ? "bg-rose-500/20 text-rose-300"
                                  : normalizedCpu > 4
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "text-slate-300"
                              }`}
                            >
                              {normalizedCpu.toFixed(1)}%
                            </span>
                          </td>
                          <td className={`py-2.5 px-4 font-medium ${theme.accentText}`}>
                            {proc.memory_mb.toFixed(1)} {t.mb}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5 opacity-80 group-hover:opacity-100">
                              {proc.exe_path && (
                                <button
                                  onClick={() => {
                                    playSound("click");
                                    invoke("open_in_explorer", { path: proc.exe_path });
                                  }}
                                  title={t.openLocation}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                                >
                                  <FolderOpen className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => handleKillProcess(proc.pid, proc.name)}
                                title={t.killProcess}
                                className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-400 hover:text-white transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === "disk" && (
          <div className="flex-1 flex flex-col p-6 overflow-hidden gap-5">
            <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 flex-wrap">
                {stats?.disks.map((d) => (
                  <button
                    key={d.mount_point}
                    disabled={isScanning}
                    onClick={() => {
                      setPathHistory([d.mount_point]);
                      handleScan(d.mount_point, false, false);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-sm font-medium flex items-center gap-2 border transition ${
                      scanResult?.root_path.startsWith(d.mount_point)
                        ? `${theme.accentBg} ${theme.accentBorder} text-white`
                        : "bg-slate-900 border-slate-700/70 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <HardDrive className={`w-4 h-4 ${theme.accentText}`} />
                    {t.diskBtn} {d.mount_point}
                    <span className="text-xs text-slate-400">
                      ({(d.total_gb - d.available_gb).toFixed(0)} {t.gb})
                    </span>
                  </button>
                ))}
              </div>

              {scanResult && (
                <div className="flex items-center gap-3 text-xs text-slate-400">
                  <div className="px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 flex items-center gap-1 font-medium">
                    <Zap className="w-3.5 h-3.5" /> {scanResult.engine}
                  </div>
                  <div>
                    {t.sizeLabel}{" "}
                    <span className="text-white font-semibold">
                      {formatBytes(scanResult.total_size, t.byteUnits)}
                    </span>
                  </div>
                  <div className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-medium">
                    {scanResult.duration_ms === 0
                      ? t.instant
                      : `⚡ ${(scanResult.duration_ms / 1000).toFixed(2)} ${t.sec}`}
                  </div>
                  <button
                    onClick={() => handleScan(scanResult.root_path, false, true)}
                    title={t.rescanTooltip}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {scanError && (
              <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm">
                {t.scanErrorPrefix} {scanError}
              </div>
            )}

            {isScanning ? (
              <div className="flex-1 bg-[#0d1322] border border-slate-800/80 rounded-2xl flex flex-col items-center justify-center gap-3">
                <RefreshCw className={`w-10 h-10 ${theme.accentText} animate-spin`} />
                <div className="text-lg font-semibold text-white">{t.scanningTitle}</div>
                <p className="text-sm text-slate-400">{t.scanningDesc}</p>
              </div>
            ) : !scanResult ? (
              <div className="flex-1 bg-[#0d1322] border border-slate-800/80 rounded-2xl flex flex-col items-center justify-center text-center p-8">
                <Layers className="w-12 h-12 text-slate-600 mb-3" />
                <h2 className="text-lg font-semibold text-slate-200">{t.emptyTitle}</h2>
                <p className="text-sm text-slate-400 max-w-md mt-1">{t.emptyDesc}</p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden gap-4">
                <div className="flex items-center justify-between bg-[#0d1322] border border-slate-800/80 px-4 py-2.5 rounded-xl">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <button
                      onClick={handleGoBack}
                      disabled={pathHistory.length <= 1}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 transition"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <span className={`font-mono text-sm ${theme.accentText} truncate`}>
                      {scanResult.root_path}
                    </span>
                  </div>

                  <div className="flex gap-1.5 bg-slate-900 p-1 rounded-lg">
                    <button
                      onClick={() => {
                        playSound("click");
                        setDiskSubTab("tree");
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                        diskSubTab === "tree"
                          ? theme.primaryBtn
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {t.subTabTree}
                    </button>
                    <button
                      onClick={() => {
                        playSound("click");
                        setDiskSubTab("topfiles");
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                        diskSubTab === "topfiles"
                          ? theme.primaryBtn
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {t.subTabTop}
                    </button>
                  </div>
                </div>

                {diskSubTab === "tree" ? (
                  <div className="flex-1 grid grid-cols-12 gap-4 overflow-hidden">
                    <div className="col-span-7 bg-[#0d1322] border border-slate-800/80 rounded-2xl overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-900/90 sticky top-0 z-10 text-xs uppercase text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="py-2.5 px-4">{t.colName}</th>
                            <th className="py-2.5 px-4 w-32">{t.colShare}</th>
                            <th className="py-2.5 px-4 w-28 text-right">{t.colSize}</th>
                            <th className="py-2.5 px-4 w-20 text-right"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/50 text-sm">
                          {scanResult.children.map((item) => {
                            const pct =
                              scanResult.total_size > 0
                                ? (item.size / scanResult.total_size) * 100
                                : 0;
                            return (
                              <tr
                                key={item.path}
                                onClick={() => item.is_dir && handleScan(item.path, true, false)}
                                className={`hover:bg-slate-800/50 transition ${
                                  item.is_dir ? "cursor-pointer" : ""
                                }`}
                              >
                                <td className="py-2.5 px-4 flex items-center gap-2.5 truncate max-w-xs">
                                  {item.is_dir ? (
                                    <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                                  ) : (
                                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                                  )}
                                  <span className="truncate text-slate-200">{item.name}</span>
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                      <div
                                        className={`h-full ${theme.barFill} rounded-full`}
                                        style={{ width: `${Math.max(pct, 2)}%` }}
                                      />
                                    </div>
                                    <span className="text-[11px] text-slate-400 w-10 text-right">
                                      {pct.toFixed(1)}%
                                    </span>
                                  </div>
                                </td>
                                <td className={`py-2.5 px-4 text-right font-mono text-xs ${theme.accentText}`}>
                                  {formatBytes(item.size, t.byteUnits)}
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        playSound("click");
                                        invoke("open_in_explorer", { path: item.path });
                                      }}
                                      title={t.openInExplorer}
                                      className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-white"
                                    >
                                      <FolderOpen className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteDiskItem(item);
                                      }}
                                      title={t.deleteItem}
                                      className="p-1 rounded hover:bg-rose-600/80 text-slate-500 hover:text-white"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="col-span-5 bg-[#0d1322] border border-slate-800/80 rounded-2xl p-4 flex flex-col overflow-hidden">
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                        {t.treemapTitle}
                      </div>
                      <div className="flex-1 flex flex-wrap gap-2 overflow-y-auto content-start">
                        {scanResult.children.slice(0, 12).map((item, idx) => {
                          const pct =
                            scanResult.total_size > 0
                              ? (item.size / scanResult.total_size) * 100
                              : 0;
                          const colorClass = TREEMAP_COLORS[idx % TREEMAP_COLORS.length];
                          return (
                            <div
                              key={item.path}
                              onClick={() => item.is_dir && handleScan(item.path, true, false)}
                              style={{
                                flexBasis: `${Math.max(pct * 1.4, 28)}%`,
                                minHeight: `${Math.max(pct * 2.2, 68)}px`,
                              }}
                              className={`flex-grow bg-gradient-to-br ${colorClass} border rounded-xl p-3 flex flex-col justify-between transition-transform hover:scale-[1.01] ${
                                item.is_dir ? "cursor-pointer" : ""
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-semibold text-xs text-white truncate">
                                  {item.name}
                                </span>
                                {item.is_dir && <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                              </div>
                              <div className="flex items-baseline justify-between mt-2">
                                <span className="text-sm font-bold text-white">
                                  {formatBytes(item.size, t.byteUnits)}
                                </span>
                                <span className="text-[11px] text-white/80">
                                  {pct.toFixed(1)}%
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 bg-[#0d1322] border border-slate-800/80 rounded-2xl overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-900/90 sticky top-0 z-10 text-xs uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-3 px-4">{t.colFile}</th>
                          <th className="py-3 px-4">{t.colPath}</th>
                          <th className="py-3 px-4 w-32 text-right">{t.colSize}</th>
                          <th className="py-3 px-4 w-24 text-right">{t.colOpen}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/50 text-sm">
                        {scanResult.top_files.map((file) => (
                          <tr key={file.path} className="hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-medium text-slate-200">
                              {file.name}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-400 truncate max-w-md">
                              {file.path}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono text-xs text-rose-400 font-semibold">
                              {formatBytes(file.size, t.byteUnits)}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => {
                                    playSound("click");
                                    invoke("open_in_explorer", { path: file.path });
                                  }}
                                  title={t.openInExplorer}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                                >
                                  <FolderOpen className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDeleteDiskItem(file)}
                                  title={t.deleteItem}
                                  className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-400 hover:text-white"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "hardware" && (
          <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-5">
            <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Cpu className={`w-5 h-5 ${theme.accentText}`} />
                  {t.hwTitle}
                </h2>
                <p className="text-xs text-slate-400 mt-1">{t.hwDesc}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    playSound("click");
                    loadHardware();
                  }}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                >
                  <RefreshCw className={`w-4 h-4 ${isHwLoading ? "animate-spin" : ""}`} />
                </button>
                <button
                  onClick={handleCopySpecs}
                  disabled={!hwSpecs}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition disabled:opacity-40 ${theme.primaryBtn}`}
                >
                  {copiedHw ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedHw ? t.copiedSpecs : t.copySpecs}
                </button>
              </div>
            </div>

            {isHwLoading && !hwSpecs ? (
              <div className="flex-1 bg-[#0d1322] border border-slate-800/80 rounded-2xl flex items-center justify-center">
                <RefreshCw className={`w-8 h-8 ${theme.accentText} animate-spin`} />
              </div>
            ) : hwSpecs ? (
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400 flex items-center gap-2">
                    <Cpu className="w-4 h-4" /> {t.hwCpu}
                  </div>
                  <div className="text-base font-bold text-white">{hwSpecs.cpu_brand}</div>
                  <div className="text-xs text-slate-400 font-mono">
                    {hwSpecs.cpu_cores_phys} Cores / {hwSpecs.cpu_threads} Threads • {hwSpecs.cpu_freq_mhz} MHz
                  </div>
                </div>

                <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 space-y-2">
                  <div className={`text-xs font-semibold uppercase tracking-wider ${theme.accentText} flex items-center gap-2`}>
                    <Monitor className="w-4 h-4" /> {t.hwGpu}
                  </div>
                  <div className="text-base font-bold text-white">{hwSpecs.gpu_name}</div>
                  <div className="text-xs text-slate-400 font-mono">
                    {hwSpecs.gpu_vram_gb > 0 ? `VRAM: ${hwSpecs.gpu_vram_gb} GB` : hwSpecs.os_name}
                  </div>
                </div>

                <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                    <MemoryStick className="w-4 h-4" /> {t.hwRam}
                  </div>
                  <div className="text-base font-bold text-white">
                    {Math.round(hwSpecs.ram_total_gb)} {t.gb}
                  </div>
                  <div className="text-xs text-slate-400 font-mono">
                    Speed: {hwSpecs.ram_speed_mhz}
                  </div>
                </div>

                <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                    <Layers className="w-4 h-4" /> {t.hwBoard}
                  </div>
                  <div className="text-base font-bold text-white">{hwSpecs.motherboard}</div>
                  <div className="text-xs text-slate-400 font-mono">
                    BIOS: {hwSpecs.bios_version} • Host: {hwSpecs.host_name}
                  </div>
                </div>

                <div className="col-span-2 bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <HardDrive className="w-4 h-4" /> {t.hwStorage}
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    {stats?.disks.map((d) => (
                      <div key={d.mount_point} className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                        <div className="font-bold text-sm text-white">
                          {d.mount_point} {formatDriveName(d.name, lang)}
                        </div>
                        <div className="text-xs text-slate-400 font-mono mt-1">
                          {d.total_gb.toFixed(1)} {t.gb} • {d.file_system}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
        {activeTab === "cleaner" && (
          <div className="flex-1 flex flex-col p-6 overflow-hidden gap-5">
            <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Sparkles className={`w-5 h-5 ${theme.accentText}`} />
                  {t.cleanerTitle}
                </h2>
                <p className="text-xs text-slate-400 mt-1">{t.cleanerDesc}</p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  onClick={handleScanJunk}
                  disabled={isJunkScanning}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-2 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isJunkScanning ? "animate-spin" : ""}`} />
                  {t.scanJunkBtn}
                </button>
                <button
                  onClick={openCleanAllModal}
                  disabled={totalJunkBytes === 0}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition disabled:opacity-40 ${theme.primaryBtn}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t.cleanAllBtn} ({formatBytes(totalJunkBytes, t.byteUnits)})
                </button>
              </div>
            </div>

            {freedNotice && (
              <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> {freedNotice}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              {junkList.map((cat) => (
                <div
                  key={cat.id}
                  className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-white text-sm">
                        {lang === "ru" ? ({ user_temp: "Временные файлы пользователя (%TEMP%)", win_temp: "Системные временные файлы (Windows\\Temp)", wu_cache: "Кэш Центра обновлений Windows", crash_dumps: "Дампы сбоев приложений (CrashDumps)" }[cat.id] || cat.name_en) : lang === "es" ? ({ user_temp: "Archivos temporales de usuario (%TEMP%)", win_temp: "Archivos temporales del sistema (Windows\\Temp)", wu_cache: "Caché de Windows Update", crash_dumps: "Volcados de errores (CrashDumps)" }[cat.id] || cat.name_en) : cat.name_en}
                      </h3>
                      <span className={`font-mono text-sm font-bold ${theme.accentText}`}>
                        {formatBytes(cat.size_bytes, t.byteUnits)}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 truncate mt-1">
                      {cat.path}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-800/70">
                    <span className="text-xs text-slate-400">
                      {cat.files_count} {t.filesCount}
                    </span>
                                        <div className="flex items-center gap-2">
                      <button
                        onClick={() => openJunkModal(cat, true)}
                        disabled={cat.size_bytes === 0}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-30"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {lang === "ru" ? "Список" : lang === "es" ? "Archivos" : "Files"}
                      </button>
                      <button
                        onClick={() => openJunkModal(cat, false)}
                        disabled={cat.size_bytes === 0}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white text-xs font-medium transition disabled:opacity-30"
                      >
                        {t.cleanOneBtn}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "startup" && (
          <div className="flex-1 flex flex-col p-6 overflow-hidden gap-5">
            <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Power className={`w-5 h-5 ${theme.accentText}`} />
                  {t.startupTitle}
                </h2>
                <p className="text-xs text-slate-400 mt-1">{t.startupDesc}</p>
              </div>
              <button
                onClick={() => {
                  playSound("click");
                  loadStartup();
                }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${theme.primaryBtn}`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isStartupLoading ? "animate-spin" : ""}`} />
                {t.refreshStartup}
              </button>
            </div>

            <div className="flex-1 bg-[#0d1322] border border-slate-800/80 rounded-2xl overflow-y-auto">
              {startupItems.length === 0 && !isStartupLoading ? (
                <div className="h-full flex items-center justify-center text-sm text-slate-500">
                  {t.noStartupItems}
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-900/90 sticky top-0 z-10 text-xs uppercase text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4">{t.colName}</th>
                      <th className="py-3 px-4 w-44">Source</th>
                      <th className="py-3 px-4 w-52">Status</th>
                      <th className="py-3 px-4 w-24 text-right">{t.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50 text-sm">
                    {startupItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-100">{item.name}</div>
                          <div className="text-[11px] font-mono text-slate-400 truncate max-w-lg mt-0.5">
                            {item.command}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-300">{item.source}</td>
                        <td className="py-3 px-4">
                          {item.status_type === "suspicious" && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              {t.suspiciousBadge}
                            </span>
                          )}
                          {item.status_type === "broken" && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {t.brokenBadge}
                            </span>
                          )}
                          {item.status_type === "clean" && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              {t.cleanBadge}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => handleRemoveStartup(item)}
                            title={t.removeStartup}
                            className="p-2 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-400 hover:text-white transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {activeTab === "tools" && (
          <div className="flex-1 flex flex-col p-6 overflow-y-auto gap-5">
            <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Wrench className={`w-5 h-5 ${theme.accentText}`} />
                {t.toolsTitle}
              </h2>
              <p className="text-xs text-slate-400 mt-1">{t.toolsDesc}</p>
            </div>

            {toolNotice && (
              <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> {toolNotice}
              </div>
            )}

            <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Wifi className={`w-4 h-4 ${theme.accentText}`} />
                    {lang === "ru" ? "Радар Пинга и IP-адреса" : lang === "es" ? "Radar de Ping e IP" : "Ping Radar & IP Diagnostics"}
                  </h3>
                  {netDiag && (
                    <div className="text-xs font-mono text-slate-400 mt-1.5 flex items-center gap-4">
                      <button onClick={() => navigator.clipboard.writeText(netDiag.local_ip)} className="hover:text-white flex items-center gap-1 cursor-pointer">
                        Local IP: <strong className="text-slate-200">{netDiag.local_ip}</strong> <Copy className="w-3 h-3" />
                      </button>
                      <button onClick={() => navigator.clipboard.writeText(netDiag.public_ip)} className="hover:text-white flex items-center gap-1 cursor-pointer">
                        {netDiag.country_code && <CountryFlag code={netDiag.country_code} />}
                        <strong className={theme.accentText}>{netDiag.public_ip}</strong>
                        {netDiag.country_name && <span className="text-[11px] text-slate-400">({netDiag.country_name})</span>}
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {speedMbps !== null && (
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-xs font-bold">
                      ↓ {speedMbps.toFixed(1)} {lang === "ru" ? "Мбит/с" : "Mbps"}
                    </div>
                  )}
                  <button onClick={runSpeedtest} disabled={isSpeedTesting} className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition">
                    <Zap className={`w-3.5 h-3.5 ${theme.accentText} ${isSpeedTesting ? "animate-pulse" : ""}`} />
                    {isSpeedTesting ? (lang === "ru" ? "Замер..." : lang === "es" ? "Midiendo..." : "Testing...") : (lang === "ru" ? "Тест скорости" : "Speedtest")}
                  </button>
                  <button onClick={runPingTest} disabled={isPinging} className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${theme.primaryBtn}`}>
                    <RefreshCw className={`w-3.5 h-3.5 ${isPinging ? "animate-spin" : ""}`} />
                    {lang === "ru" ? "Замерить пинг" : lang === "es" ? "Medir ping" : "Test Ping"}
                  </button>
                </div>
              </div>

              {netDiag && (
                <div className="grid grid-cols-4 gap-3">
                  {netDiag.targets.map((trg) => (
                    <div key={trg.host} className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-slate-200">{trg.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{trg.host}</div>
                      </div>
                      <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded-md ${trg.ping_ms < 0 ? "bg-rose-500/20 text-rose-400" : trg.ping_ms < 60 ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>
                        {trg.ping_ms < 0 ? "Timeout" : `${trg.ping_ms} ms`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-4">
              {QUICK_TOOLS.map((tool) => (
                <button
                  key={tool.id}
                  onClick={() => handleRunTool(tool.id)}
                  className="text-left bg-[#0d1322] hover:bg-slate-800/70 border border-slate-800/80 hover:border-cyan-500/40 rounded-2xl p-5 flex flex-col justify-between gap-3 transition cursor-pointer"
                >
                  <div className="font-bold text-white text-sm">
                    {lang === "ru" ? tool.titleRu : lang === "es" ? tool.titleEs : tool.titleEn}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {lang === "ru" ? tool.descRu : lang === "es" ? tool.descEs : tool.descEn}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>
      {deleteModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0d1322] border border-slate-700/80 rounded-2xl w-full max-w-2xl max-h-[82vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-800 flex items-start justify-between gap-4">
              <div className="overflow-hidden">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                  {deleteModal.title}
                </h3>
                <p className="text-xs font-mono text-slate-400 truncate mt-1">{deleteModal.subtitle}</p>
              </div>
              <button onClick={() => setDeleteModal(null)} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {isModalLoading ? (
                <div className="py-12 flex justify-center"><RefreshCw className={`w-6 h-6 ${theme.accentText} animate-spin`} /></div>
              ) : deleteModal.items.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">Empty</div>
              ) : (
                <div className="space-y-1.5">
                  {deleteModal.items.slice(0, 150).map((f) => (
                    <div key={f.path} className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800/80 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2.5 overflow-hidden">
                        {f.is_dir ? <Folder className="w-4 h-4 text-amber-400 shrink-0" /> : <FileText className="w-4 h-4 text-slate-400 shrink-0" />}
                        <div className="overflow-hidden">
                          <div className="font-medium text-slate-200 truncate">{f.name}</div>
                          <div className="text-[10px] font-mono text-slate-500 truncate">{f.path}</div>
                        </div>
                      </div>
                      <span className="font-mono text-rose-300 font-semibold shrink-0">{formatBytes(f.size, t.byteUnits)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="p-4 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between gap-4">
              <div className="text-xs text-slate-400 flex items-center gap-4">
                <span>Items: <strong className="text-white">{deleteModal.items.length}</strong></span>
                <span>Total: <strong className="text-rose-400 font-mono">{formatBytes(deleteModal.totalSize, t.byteUnits)}</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setDeleteModal(null)} className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold">
                  {deleteModal.isPreviewOnly ? (lang === "ru" ? "Закрыть" : lang === "es" ? "Cerrar" : "Close") : (lang === "ru" ? "Отмена" : lang === "es" ? "Cancelar" : "Cancel")}
                </button>
                {!deleteModal.isPreviewOnly && deleteModal.onConfirm && (
                  <button onClick={deleteModal.onConfirm} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" />
                    {deleteModal.confirmLabel}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
