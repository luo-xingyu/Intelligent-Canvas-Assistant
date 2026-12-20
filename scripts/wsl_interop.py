"""Run a Windows executable when WSL lost its PE binfmt registration."""

import errno
import os
from pathlib import Path
import shutil


def launch(start, args, **kwargs):
    try:
        return start(args, **kwargs)
    except OSError as error:
        if (
            error.errno != errno.ENOEXEC
            or not (os.getenv("WSL_DISTRO_NAME") or os.getenv("WSL_INTEROP"))
            or not Path("/init").is_file()
        ):
            raise
        exe = shutil.which(args[0])
        if not exe or not exe.lower().endswith(".exe"):
            raise
        # WSL init expects the PE path followed by the full argv, including argv[0].
        return start(["/init", exe, *args], **kwargs)
