---
layout: single
comments: true
title: "C++ Smart Pointers: Build Them to Understand Them"
date: 2026-12-11 10:00:00-0000
last_modified_at: 2026-12-11 10:00:00-0000
description: A beginner-friendly chapter on smart pointer construction, initialization, ownership, moves, array deletion, reference counts, and simplified internal implementations.
toc: true
toc_sticky: true
categories: C++
tags: [cpp, smart-pointers, unique-ptr, shared-ptr, weak-ptr, ownership, raii]
topic: "Ownership & Language"
---

A smart pointer is a C++ object that stores a pointer and follows rules about the lifetime of the object it points to. `std::unique_ptr` and `std::shared_ptr` own objects: they arrange cleanup. `std::weak_ptr` observes shared ownership without keeping the object alive.

The useful question is **who is responsible for destroying this object?** A raw pointer stores an address. An owning smart pointer also records that responsibility.

In this chapter, we will build small teaching versions to see what happens during construction, initialization, moving, and destruction. The examples use **C++17**, `<memory>` for standard smart pointers, and `<utility>` for `std::move` and `std::exchange`.

## 1. Start with the cleanup problem

```cpp
void work() {
    int* p = new int(5);
    // Work that might throw an exception.
    delete p;
}
```

`new int(5)` obtains storage for one integer on the heap, initializes it to `5`, and returns its address. The local variable `p` holds that address. Destroying `p` itself does not delete the integer on heap. If an exception leaves the function before `delete p`, the allocation leaks: the process has lost its way to release it.

Now give cleanup to an object:

```cpp
#include <memory>

void work() {
    auto p = std::make_unique<int>(5);
    // Work that might throw an exception.
} // p's destructor deletes the integer.
```

When control leaves the scope normally, or an exception unwinds through it, C++ destroys the local owner. Its destructor cleans up the integer. This pattern is **RAII**: tie a resource's lifetime to an object's lifetime. It does not cover abrupt termination such as `std::abort`.

![The local unique pointer owns a separate dynamically allocated integer. Scope exit destroys the owner, which deletes the integer.]({{ '/assets/img/cpp-smart-pointers/ownership.svg' | relative_url }})

There are two objects here: the smart pointer and the integer. A local smart pointer usually lives in the function's stack storage, while the integer lives in dynamic storage, often called the heap. Smart pointers can also be class members or live elsewhere; being a smart pointer does not decide where the owner itself is stored.

## 2. Read initialization one line at a time

These are independent examples:

```cpp
#include <memory>

std::unique_ptr<int> a;                         // Empty: a.get() == nullptr.
std::unique_ptr<int> b(nullptr);                // Also empty.
std::unique_ptr<int> c(new int(5));             // Owns one int with value 5.
auto d = std::make_unique<int>(5);              // Same ownership, preferred syntax.
auto e = std::make_unique<int>();               // Owns one int with value 0.

// std::unique_ptr<int> bad(5);                 // Does not compile.

std::unique_ptr<int[]> f(new int[5]);           // Owns five ints; values are uninitialized.
std::unique_ptr<int[]> g(new int[5]{});         // Owns five zero-initialized ints.
auto h = std::make_unique<int[]>(5);            // Owns five zero-initialized ints.
```

Why is `unique_ptr<int>(5)` invalid? The pointer-taking constructor expects an `int*`, an address of an existing integer to own. The integer literal `5` is neither an `int*` nor a null pointer constant. It is not forwarded to an integer constructor.

`make_unique<int>(5)` has a different job: create the integer first, then return an owner. For the scalar `int` examples, it behaves roughly like this:

```cpp
// Teaching fragment: illustrates these two calls only.
// make_unique<int>(5)  -> unique_ptr<int>(new int(5))
// make_unique<int>()   -> unique_ptr<int>(new int())
```

For arrays, the argument is a **count**: `make_unique<int[]>(5)` creates five integers, each initialized to zero. `unique_ptr<int[]>` is the array form of the class template. It provides indexing and uses array cleanup. It does **not** remember the array length or check an index against that length. Keep the length separately, or use `std::vector<int>`.

With `new int[5]`, the integers have indeterminate values. Assign values before reading them. An empty owner is valid, but dereferencing it is not.

## 3. Build a small unique owner

For one object, the core rule is simple: **at most one owner is responsible for deletion**. Other pointers may borrow the address, but they must not independently delete it.

This complete class implements that rule for a single object allocated with ordinary `new T`. It assumes `T` is complete where deleted and its destructor does not throw.

```cpp
#include <utility>

template <typename T>
class UniquePtr {
public:

    // Default constructor: create an empty owner (ptr_ starts as nullptr).
    UniquePtr() noexcept = default;

    // Pointer constructor: take ownership of an existing new T allocation.
    // explicit prevents an implicit conversion from a raw pointer to an owner.
    explicit UniquePtr(T* ptr) noexcept : ptr_(ptr) {}

    // Destructor: delete the owned object when this owner is destroyed.
    // Deleting nullptr is safe, so an empty owner needs no special case.
    ~UniquePtr() {
        delete ptr_;
    }

    // Copy constructor: forbidden because copying the address would create
    // two owners that would both try to delete the same object.
    UniquePtr(const UniquePtr&) = delete;

    // Copy assignment: forbidden for the same reason as copy construction.
    UniquePtr& operator=(const UniquePtr&) = delete;

    // Move constructor: create a new owner by taking the source address.
    // exchange also empties the source, so it no longer deletes that object.
    UniquePtr(UniquePtr&& other) noexcept
        : ptr_(std::exchange(other.ptr_, nullptr)) {}

    // Move assignment: replace what this existing owner owns.
    // Delete our old object, take the source address, and empty the source.
    UniquePtr& operator=(UniquePtr&& other) noexcept {
        if (this != &other) { // Self-move must not delete our own object.
            delete ptr_;
            ptr_ = std::exchange(other.ptr_, nullptr);
        }
        return *this;
    }

    // Borrow the address without transferring ownership. Do not delete it.
    T* get() const noexcept { return ptr_; }

    // Dereference operator: access the object. Requires a non-null pointer.
    T& operator*() const { return *ptr_; }

    // Arrow operator: access a member through p->member. Requires non-null.
    T* operator->() const noexcept { return ptr_; }

    // Boolean conversion: allow if (p) to test whether the owner is nonempty.
    // explicit prevents ordinary implicit conversions such as bool b = p.
    explicit operator bool() const noexcept { return ptr_ != nullptr; }

    // Reset: delete the old object and take ownership of next.
    // With no argument, become empty.
    // next must be null or a distinct, exclusively owned new T allocation.
    void reset(T* next = nullptr) noexcept {
        T* old = std::exchange(ptr_, next);
        delete old;
    }

private:
    T* ptr_ = nullptr;
};
```

### Construction stores the address

```cpp
UniquePtr<int> empty;
UniquePtr<int> value(new int(5));
```

For `empty`, the member initializer `= nullptr` makes the owner empty. For `value`, `new int(5)` runs before the pointer-taking constructor. The constructor's initializer list, `: ptr_(ptr)`, initializes the member with the supplied address. It does not allocate another integer or copy the integer.

`explicit` prevents an ordinary raw pointer from being implicitly converted into an owner. Ownership should be visible at the call site. The destructor uses `delete ptr_`, which destroys the pointed-to object and releases its storage. An empty owner is safe to destroy.

### Why copying is forbidden

If copying simply copied `ptr_`, two owners would later delete the same allocation. That is undefined behavior: C++ makes no guarantee about the result. Deleting the copy constructor and copy assignment makes this mistake a compile-time error.

```cpp
UniquePtr<int> a(new int(5));
// UniquePtr<int> b = a;  // Copy construction: forbidden.
// UniquePtr<int> c;
// c = a;                 // Copy assignment: forbidden.
```

### Moving transfers responsibility

```cpp
UniquePtr<int> a(new int(5));
UniquePtr<int> b(std::move(a));
// a.get() == nullptr; b owns the original integer.
```

`std::move(a)` allows the move constructor to be selected. **`std::move` does not itself move the pointer.** The constructor does that work.

`std::exchange(other.ptr_, nullptr)` returns the old address and stores `nullptr` in the source. The destination receives the address; the source becomes empty. No integer is copied or reallocated.

![Move construction transfers one allocation; move assignment first deletes the destination's old allocation.]({{ '/assets/img/cpp-smart-pointers/move.svg' | relative_url }})

Assignment has one extra responsibility:

```cpp
UniquePtr<int> a(new int(5));
UniquePtr<int> b(new int(9));
b = std::move(a);
// The 9 is deleted; b owns the 5; a is empty.
```

Our assignment deletes the destination's old object, takes the source's address, and empties the source. It transfers the address directly, without a `release()` helper. The self-assignment check makes `b = std::move(b)` leave our teaching owner unchanged. The `noexcept` promise says these ownership moves do not throw.

If writing the member assignment directly, use `ptr_ = ...;`. The expression `ptr_(...)` inside a function body tries to call `ptr_` as a function; it does not assign to it.

### Access and reset mean different things

| Operation | Result | Ownership and validity |
|---|---|---|
| `p.get()` | Raw pointer, possibly null | Owner unchanged; returned pointer borrows the object |
| `*p` | Reference to the object | Requires a valid non-null pointer |
| `p->member` | Access to an object's member | Requires a valid non-null pointer |
| `if (p)` | Tests whether the stored pointer is non-null | Does not change ownership |
| `p.reset()` | Nothing | Deletes the old object; owner becomes empty |
| `p.reset(new T(...))` | Nothing | Deletes old object and owns replacement |

For a sole owner, reset or destruction makes borrowed pointers and references to the old object dangle: the object no longer exists. A move alone leaves its address unchanged; its new owner now controls its lifetime. Never call `p.reset(p.get())`: it deletes the object while retaining its address. Never manually delete `p.get()`.

The standard `std::unique_ptr` also has `release()`: it returns the old address and makes the owner empty without deleting the object. The caller then becomes responsible for cleanup. Our `UniquePtr` leaves out that function to keep the implementation small.

`UniquePtr` omits custom deleters, array support, conversions between owner types, and other standard-library details. Do not pass an array to it. In real code use [`std::unique_ptr`](https://en.cppreference.com/w/cpp/memory/unique_ptr.html), whose full contract is specified in the [C++ working draft](https://eel.is/c++draft/unique.ptr).

## 4. Arrays need a different cleanup operation

The single-object form uses `delete`. The array form uses `delete[]`. Here is a complete, deliberately smaller owner that only demonstrates array construction, indexing, and destruction. Copying and moving are both disabled so it cannot accidentally create a second owner.

```cpp
#include <cstddef>

template <typename T>
class UniqueArrayPtr {
public:

    // Default constructor: create an empty array owner.
    UniqueArrayPtr() noexcept = default;

    // Pointer constructor: take ownership of an array made with new T[n].
    // explicit makes taking ownership a deliberate operation.
    explicit UniqueArrayPtr(T* ptr) noexcept : ptr_(ptr) {}
    // Destructor: destroy all array elements and release their storage.
    ~UniqueArrayPtr() { delete[] ptr_; }

    // Copy constructor: forbid two owners of the same array.
    UniqueArrayPtr(const UniqueArrayPtr&) = delete;

    // Copy assignment: also forbid copying ownership into an existing owner.
    UniqueArrayPtr& operator=(const UniqueArrayPtr&) = delete;

    // Move constructor: omitted from this small teaching class.
    // It could safely transfer ownership, as UniquePtr does above.
    UniqueArrayPtr(UniqueArrayPtr&&) = delete;

    // Move assignment: also omitted to focus this example on array cleanup.
    UniqueArrayPtr& operator=(UniqueArrayPtr&&) = delete;

    // Index operator: access element i. The caller must keep i in range.
    T& operator[](std::size_t i) const { return ptr_[i]; }

private:
    T* ptr_ = nullptr;
};
```

`UniqueArrayPtr<int> values(new int[5]{});` owns five zero-initialized integers. `values[2] = 7;` writes the third integer. The caller must use an in-range index. The standard `unique_ptr<T[]>` also supports moves; this smaller class intentionally omits them.

### Why not write template<typename T[]>?

`template<typename T>` declares a **type parameter** named `T`. Here `T` means the type of one element, such as `int`. The syntax `template<typename T[]>` is not valid: the parameter declaration introduces a name, not an array pattern.

Our class already knows it owns an array because we wrote `delete[]` in its destructor. We use it as `UniqueArrayPtr<int>`, so `T*` becomes `int*`, the pointer returned by `new int[5]`. No `[]` is needed in the template parameter declaration.

The standard library uses a different design: the same name, `std::unique_ptr`, supports both single objects and arrays. It uses a **partial specialization**, a separate class definition selected when the supplied type matches a pattern. The array pattern goes after the class name:

```cpp
// Declaration-only example: class bodies and ownership operations are omitted.
template <typename T>
class Pointer;          // Primary template: the general case.

template <typename T>
class Pointer<T[]>;     // Partial specialization: matches an array type.
```

For `Pointer<int[]>`, the compiler selects the `Pointer<T[]>` specialization and deduces that its element type `T` is `int`. Inside that specialization, `T*` is therefore `int*`. Notice that both declarations still start with `template<typename T>`.

| Design | How to request an integer array owner | Where array behavior comes from |
|---|---|---|
| Our separate array class | `UniqueArrayPtr<int>` | The class itself always uses `delete[]` |
| Standard library's shared class name | `std::unique_ptr<int[]>` | The array specialization and its default array deleter |

Do not write `UniqueArrayPtr<int[]>` with our current class. Its parameter `T` would be the whole `int[]` type, so its `T*` member would be a pointer to an array of unknown bound, not the `int*` returned by `new int[5]`. To support the standard library's spelling in our teaching implementation, we would add an array specialization of `UniquePtr<T[]>`.

### What delete[] actually does

For an ordinary array allocation, `delete[] p` has two jobs:

1. Destroy the elements in reverse order: index `N - 1` through `0`. For a type with a trivial destructor, such as `int`, there is no destructor work to perform.
2. Release the allocation through the selected array deallocation function, such as `operator delete[]`. This returns storage to the allocator; it does not necessarily return pages immediately to the operating system.

A **delete-expression**, `delete[] p`, performs both jobs. Calling an `operator delete[]` function directly only handles storage deallocation; it does not run the element destructors for you. These rules are described in the [working draft's delete-expression section](https://eel.is/c++draft/expr.delete).

### How does it know the count?

`unique_ptr<T[]>` does not pass a length to `delete[]`. The compiler and runtime follow an agreed allocation layout. A common approach adds an **array cookie**, hidden metadata before the first element. The metadata records the element count; alignment may require extra padding.

![A possible array allocation contains a hidden count and padding before three elements; the user pointer addresses the first element.]({{ '/assets/img/cpp-smart-pointers/array-cookie.svg' | relative_url }})

When deletion needs the count, generated code can recover it, destroy the elements, and pass the adjusted allocation address to the deallocation function. This is an implementation technique, not a portable layout you can inspect yourself. The [Itanium C++ ABI's array-cookie rules](https://itanium-cxx-abi.github.io/cxx-abi/abi.html#array-cookies) show one concrete convention.

For trivial element types, no destructor loop is needed, so a count may be unnecessary. The exact metadata also depends on alignment and the selected deallocation function. Do not assume every `new[]` allocation has a cookie, or that it is always one machine word before the pointer. A C allocator's bookkeeping likewise does not give your C++ code a portable element count.

### Watch the order yourself

This is a complete program:

```cpp
#include <iostream>
#include <memory>

struct Item {
    int id;
    // Destructor: print this element's id so we can see the cleanup order.
    ~Item() { std::cout << "destroy " << id << '\n'; }
};

int main() {
    std::unique_ptr<Item[]> items(new Item[3]{ {0}, {1}, {2} });
} // Prints: destroy 2, destroy 1, destroy 0, on separate lines.
```

If constructing element `k` throws, `new[]` destroys the earlier, fully constructed elements in reverse order and releases the allocation. No completed array pointer reaches the smart pointer constructor.

### Cleanup rules that must match

| Creation | Matching cleanup |
|---|---|
| `new T(...)` | `delete p` or `unique_ptr<T>` with its default deleter |
| `new T[n]` | `delete[] p` or `unique_ptr<T[]>` with its default deleter |
| `malloc(bytes)` | `free(p)`, possibly through a custom deleter |
| Local object or local array | Automatic destruction at scope exit |

Mixing `new` with `delete[]`, or `new[]` with `delete`, is undefined behavior even for `int`. An array owner must receive the original array pointer, never an address in the middle of the array. A default-deleting smart pointer must not own a stack address or a `malloc` allocation.

A typed null pointer is safe to delete: `int* p = nullptr; delete[] p;` destroys no elements. At the language level, whether the deallocation function is called for a null operand is unspecified; the standard deallocation functions safely accept null.

Destructors should not let exceptions escape. They are normally implicitly `noexcept`, though a potentially throwing member or base destructor can change that. If an exception escapes a `noexcept` destructor, the program terminates. If an element destructor is allowed to throw, ordinary exception cleanup destroys the remaining elements and calls the deallocation function; a second escaping exception during unwinding can terminate the program. It is incorrect to say that every destructor exception simply skips the rest of array cleanup. A deleter used by `unique_ptr` must not throw.

## 5. The deleter is part of the owner

The real `unique_ptr<T, Deleter>` stores a pointer and has access to a **deleter**, the operation that releases its resource. The default single-object deleter uses `delete`; the array deleter uses `delete[]`.

Here is a complete example using a different resource:

```cpp
#include <cstdio>
#include <memory>

struct CloseFile {
    // Function-call operator: lets the owner call CloseFile{}(file).
    // Close the file instead of using delete on a FILE pointer.
    void operator()(std::FILE* file) const noexcept {
        if (file) std::fclose(file);
    }
};

int main() {
    std::unique_ptr<std::FILE, CloseFile> file(
        std::fopen("notes.txt", "r"));
    if (!file) return 1;
    // Use file.get(); CloseFile closes it at scope exit.
}
```

An empty deleter type often takes no extra space in an implementation. A stateful deleter or function pointer can make the owner larger. The standard does not promise that every `unique_ptr` has exactly the size of a raw pointer. No separate reference-count block is needed for unique ownership.

## 6. shared_ptr: several owners, one object

A `std::shared_ptr<T>` is an object that shares responsibility for keeping a `T` alive. Several shared pointers can own **the same object**. Destroying one owner does not destroy that object while another owner still needs it. The last owner to leave triggers cleanup.

Think of two editor tabs displaying the same document. Closing one tab should not destroy the document while the other tab still displays it. Neither tab is always the last to close. Each tab can hold a `shared_ptr` so the document stays alive until both tabs are finished with it.

Sharing ownership does not create a second document. It creates another owner of the existing document. We will first use the standard type, then build a small class to see how it tracks those owners.

### A use case: two tabs keep one document alive

This complete program uses read-only document access so both tabs can display the same document:

```cpp
#include <iostream>
#include <memory>
#include <string>
#include <utility>

struct Document {
    std::string title;

    // Constructor: initialize the document with its title.
    explicit Document(std::string name) : title(std::move(name)) {}

    // Destructor: print when the last owner lets the document go.
    ~Document() { std::cout << "Document destroyed\n"; }
};

class Tab {
public:
    // Constructor: receive an ownership share by value and store it.
    // Passing an existing shared_ptr copies it, adding one owner.
    // Moving that parameter into the member transfers the new share.
    explicit Tab(std::shared_ptr<const Document> document)
        : document_(std::move(document)) {}

    // Display function: read the document that this tab keeps alive.
    void show() const {
        std::cout << document_->title << '\n';
    }

private:
    // The caller must supply a nonempty owner to this teaching class.
    std::shared_ptr<const Document> document_;
};

int main() {
    auto document = std::make_shared<const Document>("notes.txt");
    // One owner: document.

    {
        Tab first(document);      // Two owners: document and first.
        {
            Tab second(document); // Three owners: document, first, second.
            document.reset();     // Two owners remain: first and second.
            first.show();         // Both tabs still have a live document.
            second.show();
        }                         // second closes. One owner remains: first.

        first.show();             // The document is still alive.
    }                             // first closes. No owners remain: destroy it.
}
```

The program prints `notes.txt` three times, followed by `Document destroyed`. `document.reset()` only gives up that variable's share. It does not force the other tabs to give up theirs. `Tab` needs no hand-written destructor: its `shared_ptr` member releases its share automatically when the tab is destroyed.

This is useful when objects store ownership for later use and their lifetimes overlap. If a function only reads a document during a call and does not need to keep it alive afterward, a borrowed `const Document&` is usually enough. The reason to choose shared ownership is the lifetime requirement, not simply that several places access the same data.

### How can a shared pointer be initialized?

These are independent examples inside a complete program:

```cpp
#include <memory>
#include <utility>

int main() {
    std::shared_ptr<int> empty;                   // Empty; creates no int.
    std::shared_ptr<int> also_empty(nullptr);     // Also empty.

    auto a = std::make_shared<int>(5);            // Create an int with value 5.
    std::shared_ptr<int> b = a;                   // Copy: share a's existing int.
    std::shared_ptr<int> c(std::move(b));          // Move: take b's share; b is empty.

    std::shared_ptr<int> d(new int(9));            // Adopt a new, separate int.
    auto zero = std::make_shared<int>();          // Create an int with value 0.

    // std::shared_ptr<int> invalid(5);            // Does not compile: 5 is no address.
}
```

`make_shared<int>(5)` creates an integer and the information needed to share its lifetime, then returns its first owner. `shared_ptr<int>(new int(9))` adopts the freshly allocated integer instead; it also creates ownership information. Prefer `make_shared` for ordinary construction.

Copying `a` into `b` creates another shared pointer, **not another integer**. Moving `b` into `c` transfers an existing share; it does not add one. An empty shared pointer owns no object and must not be dereferenced.

To start sharing an already-owned object, copy its `shared_ptr`. Do not construct a new owner from `a.get()`: that would create a separate ownership record for the same address, and both groups could try to delete it.

### How does each owner know whether it is the last?

The owners refer to a shared record called a **control block**. For the ordinary object examples here, it records how many owning shared pointers remain. This number is the **strong reference count**. A strong reference is an ownership share that keeps the object alive.

Each owner must update the same count. Keeping an independent count inside each owner would not tell it whether the other owners still exist.

![Three stages of shared ownership: one owner, two owners after a copy, and object destruction after the last owner leaves.]({{ '/assets/img/cpp-smart-pointers/shared-lifetime.svg' | relative_url }})

Follow one integer through these operations, in order:

| Operation | Owners of the original integer afterward | Strong count | What happens to the integer? |
|---|---|---|---|
| `auto a = std::make_shared<int>(5);` | `a` | 1 | Created with value 5 |
| `auto b = a;` | `a`, `b` | 2 | Same object; no copy of the integer |
| `auto c = std::move(b);` | `a`, `c` | 2 | Still the same object; `b` becomes empty |
| `a.reset();` | `c` | 1 | Remains alive for `c` |
| `c.reset();` | None | 0 | Destroyed because its last owner left |

You can inspect the count with `a.use_count()`. It is useful for learning, but a count observed at one moment is not a way to coordinate concurrent work. `a.get()` borrows the address, `*a` accesses the object, and `a->member` accesses a member; none of these adds an owner. Dereferencing requires a non-null stored pointer.

Destruction, `reset()`, and assignment away from an object all release an ownership share. Copy assignment releases the destination's old share and acquires a share of the source's object. Move assignment releases the destination's old share and transfers the source's share, leaving the source empty. The old object is destroyed if that assignment removes its last owner. These are the lifetime rules defined by the [shared_ptr contract](https://eel.is/c++draft/util.smartptr.shared).

### Build a small reference-counted owner

Now we can turn that count-and-cleanup rule into code. This complete class shows the central mechanism for one thread. It supports single objects, copying, moving, and assignment. It has no weak pointers, custom deleters, or aliasing support. It assumes `T` has a non-throwing destructor.

```cpp
#include <cstddef>
#include <utility>

template <typename T>
class SharedPtr {
    // One shared record for all owners of the same object.
    struct Control {
        T* object;
        std::size_t strong;
    };
    Control* control_ = nullptr;

    // Cleanup helper: give up this owner's share.
    // Only the last owner deletes the object and its control block.
    void drop() noexcept {
        Control* old = std::exchange(control_, nullptr);
        if (old && --old->strong == 0) {
            delete old->object;
            delete old;
        }
    }

public:
    // Default constructor: create an empty owner with no control block.
    SharedPtr() noexcept = default;

    // Pointer constructor: take ownership and create a count starting at 1.
    // explicit prevents accidentally adopting a raw pointer by conversion.
    explicit SharedPtr(T* ptr) {
        if (!ptr) return;
        try {
            control_ = new Control{ptr, 1};
        } catch (...) {
            delete ptr; // Do not leak if control-block allocation fails.
            throw;
        }
    }

    // Destructor: remove this owner; other owners may keep the object alive.
    ~SharedPtr() { drop(); }

    // Copy constructor: join the same ownership group and add one owner.
    // This is safe because the shared count coordinates deletion.
    SharedPtr(const SharedPtr& other) noexcept
        : control_(other.control_) {
        if (control_) ++control_->strong;
    }

    // Move constructor: transfer the existing share without changing its count.
    // Leave the source empty so its destructor does not subtract a share.
    SharedPtr(SharedPtr&& other) noexcept
        : control_(std::exchange(other.control_, nullptr)) {}

    // Copy assignment: acquire the source share, then release our old share.
    // A temporary makes self-assignment and an already-shared source safe.
    SharedPtr& operator=(const SharedPtr& other) noexcept {
        SharedPtr temporary(other); // Add ownership before dropping ours.
        swap(temporary);
        return *this;                // temporary releases our old ownership.
    }

    // Move assignment: release our old share, take the source share,
    // and empty the source. The check makes self-move harmless here.
    SharedPtr& operator=(SharedPtr&& other) noexcept {
        if (this != &other) {
            drop();
            control_ = std::exchange(other.control_, nullptr);
        }
        return *this;
    }

    // Swap helper: exchange ownership groups without changing their counts.
    void swap(SharedPtr& other) noexcept {
        std::swap(control_, other.control_);
    }

    // Borrow the object address; do not create another owner from it.
    T* get() const noexcept {
        return control_ ? control_->object : nullptr;
    }

    // Observer: report how many strong owners share this object.
    std::size_t use_count() const noexcept {
        return control_ ? control_->strong : 0;
    }
};
```

Construction from `new int(5)` uses two allocations in this model: one for the integer and one for `Control`. Copy construction copies the address of `Control` and increments its count. The count belongs in the shared record: a separate counter in each owner would not tell us how many owners remain.

`drop()` subtracts one. If the result is zero, it deletes the object and the record. Copy assignment first creates a temporary owner, so assigning between owners of the same object or assigning an owner to itself is safe.

Real [`shared_ptr` implementations](https://en.cppreference.com/w/cpp/memory/shared_ptr.html) typically store both a pointer to the object exposed by `get()` and a control-block pointer. The exposed pointer can differ from the managed object's pointer through aliasing, where an owner keeps a containing object alive while pointing at one of its members. Our class deliberately models only the simpler case. Unlike our null constructor, a real `shared_ptr<T>` constructed from a typed null `T*` can have a control block and a nonzero ownership count.

### make_shared changes allocation layout

`std::shared_ptr<T>(new T(...))` typically allocates the object and control block separately. `std::make_shared<T>(...)` typically places them in one allocation, constructing `T` directly there. This can reduce allocation overhead and improve locality. It is not the same layout as our teaching class.

The object is still destroyed when the last strong owner goes away. If weak pointers remain, the control block must remain. With a combined allocation, the storage containing the now-destroyed object can remain allocated until the last weak observer goes away too. Object lifetime and storage lifetime are different.

## 7. weak_ptr observes without keeping alive

A `weak_ptr` refers to a shared ownership group but adds no strong owner.

![Two shared pointers keep an object alive while a weak pointer observes the ownership record without adding a strong owner.]({{ '/assets/img/cpp-smart-pointers/shared.svg' | relative_url }})

Use `lock()` to ask for temporary ownership:

```cpp
#include <memory>

void observe() {
    auto owner = std::make_shared<int>(5);
    std::weak_ptr<int> observer = owner;

    if (auto held = observer.lock()) {
        // held keeps the int alive for this scope.
        *held = 7;
    }

    owner.reset();
    auto missing = observer.lock(); // Empty: the int is already destroyed.
}
```

`lock()` returns a `shared_ptr`: it either acquires ownership while the object is alive or returns empty. Checking `expired()` and later using a raw pointer is not a safe substitute because the last owner may disappear between the two operations.

To extend our teaching control block, imagine two counts: strong owners and explicit weak observers. This is **conceptual pseudocode**, not a concurrent implementation:

```text
copy shared owner:      strong += 1
copy weak observer:     weak += 1
last strong leaves:     destroy object; keep record if weak > 0
last weak leaves:       free record if strong == 0
lock weak observer:     acquire a strong owner only if strong is still > 0
```

Real implementations must coordinate these steps safely across threads. They often include an implicit weak reference while strong owners exist, so their internal weak count is not simply the number of `weak_ptr` variables.

### Why cycles leak

Suppose A owns B through `shared_ptr`, and B owns A through another `shared_ptr`. Removing all outside owners leaves both counts at one. Neither object is destroyed, so neither releases its ownership of the other.

For a parent-child design, a common choice is for the parent to own its children and for each child to observe its parent with `weak_ptr`. The backward link then cannot keep the parent alive. Use `lock()` before accessing it.

### Reference counts do not protect the object

The standard allows different `shared_ptr` objects sharing ownership to be copied and destroyed concurrently. That does not make simultaneous writes to the managed `int`, string, or other object safe. Protect shared data separately. Concurrently modifying the same `shared_ptr` variable also needs synchronization, or the appropriate atomic smart-pointer facility; `std::atomic<std::shared_ptr<T>>` is available starting in C++20.

Our `SharedPtr` counter is an ordinary integer and is strictly for one thread. Simply replacing it with an atomic counter would not implement all the standard library's synchronization and weak-locking rules.

## 8. Ownership mistakes to recognize

```cpp
// Independent examples of mistakes; do not run them.
// int* raw = new int(5);
// std::unique_ptr<int> a(raw);
// std::unique_ptr<int> b(raw);          // Two independent unique owners.

// auto a = std::make_shared<int>(5);
// std::shared_ptr<int> b(a.get());      // Two independent control blocks.

// auto p = std::make_unique<int>(5);
// delete p.get();                      // Owner still holds a dangling pointer.
// p.release();                        // Leaks if nobody takes responsibility.
```

To share existing shared ownership, copy the `shared_ptr`. To transfer unique ownership, move the `unique_ptr`. Calling `get()` transfers neither responsibility nor a control block. Standard smart pointers cannot detect every incorrect ownership relationship you create from raw addresses.

For polymorphic deletion, a `unique_ptr<Base>` with its default deleter generally needs `Base` to have a virtual destructor when it owns a `Derived`. A `shared_ptr<Base>` created directly from `make_shared<Derived>()` preserves the derived destruction operation in its control block. Constructing it from an already-erased `Base*` loses that advantage. Smart pointers do not remove the need to understand which type is deleted.

## 9. Choose the ownership you need

| Need | Usual choice |
|---|---|
| A value that can live directly in a scope or class | Store the object directly |
| One owner of a dynamic object | `std::unique_ptr<T>` |
| A resizable or size-aware sequence | `std::vector<T>` |
| One owner of a dynamic array, with length managed elsewhere | `std::unique_ptr<T[]>` |
| Several independent owners must keep an object alive | `std::shared_ptr<T>` |
| Observe a shared ownership group without extending lifetime | `std::weak_ptr<T>` |
| Temporarily access an object owned elsewhere | A reference or borrowed raw pointer |

For default deleters, unique ownership has no reference-count updates. Moves, `get()`, and `release()` take constant time. Reset and destruction add the cost of destroying and deallocating the old resource; an array can require `N` destructor calls. Shared copies and moves take constant time, but copies update a shared count. Releasing the final owner includes object destruction and can trigger a larger chain of cleanup. Allocation and user destructor costs are not guaranteed constant time.

Before using an owning pointer, check three things: how the resource was created, who owns cleanup now, and whether the selected deleter matches creation. Use `make_unique` or `make_shared` for ordinary object construction. Keep borrowed addresses only while an owner keeps the object alive.

## 10. Check your understanding

1. **What does `unique_ptr<int> p;` allocate?** No integer. It creates an empty owner.
2. **Why does `make_unique<int>(5)` work while `unique_ptr<int>(5)` fails?** The factory constructs an integer from `5`; the owner constructor expects an address.
3. **Does moving a unique pointer move the integer?** No. Ownership of the same allocation transfers.
4. **Does copying a shared pointer copy the integer?** No. It adds another owner to the same group.
5. **Where does an array owner keep its length?** Standard `unique_ptr<T[]>` does not provide a stored length. Array deletion uses implementation support when a count is required.
6. **Why can a weak pointer survive the object?** It keeps the ownership record available, without keeping the object alive.

For more background, read [constructors, destructors, and the rule of five]({% post_url /cpp-reference/2026-12-11-cpp-constructors-destructors-rule-of-five %}). The [working draft's weak-pointer section](https://eel.is/c++draft/util.smartptr.weak) specifies observation and locking, and the [shared-pointer factory section](https://eel.is/c++draft/util.smartptr.shared.create) describes `make_shared`.
