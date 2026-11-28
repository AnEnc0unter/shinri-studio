use crate::asar::AsarArchive;
use std::collections::HashMap;
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const MOD_CSS: &[u8] = include_bytes!("../assets/shinri-custom.css");
const MOD_JS: &[u8] = include_bytes!("../assets/shinri-custom.js");

const HTML_HEAD_TARGET: &str = "</head>";
const HTML_HEAD_PATCH: &str = r#"  <link rel="stylesheet" href="./shinri-custom.css">
  <script defer src="./shinri-custom.js"></script>
</head>"#;

const MAIN_HELPERS: &str = r#"
const scE=require("electron"),scFs=require("fs"),scPath=require("path"),scOs=require("os"),scCp=require("child_process"),scUrl=require("node:url");
let scMediaPort=0,scMediaServer=null;
function scConfigPath(){return scPath.join(scE.app.getPath("userData"),"shinri-custom.json")}
function scLibPath(){return scPath.join(scE.app.getPath("userData"),"shinri-studio-library.json")}
function scReadJson(fp,fb){try{if(scFs.existsSync(fp))return JSON.parse(scFs.readFileSync(fp,"utf8"))}catch{}return fb}
function scWriteJson(fp,val){try{scFs.writeFileSync(fp,JSON.stringify(val,null,2),"utf8");return!0}catch{return!1}}
function scReadConfig(){return scReadJson(scConfigPath(),{blockAutoUpdate:!0})}
function scWriteConfig(e){return scWriteJson(scConfigPath(),e)}
function scReadLib(){return scReadJson(scLibPath(),{folder:"",items:[]})}
function scWriteLib(e){return scWriteJson(scLibPath(),e)}
function scMediaUrl(fp){return scMediaPort?`http://127.0.0.1:${scMediaPort}/media?p=${encodeURIComponent(fp)}`:scUrl.pathToFileURL(fp).href}
function scMime(fp){let ext=scPath.extname(fp).toLowerCase();return({".mp4":"video/mp4",".m4v":"video/mp4",".webm":"video/webm",".mkv":"video/x-matroska",".mov":"video/quicktime",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".gif":"image/gif"})[ext]||"application/octet-stream"}
function scIsImage(fp){return[".png",".jpg",".jpeg",".webp",".gif"].includes(scPath.extname(fp).toLowerCase())}
function scIsMedia(fp){return[".mp4",".m4v",".webm",".mkv",".mov",".png",".jpg",".jpeg",".webp",".gif"].includes(scPath.extname(fp).toLowerCase())}
function scStartMediaServer(){
  if(scMediaServer)return Promise.resolve(scMediaPort);
  let http=require("node:http");
  return new Promise(resolve=>{
    let srv=http.createServer((req,res)=>{
      try{
        let u=new URL(req.url||"/","http://127.0.0.1");
        if(u.pathname!=="/media"){res.writeHead(404);res.end();return}
        let fp=u.searchParams.get("p")||"";
        if(!fp||!scFs.existsSync(fp)||!scIsMedia(fp)){res.writeHead(404);res.end();return}
        let st=scFs.statSync(fp),total=st.size,mime=scMime(fp),range=req.headers.range;
        let base={"Content-Type":mime,"Accept-Ranges":"bytes","Access-Control-Allow-Origin":"*","Cache-Control":scIsImage(fp)?"public, max-age=3600":"no-store"};
        if(range){
          let mt=/bytes=(\d*)-(\d*)/.exec(range);
          if(mt){
            let start=mt[1]?parseInt(mt[1],10):0,end=mt[2]?Math.min(total-1,parseInt(mt[2],10)):total-1;
            if(start>=total||start>end){res.writeHead(416,{"Content-Range":`bytes */${total}`});res.end();return}
            res.writeHead(206,{...base,"Content-Range":`bytes ${start}-${end}/${total}`,"Content-Length":end-start+1});
            let rs=scFs.createReadStream(fp,{start,end});
            res.on("close",()=>rs.destroy());
            rs.pipe(res);
            return;
          }
        }
        res.writeHead(200,{...base,"Content-Length":total});
        let rs=scFs.createReadStream(fp);
        res.on("close",()=>rs.destroy());
        rs.pipe(res);
      }catch{try{res.writeHead(500);res.end()}catch{}}
    });
    srv.listen(0,"127.0.0.1",()=>{scMediaServer=srv;scMediaPort=srv.address().port;resolve(scMediaPort)});
    srv.on("error",()=>resolve(0));
  });
}
function scScanFolder(dir){
  let found=[],skippedCount=0;
  if(!dir||!scFs.existsSync(dir))return{found,skippedCount};
  try{
    let entries=scFs.readdirSync(dir,{withFileTypes:!0});
    for(let ent of entries){
      let full=scPath.join(dir,ent.name);
      if(ent.isFile()&&scIsMedia(full)){
        let img=scIsImage(full);
        found.push({id:"file:"+full,title:scPath.basename(full,scPath.extname(full)),kind:img?"image":"video",badge:img?"IMG":"FILE",sub:"Из папки",mediaUrl:scMediaUrl(full),thumbUrl:img?scMediaUrl(full):"",removable:!1});
      }else if(ent.isDirectory()){
        let pj=scPath.join(full,"project.json");
        if(!scFs.existsSync(pj))continue;
        try{
          let meta=JSON.parse(scFs.readFileSync(pj,"utf8")),tp=String(meta.type||"").toLowerCase(),fileRel=meta.file?String(meta.file):"";
          if(tp!=="video"||!fileRel){skippedCount++;continue}
          let mf=scPath.join(full,fileRel);
          if(!scFs.existsSync(mf)||!scIsMedia(mf)){skippedCount++;continue}
          let prevRel=meta.preview?String(meta.preview):"",pf=prevRel?scPath.join(full,prevRel):"",thumb=(pf&&scFs.existsSync(pf))?scMediaUrl(pf):"";
          found.push({id:"we:"+ent.name,title:meta.title||ent.name,kind:scIsImage(mf)?"image":"video",badge:"WE",sub:"Wallpaper Engine",mediaUrl:scMediaUrl(mf),thumbUrl:thumb,removable:!1});
        }catch{skippedCount++}
      }
    }
  }catch{}
  return{found,skippedCount};
}
function scBuildCatalog(){
  let lib=scReadLib(),items=[],seen=new Set;
  for(let it of Array.isArray(lib.items)?lib.items:[]){
    if(!it||!it.path||!scFs.existsSync(it.path)||seen.has(it.path))continue;
    seen.add(it.path);
    let img=scIsImage(it.path);
    items.push({id:it.id||"custom:"+it.path,title:it.title||scPath.basename(it.path,scPath.extname(it.path)),kind:img?"image":"video",badge:img?"IMG":"USER",sub:"Мои обои",mediaUrl:scMediaUrl(it.path),thumbUrl:img?scMediaUrl(it.path):"",removable:!0});
  }
  let res=scScanFolder(lib.folder||"");
  for(let x of res.found)if(!seen.has(x.id)){seen.add(x.id);items.push(x)}
  return{folder:lib.folder||"",items,skippedCount:res.skippedCount};
}
function scDetectSteamWorkshop(){
  let cands=[],pf86=process.env["ProgramFiles(x86)"]||"C:\\Program Files (x86)";
  cands.push(scPath.join(pf86,"Steam"));
  for(let dr of["C:","D:","E:","F:"]){
    cands.push(scPath.join(dr,"Steam"));
    cands.push(scPath.join(dr,"steam"));
    cands.push(scPath.join(dr,"Games","Steam"));
  }
  let roots=[];
  for(let st of cands){
    if(!st||!scFs.existsSync(st))continue;
    roots.push(st);
    let vdf=scPath.join(st,"steamapps","libraryfolders.vdf");
    if(scFs.existsSync(vdf)){
      try{
        let txt=scFs.readFileSync(vdf,"utf8");
        for(let mt of txt.matchAll(/"path"\s+"([^"]+)"/g))roots.push(mt[1].replace(/\\\\/g,"\\"));
      }catch{}
    }
  }
  for(let r of roots){
    let ws=scPath.join(r,"steamapps","workshop","content","431960");
    if(scFs.existsSync(ws))return ws;
  }
  return"";
}
function scApplyArgs(args){
  let scCfg=scReadConfig(),
    scNet=scCfg.gmodNetFix!==!1?["+rate","786432","+cl_cmdrate","66","+cl_updaterate","66","+net_maxroutable","1200","+net_splitpacket_maxrate","1048576","+cl_resend","2","+cl_timeout","60"]:[],
    scExtra=typeof scCfg.gmodLaunchArgs=="string"?scCfg.gmodLaunchArgs.trim().split(/\s+/).filter(Boolean):[];
  return[...args,...scNet,...scExtra];
}
function scBoostPid(pid){
  let scCfg=scReadConfig();
  if(scCfg.gmodHighPriority&&pid){
    try{scCp.execFile("powershell.exe",["-NoProfile","-Command",`(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).PriorityClass = 'High'`],{windowsHide:!0},()=>{})}catch{}
  }
}
function scGetMainWin(){
  return scE.BrowserWindow.getAllWindows()[0]||null;
}
function scGetNetDiag(){
  let ifaces=scOs.networkInterfaces(),vpn=[],virtualNics=[],lan=[];
  for(let[name,addrs]of Object.entries(ifaces)){
    let lo=name.toLowerCase();
    for(let a of addrs||[]){
      if(a.family!=="IPv4"||a.internal)continue;
      let item=`${name} (${a.address})`;
      if(/happ|xray|tun|tap|wintun|wireguard|vpn|warp/.test(lo)||a.address.startsWith("172.18.")||a.address.startsWith("172.19."))vpn.push(item);
      else if(/virtualbox|vmware|hyper-v|vethernet/.test(lo)||a.address.startsWith("169.254."))virtualNics.push(item);
      else lan.push(item);
    }
  }
  return{vpn,virtualNics,lan};
}
"#;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TargetKind {
    Empty,
    Invalid(String),
    Clean,
    ModInstalled { has_backup: bool },
}

#[derive(Clone, Debug)]
pub struct TargetStatus {
    pub kind: TargetKind,
    pub hub_running: bool,
}

fn find_matching_paren(s: &str, open_idx: usize) -> Option<usize> {
    let bytes = s.as_bytes();
    let mut depth = 0usize;
    let mut i = open_idx;
    let mut quote: Option<u8> = None;
    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = quote {
            if b == b'\\' {
                i += 2;
                continue;
            }
            if b == q {
                quote = None;
            }
        } else {
            if b == b'\'' || b == b'"' || b == b'`' {
                quote = Some(b);
            } else if b == b'(' {
                depth += 1;
            } else if b == b')' {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
        }
        i += 1;
    }
    None
}

fn find_ident_before(s: &str, dot_idx: usize) -> Option<String> {
    let bytes = s.as_bytes();
    let mut i = dot_idx;
    while i > 0 {
        let b = bytes[i - 1];
        if b.is_ascii_alphanumeric() || b == b'_' || b == b'$' {
            i -= 1;
        } else {
            break;
        }
    }
    if i < dot_idx {
        Some(s[i..dot_idx].to_string())
    } else {
        None
    }
}

fn find_updater_parts(code: &str) -> Option<(usize, String, String)> {
    let auto_idx = code.find("autoUpdater.checkForUpdates")?;
    let search_slice = &code[auto_idx..code.len().min(auto_idx + 1200)];
    let call_off = search_slice.find("()")?;
    let check_name = find_ident_before(search_slice, call_off)?;

    let feed_idx = code.find("autoUpdater.setFeedURL")?;
    let feed_slice = &code[..feed_idx];
    let fn_kw = feed_slice.rfind("function ")?;
    let brace = code[fn_kw..].find('{')? + fn_kw;
    let set_feed_name = code[fn_kw + 9..brace].trim().trim_end_matches("()").to_string();

    let pkg_off = code[auto_idx..].find(".isPackaged&&(")?;
    let abs_pkg = auto_idx + pkg_off;
    let fn_start = code[..abs_pkg].rfind("function ")?;
    let fn_brace = code[fn_start..abs_pkg].find('{')? + fn_start;
    Some((fn_brace + 1, set_feed_name, check_name))
}

fn find_st_api_get_end(code: &str) -> Option<usize> {
    for pat in ["ipcMain.handle(`stApiGet`,", "ipcMain.handle(\"stApiGet\",", "ipcMain.handle('stApiGet',"] {
        if let Some(pos) = code.find(pat) {
            let open_paren = code[pos..].find('(')? + pos;
            let close_paren = find_matching_paren(code, open_paren)?;
            return Some(close_paren + 1);
        }
    }
    None
}

fn find_gmod_pid_expr(code: &str) -> Option<String> {
    for pat in ["ipcMain.handle(`getGmodPid`,()=>", "ipcMain.handle(\"getGmodPid\",()=>"] {
        if let Some(pos) = code.find(pat) {
            let start = pos + pat.len();
            if let Some(end_off) = code[start..].find(".getPid()") {
                let var_name = code[start..start + end_off].trim();
                if !var_name.is_empty() && var_name.len() <= 16 {
                    return Some(format!("{var_name}.getPid()??null"));
                }
            }
        }
    }
    None
}

fn patch_dynamic_main(mut main_code: String) -> Result<String, String> {
    let (_, set_feed_fn, check_upd_fn) = find_updater_parts(&main_code)
        .ok_or_else(|| "Версия Shinri Hub несовместима с патчем (не найден блок autoUpdater).".to_string())?;
    let ipc_end = find_st_api_get_end(&main_code)
        .ok_or_else(|| "Версия Shinri Hub несовместима с патчем (не найден IPC-якорь stApiGet).".to_string())?;

    if let Some((upd_body_idx, _, _)) = find_updater_parts(&main_code) {
        if !main_code[upd_body_idx..main_code.len().min(upd_body_idx + 120)].contains("scReadConfig") {
            main_code.insert_str(upd_body_idx, "let _scU=scReadConfig();if(_scU&&_scU.blockAutoUpdate!==!1)return;");
        }
    }

    let gmod_expr = find_gmod_pid_expr(&main_code).unwrap_or_else(|| "null".to_string());
    let ipc_end_now = find_st_api_get_end(&main_code).unwrap_or(ipc_end);

    let mut ipc_patch = format!(
        r#",scE.ipcMain.handle("bpe:getCatalog",async()=>{{await scStartMediaServer();return scBuildCatalog()}}),scE.ipcMain.handle("bpe:pickCustomMedia",async()=>{{await scStartMediaServer();let w=scGetMainWin();if(!w)return null;let res=await scE.dialog.showOpenDialog(w,{{title:"Выбор обоев",properties:["openFile"],filters:[{{name:"Видео и изображения",extensions:["mp4","webm","mkv","mov","m4v","png","jpg","jpeg","webp","gif"]}}]}});if(!res||res.canceled||!res.filePaths[0])return null;let fp=res.filePaths[0],lib=scReadLib(),id="custom:"+Date.now(),title=scPath.basename(fp,scPath.extname(fp));lib.items=Array.isArray(lib.items)?lib.items.filter(x=>x.path!==fp):[];lib.items.unshift({{id,title,path:fp}});scWriteLib(lib);return{{addedId:id,catalog:scBuildCatalog()}}}}),scE.ipcMain.handle("bpe:pickWallpaperFolder",async()=>{{await scStartMediaServer();let w=scGetMainWin();if(!w)return scBuildCatalog();let res=await scE.dialog.showOpenDialog(w,{{title:"Выбор папки с обоями или Wallpaper Engine (431960)",properties:["openDirectory"]}});if(!res||res.canceled||!res.filePaths[0])return scBuildCatalog();let lib=scReadLib();lib.folder=res.filePaths[0];scWriteLib(lib);return scBuildCatalog()}}),scE.ipcMain.handle("bpe:scanSteamWE",async()=>{{await scStartMediaServer();let ws=scDetectSteamWorkshop();if(ws){{let lib=scReadLib();lib.folder=ws;scWriteLib(lib)}}return scBuildCatalog()}}),scE.ipcMain.handle("bpe:removeCustomItem",async(e,id)=>{{await scStartMediaServer();let lib=scReadLib();lib.items=Array.isArray(lib.items)?lib.items.filter(x=>x.id!==id):[];scWriteLib(lib);return scBuildCatalog()}}),scE.ipcMain.handle("bpe:getCustomConfig",()=>scReadConfig()),scE.ipcMain.handle("bpe:setCustomConfig",(e,t)=>{{if(!t||typeof t!="object")return!1;return scWriteConfig(t)}}),scE.ipcMain.handle("bpe:applyWindowTweaks",(e,t)=>{{let w=scGetMainWin();if(!w||!t||typeof t!="object")return!1;try{{w.setAlwaysOnTop(Boolean(t.alwaysOnTop));let op=Math.max(0.45,Math.min(1,(Number(t.windowOpacity)||100)/100));w.setOpacity(op);return!0}}catch{{return!1}}}}),scE.ipcMain.handle("bpe:getSysStats",()=>{{let tot=scOs.totalmem(),free=scOs.freemem(),pct=tot>0?Math.round(((tot-free)/tot)*100):0;return{{ramUsedPct:pct,ramFreeGB:+(free/1073741824).toFixed(1),ramTotalGB:+(tot/1073741824).toFixed(1),gmodPid:{gmod_expr}}}}}),scE.ipcMain.handle("bpe:getNetDiag",()=>scGetNetDiag()),scE.ipcMain.handle("bpe:checkHubUpdateNow",async()=>{{{set_feed_fn}();return await {check_upd_fn}()}}),scE.ipcMain.handle("bpe:trimMemory",async()=>{{try{{let w=scGetMainWin();if(w){{await w.webContents.session.clearCache();w.webContents.setBackgroundThrottling(!0)}}return!0}}catch{{return!1}}}})"#
    );
    if !main_code.contains("--max-old-space-size") && !main_code.contains("renderer-process-limit") {
        ipc_patch.push_str(
            r#",scE.app.commandLine.appendSwitch("js-flags","--max-old-space-size=256"),scE.app.commandLine.appendSwitch("renderer-process-limit","1")"#,
        );
    }
    main_code.insert_str(ipc_end_now, &ipc_patch);

    if let Some(pos) = main_code.find(".app.whenReady().then(async()=>{") {
        let insert_at = pos + ".app.whenReady().then(async()=>{".len();
        main_code.insert_str(insert_at, "await scStartMediaServer(),");
    }

    if let Some(wc_pos) = main_code.find("ipcMain.on(`window-control`,") {
        let slice = &main_code[wc_pos..main_code.len().min(wc_pos + 240)];
        if let Some(case_off) = slice.find("case`close`:") {
            let insert_at = wc_pos + case_off + "case`close`:".len();
            main_code.insert_str(
                insert_at,
                "if(scReadConfig().closeToTray){scGetMainWin()?.hide();break}",
            );
        }
    }

    if let Some(hide_pos) = main_code.find(".on(`hide`,()=>{") {
        let insert_at = hide_pos + ".on(`hide`,()=>{".len();
        main_code.insert_str(
            insert_at,
            "let _scW=scGetMainWin();_scW?.webContents.setBackgroundThrottling(!0);_scW?.webContents.session.clearCache().catch(()=>{});",
        );
    }

    let spawn_marker = ".spawn)(t.stubPath,";
    let spawn_pos = main_code
        .find(spawn_marker)
        .ok_or_else(|| "Версия Shinri Hub несовместима с патчем (не найден spawn запуска игры).".to_string())?;
    let args_start = spawn_pos + spawn_marker.len();
    let cwd_off = main_code[args_start..]
        .find(",{cwd:t.hostDir")
        .ok_or_else(|| "Версия Shinri Hub несовместима с патчем (не найден cwd аргумент spawn).".to_string())?;
    let args_end = args_start + cwd_off;
    let orig_args = main_code[args_start..args_end].to_string();

    let pre_slice = &main_code[spawn_pos.saturating_sub(24)..spawn_pos];
    let pid_var = pre_slice
        .rfind('=')
        .and_then(|eq| find_ident_before(pre_slice, eq))
        .unwrap_or_else(|| "r".to_string());

    let stmt_end_off = main_code[args_end..]
        .find("windowsHide:!1});")
        .ok_or_else(|| "Версия Shinri Hub несовместима с патчем (не найден конец spawn).".to_string())?;
    let after_stmt = args_end + stmt_end_off + "windowsHide:!1});".len();
    main_code.insert_str(after_stmt, &format!("scBoostPid({pid_var}?.pid);"));
    main_code.replace_range(args_start..args_end, &format!("scApplyArgs({orig_args})"));

    main_code.push('\n');
    main_code.push_str(MAIN_HELPERS);
    Ok(main_code)
}

pub fn detect_hub_roots() -> Vec<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        candidates.push(PathBuf::from(&local_app).join("Programs").join("Shinri Hub"));
        candidates.push(PathBuf::from(&local_app).join("Shinri Hub"));
    }
    if let Ok(pf) = std::env::var("ProgramFiles") {
        candidates.push(PathBuf::from(&pf).join("Shinri Hub"));
    }
    if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
        candidates.push(PathBuf::from(&pf86).join("Shinri Hub"));
    }
    for drive in ["C", "D", "E", "F"] {
        candidates.push(PathBuf::from(format!("{drive}:\\Shinri Hub")));
        candidates.push(PathBuf::from(format!("{drive}:\\shinri\\Shinri Hub")));
        candidates.push(PathBuf::from(format!("{drive}:\\Games\\Shinri Hub")));
    }

    for reg_root in [
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall",
        r"HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall",
        r"HKLM\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
    ] {
        if let Ok(out) = Command::new("reg.exe")
            .args(["query", reg_root, "/s", "/f", "Shinri Hub", "/d"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                let trimmed = line.trim();
                if trimmed.contains("REG_SZ")
                    && (trimmed.contains("InstallLocation") || trimmed.contains("DisplayIcon"))
                {
                    if let Some((_, val)) = trimmed.split_once("REG_SZ") {
                        let cleaned = val.trim().trim_matches('"').split(',').next().unwrap_or("").trim();
                        let p = PathBuf::from(cleaned);
                        if p.is_file() {
                            if let Some(parent) = p.parent() {
                                candidates.push(parent.to_path_buf());
                            }
                        } else if p.is_dir() {
                            candidates.push(p);
                        }
                    }
                }
            }
        }
    }

    let mut out = Vec::new();
    for c in candidates {
        if is_valid_hub_root(&c) && !out.contains(&c) {
            out.push(c);
        }
    }
    out
}

pub fn is_valid_hub_root(root: &Path) -> bool {
    root.join("Shinri Hub.exe").is_file() && root.join("resources").join("app.asar").is_file()
}

pub fn is_hub_running() -> bool {
    Command::new("tasklist.exe")
        .args(["/FI", "IMAGENAME eq Shinri Hub.exe", "/NH"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_ascii_lowercase().contains("shinri hub.exe"))
        .unwrap_or(false)
}

pub fn close_hub_process() -> Result<(), String> {
    let status = Command::new("taskkill.exe")
        .args(["/IM", "Shinri Hub.exe", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Не удалось запустить taskkill: {e}"))?;
    if !status.success() && is_hub_running() {
        return Err("Не удалось закрыть Shinri Hub.exe. Закройте его вручную.".to_string());
    }
    std::thread::sleep(std::time::Duration::from_millis(350));
    Ok(())
}

pub fn inspect_target(root: &Path) -> TargetStatus {
    let hub_running = is_hub_running();
    if root.as_os_str().is_empty() {
        return TargetStatus {
            kind: TargetKind::Empty,
            hub_running,
        };
    }
    if !root.exists() {
        return TargetStatus {
            kind: TargetKind::Invalid("Указанная папка не существует".to_string()),
            hub_running,
        };
    }
    if !root.join("Shinri Hub.exe").is_file() {
        return TargetStatus {
            kind: TargetKind::Invalid("В папке нет Shinri Hub.exe. Укажите именно корневую папку лаунчера.".to_string()),
            hub_running,
        };
    }
    let asar_path = root.join("resources").join("app.asar");
    if !asar_path.is_file() {
        return TargetStatus {
            kind: TargetKind::Invalid("Не найден файл resources\\app.asar".to_string()),
            hub_running,
        };
    }
    let bak_exists = root.join("resources").join("app.asar.bak").is_file();
    let installed = match AsarArchive::from_file(&asar_path) {
        Ok(arc) => arc.has_file("packages/renderer/dist/shinri-custom.js"),
        Err(_) => false,
    };
    let kind = if installed {
        TargetKind::ModInstalled {
            has_backup: bak_exists,
        }
    } else {
        TargetKind::Clean
    };
    TargetStatus { kind, hub_running }
}

pub fn install_mod(
    root: &Path,
    create_backup: bool,
    clean_userdata: bool,
    close_if_running: bool,
    log: &mut Vec<String>,
) -> Result<(), String> {
    install_mod_inner(root, create_backup, clean_userdata, true, close_if_running, log)
}

fn install_mod_inner(
    root: &Path,
    create_backup: bool,
    clean_userdata: bool,
    check_running: bool,
    close_if_running: bool,
    log: &mut Vec<String>,
) -> Result<(), String> {
    if !is_valid_hub_root(root) {
        return Err("Указана неверная корневая папка Shinri Hub".to_string());
    }

    if check_running && is_hub_running() {
        if close_if_running {
            log.push("Завершение запущенного Shinri Hub...".to_string());
            close_hub_process()?;
        } else {
            return Err("Shinri Hub сейчас запущен. Закройте его перед установкой.".to_string());
        }
    }

    let resources_dir = root.join("resources");
    let asar_path = resources_dir.join("app.asar");
    let backup_path = resources_dir.join("app.asar.bak");
    let perf_bak_path = resources_dir.join("app.asar.perf.bak");
    let tmp_path = resources_dir.join("app.asar.tmp");

    let (source_path, need_backup, wipe_stale_perf_bak) = if backup_path.is_file() {
        log.push("Найден бэкап app.asar.bak — ставим обновление мода на базу...".to_string());
        let had_perf = AsarArchive::from_file(&asar_path)
            .map(|a| a.has_file("packages/renderer/dist/shinri-perf.js"))
            .unwrap_or(false);
        (backup_path.clone(), false, had_perf && perf_bak_path.is_file())
    } else {
        let probe = AsarArchive::from_file(&asar_path)?;
        if probe.has_file("packages/renderer/dist/shinri-custom.js") {
            return Err("В app.asar уже установлен Shinri Studio, но отсутствует app.asar.bak. Переустановите хаб.".to_string());
        }
        (asar_path.clone(), create_backup, false)
    };

    log.push("Чтение структуры app.asar...".to_string());
    let archive = AsarArchive::from_file(&source_path)?;

    let main_bytes = archive.read_file_bytes("packages/main/dist/index.cjs")?;
    let main_raw = String::from_utf8(main_bytes)
        .map_err(|_| "Файл packages/main/dist/index.cjs не является UTF-8".to_string())?;

    let html_bytes = archive.read_file_bytes("packages/renderer/dist/index.html")?;
    let mut html_code = String::from_utf8(html_bytes)
        .map_err(|_| "Файл packages/renderer/dist/index.html не является UTF-8".to_string())?;

    if !html_code.contains(HTML_HEAD_TARGET) {
        return Err("Версия Shinri Hub несовместима с патчем (не найден CSS-якорь в index.html).".to_string());
    }

    log.push("Внедрение патча в main/index.cjs и renderer/index.html...".to_string());
    let main_code = patch_dynamic_main(main_raw)?;
    html_code = html_code.replacen(HTML_HEAD_TARGET, HTML_HEAD_PATCH, 1);

    let mut overrides = HashMap::new();
    overrides.insert("packages/main/dist/index.cjs".to_string(), main_code.into_bytes());
    overrides.insert("packages/renderer/dist/index.html".to_string(), html_code.into_bytes());
    overrides.insert("packages/renderer/dist/shinri-custom.css".to_string(), MOD_CSS.to_vec());
    overrides.insert("packages/renderer/dist/shinri-custom.js".to_string(), MOD_JS.to_vec());

    log.push("Пересборка и проверка SHA256-хешей app.asar...".to_string());
    archive.repack_to_file(&tmp_path, &overrides, &[])?;

    if need_backup {
        log.push("Создание резервной копии resources\\app.asar.bak...".to_string());
        if let Err(e) = fs::copy(&asar_path, &backup_path) {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Ошибка создания бэкапа app.asar.bak: {e}"));
        }
    }

    if let Err(e) = fs::rename(&tmp_path, &asar_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Не удалось заменить app.asar: {e}"));
    }

    if wipe_stale_perf_bak {
        let _ = fs::remove_file(&perf_bak_path);
        log.push("Примечание: стоял Shinri Performance — его можно заново поставить поверх обновлённого Shinri Studio.".to_string());
    }

    if clean_userdata {
        clear_mod_userdata(log);
    }

    log.push("Готово! Мод Shinri Studio успешно установлен.".to_string());
    Ok(())
}

pub fn uninstall_mod(root: &Path, close_if_running: bool, log: &mut Vec<String>) -> Result<(), String> {
    uninstall_mod_inner(root, true, close_if_running, log)
}

fn uninstall_mod_inner(
    root: &Path,
    check_running: bool,
    close_if_running: bool,
    log: &mut Vec<String>,
) -> Result<(), String> {
    if !is_valid_hub_root(root) {
        return Err("Указана неверная корневая папка Shinri Hub".to_string());
    }

    if check_running && is_hub_running() {
        if close_if_running {
            log.push("Завершение запущенного Shinri Hub...".to_string());
            close_hub_process()?;
        } else {
            return Err("Shinri Hub сейчас запущен. Закройте его перед удалением мода.".to_string());
        }
    }

    let resources_dir = root.join("resources");
    let asar_path = resources_dir.join("app.asar");
    let backup_path = resources_dir.join("app.asar.bak");

    if backup_path.is_file() {
        log.push("Восстановление app.asar из app.asar.bak...".to_string());
        fs::copy(&backup_path, &asar_path)
            .map_err(|e| format!("Ошибка восстановления app.asar: {e}"))?;
        let _ = fs::remove_file(&backup_path);
        log.push("Мод Shinri Studio удалён, предыдущее состояние восстановлено.".to_string());
        return Ok(());
    }

    Err("Не найден файл резервной копии resources\\app.asar.bak.".to_string())
}

fn clear_mod_userdata(log: &mut Vec<String>) {
    if let Ok(appdata) = std::env::var("APPDATA") {
        let base = PathBuf::from(appdata);
        for sub in ["st-hub", "Shinri Trial"] {
            let dir = base.join(sub);
            for name in ["shinri-custom.json", "shinri-studio-library.json"] {
                let p = dir.join(name);
                if p.is_file() && fs::remove_file(&p).is_ok() {
                    log.push(format!("Очищен прошлый профиль настроек мода ({sub}): {name}"));
                }
            }
        }
    }
}

pub fn launch_hub(root: &Path) -> Result<(), String> {
    let exe = root.join("Shinri Hub.exe");
    if !exe.is_file() {
        return Err("Не найден Shinri Hub.exe".to_string());
    }
    Command::new(exe)
        .spawn()
        .map_err(|e| format!("Не удалось запустить Shinri Hub: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_roundtrip_on_asar(env_var: &str, tmp_name: &str) {
        let Some(orig) = std::env::var_os(env_var).map(PathBuf::from) else {
            return;
        };
        if !orig.is_file() {
            return;
        }
        let tmp_root = std::env::temp_dir().join(tmp_name);
        let res_dir = tmp_root.join("resources");
        let _ = fs::remove_dir_all(&tmp_root);
        fs::create_dir_all(&res_dir).unwrap();
        fs::write(tmp_root.join("Shinri Hub.exe"), b"stub").unwrap();
        fs::copy(&orig, res_dir.join("app.asar")).unwrap();

        let st1 = inspect_target(&tmp_root);
        assert_eq!(st1.kind, TargetKind::Clean);

        let mut logs = Vec::new();
        install_mod_inner(&tmp_root, true, false, false, false, &mut logs).unwrap();
        assert!(res_dir.join("app.asar.bak").is_file());

        let st2 = inspect_target(&tmp_root);
        assert_eq!(st2.kind, TargetKind::ModInstalled { has_backup: true });

        let patched = AsarArchive::from_file(&res_dir.join("app.asar")).unwrap();
        assert!(patched.has_file("packages/renderer/dist/shinri-custom.css"));
        assert!(patched.has_file("packages/renderer/dist/shinri-custom.js"));
        let main_js = String::from_utf8(patched.read_file_bytes("packages/main/dist/index.cjs").unwrap()).unwrap();
        assert!(main_js.contains("bpe:scanSteamWE"));
        assert!(main_js.contains("bpe:applyWindowTweaks"));
        assert!(main_js.contains("bpe:getSysStats"));
        assert!(main_js.contains("bpe:getNetDiag"));
        assert!(main_js.contains("gmodLaunchArgs"));
        assert!(main_js.contains("gmodNetFix"));
        assert!(main_js.contains("closeToTray"));
        assert!(!main_js.contains("C:\\Users\\"));

        let custom_js = String::from_utf8(patched.read_file_bytes("packages/renderer/dist/shinri-custom.js").unwrap()).unwrap();
        assert!(!custom_js.contains("F9"));
        assert!(!custom_js.contains("F10"));
        assert!(!custom_js.contains("F11"));

        let check_js_path = tmp_root.join("check_main.cjs");
        fs::write(&check_js_path, main_js.as_bytes()).unwrap();
        let node_status = Command::new("node")
            .args(["--check", check_js_path.to_str().unwrap()])
            .status()
            .unwrap();
        assert!(node_status.success());

        let mut logs2 = Vec::new();
        install_mod_inner(&tmp_root, true, false, false, false, &mut logs2).unwrap();

        let mut logs3 = Vec::new();
        uninstall_mod_inner(&tmp_root, false, false, &mut logs3).unwrap();
        let st3 = inspect_target(&tmp_root);
        assert_eq!(st3.kind, TargetKind::Clean);
        assert!(!res_dir.join("app.asar.bak").exists());

        let _ = fs::remove_dir_all(&tmp_root);
    }

    #[test]
    fn install_reinstall_and_uninstall_roundtrip_23196() {
        test_roundtrip_on_asar("SHINRI_TEST_ORIG_ASAR", "shinri_installer_test_23196");
    }

    #[test]
    fn install_reinstall_and_uninstall_roundtrip_38213() {
        test_roundtrip_on_asar("SHINRI_TEST_38213_ASAR", "shinri_installer_test_38213");
    }
}
