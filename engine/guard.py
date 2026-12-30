"""Constrain the compiler/linker subprocesses before executing the pinned tools."""
import ctypes
import os
import resource
import sys


def restrict_compiler():
    # The static Zig compiler reads the source exclusively from stdin. Deny
    # filesystem opens at syscall level, including assembler .include/.incbin
    # and preprocessor directives built by macros. Fail closed if unsupported.
    sec = ctypes.CDLL('libseccomp.so.2')
    sec.seccomp_init.restype = ctypes.c_void_p
    ptr = sec.seccomp_init(0x00050002)  # SCMP_ACT_ERRNO(ENOENT)
    if not ptr:
        raise RuntimeError('seccomp_init failed')
    rules = ctypes.c_void_p(ptr)
    for name in (
        'execve exit exit_group read readv write writev lseek fstat close '
        'brk mmap munmap mprotect mremap madvise arch_prctl set_tid_address '
        'rt_sigaction rt_sigprocmask rt_sigreturn sigaltstack clock_gettime '
        'getpid gettid getrandom gettimeofday sched_getaffinity futex prlimit64'
    ).split():
        nr = sec.seccomp_syscall_resolve_name(name.encode())
        if nr >= 0 and sec.seccomp_rule_add(rules, 0x7fff0000, nr, 0):
            raise RuntimeError('seccomp_rule_add failed')
    if sec.seccomp_load(rules):
        raise RuntimeError('seccomp_load failed')


if __name__ == '__main__':
    args = sys.argv[1:]
    resource.setrlimit(resource.RLIMIT_AS, (512 << 20, 512 << 20))
    resource.setrlimit(resource.RLIMIT_FSIZE, (2 << 20, 2 << 20))
    resource.setrlimit(resource.RLIMIT_CPU, (3, 3))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    if args[1] == '-cc1':
        restrict_compiler()
    os.execve(args[0], args, {'LC_ALL': 'C'})
