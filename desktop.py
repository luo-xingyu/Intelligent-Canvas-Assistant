"""User-session adapters; no system-wide service or registry changes."""

from pathlib import Path
import os, sys, subprocess as sp, shutil, base64, threading
from datetime import timedelta
from intelligence import date, now

WIN = sys.platform == "win32"
WSL = bool(os.getenv("WSL_DISTRO_NAME")) and not WIN
APP_DIR = Path(__file__).resolve().parent
URL = "http://127.0.0.1:5178"
DEFAULT = dict(enabled=False, login=False, minutes=15, hours=48)
tray = None


def windows_process(start, args, **kwargs):
    if WSL:
        from scripts.wsl_interop import launch
        return launch(start, args, **kwargs)
    return start(args, **kwargs)


def winpath(path):
    return (
        sp.check_output(["wslpath", "-w", str(path)], text=True).strip()
        if WSL
        else str(path)
    )


def login(enabled):
    if WIN or WSL:
        target = winpath((APP_DIR if WSL else Path.cwd()) / ("start-wsl.cmd" if WSL else "start.cmd"))
        args = "--background"
        if WIN and (APP_DIR / "runtime/pythonw.exe").is_file():
            target = str(APP_DIR / "runtime/pythonw.exe")
            args = f'"{APP_DIR / "app.py"}" --background'
        script = """$ErrorActionPreference='Stop';$p=Join-Path ([Environment]::GetFolderPath('Startup')) 'ZhiKeCanvas.lnk';"""
        if enabled:
            script += (
                "$l=(New-Object -ComObject WScript.Shell).CreateShortcut($p);$l.TargetPath='"
                + target.replace("'", "''")
                + "';$l.Arguments='"
                + args.replace("'", "''")
                + "';$l.WorkingDirectory='"
                + str(winpath(Path.cwd())).replace("'", "''")
                + "';$l.WindowStyle=7;$l.Save()"
            )
        else:
            script += "Remove-Item -LiteralPath $p -ErrorAction SilentlyContinue"
        windows_process(
            sp.run,
            [
                "powershell.exe",
                "-NoProfile",
                "-EncodedCommand",
                base64.b64encode(script.encode("utf-16le")).decode(),
            ],
            check=True,
            timeout=15,
        )
    else:
        p = (
            Path(os.getenv("XDG_CONFIG_HOME") or Path.home() / ".config")
            / "autostart/zhike-canvas.desktop"
        )
        if not enabled:
            p.unlink(missing_ok=True)
            return
        p.parent.mkdir(exist_ok=True, parents=True)
        path = (os.getenv("ZHIKE_START") or str(Path.cwd() / "start.sh")).replace(
            "%", "%%"
        )
        for c in ("\\", '"', "`", "$"):
            path = path.replace(c, "\\" + c)
        p.write_text(
            "[Desktop Entry]\nType=Application\nName=Canvas Assistant\nExec="
            + ("" if os.getenv("ZHIKE_START") else "sh ")
            + '"'
            + path
            + '" --background\n',
            encoding="utf8",
        )


def open_page(updates=False):
    if WIN or WSL:
        executable = APP_DIR / "native/windows/ZhiKe.exe"
        if not executable.exists():
            raise FileNotFoundError("缺少桌面组件，请运行 scripts/build_native.py")
        args = [str(executable)]
    else:
        args = [
            "/usr/bin/python3"
            if Path("/usr/bin/python3").is_file()
            else sys.executable,
            str(APP_DIR / "native/linux_window.py"),
        ]
    if updates:
        args.append("--updates")
    return windows_process(sp.Popen, args)


def start_tray(callback):
    global tray
    if WIN or WSL:
        if tray and tray.poll() is None:
            return
        tray = windows_process(
            sp.Popen,
            [
                "powershell.exe",
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-File",
                winpath(APP_DIR / "tray.ps1"),
            ],
            stdin=sp.PIPE,
            stdout=sp.PIPE,
            text=True,
        )
        if tray.stdout.readline().strip() != "ready":
            raise ValueError("无法启动 Windows 托盘，请检查 PowerShell 脚本策略")

        def listen(proc):
            for line in proc.stdout:
                callback(line.strip())

        threading.Thread(target=listen, args=(tray,), daemon=True).start()
    elif not shutil.which("notify-send"):
        raise ValueError("请先安装 libnotify-bin 或 libnotify 并登录桌面会话")


def stop_tray():
    global tray
    if tray:
        tray.stdin.close()
        tray = None


def notify(message):
    if WIN or WSL:
        if not tray or tray.poll() is not None:
            raise ValueError("托盘已退出")
        tray.stdin.write(base64.b64encode(message.encode()).decode() + "\n")
        tray.stdin.flush()
    else:
        sp.run(["notify-send", "知课", message], check=True, timeout=10)


def deliver(s, message):
    log = s.s.setdefault("notices", [])
    entry = dict(at=now().isoformat(), message=message, status="发送失败")
    log.insert(0, entry)
    del log[40:]
    notify(message)
    entry["status"] = "已发送"


def next_reminder(state):
    if not state.get("desktop", {}).get("enabled"):
        return None
    stamps = []
    for todo in state.get("todos", {}).values():
        stamp = todo_time(todo.get("at") or todo.get("time", ""))
        if stamp and stamp > now() and todo.get("reminded") != stamp.isoformat():
            stamps.append(stamp)
    return min(stamps).isoformat() if stamps else None


def quiet(state):
    current = now()
    hours = state.get("desktop", {}).get("quiet")
    if not hours:
        return False
    a, b = hours
    return a <= current.hour < b if a < b else current.hour >= a or current.hour < b


def configure(s, d, callback):
    pref = {k: d[k] for k in DEFAULT}
    if (
        type(pref["enabled"]) != bool
        or type(pref["login"]) != bool
        or pref["minutes"] not in (5, 15, 30, 60)
        or not 1 <= pref["hours"] <= 8760
    ):
        raise ValueError("请检查同步间隔与提醒时间")
    if pref["login"] and not pref["enabled"]:
        raise ValueError("请先开启后台提醒")
    if d.get("quiet"):
        hours = d["quiet"]
        if not isinstance(hours, list) or len(hours) != 2 or hours[0] == hours[1] or not all(type(h) is int and 0 <= h < 24 for h in hours):
            raise ValueError("请选择有效的免打扰时段")
        pref["quiet"] = hours
    old = s.s.get("desktop", DEFAULT)
    if pref["enabled"]:
        start_tray(callback)
    if old["login"] != pref["login"]:
        login(pref["login"])
    if not pref["enabled"]:
        stop_tray()
    if old != pref:
        s.s.pop("nextSync", None)
    s.s["desktop"] = pref
    if not old["enabled"]:
        s.s["seenUpdates"] = [n["at"] for n in s.s.get("courseUpdates", [])]
        s.s["seenNews"] = [n["id"] + n["at"] for n in s.s["news"]]
        s.s.pop("nextSync", None)
    s.save()
    return pref


def snooze(s):
    s.s["snooze"] = (now() + timedelta(hours=1)).isoformat()
    s.s["seenDue"] = []
    s.save()


def todo_time(value):
    from datetime import datetime

    try:
        stamp = datetime.fromisoformat(value)
        return stamp if stamp.tzinfo else stamp.replace(tzinfo=now().tzinfo)
    except (ValueError, TypeError):
        return None


def remind_todos(s, callback, lock):
    if not s.s.get("desktop", {}).get("enabled") or quiet(s.s):
        return
    current = now()
    if s.s.get("snooze") and date(s.s["snooze"]) > current:
        return
    for todo in list(s.s["todos"].values()):
        stamp = todo_time(todo.get("at") or todo["time"])
        if not stamp or not stamp <= current < stamp + timedelta(hours=24):
            continue
        if todo.get("reminded") == stamp.isoformat():
            continue
        try:
            start_tray(callback)
            deliver(s, ("补发提醒 · " if current - stamp > timedelta(minutes=2) else "待办到时 · ") + stamp.strftime("%H:%M") + " · " + todo["name"][:60])
        except (OSError, ValueError, sp.SubprocessError):
            with lock:
                s.s["desktopError"] = "待办提醒发送失败，请检查系统通知和托盘"
                s.save()
            return
        with lock:
            if s.s.get("desktopError", "").startswith("待办提醒"):
                s.s.pop("desktopError", None)
            todo["reminded"] = stamp.isoformat()
            s.save()


def sync_due(s):
    pref = s.s.get("desktop", DEFAULT)
    return bool(pref["enabled"] and s.client and
                (not s.s.get("nextSync") or date(s.s["nextSync"]) <= now()) and
                (not s.s.get("synced") or
                 now() - date(s.s["synced"]) >= timedelta(minutes=pref["minutes"])))


def tick(s, callback, *, collected=False, failed=False):
    pref = s.s.get("desktop", DEFAULT)
    if not pref["enabled"]:
        return
    if s.s.get("nextSync") and date(s.s["nextSync"]) > now():
        return
    s.s["nextSync"] = (now() + timedelta(minutes=pref["minutes"])).isoformat()
    try:
        start_tray(callback)
        if failed:
            raise RuntimeError("后台同步失败")
        if not collected and s.client and (
            not s.s.get("synced")
            or now() - date(s.s["synced"]) >= timedelta(minutes=pref["minutes"])
        ):
            s.sync()
        if quiet(s.s) or (s.s.get("snooze") and date(s.s["snooze"]) > now()):
            return
        news = {n["id"] + n["at"] for n in s.s["news"]}
        due = {
            x["id"] + x["due"]
            for x in s.items.values()
            if x["kind"] == "a"
            and not x["submitted"]
            and x["due"]
            and now() < date(x["due"]) <= now() + timedelta(hours=pref["hours"])
        }
        updates = len(news - set(s.s.get("seenNews", [])))
        near = len(due - set(s.s.get("seenDue", [])))
        changes = s.s.get("courseUpdates", [])
        fresh = [x for x in changes if x["at"] not in s.s.get("seenUpdates", [])]
        if updates or near or fresh:
            detail = (fresh[0]["name"][:36] + " · " + fresh[0]["summary"] + "。") if fresh else ""
            deliver(s, detail + f"{updates + len(fresh)} 条课程更新，{near} 项作业即将截止。")
        s.s["seenUpdates"] = [x["at"] for x in changes]
        s.s.update(seenNews=list(news), seenDue=list(due), desktopError="")
    except Exception as exc:
        s.s["desktopError"] = "后台同步或通知失败：" + type(exc).__name__
    finally:
        s.save()
