"""Build the Windows x64 shell from Windows or WSL."""

import os
from pathlib import Path
import subprocess
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "native/windows"
SDK = "1.0.2903.40"
URL = f"https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{SDK}/microsoft.web.webview2.{SDK}.nupkg"
LIBS = (
    "lib/net462/Microsoft.Web.WebView2.Core.dll",
    "lib/net462/Microsoft.Web.WebView2.WinForms.dll",
    "runtimes/win-x64/native/WebView2Loader.dll",
)


def build():
    compiler = (
        Path(os.environ.get("WINDIR", "/mnt/c/Windows"))
        / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    )
    if not compiler.is_file():
        raise SystemExit("需要 Windows x64 .NET Framework 编译器或启用互操作的 WSL")
    OUT.mkdir(parents=True, exist_ok=True)
    version = (ROOT / "VERSION").read_text().strip()
    binary = OUT / "ZhiKe.exe"
    inputs = [
        ROOT / "VERSION",
        ROOT / "native/Window.cs",
        Path(__file__),
        *(OUT / Path(lib).name for lib in LIBS),
    ]
    if binary.exists() and all(
        p.exists() and p.stat().st_mtime <= binary.stat().st_mtime for p in inputs
    ):
        return
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        stage = Path(tmp)
        if not all((OUT / Path(lib).name).is_file() for lib in LIBS):
            package = stage / "webview.nupkg"
            with urlopen(URL, timeout=90) as response:
                package.write_bytes(response.read())
            with ZipFile(package) as archive:
                for lib in LIBS:
                    (stage / Path(lib).name).write_bytes(archive.read(lib))
            for lib in LIBS:
                (stage / Path(lib).name).replace(OUT / Path(lib).name)
        (stage / "Version.cs").write_text(
            f'[assembly: System.Reflection.AssemblyVersion("{version}")]'
        )
        from wsl_interop import launch

        launch(
            subprocess.run,
            [
                str(compiler),
                "/nologo",
                "/target:winexe",
                "/platform:x64",
                "/codepage:65001",
                "/out:ZhiKe.exe",
                "/r:System.Net.Http.dll",
                r"/r:..\Microsoft.Web.WebView2.Core.dll",
                r"/r:..\Microsoft.Web.WebView2.WinForms.dll",
                r"..\..\Window.cs",
                "Version.cs",
            ],
            cwd=stage,
            check=True,
        )
        (stage / "ZhiKe.exe").replace(OUT / "ZhiKe.exe")


if __name__ == "__main__":
    build()
