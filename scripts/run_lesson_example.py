import asyncio
import os
from pathlib import Path
import sys


def main():
    root = Path.cwd().resolve()
    program = Path(sys.argv[1]).resolve()
    if program.parent != root:
        raise ValueError("Example must reside in its working directory")
    source = program.read_text(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    runtime_roots = [root, Path(sys.base_prefix).resolve(), Path(sys.prefix).resolve()]
    if "WINDIR" in os.environ:
        runtime_roots.append((Path(os.environ["WINDIR"]) / "Fonts").resolve())
    wakeup_codes = {asyncio.selector_events.BaseSelectorEventLoop._make_self_pipe.__code__}
    if sys.platform == "win32":
        wakeup_codes.add(asyncio.proactor_events.BaseProactorEventLoop._make_self_pipe.__code__)

    def local_path(value):
        if isinstance(value, int):
            return value in (0, 1, 2)
        return Path(os.fsdecode(value)).resolve().is_relative_to(root)

    def readable_path(value):
        if isinstance(value, int):
            return value in (0, 1, 2)
        path = Path(os.fsdecode(value)).resolve()
        return any(path.is_relative_to(allowed) for allowed in runtime_roots)

    def guard(event, arguments):
        if event.startswith("socket."):
            frame = sys._getframe(1)
            while frame is not None and frame.f_code not in wakeup_codes:
                frame = frame.f_back
            internal = event == "socket.__new__" or (
                event in {"socket.bind", "socket.connect"} and arguments[1][0] in {"127.0.0.1", "::1"}
            )
            if frame is None or not internal:
                raise PermissionError("Network and child processes are disabled in lesson examples")
        if event in {"subprocess.Popen", "os.system", "os.fork", "pty.spawn"} or event.startswith(("os.exec", "os.spawn")):
            raise PermissionError("Network and child processes are disabled in lesson examples")
        if event == "open":
            path, mode, flags = arguments
            write = any(character in (mode or "") for character in "wax+") or flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND)
            if write and not local_path(path):
                raise PermissionError("Example writes must stay inside its temporary directory")
            if not write and not readable_path(path):
                raise PermissionError("Example reads are limited to temporary files and installed runtime libraries")
        paths = {
            "os.remove": (0,), "os.rmdir": (0,), "os.mkdir": (0,), "os.chdir": (0,), "os.rename": (0, 1),
            "os.chmod": (0,), "os.utime": (0,), "os.truncate": (0,), "os.link": (0, 1), "os.symlink": (0, 1),
        }
        if event in paths and any(not local_path(arguments[index]) for index in paths[event]):
            raise PermissionError("Example filesystem changes must stay inside its temporary directory")

    sys.addaudithook(guard)
    exec(compile(source, str(program), "exec"), {"__name__": "__main__", "__file__": str(program)})


if __name__ == "__main__":
    main()
