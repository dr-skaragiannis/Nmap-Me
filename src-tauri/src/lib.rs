// Live mode: run the real nmap, but only against scanme.nmap.org and only with
// options the lab teaches. Validation lives here, not in the web view, so a
// modified frontend still cannot point the student's nmap anywhere else.
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, Instant};

const TARGETS: [&str; 2] = ["scanme.nmap.org", "45.33.32.156"];
/// Nmap asks people to keep scans of scanme light; a classroom of students shares one host.
const MAX_LIVE_SCANS: u32 = 20;
const TIMEOUT: Duration = Duration::from_secs(300);
static SCANS: AtomicU32 = AtomicU32::new(0);

const FLAGS: [&str; 24] = [
  "-sS", "-sT", "-sU", "-sA", "-sF", "-sN", "-sX", "-sn", "-Pn", "-sV", "-sC", "-O", "-A", "-F", "-v", "-vv",
  "--reason", "--open", "-n", "--traceroute", "-PE", "-T0", "-T1", "-T2",
];
const MORE_FLAGS: [&str; 2] = ["-T3", "-T4"];
const SCRIPTS: [&str; 9] = [
  "default", "safe", "discovery", "version", "banner", "http-title", "ssh-hostkey", "http-server-header", "http-headers",
];

fn ports_ok(v: &str) -> bool {
  !v.is_empty() && v.len() <= 200 && v.chars().all(|c| c.is_ascii_digit() || ",-TU:".contains(c))
}

/// Checks the arguments after `nmap`. Returns them unchanged, or why they are refused.
fn validate(args: &[String]) -> Result<Vec<String>, String> {
  let mut out = Vec::new();
  let mut target = None;
  let mut udp = false;
  let mut ports = false;
  let mut i = 0;
  while i < args.len() {
    let a = args[i].as_str();
    if FLAGS.contains(&a) || MORE_FLAGS.contains(&a) {
      udp |= a == "-sU";
      out.push(a.to_string());
    } else if a == "-p" || a == "--top-ports" || a == "--script" || a == "--version-intensity" {
      let v = args.get(i + 1).ok_or(format!("{a} needs a value"))?;
      let ok = match a {
        "-p" => ports_ok(v),
        "--script" => v.split(',').all(|s| SCRIPTS.contains(&s)),
        _ => v.parse::<u32>().map(|n| n <= 1000).unwrap_or(false),
      };
      if !ok { return Err(format!("live mode does not allow {a} {v}")); }
      ports |= a == "-p";
      out.push(a.to_string());
      out.push(v.clone());
      i += 1;
    } else if let Some(v) = a.strip_prefix("-p") {
      if !ports_ok(v) { return Err(format!("live mode does not allow {a}")); }
      ports = true;
      out.push(a.to_string());
    } else if a.starts_with('-') {
      return Err(format!("live mode does not allow {a}"));
    } else if TARGETS.contains(&a.to_ascii_lowercase().as_str()) && target.is_none() {
      target = Some(a.to_ascii_lowercase());
    } else {
      return Err("live mode scans scanme.nmap.org only, one target per scan".into());
    }
    i += 1;
  }
  // A full UDP scan of scanme takes about 20 minutes; ask for a port list instead.
  if udp && !ports { return Err("live UDP scans need -p with a short port list".into()); }
  out.push(target.ok_or("no target: add scanme.nmap.org")?);
  Ok(out)
}

fn nmap_path() -> Option<String> {
  let candidates = [
    "nmap",
    r"C:\Program Files (x86)\Nmap\nmap.exe",
    r"C:\Program Files\Nmap\nmap.exe",
    "/usr/bin/nmap",
    "/usr/local/bin/nmap",
    "/opt/homebrew/bin/nmap",
  ];
  candidates.iter().find(|c| quiet(c).arg("-V").output().map(|o| o.status.success()).unwrap_or(false)).map(|s| s.to_string())
}

fn quiet(program: &str) -> Command {
  #[allow(unused_mut)]
  let mut c = Command::new(program);
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
  }
  c
}

/// The installed nmap's version line, or None when nmap is not installed.
#[tauri::command]
async fn nmap_version() -> Option<String> {
  let p = nmap_path()?;
  let o = quiet(&p).arg("-V").output().ok()?;
  String::from_utf8_lossy(&o.stdout).lines().find(|l| !l.trim().is_empty()).map(|l| l.trim().to_string())
}

/// Runs a validated scan of scanme.nmap.org and returns its normal output.
#[tauri::command]
async fn run_live_nmap(args: Vec<String>) -> Result<String, String> {
  let args = validate(&args)?;
  if SCANS.fetch_add(1, Ordering::SeqCst) >= MAX_LIVE_SCANS {
    return Err(format!("live scan limit reached ({MAX_LIVE_SCANS} per session): be kind to scanme.nmap.org, use simulation mode"));
  }
  let p = nmap_path().ok_or("nmap is not installed (https://nmap.org/download)")?;
  let mut child = quiet(&p).args(&args).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
  let start = Instant::now();
  loop {
    if child.try_wait().map_err(|e| e.to_string())?.is_some() { break; }
    if start.elapsed() > TIMEOUT {
      let _ = child.kill();
      return Err("scan took longer than 5 minutes and was stopped".into());
    }
    std::thread::sleep(Duration::from_millis(150));
  }
  let o = child.wait_with_output().map_err(|e| e.to_string())?;
  let mut text = String::from_utf8_lossy(&o.stdout).to_string();
  let err = String::from_utf8_lossy(&o.stderr);
  if !err.trim().is_empty() { text.push_str(&err); }
  Ok(text)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![nmap_version, run_live_nmap])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}

#[cfg(test)]
mod tests {
  use super::validate;
  fn v(s: &str) -> Result<Vec<String>, String> { validate(&s.split_whitespace().map(String::from).collect::<Vec<_>>()) }

  #[test]
  fn allows_lab_scans_of_scanme() {
    assert!(v("-sV -T4 scanme.nmap.org").is_ok());
    assert!(v("-p 22,80 --script http-title scanme.nmap.org").is_ok());
    assert!(v("-sU -p 123 45.33.32.156").is_ok());
    assert!(v("-p22 scanme.nmap.org").is_ok());
  }

  #[test]
  fn refuses_everything_else() {
    assert!(v("example.com").is_err());
    assert!(v("scanme.nmap.org 10.0.0.1").is_err());
    assert!(v("-iL targets.txt scanme.nmap.org").is_err());
    assert!(v("-oN /etc/passwd scanme.nmap.org").is_err());
    assert!(v("--script vuln scanme.nmap.org").is_err());
    assert!(v("--script-args x=1 scanme.nmap.org").is_err());
    assert!(v("-T5 scanme.nmap.org").is_err());
    assert!(v("-sU scanme.nmap.org").is_err());
    assert!(v("-p 22;calc scanme.nmap.org").is_err());
    assert!(v("-sV").is_err());
  }
}
