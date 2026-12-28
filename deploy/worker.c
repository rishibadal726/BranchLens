// Compiled for the target Linux architecture. Fail before the JVM reads any input.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/landlock.h>
#include <linux/capability.h>
#include <grp.h>
#include <sched.h>
#include <signal.h>
#include <string.h>
#include <sys/socket.h>
#include <seccomp.h>
#include <stdlib.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/syscall.h>
#include <unistd.h>

// Only the trusted startup probe reports the failing guard line. No paths or inputs.
static int probe;
#define REQUIRE(ok) do { if (!(ok)) _exit(probe ? __LINE__ : 125); } while (0)
#define MIB (1024UL * 1024)
#define JAVA "/opt/java/openjdk/bin/java"

static void cap(int resource, rlim_t limit) {
    struct rlimit bound = {limit, limit};
    REQUIRE(setrlimit(resource, &bound) == 0);
}

static void grant(int rules, const char *path, unsigned long long access) {
    int fd = open(path, O_PATH | O_CLOEXEC);
    REQUIRE(fd >= 0);
    struct landlock_path_beneath_attr rule = {.allowed_access=access, .parent_fd=fd};
    REQUIRE(syscall(SYS_landlock_add_rule, rules, LANDLOCK_RULE_PATH_BENEATH, &rule, 0) == 0);
    close(fd);
}

static void filesystem(void) {
    // ABI 3 covers truncation. No grants for modifications or access to /proc or /tmp.
    if (syscall(SYS_landlock_create_ruleset, NULL, 0, LANDLOCK_CREATE_RULESET_VERSION) < 3) _exit(123);
    struct landlock_ruleset_attr policy = {.handled_access_fs=(LANDLOCK_ACCESS_FS_TRUNCATE << 1) - 1};
    int fd = syscall(SYS_landlock_create_ruleset, &policy, sizeof(policy), 0);
    REQUIRE(fd >= 0);
    const unsigned long long read = LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_READ_DIR;
    grant(fd, "/opt/java/openjdk", read);
    grant(fd, JAVA, LANDLOCK_ACCESS_FS_EXECUTE);
    grant(fd, "/opt/branchlens", read);
    grant(fd, "/usr/lib", read);
#if defined(__x86_64__)
    grant(fd, "/lib64/ld-linux-x86-64.so.2", LANDLOCK_ACCESS_FS_EXECUTE);
#elif defined(__aarch64__)
    grant(fd, "/lib/ld-linux-aarch64.so.1", LANDLOCK_ACCESS_FS_EXECUTE);
#else
#error Unsupported architecture
#endif
    grant(fd, "/dev/null", LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_WRITE_FILE);
    grant(fd, "/dev/urandom", LANDLOCK_ACCESS_FS_READ_FILE);
    grant(fd, "/dev/random", LANDLOCK_ACCESS_FS_READ_FILE);
    grant(fd, "/etc/ld.so.cache", LANDLOCK_ACCESS_FS_READ_FILE);
    REQUIRE(syscall(SYS_landlock_restrict_self, fd, 0) == 0);
    close(fd);
}

static void syscalls(void) {
    // Deny by default, including sockets, ptrace, process creation, namespaces and io_uring.
    scmp_filter_ctx filter = seccomp_init(SCMP_ACT_ERRNO(EPERM));
    REQUIRE(filter);
    const char *allowed[] = {
        "read","readv","pread64","write","writev","close","close_range","lseek","fcntl","ioctl","dup","dup2","dup3",
        "open","openat","access","faccessat","faccessat2","getdents64","readlink","readlinkat","getcwd",
        "stat","lstat","newfstatat","fstat","statx","statfs","fstatfs","uname","sysinfo","getrandom",
        "brk","mmap","mprotect","mremap","munmap","madvise","mincore","membarrier","arch_prctl",
        "clock_gettime","gettimeofday","clock_nanosleep","nanosleep","times","getrusage","getrlimit",
        "rt_sigaction","rt_sigreturn","rt_sigprocmask","rt_sigsuspend","rt_sigtimedwait","sigaltstack",
        "set_tid_address","set_robust_list","rseq","futex","sched_getaffinity","sched_yield","getcpu",
        "getuid","getgid","geteuid","getegid","getpid","getppid","gettid","getgroups","prctl",
        "poll","ppoll","select","pselect6","eventfd2","pipe","pipe2","exit","exit_group","execve"
    };
    for (size_t i=0; i<sizeof(allowed)/sizeof(*allowed); i++) {
        int number = seccomp_syscall_resolve_name(allowed[i]);
        if (number >= 0) REQUIRE(seccomp_rule_add(filter, SCMP_ACT_ALLOW, number, 0) == 0);
    }
    REQUIRE(seccomp_rule_add(filter, SCMP_ACT_ALLOW, SCMP_SYS(prlimit64), 1,
        SCMP_A0(SCMP_CMP_EQ, 0)) == 0);
    // libc can use clone for JVM threads when clone3 is unavailable.
    REQUIRE(seccomp_rule_add(filter, SCMP_ACT_ERRNO(ENOSYS), SCMP_SYS(clone3), 0) == 0);
    REQUIRE(seccomp_rule_add(filter, SCMP_ACT_ALLOW, SCMP_SYS(clone), 1,
        SCMP_A0(SCMP_CMP_MASKED_EQ, CLONE_THREAD, CLONE_THREAD)) == 0);
    REQUIRE(seccomp_rule_add(filter, SCMP_ACT_ALLOW, SCMP_SYS(tgkill), 1,
        SCMP_A0(SCMP_CMP_EQ, getpid())) == 0);
    if (seccomp_load(filter) != 0) _exit(124);
    seccomp_release(filter);
}

int main(int argc, char **argv) {
    probe = argc == 2 && strcmp(argv[1], "--wait-test") == 0;
    REQUIRE(argc >= 2);
    REQUIRE(geteuid() != 0);
    // Render can supply group 0 even with a non-root Docker USER. The only
    // capability this fixed launcher requests is to discard all inherited groups.
    // No file, network, JVM or repository operations happen with that capability.
    struct __user_cap_header_struct header = {.version=_LINUX_CAPABILITY_VERSION_3};
    struct __user_cap_data_struct caps[2] = {0};
    REQUIRE(syscall(SYS_capget, &header, caps) == 0);
    unsigned int mask = 1u << CAP_SETGID;
    if (caps[0].permitted & mask) {
        memset(caps, 0, sizeof(caps));
        caps[0].effective = caps[0].permitted = mask;
        REQUIRE(syscall(SYS_capset, &header, caps) == 0);
        REQUIRE(setgroups(0, NULL) == 0);
        REQUIRE(setresgid(10002, 10002, 10002) == 0);
    }
    memset(caps, 0, sizeof(caps));
    REQUIRE(syscall(SYS_capset, &header, caps) == 0);
    REQUIRE(getgid() != 0 && getegid() != 0);
    gid_t groups[64];
    int count = getgroups(64, groups);
    REQUIRE(count >= 0);
    for (int i=0; i<count; ++i) REQUIRE(groups[i] != 0);
    REQUIRE(prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) == 0);
    REQUIRE(prctl(PR_SET_PDEATHSIG, SIGKILL) == 0);
    cap(RLIMIT_CORE, 0);
    cap(RLIMIT_FSIZE, 0);
    cap(RLIMIT_NOFILE, 96);
    cap(RLIMIT_AS, 768*MIB);
    cap(RLIMIT_DATA, 192*MIB);
    cap(RLIMIT_CPU, 5);
    filesystem();
    syscalls();
    // Check the enforced policy before allowing the first byte of repository input.
    REQUIRE(open("/etc/passwd", O_RDONLY) == -1 && errno == EACCES);
    REQUIRE(open("/tmp", O_RDONLY | O_DIRECTORY) == -1 && errno == EACCES);
    REQUIRE(socket(AF_INET, SOCK_STREAM, 0) == -1 && errno == EPERM);
    REQUIRE(socket(AF_UNIX, SOCK_STREAM, 0) == -1 && errno == EPERM);
    if (probe) {
        REQUIRE(write(1, "1", 1) == 1);
        sleep(60);
        return 126;
    }
    argv[1] = JAVA;
    execv(JAVA, argv + 1);
    return 125;
}
