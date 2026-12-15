"""Build on x64 Windows or WSL using the .NET Framework C# compiler."""

from pathlib import Path
import os, subprocess

root = Path(__file__).resolve().parent
compiler = (
    Path(os.environ.get("WINDIR", "/mnt/c/Windows"))
    / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
)
subprocess.run(
    [
        str(compiler),
        "/nologo",
        "/target:winexe",
        "/platform:x64",
        "/codepage:65001",
        "/out:ZhiKe.exe",
        "/r:System.Net.Http.dll",
        "/r:Microsoft.Web.WebView2.Core.dll",
        "/r:Microsoft.Web.WebView2.WinForms.dll",
        r"..\Window.cs",
    ],
    cwd=root / "native/windows",
    check=True,
)
