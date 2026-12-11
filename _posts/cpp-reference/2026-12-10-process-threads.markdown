---
layout: single
comments: true
title: "Processes and Threads: Inside the Linux Kernel"
date: 2026-12-10 09:00:00-0000
last_modified_at: 2026-12-11 00:00:00-0000
description: Processes and threads explained through a simplified task_struct, resource sharing, fork, native thread creation, and context switching.
toc: true
toc_sticky: true
categories: C++
tags: [cpp, operating-systems, processes, threads, linux]
topic: "Threads & Concurrency"
---

A **process** is a running instance of a program. It has a virtual address space and resources such as open files and network connections. Separate processes normally have separate address spaces.

A **thread** is a sequence of execution that the operating system can schedule independently. A process starts with one thread and can create more. Threads within a process share its address space, but each has its own execution state and call stack.

In Linux, **both are represented using the same structure, `struct task_struct`**. More precisely, there is one task structure per native thread. A single-threaded process has one; a process with four threads has four.

The distinction appears in their resource references: threads in one process share an address-space description, while ordinary separate processes have distinct descriptions.

The examples use C++17. The kernel structures and operating-system behavior described are Linux-specific.

[![A single-threaded process contains one task with references to kernel resources and an address space containing code, data, heap, user stack, and thread-local storage.]({{ '/assets/img/process_threads/process-structure.svg' | relative_url }})]({{ '/assets/img/process_threads/process-structure.svg' | relative_url }})
*Figure 1. Structure of a single-threaded process. Kernel objects describe execution; application objects occupy user-space mappings. Select any diagram to open the full-size SVG.*

## Execution state and resources

A thread needs enough state to stop execution and later resume at the correct instruction:

- **Instruction pointer:** the processor register identifying where execution continues in the program's machine instructions.
- **Registers:** small storage locations in the processor holding working values, addresses, and status information. A suspended thread must retain the register state needed to resume.
- **User stack:** memory used for active function calls, including return information and local storage as required by the calling convention. Each thread has its own stack.
- **Stack pointer:** the register identifying the current position in that stack. It changes as functions reserve and release stack space.
- **Thread-local storage (TLS):** storage containing a separate instance of each `thread_local` variable for each thread. The TLS base helps locate the current thread's instances.
- **Kernel stack:** a separate per-thread stack used while the kernel executes on that thread's behalf.

The process provides resources that its threads can access together:

- **Virtual address space:** the set of virtual addresses and mappings available to the process. It contains code, global variables, dynamically allocated objects, user stacks, and TLS storage.
- **Heap:** dynamically allocated storage, such as objects created with `new`. An object here can be accessed by any thread that holds a valid pointer to it.
- **File descriptor:** a small integer identifying an entry in the process's descriptor table. An entry can refer to a file, socket, or pipe. Descriptors `0`, `1`, and `2` conventionally identify standard input, output, and error.

## The task structure

The real [`task_struct`](https://github.com/torvalds/linux/blob/master/include/linux/sched.h) contains scheduling, memory, signal, security, and other state. These simplified C++ declarations retain the fields needed for this discussion; they are not the kernel's actual definitions.

{% highlight c++ %}
#include <cstdint>

struct mm_struct {
  std::uintptr_t page_table_root = 0;
  // Also describes the process's virtual memory mappings.
};

struct files_struct {
  // File descriptor number -> reference to an open file.
};

struct thread_struct {
  std::uintptr_t instruction_pointer = 0;
  std::uintptr_t stack_pointer = 0;
  std::uintptr_t tls_base = 0;
  // Other saved registers are omitted.
};

struct task_struct {
  int pid;                  // This thread's kernel ID: its TID.
  int tgid;                 // Thread-group ID: the process ID.
  mm_struct* mm;            // Address-space description.
  files_struct* files;      // File descriptor table.
  void* stack = nullptr;    // This task's kernel stack.
  thread_struct thread{};   // Simplified saved execution context.
};
{% endhighlight %}

Saved register state is architecture-dependent and distributed across kernel structures and stacks. The simplified `thread` member combines it for this example; Linux does not store every user register directly in `thread_struct`.

The resource pointers determine sharing:

- **`mm`:** points to the address-space description. Equal pointers mean the tasks use the same address space.
- **`files`:** points to the descriptor table. Equal pointers mean opening or closing a table entry affects both tasks.
- **`stack`:** points to this task's own kernel stack.
- **`thread`:** holds the simplified per-task execution state.

[![Tasks 4200 and 4201 share an address-space object and file-table object. Task 5300 refers to separate objects.]({{ '/assets/img/process_threads/linux-tasks.svg' | relative_url }})]({{ '/assets/img/process_threads/linux-tasks.svg' | relative_url }})
*Figure 2. One task per native thread. Resources are reached through references and may be shared.*

The relationships in Figure 2 can be written using the declarations above:

{% highlight c++ %}
mm_struct memory_a, memory_b;
files_struct files_a, files_b;

// Process 4200: two threads, one address space and descriptor table.
task_struct main_thread{4200, 4200, &memory_a, &files_a};
task_struct worker_thread{4201, 4200, &memory_a, &files_a};

// Process 5300: a separate address space and descriptor table.
task_struct child_process{5300, 5300, &memory_b, &files_b};
{% endhighlight %}

These statements construct records; they do not create operating-system tasks. The identifiers follow Linux's naming:

- **`pid` in `task_struct`:** the individual task's ID, exposed to applications as its TID through `gettid()`.
- **`tgid`:** the thread-group ID, exposed as the process ID through `getpid()`.

The initial thread has equal PID and TGID values. Additional threads have distinct TIDs and the same TGID. `std::thread::id` is a separate library identifier.[^ids]

## What the address-space pointer represents

The `mm` pointer refers to an address-space description, not directly to all of the process's bytes. That description records virtual memory areas and the page tables used to translate virtual addresses into physical addresses.

- **Virtual memory areas:** describe address ranges and their properties, such as whether a range is writable or backed by a file.
- **Page tables:** translate virtual addresses to physical pages and record access permissions used by the processor.

[![Separate page tables translate virtual address 0x4008 to physical addresses 0x9008 and 0xC008, preserving the page offset.]({{ '/assets/img/process_threads/address-spaces.svg' | relative_url }})]({{ '/assets/img/process_threads/address-spaces.svg' | relative_url }})
*Figure 3. An address is interpreted using the current address space. The same numeric pointer in two processes can identify different storage.*

The processor caches translations in its **translation lookaside buffer (TLB)**. On hardware with page-table walking, a TLB miss triggers a lookup in the page tables; it does not by itself require kernel intervention.

If no usable page-table entry exists or the access violates permissions, a page fault transfers control to the kernel. The kernel may resolve it by allocating or loading a page. An access that cannot be satisfied can produce a signal such as `SIGSEGV`.

Separate `mm` objects do not require every physical page to be separate. Read-only code pages can be shared. Explicit shared-memory mappings also allow separate processes to access common writable storage. Isolation is determined by mappings and permissions, not by physical duplication alone.

## Creating a process

`fork()` creates a child process. Both executions continue after the call, with initially matching private-memory contents.

- **Child:** `fork()` returns `0`.
- **Parent:** it returns the child's PID.
- **Failure:** it returns `-1`, and no child is created.

For an ordinary fork, the kernel establishes:

1. A new task and process identity.
2. A separate address-space description and descriptor table.
3. A separate kernel stack and saved execution state.

The child's initial user execution state corresponds to returning from the same call as the parent, with a different return value.

Linux normally uses **copy-on-write** for private writable memory. Parent and child initially refer to the same physical pages through separate mappings.

A write that requires separation faults into the kernel. The kernel gives the writer its own writable page, copying the contents when necessary. The application observes separate private memory throughout.[^fork]

[![Parent and child initially map the same page. After the child's write, the parent maps a page containing 10 and the child maps a page containing 15.]({{ '/assets/img/process_threads/copy-on-write.svg' | relative_url }})]({{ '/assets/img/process_threads/copy-on-write.svg' | relative_url }})
*Figure 4. PTE means page-table entry. Copy-on-write separates private pages as they are modified; the parent’s object remains unchanged.*

This program demonstrates the resulting memory behavior:

{% highlight c++ %}
#include <cerrno>
#include <cstdio>
#include <sys/wait.h>
#include <unistd.h>

int main() {
  int value = 10;
  pid_t child = fork();
  if (child == -1) return 1;

  if (child == 0) {
    value = 15;
    _exit(value);
  }

  int status = 0;
  while (waitpid(child, &status, 0) == -1) {
    if (errno != EINTR) return 1;
  }
  if (!WIFEXITED(status)) return 1;

  std::printf("child: %d, parent: %d\n", WEXITSTATUS(status), value);
}
{% endhighlight %}

It prints `child: 15, parent: 10`. The child changes its own `value`. The parent waits for termination and reads the child's exit status; it does not read the child's integer directly.

`_exit` ends the child without running C++ destructors or flushing inherited output buffers. Exit status carries only a small integer. General results require inter-process communication (IPC), such as a pipe, socket, or shared-memory protocol.

The descriptor tables are separate, but inherited entries refer to the same kernel **open file descriptions**. An open file description records state about an open resource, including the current offset for a regular file.

Parent and child can therefore affect the same offset even though their descriptor tables are distinct.

[![The parent's and child's descriptor 3 entries refer to one open file description.]({{ '/assets/img/process_threads/file-descriptors.svg' | relative_url }})]({{ '/assets/img/process_threads/file-descriptors.svg' | relative_url }})
*Figure 5. Duplicating a descriptor table retains references to existing open file descriptions. Closing one entry does not remove the other.*

Creating a process and loading a program are separate operations. An `exec` function replaces the calling process's program image while preserving its process ID.

A shell can create a child, arrange its descriptors, and then execute the requested program in that child.

## Creating a thread

Creating another native thread also allocates a task and a kernel stack. It receives a distinct TID and begins with a new execution context.

Its `mm` and `files` references point to the existing process's resources, and its TGID identifies the same thread group.

[![One process contains two threads. Code, globals, heap, mappings, and the descriptor table are shared. Each thread has its own task structure, register context, user stack and call frames, TLS instances, and kernel stack.]({{ '/assets/img/process_threads/shared-vs-per-thread.svg' | relative_url }})]({{ '/assets/img/process_threads/shared-vs-per-thread.svg' | relative_url }})
*Figure 6. Shared resources and per-thread state. Each thread has its own stack and call frames; both stacks remain mappings in the same address space.*

On Linux, a typical C++ implementation uses `pthread_create`, which uses the kernel's `clone` or `clone3` interface. The threading library prepares a user stack, TLS, and startup state.

The new execution enters library startup code that calls the application's function. Unlike a forked child, it does not return into the creator's call sequence.

The clone flags select which resources are shared:

- **`CLONE_VM`:** share the address space.
- **`CLONE_FILES`:** share the descriptor table.
- **`CLONE_SIGHAND`:** share signal dispositions—the rules defining how signals are handled.
- **`CLONE_THREAD`:** join the same thread group.

These flags have constraints: `CLONE_THREAD` requires `CLONE_SIGHAND`, which requires `CLONE_VM`. Sharing an address space alone does not establish thread-group membership.[^clone]

Both creation paths use common kernel machinery:

1. **`kernel_clone()`:** invokes the task-creation path.
2. **`copy_process()`:** constructs the task and establishes its resources.
3. **`wake_up_new_task()`:** makes the initialized task eligible to run.

The resource decisions can be reduced to the following pseudocode. The helper names describe operations rather than actual kernel functions:

```text
child = allocate_task_and_kernel_stack()
child.pid = allocate_thread_id()
child.tgid = same_thread_group ? parent.tgid : child.pid

child.mm = share_memory
    ? retain_reference(parent.mm)
    : duplicate_mappings_with_copy_on_write(parent.mm)

child.files = share_files
    ? retain_reference(parent.files)
    : duplicate_descriptor_table(parent.files)

initialize_child_execution(child)
make_runnable(child)
```

For ordinary `fork`, these sharing choices are false. For ordinary thread creation, they are true.

Initializing execution also differs: the forked child returns from the creation call, whereas the new thread uses its prepared user stack and startup function. Actual creation includes permission checks, reference counting, and cleanup if any allocation fails.

[![A new task retains the existing address-space and descriptor-table references, while its execution context identifies shared code, a new user stack, and a new TLS region. Its kernel stack is separate.]({{ '/assets/img/process_threads/thread-structure.svg' | relative_url }})]({{ '/assets/img/process_threads/thread-structure.svg' | relative_url }})
*Figure 7. State prepared for a new thread. The instruction pointer selects existing code; the stack pointer selects the thread’s call state. User stack and TLS are mappings in the shared address space.*

The user stack supports application function calls; the kernel stack supports execution in the kernel. Both belong to the thread, but serve different execution contexts.

A thread's user stack is not protected from sibling threads. A valid pointer can give another thread access to an object stored there.

The following program modifies the creator's local object:

{% highlight c++ %}
#include <iostream>
#include <thread>

int main() {
  int value = 10;

  std::thread worker([&value] {
    value = 15;
  });

  worker.join();
  std::cout << value << '\n';
}
{% endhighlight %}

It prints `15`. `[&value]` passes access to the existing object by reference. The worker can reach that object because it shares the address space.

`join()` waits for the worker to finish. Placing it before the end of `main` keeps `value` alive during the worker's access and orders the subsequent read after the write.[^join]

Without appropriate ordering, conflicting accesses to an ordinary shared object can constitute a C++ data race and cause undefined behavior.

The contrast with `fork` is the resource relationship: the thread example has one object accessed by two tasks; the process example has corresponding private objects in separate address spaces.

## Scheduling and context switching

A created task becomes eligible for scheduling after initialization. The scheduler selects tasks for available logical processors, whether those tasks belong to the same process or different processes.

The scheduling states distinguish readiness from execution:

- **Runnable:** ready to execute, but waiting for a processor.
- **Running:** currently executing on a processor.
- **Waiting:** unable to proceed until an event occurs, such as input arriving or a lock becoming available.

Two runnable threads can alternate on one processor or execute simultaneously on separate processors. A waiting task retains its execution state and resources while another task uses the processor.

A wakeup makes the waiting task runnable again. It resumes execution only after the scheduler selects it.

[![A task moves among runnable, running, and waiting conditions as it is selected, preempted, blocked, and awakened.]({{ '/assets/img/process_threads/thread-states.svg' | relative_url }})]({{ '/assets/img/process_threads/thread-states.svg' | relative_url }})
*Figure 8. Conceptual scheduling states. Linux's `TASK_RUNNING` includes both runnable and currently running tasks.*

To switch tasks, the kernel saves the outgoing task's execution state and restores the incoming task's state. Execution resumes with the selected task's registers and stack position.

- **Same `mm`:** retain the address space while switching execution contexts.
- **Different user-process address spaces:** also change the active address-translation context.

[![A switch saves A's context and restores B's. Switching between different address spaces additionally changes the address-space context.]({{ '/assets/img/process_threads/context-switch.svg' | relative_url }})]({{ '/assets/img/process_threads/context-switch.svg' | relative_url }})
*Figure 9. A context switch changes the active execution state. It does not copy either task's heap or user stack.*

A **system call** requests a kernel service. It enters the kernel but need not switch tasks: an operation that completes immediately can return to the same caller.

If the call blocks, the scheduler can select another task. **Preemption**—the scheduler interrupting a task's use of the processor—can also cause switching without an explicit blocking call.

Switching costs include saving and restoring state and running the scheduler. Resumed execution may also encounter cold caches or missing TLB entries, particularly after migration to another CPU.

Hardware address-space tags can preserve some translations across process switches. Neither thread switches nor process switches therefore have one workload-independent cost.

## Task lifetime and shared resources

When a thread returns from its initial function, its execution finishes. The thread library and kernel arrange cleanup.

A joinable C++ thread must still be joined or detached before its `std::thread` object is destroyed. Destroying that object while it remains joinable calls `std::terminate`.

Shared kernel resources are **reference-counted**: the kernel tracks their outstanding references. One task's exit does not discard an address space or descriptor table still used by another task. Final release permits cleanup.

Process termination ends its other threads as well. An uncollected child exit status can remain as a **zombie**, a retained kernel record, until its parent waits.

A fatal memory fault in an ordinary thread normally terminates the containing process. Separate user stacks do not isolate sibling threads from corrupted process memory.

Separate processes provide distinct address spaces. Shared files, mappings, and external services still require coordination.

After a multithreaded process calls `fork`, only the calling thread exists in the child. Copied memory may contain locks held by threads absent from that child.

Until `exec`, POSIX restricts that child to **async-signal-safe operations**, a limited set of operations safe in this context. The single-threaded example avoids this complication; launching another program from a multithreaded application generally calls for a controlled spawn path.

## References

- [Linux `task_struct` definition](https://github.com/torvalds/linux/blob/master/include/linux/sched.h) and [process creation implementation](https://github.com/torvalds/linux/blob/master/kernel/fork.c).
- [Linux memory mappings](https://man7.org/linux/man-pages/man2/mmap.2.html) and [POSIX thread attributes](https://man7.org/linux/man-pages/man7/pthreads.7.html).
- [Threads, Mutexes, and Condition Variables]({% post_url cpp-reference/2026-08-02-cpp-threads-data-races-mutexes %}) for synchronization of shared application state.

[^ids]: [`gettid(2)`](https://man7.org/linux/man-pages/man2/gettid.2.html).
[^fork]: [`fork(2)`](https://man7.org/linux/man-pages/man2/fork.2.html).
[^clone]: [`clone(2)`](https://man7.org/linux/man-pages/man2/clone.2.html).
[^join]: C++ working draft, [`thread::join`](https://eel.is/c++draft/thread.thread.member).
