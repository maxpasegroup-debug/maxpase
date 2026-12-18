"""Render one page in a private working directory. Only raster data leaves the worker."""

import ctypes as c
import errno
import os
from pathlib import Path
import re
import resource
import subprocess
import sys


def isolate():
    # Linux Landlock ABI 3 covers filesystem access including truncation. Never fall
    # back to running document parsers with the application user's full access.
    libc = c.CDLL(None, use_errno=True)
    create_ruleset, add_rule, restrict_self = 444, 445, 446
    if os.uname().machine not in ("x86_64", "aarch64") or libc.syscall(create_ruleset, 0, 0, 1) < 3:
        raise RuntimeError("Landlock ABI 3 required")

    def check(result):
        if result < 0:
            raise OSError(c.get_errno(), "Preview isolation failed")
        return result

    check(libc.prctl(38, 1, 0, 0, 0))  # PR_SET_NO_NEW_PRIVS
    handled = c.c_uint64((1 << 15) - 1)
    rules = check(libc.syscall(create_ruleset, c.byref(handled), c.sizeof(handled), 0))

    class PathRule(c.Structure):
        _pack_ = 1
        _fields_ = [("access", c.c_uint64), ("parent_fd", c.c_int32)]

    def allow(path, rights):
        if not os.path.exists(path):
            return
        fd = os.open(path, os.O_PATH | os.O_CLOEXEC)
        try:
            check(libc.syscall(add_rule, rules, 1, c.byref(PathRule(rights, fd)), 0))
        finally:
            os.close(fd)

    execute, write, read, listing = 1, 2, 4, 8
    for path in ("/usr/lib", "/usr/lib64", "/usr/bin"):
        allow(path, read | listing | execute)
    for path in ("/usr/share", "/etc/fonts", "/etc/libreoffice", "/var/cache/fontconfig"):
        allow(path, read | listing)
    for path in ("/etc/ld.so.cache", "/etc/localtime", "/dev/urandom", "/dev/random"):
        allow(path, read)
    allow("/dev/null", read | write)
    allow(".", handled.value & ~execute)
    check(libc.syscall(restrict_self, rules, 0))
    os.close(rules)

    # Disallow network connections (including local services), signalling other
    # processes and inspecting their memory. Child processes inherit these rules.
    sec = c.CDLL("libseccomp.so.2")
    sec.seccomp_init.restype = c.c_void_p
    context = c.c_void_p(sec.seccomp_init(c.c_uint32(0x7fff0000)))  # SCMP_ACT_ALLOW
    if not context:
        raise RuntimeError("Unable to create syscall filter")
    # LibreOffice creates a local profile lock socket. Permit AF_UNIX only.
    class Argument(c.Structure):
        _fields_ = [("argument", c.c_uint), ("comparison", c.c_int),
                    ("a", c.c_uint64), ("b", c.c_uint64)]

    nonlocal_socket = Argument(0, 1, 1, 0)  # SCMP_CMP_NE, AF_UNIX
    check(sec.seccomp_rule_add_array(context, 0x50000 | errno.EPERM,
                                     check(sec.seccomp_syscall_resolve_name(b"socket")), 1, c.byref(nonlocal_socket)))
    # Landlock restricts open/bind but not access(). Make the pipe probe use
    # OSL_SOCKET_PATH inside the job directory instead of the shared /tmp.
    for name, index in (("access", 1), ("faccessat", 2), ("faccessat2", 2)):
        number = sec.seccomp_syscall_resolve_name(name.encode())
        if number >= 0:
            writable = Argument(index, 4, os.W_OK, 0)  # SCMP_CMP_EQ
            check(sec.seccomp_rule_add_array(context, 0x50000 | errno.EACCES, number, 1, c.byref(writable)))
    for name in ("connect", "ptrace", "process_vm_readv", "process_vm_writev",
                 "pidfd_getfd", "kill", "pidfd_send_signal", "io_uring_setup"):
        number = check(sec.seccomp_syscall_resolve_name(name.encode()))
        check(sec.seccomp_rule_add(context, 0x50000 | errno.EPERM, number, 0))
    check(sec.seccomp_load(context))
    sec.seccomp_release(context)
    for kind, limit in ((resource.RLIMIT_CPU, 25), (resource.RLIMIT_AS, 2048 << 20),
                        (resource.RLIMIT_FSIZE, 300 << 20), (resource.RLIMIT_CORE, 0)):
        resource.setrlimit(kind, (limit, limit))


def render(source, page):
    isolate()
    pdf = Path("submission.pdf")
    if not pdf.exists():
        profile = Path("profile").absolute()
        (profile / "user").mkdir(parents=True, exist_ok=True)
        (profile / "user/registrymodifications.xcu").write_text(
            '<oor:items xmlns:oor="http://openoffice.org/2001/registry">'
            '<item oor:path="/org.openoffice.Office.Common/Security/Scripting">'
            '<prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop>'
            '<prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop>'
            '</item></oor:items>')
        command = ["/usr/lib/libreoffice/program/soffice.bin", "-env:UserInstallation=" + profile.as_uri(),
                   "--headless", "--norestore", "--convert-to", "pdf", "--outdir", ".", source]
        # First use of a fresh LibreOffice profile can request one restart.
        result = subprocess.run(command, stdout=subprocess.DEVNULL)
        if result.returncode == 81:
            result = subprocess.run(command, stdout=subprocess.DEVNULL)
        result.check_returncode()
        if not pdf.is_file():
            raise RuntimeError("No printable pages")
        Path(source).unlink()
    info = subprocess.check_output(["/usr/bin/pdfinfo", str(pdf)])
    pages = int(re.search(rb"^Pages:\s+(\d+)$", info, re.MULTILINE)[1])
    if not 1 <= page <= pages:
        raise ValueError("Page out of range")
    print(pages, flush=True)
    os.execl("/usr/bin/pdftoppm", "pdftoppm", "-png", "-singlefile", "-scale-to", "1920",
             "-f", str(page), "-l", str(page), str(pdf))


if __name__ == "__main__":
    render(sys.argv[1], int(sys.argv[2]))
