use jwalk::WalkDir;
use ntfs_reader::{Mft, Volume};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::Instant;
use sysinfo::{Disks, Networks, Pid, ProcessRefreshKind, RefreshKind, System};
use tauri::{menu::{Menu, MenuItem}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}, Manager, State, WindowEvent};

struct CachedScan {
    drive_letter: String,
    engine: String,
    duration_ms: u128,
    total_size: u64,
    total_files: u64,
    total_dirs: u64,
    children_map: HashMap<String, Vec<FileNode>>,
    top_files: Vec<FileNode>,
}

struct AppState {
    sys: Mutex<System>,
    networks: Mutex<Networks>,
    mft_cache: Mutex<Option<CachedScan>>,
}

#[derive(Serialize, Clone)]
pub struct ProcessInfo {
    pid: u32,
    name: String,
    cpu_usage: f32,
    memory_mb: f64,
    exe_path: String,
    status: String,
}

#[derive(Serialize, Clone)]
pub struct DiskInfo {
    name: String,
    mount_point: String,
    total_gb: f64,
    available_gb: f64,
    file_system: String,
}

#[derive(Serialize)]
pub struct SystemStats {
    total_cpu: f32,
    cpu_cores: Vec<f32>,
    total_memory_gb: f64,
    used_memory_gb: f64,
    net_rx_kbps: f64,
    net_tx_kbps: f64,
    uptime_sec: u64,
    host_name: String,
    os_version: String,
    processes: Vec<ProcessInfo>,
    disks: Vec<DiskInfo>,
}

#[derive(Serialize, Clone)]
pub struct FileNode {
    name: String,
    path: String,
    size: u64,
    is_dir: bool,
    files_count: u64,
}

#[derive(Serialize)]
pub struct ScanResult {
    root_path: String,
    engine: String,
    total_size: u64,
    total_files: u64,
    total_dirs: u64,
    duration_ms: u128,
    children: Vec<FileNode>,
    top_files: Vec<FileNode>,
}

#[derive(Serialize, Clone)]
pub struct StartupItem {
    id: String,
    name: String,
    command: String,
    source: String,
    reg_key: String,
    status_type: String, // "clean" | "suspicious" | "broken"
}

#[derive(Serialize, Clone)]
pub struct JunkCategory {
    id: String,
    name_ru: String,
    name_en: String,
    path: String,
    size_bytes: u64,
    files_count: u64,
}

fn normalize_path(p: &str) -> String {
    let mut s = p.replace('/', "\\");
    if s.len() > 3 && s.ends_with('\\') {
        s.pop();
    }
    s.to_lowercase()
}

fn build_mft_index(drive_root: &str) -> Result<CachedScan, String> {
    let start = Instant::now();
    let letter = drive_root
        .chars()
        .next()
        .ok_or_else(|| "РќРµРєРѕСЂСЂРµРєС‚РЅС‹Р№ РґРёСЃРє".to_string())?
        .to_ascii_uppercase();
    let volume_path = format!(r"\\.\{}:", letter);
    let root_prefix = format!(r"{}:\", letter);

    let volume = Volume::new(&volume_path)
        .map_err(|e| format!("РќРµ СѓРґР°Р»РѕСЃСЊ РѕС‚РєСЂС‹С‚СЊ С‚РѕРј NTFS: {:?}", e))?;

    let mft = Mft::new_compact(volume)
        .map_err(|e| format!("РћС€РёР±РєР° С‡С‚РµРЅРёСЏ С‚Р°Р±Р»РёС†С‹ $MFT: {:?}", e))?;

    struct DirMeta {
        name: String,
        parent: u64,
        size: u64,
        files_count: u64,
    }

    struct RawFile {
        name: String,
        parent: u64,
        size: u64,
    }

    let mut dirs: HashMap<u64, DirMeta> = HashMap::with_capacity(150_000);
    let mut files: Vec<RawFile> = Vec::with_capacity(800_000);
    let mut total_size: u64 = 0;

    for file in mft.files() {
        let Some(fn_attr) = file.best_name() else {
            continue;
        };
        let name = fn_attr.to_string();
        if name.is_empty() || name == "." || name.starts_with('$') {
            continue;
        }

        let record_num = file.number() & 0x0000_FFFF_FFFF_FFFF;
        let parent_num = fn_attr.parent_reference() & 0x0000_FFFF_FFFF_FFFF;

        if file.is_directory() {
            dirs.insert(
                record_num,
                DirMeta {
                    name,
                    parent: parent_num,
                    size: 0,
                    files_count: 0,
                },
            );
        } else {
            let sz = file
                .data_streams()
                .find(|s| s.name.is_none())
                .map(|s| s.size)
                .unwrap_or(0);
            total_size += sz;
            files.push(RawFile {
                name,
                parent: parent_num,
                size: sz,
            });
        }
    }

    dirs.entry(5).or_insert_with(|| DirMeta {
        name: String::new(),
        parent: 5,
        size: 0,
        files_count: 0,
    });

    for f in &files {
        let mut curr = f.parent;
        let mut depth = 0;
        while depth < 64 {
            if let Some(d) = dirs.get_mut(&curr) {
                d.size += f.size;
                d.files_count += 1;
                if curr == 5 || d.parent == curr {
                    break;
                }
                curr = d.parent;
            } else {
                break;
            }
            depth += 1;
        }
    }

    let mut path_memo: HashMap<u64, String> = HashMap::with_capacity(dirs.len());
    path_memo.insert(5, root_prefix.clone());

    let dir_ids: Vec<u64> = dirs.keys().copied().collect();
    for id in dir_ids {
        if path_memo.contains_key(&id) {
            continue;
        }
        let mut chain = Vec::new();
        let mut curr = id;
        let mut base_path = root_prefix.clone();

        for _ in 0..64 {
            if let Some(cached) = path_memo.get(&curr) {
                base_path = cached.clone();
                break;
            }
            if let Some(d) = dirs.get(&curr) {
                chain.push((curr, d.name.clone()));
                if curr == 5 || d.parent == curr {
                    break;
                }
                curr = d.parent;
            } else {
                break;
            }
        }

        for (cid, cname) in chain.into_iter().rev() {
            if !base_path.ends_with('\\') {
                base_path.push('\\');
            }
            base_path.push_str(&cname);
            path_memo.insert(cid, base_path.clone());
        }
    }

    let mut children_map: HashMap<String, Vec<FileNode>> = HashMap::with_capacity(dirs.len());

    for (&id, meta) in &dirs {
        if id == 5 {
            continue;
        }
        if let (Some(parent_path), Some(full_path)) =
            (path_memo.get(&meta.parent), path_memo.get(&id))
        {
            let key = normalize_path(parent_path);
            children_map.entry(key).or_default().push(FileNode {
                name: meta.name.clone(),
                path: full_path.clone(),
                size: meta.size,
                is_dir: true,
                files_count: meta.files_count,
            });
        }
    }

    let mut top_candidates: Vec<(u64, usize)> = files
        .iter()
        .enumerate()
        .filter(|(_, f)| f.size > 10 * 1024 * 1024)
        .map(|(idx, f)| (f.size, idx))
        .collect();
    top_candidates.sort_by(|a, b| b.0.cmp(&a.0));
    top_candidates.truncate(30);

    let mut top_files = Vec::with_capacity(top_candidates.len());
    for (_, idx) in top_candidates {
        let f = &files[idx];
        if let Some(parent_path) = path_memo.get(&f.parent) {
            let mut full_path = parent_path.clone();
            if !full_path.ends_with('\\') {
                full_path.push('\\');
            }
            full_path.push_str(&f.name);
            top_files.push(FileNode {
                name: f.name.clone(),
                path: full_path,
                size: f.size,
                is_dir: false,
                files_count: 1,
            });
        }
    }

    let total_files_count = files.len() as u64;

    for f in files {
        if let Some(parent_path) = path_memo.get(&f.parent) {
            let key = normalize_path(parent_path);
            let mut full_path = parent_path.clone();
            if !full_path.ends_with('\\') {
                full_path.push('\\');
            }
            full_path.push_str(&f.name);
            children_map.entry(key).or_default().push(FileNode {
                name: f.name,
                path: full_path,
                size: f.size,
                is_dir: false,
                files_count: 1,
            });
        }
    }

    for list in children_map.values_mut() {
        list.sort_by(|a, b| b.size.cmp(&a.size));
    }

    Ok(CachedScan {
        drive_letter: letter.to_string(),
        engine: "NTFS Raw $MFT".to_string(),
        duration_ms: start.elapsed().as_millis(),
        total_size,
        total_files: total_files_count,
        total_dirs: dirs.len() as u64,
        children_map,
        top_files,
    })
}

fn fallback_walk_scan(target_path: String) -> Result<ScanResult, String> {
    let start = Instant::now();
    let root = PathBuf::from(&target_path);
    if !root.exists() {
        return Err("РЈРєР°Р·Р°РЅРЅС‹Р№ РїСѓС‚СЊ РЅРµ СЃСѓС‰РµСЃС‚РІСѓРµС‚".to_string());
    }

    let mut dir_sizes: HashMap<PathBuf, (u64, u64)> = HashMap::new();
    let mut direct_children: HashMap<PathBuf, FileNode> = HashMap::new();
    let mut top_files: Vec<FileNode> = Vec::new();
    let mut total_size: u64 = 0;
    let mut total_files: u64 = 0;
    let mut total_dirs: u64 = 0;

    for entry in WalkDir::new(&root)
        .skip_hidden(false)
        .parallelism(jwalk::Parallelism::RayonNewPool(0))
        .into_iter()
        .flatten()
    {
        let path = entry.path();
        if path == root {
            continue;
        }

        if entry.file_type().is_dir() {
            total_dirs += 1;
            if path.parent() == Some(&root) {
                direct_children.entry(path.clone()).or_insert_with(|| FileNode {
                    name: entry.file_name().to_string_lossy().to_string(),
                    path: path.to_string_lossy().to_string(),
                    size: 0,
                    is_dir: true,
                    files_count: 0,
                });
            }
        } else if entry.file_type().is_file() {
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            total_size += size;
            total_files += 1;

            if size > 50 * 1024 * 1024 || top_files.len() < 50 {
                top_files.push(FileNode {
                    name: entry.file_name().to_string_lossy().to_string(),
                    path: path.to_string_lossy().to_string(),
                    size,
                    is_dir: false,
                    files_count: 1,
                });
                if top_files.len() > 200 {
                    top_files.sort_by(|a, b| b.size.cmp(&a.size));
                    top_files.truncate(50);
                }
            }

            if path.parent() == Some(&root) {
                direct_children.insert(
                    path.clone(),
                    FileNode {
                        name: entry.file_name().to_string_lossy().to_string(),
                        path: path.to_string_lossy().to_string(),
                        size,
                        is_dir: false,
                        files_count: 1,
                    },
                );
            } else {
                for ancestor in path.ancestors().skip(1) {
                    if ancestor == root {
                        break;
                    }
                    if ancestor.parent() == Some(&root) {
                        let entry_stat = dir_sizes.entry(ancestor.to_path_buf()).or_insert((0, 0));
                        entry_stat.0 += size;
                        entry_stat.1 += 1;
                        break;
                    }
                }
            }
        }
    }

    for (dir_path, (sz, cnt)) in dir_sizes {
        if let Some(node) = direct_children.get_mut(&dir_path) {
            node.size = sz;
            node.files_count = cnt;
        }
    }

    let mut children: Vec<FileNode> = direct_children.into_values().collect();
    children.sort_by(|a, b| b.size.cmp(&a.size));

    top_files.sort_by(|a, b| b.size.cmp(&a.size));
    top_files.truncate(30);

    Ok(ScanResult {
        root_path: target_path,
        engine: "Parallel WalkDir".to_string(),
        total_size,
        total_files,
        total_dirs,
        duration_ms: start.elapsed().as_millis(),
        children,
        top_files,
    })
}

#[tauri::command]
fn get_system_stats(state: State<AppState>) -> SystemStats {
    let mut sys = state.sys.lock().unwrap();
    sys.refresh_cpu_usage();
    sys.refresh_memory();
    sys.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing()
            .with_cpu()
            .with_memory()
            .with_exe(sysinfo::UpdateKind::OnlyIfNotSet),
    );

    let mut nets = state.networks.lock().unwrap();
    nets.refresh(true);
    let mut rx_bytes: u64 = 0;
    let mut tx_bytes: u64 = 0;
    for (_name, data) in nets.iter() {
        rx_bytes += data.received();
        tx_bytes += data.transmitted();
    }

    let cpu_cores: Vec<f32> = sys.cpus().iter().map(|c| c.cpu_usage()).collect();

    let mut processes: Vec<ProcessInfo> = sys
        .processes()
        .iter()
        .map(|(pid, p)| ProcessInfo {
            pid: pid.as_u32(),
            name: p.name().to_string_lossy().to_string(),
            cpu_usage: p.cpu_usage(),
            memory_mb: p.memory() as f64 / 1024.0 / 1024.0,
            exe_path: p
                .exe()
                .map(|path| path.to_string_lossy().to_string())
                .unwrap_or_default(),
            status: format!("{:?}", p.status()),
        })
        .collect();

    processes.sort_by(|a, b| b.memory_mb.partial_cmp(&a.memory_mb).unwrap());

    let disks_list = Disks::new_with_refreshed_list();
    let disks: Vec<DiskInfo> = disks_list
        .iter()
        .map(|d| DiskInfo {
            name: d.name().to_string_lossy().to_string(),
            mount_point: d.mount_point().to_string_lossy().to_string(),
            total_gb: d.total_space() as f64 / 1024.0 / 1024.0 / 1024.0,
            available_gb: d.available_space() as f64 / 1024.0 / 1024.0 / 1024.0,
            file_system: d.file_system().to_string_lossy().to_string(),
        })
        .collect();

    SystemStats {
        total_cpu: sys.global_cpu_usage(),
        cpu_cores,
        total_memory_gb: sys.total_memory() as f64 / 1024.0 / 1024.0 / 1024.0,
        used_memory_gb: sys.used_memory() as f64 / 1024.0 / 1024.0 / 1024.0,
        net_rx_kbps: (rx_bytes as f64 / 1024.0) / 1.2,
        net_tx_kbps: (tx_bytes as f64 / 1024.0) / 1.2,
        uptime_sec: System::uptime(),
        host_name: System::host_name().unwrap_or_else(|| "Windows-PC".to_string()),
        os_version: System::long_os_version().unwrap_or_else(|| "Windows 10/11".to_string()),
        processes,
        disks,
    }
}

#[tauri::command]
fn kill_process(pid: u32, state: State<AppState>) -> bool {
    let sys = state.sys.lock().unwrap();
    if let Some(process) = sys.process(Pid::from_u32(pid)) {
        return process.kill();
    }
    false
}

#[tauri::command]
fn open_in_explorer(path: String) {
    let p = Path::new(&path);
    if p.is_file() {
        let _ = Command::new("explorer")
            .args(["/select,", &path])
            .spawn();
    } else {
        let _ = Command::new("explorer").arg(&path).spawn();
    }
}

#[tauri::command]
fn delete_disk_item(path: String, state: State<AppState>) -> Result<bool, String> {
    let lower = path.to_lowercase();
    let protected = [
        "c:\\windows",
        "c:\\program files",
        "c:\\program files (x86)",
        "c:\\users",
        "c:\\programdata",
        "c:\\system volume information",
    ];
    if path.len() <= 3 || protected.iter().any(|p| lower == *p || lower.starts_with("c:\\windows\\")) {
        return Err("РЎРёСЃС‚РµРјРЅР°СЏ РґРёСЂРµРєС‚РѕСЂРёСЏ Р·Р°С‰РёС‰РµРЅР° РѕС‚ СѓРґР°Р»РµРЅРёСЏ".to_string());
    }

    let p = Path::new(&path);
    if !p.exists() {
        return Err("Р¤Р°Р№Р» РёР»Рё РїР°РїРєР° РЅРµ РЅР°Р№РґРµРЅС‹".to_string());
    }

    if p.is_dir() {
        fs::remove_dir_all(p).map_err(|e| format!("РќРµ СѓРґР°Р»РѕСЃСЊ СѓРґР°Р»РёС‚СЊ РїР°РїРєСѓ: {}", e))?;
    } else {
        fs::remove_file(p).map_err(|e| format!("РќРµ СѓРґР°Р»РѕСЃСЊ СѓРґР°Р»РёС‚СЊ С„Р°Р№Р»: {}", e))?;
    }

    let mut cache_guard = state.mft_cache.lock().unwrap();
    if let Some(cache) = cache_guard.as_mut() {
        let norm_del = normalize_path(&path);
        for list in cache.children_map.values_mut() {
            list.retain(|item| normalize_path(&item.path) != norm_del);
        }
        cache.top_files.retain(|item| normalize_path(&item.path) != norm_del);
    }

    Ok(true)
}

fn extract_exe_path(cmd: &str) -> String {
    let trimmed = cmd.trim();
    if let Some(rest) = trimmed.strip_prefix('"') {
        if let Some((path, _)) = rest.split_once('"') {
            return path.to_string();
        }
    }
    if let Some(idx) = trimmed.to_lowercase().find(".exe") {
        return trimmed[..idx + 4].to_string();
    }
    trimmed.to_string()
}

fn evaluate_startup_status(cmd: &str) -> String {
    let l = cmd.to_lowercase();
    let trusted = [
        "spotify",
        "discord",
        "telegram",
        "steam",
        "yandex",
        "opera",
        "brave",
        "code.exe",
        "onedrive",
        "nvidia",
        "amd",
        "realtek",
        "securityhealth",
    ];
    let is_trusted = trusted.iter().any(|t| l.contains(t));

    let exe_str = extract_exe_path(cmd);
    if !exe_str.is_empty() && exe_str.contains(":\\") && !Path::new(&exe_str).exists() {
        return "broken".to_string();
    }

    if !is_trusted
        && (l.contains("\\temp\\")
            || l.contains("\\users\\public\\")
            || l.contains(".vbs")
            || l.contains(".bat")
            || l.contains(".ps1")
            || l.contains("powershell")
            || l.contains("cmd.exe /c"))
    {
        return "suspicious".to_string();
    }

    "clean".to_string()
}

#[tauri::command]
fn get_startup_items() -> Vec<StartupItem> {
    let mut items = Vec::new();
    let reg_paths = [
        (r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run", "Registry (User)"),
        (r"HKLM\Software\Microsoft\Windows\CurrentVersion\Run", "Registry (System)"),
    ];

    for (reg_key, source_label) in reg_paths {
        if let Ok(out) = Command::new("reg").args(["query", reg_key]).output() {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty() || trimmed.starts_with("HKEY_") {
                    continue;
                }
                if let Some((name_part, rest)) = trimmed.split_once("REG_SZ") {
                    let name = name_part.trim().to_string();
                    let cmd = rest.trim().to_string();
                    items.push(StartupItem {
                        id: format!("{}::{}", reg_key, name),
                        name,
                        status_type: evaluate_startup_status(&cmd),
                        command: cmd,
                        source: source_label.to_string(),
                        reg_key: reg_key.to_string(),
                    });
                } else if let Some((name_part, rest)) = trimmed.split_once("REG_EXPAND_SZ") {
                    let name = name_part.trim().to_string();
                    let cmd = rest.trim().to_string();
                    items.push(StartupItem {
                        id: format!("{}::{}", reg_key, name),
                        name,
                        status_type: evaluate_startup_status(&cmd),
                        command: cmd,
                        source: source_label.to_string(),
                        reg_key: reg_key.to_string(),
                    });
                }
            }
        }
    }

    if let Ok(appdata) = std::env::var("APPDATA") {
        let startup_dir = PathBuf::from(appdata)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join("Startup");
        if let Ok(entries) = fs::read_dir(&startup_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                let fname = entry.file_name().to_string_lossy().to_string();
                if fname.eq_ignore_ascii_case("desktop.ini") {
                    continue;
                }
                let cmd = p.to_string_lossy().to_string();
                items.push(StartupItem {
                    id: format!("FILE::{}", cmd),
                    name: fname,
                    status_type: evaluate_startup_status(&cmd),
                    command: cmd,
                    source: "Startup Folder".to_string(),
                    reg_key: "FILE".to_string(),
                });
            }
        }
    }

    items
}

#[tauri::command]
fn remove_startup_item(reg_key: String, name: String, command: String) -> Result<bool, String> {
    if reg_key == "FILE" {
        fs::remove_file(&command).map_err(|e| format!("РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ С„Р°Р№Р»Р°: {}", e))?;
        return Ok(true);
    }

    let status = Command::new("reg")
        .args(["delete", &reg_key, "/v", &name, "/f"])
        .status()
        .map_err(|e| format!("РћС€РёР±РєР° РІС‹Р·РѕРІР° reg.exe: {}", e))?;

    if status.success() {
        Ok(true)
    } else {
        Err("РќРµ СѓРґР°Р»РѕСЃСЊ СѓРґР°Р»РёС‚СЊ Р·Р°РїРёСЃСЊ РёР· СЂРµРµСЃС‚СЂР° (РЅСѓР¶РЅС‹ РїСЂР°РІР° Р°РґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂР°)".to_string())
    }
}

fn measure_dir(path: &Path) -> (u64, u64) {
    if !path.exists() {
        return (0, 0);
    }
    let mut sz = 0u64;
    let mut cnt = 0u64;
    for entry in WalkDir::new(path).into_iter().flatten() {
        if entry.file_type().is_file() {
            sz += entry.metadata().map(|m| m.len()).unwrap_or(0);
            cnt += 1;
        }
    }
    (sz, cnt)
}

#[tauri::command]
async fn scan_junk() -> Vec<JunkCategory> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut categories = Vec::new();

        if let Ok(temp_env) = std::env::var("TEMP") {
            let p = PathBuf::from(&temp_env);
            let (sz, cnt) = measure_dir(&p);
            categories.push(JunkCategory {
                id: "user_temp".to_string(),
                name_ru: "Р’СЂРµРјРµРЅРЅС‹Рµ С„Р°Р№Р»С‹ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ (%TEMP%)".to_string(),
                name_en: "User Temporary Files (%TEMP%)".to_string(),
                path: temp_env,
                size_bytes: sz,
                files_count: cnt,
            });
        }

        let win_temp = PathBuf::from(r"C:\Windows\Temp");
        let (sz_wt, cnt_wt) = measure_dir(&win_temp);
        categories.push(JunkCategory {
            id: "win_temp".to_string(),
            name_ru: "РЎРёСЃС‚РµРјРЅС‹Рµ РІСЂРµРјРµРЅРЅС‹Рµ С„Р°Р№Р»С‹ (Windows\\Temp)".to_string(),
            name_en: "System Temporary Files (Windows\\Temp)".to_string(),
            path: r"C:\Windows\Temp".to_string(),
            size_bytes: sz_wt,
            files_count: cnt_wt,
        });

        let wu_cache = PathBuf::from(r"C:\Windows\SoftwareDistribution\Download");
        let (sz_wu, cnt_wu) = measure_dir(&wu_cache);
        categories.push(JunkCategory {
            id: "wu_cache".to_string(),
            name_ru: "РљСЌС€ Р¦РµРЅС‚СЂР° РѕР±РЅРѕРІР»РµРЅРёР№ Windows".to_string(),
            name_en: "Windows Update Download Cache".to_string(),
            path: r"C:\Windows\SoftwareDistribution\Download".to_string(),
            size_bytes: sz_wu,
            files_count: cnt_wu,
        });

        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            let crash_dir = PathBuf::from(&local_app).join("CrashDumps");
            let (sz_cd, cnt_cd) = measure_dir(&crash_dir);
            categories.push(JunkCategory {
                id: "crash_dumps".to_string(),
                name_ru: "Р”Р°РјРїС‹ СЃР±РѕРµРІ РїСЂРёР»РѕР¶РµРЅРёР№ (CrashDumps)".to_string(),
                name_en: "Application Crash Dumps".to_string(),
                path: crash_dir.to_string_lossy().to_string(),
                size_bytes: sz_cd,
                files_count: cnt_cd,
            });
        }

        categories
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn preview_junk_category(path: String) -> Vec<FileNode> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = PathBuf::from(&path);
        if !root.exists() {
            return Vec::new();
        }
        let mut items = Vec::new();
        if let Ok(entries) = fs::read_dir(&root) {
            for entry in entries.flatten() {
                let p = entry.path();
                let name = entry.file_name().to_string_lossy().to_string();
                if p.is_dir() {
                    let (sz, cnt) = measure_dir(&p);
                    items.push(FileNode {
                        name,
                        path: p.to_string_lossy().to_string(),
                        size: sz,
                        is_dir: true,
                        files_count: cnt,
                    });
                } else if p.is_file() {
                    let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    items.push(FileNode {
                        name,
                        path: p.to_string_lossy().to_string(),
                        size: sz,
                        is_dir: false,
                        files_count: 1,
                    });
                }
            }
        }
        items.sort_by(|a, b| b.size.cmp(&a.size));
        items
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn clean_junk_category(path: String) -> u64 {
    tauri::async_runtime::spawn_blocking(move || {
        let root = PathBuf::from(&path);
        if !root.exists() {
            return 0;
        }
        let mut freed = 0u64;
        if let Ok(entries) = fs::read_dir(&root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    let (sz, _) = measure_dir(&p);
                    if fs::remove_dir_all(&p).is_ok() {
                        freed += sz;
                    }
                } else if p.is_file() {
                    let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    if fs::remove_file(&p).is_ok() {
                        freed += sz;
                    }
                }
            }
        }
        freed
    })
    .await
    .unwrap_or(0)
}

#[tauri::command]
fn run_quick_tool(tool_id: String) -> Result<String, String> {
    match tool_id.as_str() {
        "flush_dns" => {
            let out = Command::new("ipconfig")
                .arg("/flushdns")
                .output()
                .map_err(|e| format!("Ошибка: {}", e))?;
            if out.status.success() {
                Ok("DNS-кэш успешно сброшен (ipconfig /flushdns)!".to_string())
            } else {
                Err("Не удалось сбросить DNS-кэш".to_string())
            }
        }
        "restart_explorer" => {
            let _ = Command::new("taskkill")
                .args(["/F", "/IM", "explorer.exe"])
                .status();
            Command::new("cmd")
                .args(["/C", "start", "", "explorer.exe"])
                .spawn()
                .map_err(|e| format!("Ошибка запуска Explorer: {}", e))?;
            Ok("Проводник Windows перезапущен!".to_string())
        }
        "regedit" => {
            Command::new("powershell")
                .args(["-NoProfile", "-Command", "Start-Process regedit.exe -Verb RunAs"])
                .spawn()
                .map_err(|e| format!("Ошибка: {}", e))?;
            Ok("Запущен Редактор реестра (regedit.exe)".to_string())
        }
        "services" => {
            Command::new("cmd")
                .args(["/C", "start", "", "services.msc"])
                .spawn()
                .map_err(|e| format!("Ошибка: {}", e))?;
            Ok("Открыты Службы Windows (services.msc)".to_string())
        }
        "taskschd" => {
            Command::new("cmd")
                .args(["/C", "start", "", "taskschd.msc"])
                .spawn()
                .map_err(|e| format!("Ошибка: {}", e))?;
            Ok("Открыт Планировщик заданий (taskschd.msc)".to_string())
        }
        "msinfo" => {
            Command::new("cmd")
                .args(["/C", "start", "", "msinfo32.exe"])
                .spawn()
                .map_err(|e| format!("Ошибка: {}", e))?;
            Ok("Открыты Сведения о системе (msinfo32)".to_string())
        }
        _ => Err(format!("Неизвестная команда: {}", tool_id)),
    }
}
#[tauri::command]
async fn scan_directory(
    target_path: String,
    force_refresh: Option<bool>,
    state: State<'_, AppState>,
) -> Result<ScanResult, String> {
    let drive_letter = target_path
        .chars()
        .next()
        .map(|c| c.to_ascii_uppercase().to_string())
        .unwrap_or_default();
    let norm_target = normalize_path(&target_path);
    let refresh = force_refresh.unwrap_or(false);

    if !refresh {
        let cache_guard = state.mft_cache.lock().unwrap();
        if let Some(cache) = cache_guard.as_ref() {
            if cache.drive_letter == drive_letter {
                let children = cache
                    .children_map
                    .get(&norm_target)
                    .cloned()
                    .unwrap_or_default();
                let folder_size: u64 = children.iter().map(|c| c.size).sum();
                let folder_files: u64 = children.iter().map(|c| c.files_count).sum();

                return Ok(ScanResult {
                    root_path: target_path,
                    engine: format!("{} (RAM Cache)", cache.engine),
                    total_size: if norm_target.len() <= 3 {
                        cache.total_size
                    } else {
                        folder_size
                    },
                    total_files: if norm_target.len() <= 3 {
                        cache.total_files
                    } else {
                        folder_files
                    },
                    total_dirs: cache.total_dirs,
                    duration_ms: 0,
                    children,
                    top_files: cache.top_files.clone(),
                });
            }
        }
    }

    let target_clone = target_path.clone();
    let mft_attempt = tauri::async_runtime::spawn_blocking(move || build_mft_index(&target_clone))
        .await
        .map_err(|e| e.to_string())?;

    if let Ok(cache) = mft_attempt {
        let children = cache
            .children_map
            .get(&norm_target)
            .cloned()
            .unwrap_or_default();
        let folder_size: u64 = children.iter().map(|c| c.size).sum();
        let folder_files: u64 = children.iter().map(|c| c.files_count).sum();

        let res = ScanResult {
            root_path: target_path,
            engine: cache.engine.clone(),
            total_size: if norm_target.len() <= 3 {
                cache.total_size
            } else {
                folder_size
            },
            total_files: if norm_target.len() <= 3 {
                cache.total_files
            } else {
                folder_files
            },
            total_dirs: cache.total_dirs,
            duration_ms: cache.duration_ms,
            children,
            top_files: cache.top_files.clone(),
        };

        let mut cache_guard = state.mft_cache.lock().unwrap();
        *cache_guard = Some(cache);
        return Ok(res);
    }

    tauri::async_runtime::spawn_blocking(move || fallback_walk_scan(target_path))
        .await
        .map_err(|e| e.to_string())?
}


#[derive(Serialize)]
pub struct HardwareSpecs {
    cpu_brand: String,
    cpu_cores_phys: usize,
    cpu_threads: usize,
    cpu_freq_mhz: u64,
    gpu_name: String,
    gpu_vram_gb: f64,
    ram_total_gb: f64,
    ram_speed_mhz: String,
    motherboard: String,
    bios_version: String,
    os_name: String,
    host_name: String,
}

#[tauri::command]
async fn get_hardware_specs() -> HardwareSpecs {
    tauri::async_runtime::spawn_blocking(|| {
        let mut sys = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(sysinfo::CpuRefreshKind::everything())
                .with_memory(sysinfo::MemoryRefreshKind::everything()),
        );
        sys.refresh_cpu_all();

        let cpu_brand = sys
            .cpus()
            .first()
            .map(|c| c.brand().trim().to_string())
            .unwrap_or_else(|| "Unknown CPU".to_string());
        let cpu_freq_mhz = sys.cpus().first().map(|c| c.frequency()).unwrap_or(0);
        let cpu_cores_phys = sys.physical_core_count().unwrap_or(0);
        let cpu_threads = sys.cpus().len();
        let ram_total_gb = sys.total_memory() as f64 / 1024.0 / 1024.0 / 1024.0;
        let os_name = System::long_os_version().unwrap_or_else(|| "Windows".to_string());
        let host_name = System::host_name().unwrap_or_else(|| "PC".to_string());

        let ps_script = r#"
$gpu = Get-CimInstance Win32_VideoController | Select-Object -First 1
$board = Get-CimInstance Win32_BaseBoard | Select-Object -First 1
$bios = Get-CimInstance Win32_BIOS | Select-Object -First 1
$ram = Get-CimInstance Win32_PhysicalMemory | Select-Object -First 1
$qwMem = (Get-ItemProperty "HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\000*" -Name "HardwareInformation.qwMemorySize" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty "HardwareInformation.qwMemorySize" | Measure-Object -Maximum).Maximum
$vram = if ($qwMem -and $qwMem -gt 0) { [math]::Round($qwMem / 1GB, 0) } elseif ($gpu.AdapterRAM) { [math]::Round($gpu.AdapterRAM / 1GB, 2) } else { 0 }
"$($gpu.Name)|$vram|$($board.Manufacturer) $($board.Product)|$($bios.SMBIOSBIOSVersion)|$($ram.Speed)"
"#;
        let out = Command::new("powershell")
            .args(["-NoProfile", "-Command", ps_script])
            .output();

        let mut gpu_name = "Standard Display Adapter".to_string();
        let mut gpu_vram_gb = 0.0;
        let mut motherboard = "Unknown Motherboard".to_string();
        let mut bios_version = "Unknown".to_string();
        let mut ram_speed_mhz = "—".to_string();

        if let Ok(o) = out {
            let line = String::from_utf8_lossy(&o.stdout).trim().to_string();
            let parts: Vec<&str> = line.split('|').collect();
            if parts.len() >= 5 {
                if !parts[0].trim().is_empty() {
                    gpu_name = parts[0].trim().to_string();
                }
                gpu_vram_gb = parts[1].trim().replace(',', ".").parse::<f64>().unwrap_or(0.0);
                if !parts[2].trim().is_empty() {
                    motherboard = parts[2].trim().to_string();
                }
                if !parts[3].trim().is_empty() {
                    bios_version = parts[3].trim().to_string();
                }
                if !parts[4].trim().is_empty() && parts[4].trim() != "0" {
                    ram_speed_mhz = format!("{} MHz", parts[4].trim());
                }
            }
        }

        HardwareSpecs {
            cpu_brand,
            cpu_cores_phys,
            cpu_threads,
            cpu_freq_mhz,
            gpu_name,
            gpu_vram_gb,
            ram_total_gb,
            ram_speed_mhz,
            motherboard,
            bios_version,
            os_name,
            host_name,
        }
    })
    .await
    .unwrap()
}

#[derive(Serialize)]
pub struct PingTarget { name: String, host: String, ping_ms: i32 }

#[derive(Serialize)]
pub struct NetworkDiagnostics {
    local_ip: String,
    public_ip: String,
    country_code: String,
    country_name: String,
    targets: Vec<PingTarget>,
}

fn measure_ping(host: &str) -> i32 {
    if let Ok(o) = Command::new("ping").args(["-n", "1", "-w", "1000", host]).output() {
        let txt = String::from_utf8_lossy(&o.stdout);
        for line in txt.lines() {
            if let Some(idx) = line.find("TTL=").or_else(|| line.find("ttl=")) {
                let before = &line[..idx];
                if let Some(eq_idx) = before.rfind('=').or_else(|| before.rfind('<')) {
                    let num_part: String = before[eq_idx + 1..].chars().take_while(|c| c.is_ascii_digit()).collect();
                    if let Ok(ms) = num_part.parse::<i32>() { return ms.max(1); }
                }
            }
        }
    }
    -1
}

#[tauri::command]
async fn check_network_ping() -> NetworkDiagnostics {
    tauri::async_runtime::spawn_blocking(|| {
        let local_ip = std::net::UdpSocket::bind("0.0.0.0:0")
            .and_then(|s| { s.connect("8.8.8.8:80")?; s.local_addr() })
            .map(|a| a.ip().to_string())
            .unwrap_or_else(|_| "127.0.0.1".to_string());

        let geo_ps = r#"
try {
  $r = Invoke-RestMethod -Uri 'https://ipwho.is' -TimeoutSec 4
  if ($r.success -eq $true -and $r.ip) {
    "$($r.ip)|$($r.country_code)|$($r.country)"
  } else {
    $ip = (Invoke-RestMethod -Uri 'https://ipify.org' -TimeoutSec 3).Trim()
    "$ip||"
  }
} catch {
  try {
    $ip = (Invoke-RestMethod -Uri 'https://ipify.org' -TimeoutSec 3).Trim()
    "$ip||"
  } catch { "Offline||" }
}
"#;
        let out = Command::new("powershell")
            .args(["-NoProfile", "-Command", geo_ps])
            .output();

        let mut public_ip = "Offline".to_string();
        let mut country_code = String::new();
        let mut country_name = String::new();

        if let Ok(o) = out {
            let line = String::from_utf8_lossy(&o.stdout).trim().to_string();
            let parts: Vec<&str> = line.split('|').collect();
            if !parts.is_empty() && !parts[0].is_empty() {
                public_ip = parts[0].trim().to_string();
            }
            if parts.len() >= 2 {
                country_code = parts[1].trim().to_lowercase();
            }
            if parts.len() >= 3 {
                country_name = parts[2].trim().to_string();
            }
        }

        let hosts = [
            ("Cloudflare DNS", "1.1.1.1"),
            ("Google DNS", "8.8.8.8"),
            ("Steam", "steamcommunity.com"),
            ("Discord", "discord.com"),
        ];
        let targets = hosts
            .iter()
            .map(|(n, h)| PingTarget {
                name: n.to_string(),
                host: h.to_string(),
                ping_ms: measure_ping(h),
            })
            .collect();

        NetworkDiagnostics {
            local_ip,
            public_ip,
            country_code,
            country_name,
            targets,
        }
    })
    .await
    .unwrap()
}
#[tauri::command]
async fn run_speedtest() -> Result<f64, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ps = r#"
$ProgressPreference = 'SilentlyContinue'
$urls = @(
  'https://cloudflare.com',
  'https://ovh.net'
)
$mbps = 0
foreach ($u in $urls) {
  try {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $bytes = (New-Object System.Net.WebClient).DownloadData($u)
    $sw.Stop()
    if ($bytes.Length -gt 100000 -and $sw.Elapsed.TotalSeconds -gt 0.05) {
      $mbps = [math]::Round((($bytes.Length * 8) / 1000000.0) / $sw.Elapsed.TotalSeconds, 1)
      break
    }
  } catch {}
}
$mbps
"#;
        let out = Command::new("powershell")
            .args(["-NoProfile", "-Command", ps])
            .output()
            .map_err(|e| format!("Ошибка запуска теста: {}", e))?;

        let raw = String::from_utf8_lossy(&out.stdout).trim().replace(',', ".");
        let val = raw.parse::<f64>().unwrap_or(0.0);
        if val > 0.0 {
            Ok(val)
        } else {
            Err("Не удалось подключиться к серверу Speedtest".to_string())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_cpu(sysinfo::CpuRefreshKind::everything())
            .with_memory(sysinfo::MemoryRefreshKind::everything()),
    );
    let networks = Networks::new_with_refreshed_list();

    tauri::Builder::default()
        .setup(|app| {
            let show_i = MenuItem::with_id(app, "show", "Открыть VortexSys", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Выход / Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &quit_i])?;

            let mut builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("VortexSys — System & Disk Engine")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                builder = builder.icon(icon.clone());
            }
            let _ = builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .plugin(tauri_plugin_opener::init())
        .manage(AppState {
            sys: Mutex::new(sys),
            networks: Mutex::new(networks),
            mft_cache: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            get_system_stats,
            kill_process,
            open_in_explorer,
            scan_directory,
            delete_disk_item,
            get_startup_items,
            remove_startup_item,
            scan_junk,
            preview_junk_category,
            clean_junk_category,
            run_quick_tool,
            get_hardware_specs,
            check_network_ping,
            run_speedtest
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
