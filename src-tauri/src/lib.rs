use jwalk::WalkDir;
use ntfs_reader::{Mft, Volume};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::Instant;
use sysinfo::{Disks, Pid, ProcessRefreshKind, RefreshKind, System};
use tauri::State;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_cpu(sysinfo::CpuRefreshKind::everything())
            .with_memory(sysinfo::MemoryRefreshKind::everything()),
    );

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState {
            sys: Mutex::new(sys),
            mft_cache: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            get_system_stats,
            kill_process,
            open_in_explorer,
            scan_directory
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}


