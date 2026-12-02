import { useEffect, useState, useMemo } from "react";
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

type Lang = "ru" | "en";

const TRANSLATIONS = {
  ru: {
    subtitle: "NTFS MFT & System Engine",
    tabProcesses: "Диспетчер задач",
    tabDisk: "Анализатор дисков",
    drives: "Накопители",
    free: "Свободно",
    gb: "ГБ",
    mb: "МБ",
    cpuTitle: "Процессор (CPU)",
    ramTitle: "Оперативная память",
    threadsTitle: "Потоки CPU",
    activeProcs: "Активных процессов",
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
    treemapTitle: "Визуальная карта пространства (Топ-12)",
    colFile: "Файл",
    colPath: "Путь",
    colOpen: "Открыть",
    byteUnits: ["Б", "КБ", "МБ", "ГБ", "ТБ"],
  },
  en: {
    subtitle: "NTFS MFT & System Engine",
    tabProcesses: "Task Manager",
    tabDisk: "Disk Analyzer",
    drives: "Storage Drives",
    free: "Free",
    gb: "GB",
    mb: "MB",
    cpuTitle: "Processor (CPU)",
    ramTitle: "Memory (RAM)",
    threadsTitle: "CPU Threads",
    activeProcs: "Active processes",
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
    treemapTitle: "Visual Space Map (Top 12)",
    colFile: "File",
    colPath: "Path",
    colOpen: "Open",
    byteUnits: ["B", "KB", "MB", "GB", "TB"],
  },
};

function formatBytes(bytes: number, units: string[]): string {
  if (bytes === 0) return `0 ${units[0]}`;
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i > 1 ? 2 : 0)} ${units[i]}`;
}

function formatDriveName(name: string, lang: Lang): string {
  if (!name) return "";
  if (lang === "en" && name.trim().toLowerCase() === "локальный диск") {
    return "Local Disk";
  }
  return name;
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const max = 100;
  const points = data
    .map((val, idx) => {
      const x = (idx / Math.max(data.length - 1, 1)) * 100;
      const y = 100 - Math.min(Math.max(val, 0), max);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-14 overflow-visible">
      <defs>
        <linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <polygon points={`0,100 ${points} 100,100`} fill={`url(#grad-${color})`} />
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

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem("vortexsys_lang");
    return saved === "en" ? "en" : "ru";
  });

  const t = TRANSLATIONS[lang];

  const toggleLanguage = () => {
    const next: Lang = lang === "ru" ? "en" : "ru";
    setLang(next);
    localStorage.setItem("vortexsys_lang", next);
  };

  const [activeTab, setActiveTab] = useState<"processes" | "disk">("processes");
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>(Array(30).fill(0));
  const [ramHistory, setRamHistory] = useState<number[]>(Array(30).fill(0));

  const [procSearch, setProcSearch] = useState("");
  const [sortBy, setSortBy] = useState<"memory" | "cpu">("memory");

  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [pathHistory, setPathHistory] = useState<string[]>([]);
  const [diskSubTab, setDiskSubTab] = useState<"tree" | "topfiles">("tree");

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const data = await invoke<SystemStats>("get_system_stats");
        setStats(data);
        setCpuHistory((prev) => [...prev.slice(1), data.total_cpu]);
        const ramPct = (data.used_memory_gb / Math.max(data.total_memory_gb, 1)) * 100;
        setRamHistory((prev) => [...prev.slice(1), ramPct]);
      } catch (e) {
        console.error(e);
      }
    };

    fetchStats();
    const timer = setInterval(fetchStats, 1200);
    return () => clearInterval(timer);
  }, []);

  const handleKillProcess = async (pid: number, name: string) => {
    const ok = await invoke<boolean>("kill_process", { pid });
    if (!ok) {
      alert(t.killFailed(name));
    }
  };

  const handleScan = async (targetPath: string, addToHistory = true, forceRefresh = false) => {
    setIsScanning(true);
    setScanError(null);
    try {
      const res = await invoke<ScanResult>("scan_directory", { targetPath, forceRefresh });
      setScanResult(res);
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

  const handleGoBack = () => {
    if (pathHistory.length <= 1) return;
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

  return (
    <div className="flex h-screen w-screen bg-[#090d16] text-slate-200 select-none">
      {/* Левый сайдбар */}
      <aside className="w-64 bg-[#0d1322] border-r border-slate-800/80 flex flex-col justify-between p-4">
        <div>
          <div className="flex items-center justify-between px-2 py-3 mb-6">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-900 border border-cyan-500/40 flex items-center justify-center shadow-lg shadow-cyan-500/10 shrink-0">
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
                <h1 className="font-bold text-lg tracking-tight text-white">VortexSys</h1>
                <p className="text-[10px] text-slate-400">{t.subtitle}</p>
              </div>
            </div>

            <button
              onClick={toggleLanguage}
              title="Switch language / Сменить язык"
              className="px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 text-xs font-bold text-cyan-300 flex items-center gap-1 transition cursor-pointer"
            >
              <Globe className="w-3 h-3" />
              {lang.toUpperCase()}
            </button>
          </div>

          <nav className="space-y-1.5">
            <button
              onClick={() => setActiveTab("processes")}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                activeTab === "processes"
                  ? "bg-indigo-600/15 text-indigo-300 border border-indigo-500/30 shadow-sm"
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <Activity className="w-4 h-4" />
              {t.tabProcesses}
            </button>

            <button
              onClick={() => setActiveTab("disk")}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                activeTab === "disk"
                  ? "bg-cyan-600/15 text-cyan-300 border border-cyan-500/30 shadow-sm"
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <HardDrive className="w-4 h-4" />
              {t.tabDisk}
            </button>
          </nav>
        </div>

        {/* Мини-виджет дисков */}
        <div className="space-y-3 pt-4 border-t border-slate-800/80">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
            {t.drives}
          </div>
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
                className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800/80 hover:border-cyan-500/40 cursor-pointer transition-all"
              >
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-200">
                    {d.mount_point} {displayDriveName && `(${displayDriveName})`}
                  </span>
                  <span className="text-slate-400">{pct.toFixed(0)}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      pct > 85 ? "bg-rose-500" : "bg-cyan-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                  <span>
                    {t.free} {d.available_gb.toFixed(1)} {t.gb}
                  </span>
                  <span className="text-cyan-500/80">{d.file_system}</span>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Основная рабочая область */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {activeTab === "processes" ? (
          <div className="flex-1 flex flex-col p-6 overflow-hidden gap-5">
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 text-indigo-400 text-sm font-medium">
                    <Cpu className="w-4 h-4" /> {t.cpuTitle}
                  </div>
                  <span className="text-2xl font-bold text-white">
                    {stats?.total_cpu.toFixed(1)}%
                  </span>
                </div>
                <Sparkline data={cpuHistory} color="#6366f1" />
              </div>

              <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 text-cyan-400 text-sm font-medium">
                    <MemoryStick className="w-4 h-4" /> {t.ramTitle}
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-bold text-white">{ramPercent}%</span>
                    <p className="text-[11px] text-slate-400">
                      {stats?.used_memory_gb.toFixed(1)} / {stats?.total_memory_gb.toFixed(1)} {t.gb}
                    </p>
                  </div>
                </div>
                <Sparkline data={ramHistory} color="#06b6d4" />
              </div>

              <div className="bg-[#0d1322] border border-slate-800/80 rounded-2xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-emerald-400">
                    {t.threadsTitle} ({stats?.cpu_cores.length || 0})
                  </span>
                  <span className="text-xs text-slate-400">
                    {t.activeProcs}: {stats?.processes.length || 0}
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1.5 items-end h-14 pt-2">
                  {stats?.cpu_cores.map((load, idx) => (
                    <div
                      key={idx}
                      title={`${t.threadTooltip} #${idx + 1}: ${load.toFixed(0)}%`}
                      className="h-full bg-slate-800/80 rounded-sm flex items-end overflow-hidden"
                    >
                      <div
                        className="w-full bg-emerald-500 transition-all duration-300"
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
                  className="w-full bg-slate-900/90 border border-slate-700/60 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 mr-1">{t.sortBy}</span>
                <button
                  onClick={() => setSortBy("memory")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                    sortBy === "memory"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  <ArrowUpDown className="w-3.5 h-3.5" /> {t.sortMemory}
                </button>
                <button
                  onClick={() => setSortBy("cpu")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                    sortBy === "cpu"
                      ? "bg-indigo-600 text-white"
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
                          <td className="py-2.5 px-4 font-medium text-cyan-300">
                            {proc.memory_mb.toFixed(1)} {t.mb}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5 opacity-80 group-hover:opacity-100">
                              {proc.exe_path && (
                                <button
                                  onClick={() => invoke("open_in_explorer", { path: proc.exe_path })}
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
        ) : (
          /* ВКЛАДКА АНАЛИЗАТОРА ДИСКОВ (NTFS RAW MFT ENGINE) */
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
                        ? "bg-cyan-600/20 border-cyan-500/50 text-cyan-200"
                        : "bg-slate-900 border-slate-700/70 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    <HardDrive className="w-4 h-4 text-cyan-400" />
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
                <RefreshCw className="w-10 h-10 text-cyan-400 animate-spin" />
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
                    <span className="font-mono text-sm text-cyan-300 truncate">
                      {scanResult.root_path}
                    </span>
                  </div>

                  <div className="flex gap-1.5 bg-slate-900 p-1 rounded-lg">
                    <button
                      onClick={() => setDiskSubTab("tree")}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                        diskSubTab === "tree"
                          ? "bg-cyan-600 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {t.subTabTree}
                    </button>
                    <button
                      onClick={() => setDiskSubTab("topfiles")}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                        diskSubTab === "topfiles"
                          ? "bg-cyan-600 text-white"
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
                            <th className="py-2.5 px-4 w-36">{t.colShare}</th>
                            <th className="py-2.5 px-4 w-28 text-right">{t.colSize}</th>
                            <th className="py-2.5 px-4 w-16"></th>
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
                                        className="h-full bg-cyan-500 rounded-full"
                                        style={{ width: `${Math.max(pct, 2)}%` }}
                                      />
                                    </div>
                                    <span className="text-[11px] text-slate-400 w-10 text-right">
                                      {pct.toFixed(1)}%
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-xs text-cyan-300">
                                  {formatBytes(item.size, t.byteUnits)}
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      invoke("open_in_explorer", { path: item.path });
                                    }}
                                    title={t.openInExplorer}
                                    className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-white"
                                  >
                                    <FolderOpen className="w-3.5 h-3.5" />
                                  </button>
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
                          <th className="py-3 px-4 w-20 text-right">{t.colOpen}</th>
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
                              <button
                                onClick={() => invoke("open_in_explorer", { path: file.path })}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                              >
                                <FolderOpen className="w-4 h-4" />
                              </button>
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
      </main>
    </div>
  );
}
