---
layout: single
comments: true
title: "C++ Object Lifetime: Constructors, Destructors, and the Rule of Five"
date: 2026-12-11 09:00:00-0000
description: How construction, destruction, copying, and moving work, from object storage and ownership to exception safety and compiler-generated special members.
toc: true
toc_sticky: true
categories: C++
tags: [cpp, constructors, destructors, rule-of-five, ownership, move-semantics]
topic: "Ownership & Language"
---

C++ uses constructors, a destructor, and assignment operators to control how objects are created, copied, moved, replaced, and destroyed. These operations matter when an object owns memory that must be freed, a file that must be closed, or another resource that needs cleanup.

We will build a class that owns an integer array, one operation at a time. For each operation, we will follow the allocation, examine the compiler's default behavior, and compare raw pointers with `std::unique_ptr`. Together, these decisions explain the **rule of five**: destruction, copying, and moving must agree on who owns the resource.

## The object and the array

```cpp
#include <algorithm>
#include <cstddef>
#include <utility>

class Buffer {
    int* data;
    std::size_t size;
};
```

`data` stores an address; `size` stores the number of integers. Neither member allocates or releases anything by itself. We give the class this ownership contract:

- Each nonempty buffer owns a separate array of `size` integers.
- An empty buffer has `data == nullptr` and `size == 0`.
- Copying creates an independent array; moving transfers the existing array and leaves the source empty.
- Every owned array is released exactly once.

![A local Buffer contains an address and size; its pointer refers to a separate heap array.]({{ '/assets/img/cpp-rule-of-five/storage.svg' | relative_url }})

For comparison, we will also use **`unique_ptr<int[]>` members**:

```cpp
#include <memory>

// Alternative members inside Buffer:
std::unique_ptr<int[]> data;
std::size_t size = 0;
```

A raw pointer only stores an address. [`unique_ptr<int[]>`](https://en.cppreference.com/w/cpp/memory/unique_ptr.html) owns an array: its destructor releases it, its moves transfer ownership, and its copies are forbidden. The `[]` matters: `unique_ptr<int>` owns a single integer instead. These examples use the default deleter.

All examples use C++17. The separate class snippets isolate one operation; omitted operations are not safe defaults for our raw-pointer owner. Complete, compilable versions of both representations appear later.

## Construction creates; assignment replaces

```cpp
Buffer a(3);   // Construct a with three integers.
Buffer b = a;  // Construct b from a.
b = a;         // Assign to b, which already exists.
```

A constructor initializes a new object. Assignment replaces the value of an existing object and must handle anything it already owns. An equals sign in a declaration still means initialization.

This distinction applies to both copying and moving:

| Source | New destination | Existing destination |
|---|---|---|
| Copy | `Buffer b = a;` | `b = a;` |
| Move | `Buffer b = std::move(a);` | `b = std::move(a);` |

Before looking at defaults, distinguish four ways a special member can arise:

| Form | Meaning |
|---|---|
| No declaration | The compiler may implicitly declare it, subject to the generation rules |
| `= default` | Request the language-defined memberwise behavior; it can still be deleted if members do not support it |
| `= delete` | Forbid calls to that function |
| A handwritten body | Define the behavior ourselves |

**Availability and behavior are separate questions.** A function might not be generated at all. If it is generated, its memberwise behavior might still be wrong for ownership. The generated-code snippets below illustrate behavior, not literal compiler output. We will collect the availability rules after implementing the operations.

## Constructor: create the array

```cpp
Buffer empty;
Buffer values(3);
```

```cpp
class Buffer {
    int* data;
    std::size_t size;

public:
    // Default constructor
    Buffer() : data(nullptr), size(0) {}

    // Sized constructor
    explicit Buffer(std::size_t count)
        : data(count ? new int[count]{} : nullptr), size(count) {}

    // Other operations omitted.
};
```

The default constructor establishes the empty state. The sized constructor uses `new int[count]{}` to allocate an array in **dynamic storage**, commonly called the **heap**, and initialize its integers to zero. Without `{}`, those integers would be uninitialized.

For a local `Buffer values(3)`, the buffer object has automatic storage duration, usually implemented on the stack. Its array lives separately on the heap. `new Buffer(3)` would allocate the buffer object dynamically too, as well as its array.

The colon introduces the **member initializer list**. Members are initialized before the body, in declaration order: `data`, then `size`. `explicit` prevents an integer from implicitly becoming a buffer, as in `Buffer b = 3;`.

**If omitted:** with no constructors declared, the compiler supplies a default constructor. For `Buffer b;`, it has the same effect on these raw members as:

```cpp
Buffer() {} // No allocation; data and size remain uninitialized.
```

This is only a model for `Buffer b;`. With no user-provided constructor, `Buffer b{};` can zero-initialize these members. Writing an actual empty constructor changes that behavior. Our explicit initializers avoid depending on this distinction.

**With `unique_ptr<int[]>` members:** default construction makes the pointer null; `size = 0` supplies the empty size. The sized constructor still allocates:

```cpp
Buffer() = default;
explicit Buffer(std::size_t count)
    : data(count ? std::make_unique<int[]>(count) : nullptr), size(count) {}
```

`make_unique<int[]>(count)` allocates and zero-initializes the array. If later constructor work throws, the already-constructed `unique_ptr` member releases it. A raw pointer would not: when construction fails, the complete buffer's destructor does not run, though completed members are destroyed.

**When to delete it:** delete default construction if an object without arguments has no valid meaning. Our empty state is useful, so we keep it. The sized constructor is an ordinary constructor, not one of the special member functions.

## Destructor: release the array

```cpp
{
    Buffer values(3);
} // values is destroyed here.
```

```cpp
class Buffer {
    int* data;
    std::size_t size;

public:
    ~Buffer() {
        delete[] data;
    }

    // Other operations omitted.
};
```

`new[]` pairs with `delete[]`. Using `delete data;` for this array has undefined behavior. Deleting a null pointer is safe.

A local buffer is destroyed when control leaves its scope, including an early return or exception unwinding. For an object created with `new Buffer(3)`, `delete pointer;` calls the buffer destructor, then releases storage for the buffer itself. The destructor releases the separate array.

**If omitted:** the generated destructor performs no resource cleanup for these raw members:

```cpp
~Buffer() {} // Does not delete the array; an owned allocation leaks.
```

**With `unique_ptr<int[]>` members:** omit the destructor. After a containing destructor's body, class-type members are destroyed automatically. The `unique_ptr` destructor releases its array. Do not also delete `data.get()`: that would leave the member owning an already-freed allocation.

Destructors should not let exceptions escape. An exception escaping a destructor during exception unwinding terminates the program.

**When to delete it:** almost never for an ordinary owner. `~Buffer() = delete;` prevents normal destruction and makes ordinary local instances unusable. A restricted destructor belongs to a different lifetime design.

## Copy constructor: create an independent array

```cpp
Buffer original(3);
Buffer copy = original; // New object: copy constructor.
```

```cpp
class Buffer {
    int* data;
    std::size_t size;

public:
    Buffer(const Buffer& other)
        : data(other.size ? new int[other.size] : nullptr),
          size(other.size) {
        if (size != 0) {
            std::copy_n(other.data, size, data);
        }
    }

    // Other operations omitted.
};
```

The destination has no old array to release. We allocate another array and copy the integers. Changing one buffer's elements does not change the other's. Copying n integers takes O(n) time and O(n) additional storage.

`const Buffer&` refers to the source without copying it into a parameter. `const` permits a const source and prevents modification through this reference. A copy constructor cannot take its source by value: initializing that parameter would itself require copying.

![A shallow copy shares one allocation; a deep copy gives each Buffer a separate allocation.]({{ '/assets/img/cpp-rule-of-five/copy.svg' | relative_url }})

**If omitted:** when implicit copying is available, its behavior for our raw members is:

```cpp
Buffer(const Buffer& other) : data(other.data), size(other.size) {}
```

This copies the address. Both objects believe they own the same array. The first destruction leaves the other's pointer dangling; the second attempts a double free. Access after release and double deletion are undefined behavior.

**With `unique_ptr<int[]>` members:** implicit copying is deleted because the member cannot be copied. To preserve our independent-array policy, write a deep copy:

```cpp
Buffer(const Buffer& other) : Buffer(other.size) {
    if (size != 0) {
        std::copy_n(other.data.get(), size, data.get());
    }
}
```

This delegates allocation to the sized constructor. `.get()` exposes the address for access; it does not transfer ownership. Constructing another `unique_ptr` from `other.data.get()` would create two owners and reintroduce double deletion.

**When to delete it:** when duplicating the resource has no useful meaning or the class should be move-only. Delete both copy operations:

```cpp
Buffer(const Buffer&) = delete;
Buffer& operator=(const Buffer&) = delete;
```

For example, copying a socket's numeric handle does not create another independently owned socket.

## Copy assignment: replace an existing array

```cpp
Buffer source(3);
Buffer destination(2);
destination = source;
```

```cpp
class Buffer {
    int* data;
    std::size_t size;

public:
    Buffer& operator=(const Buffer& other) {
        if (this == &other) return *this;

        int* new_data = other.size ? new int[other.size] : nullptr;
        if (other.size != 0) {
            std::copy_n(other.data, other.size, new_data);
        }

        delete[] data;
        data = new_data;
        size = other.size;
        return *this;
    }

    // Other operations omitted.
};
```

`this` points to the destination. Comparing it with `&other` detects self-assignment, such as `destination = destination`.

The operation allocates and fills a replacement **before** releasing the destination's old array. If allocation throws `std::bad_alloc`, the destination remains unchanged. Copying integers cannot throw, so the remaining work completes. This is the **strong exception guarantee**: failure leaves the old value intact.

![Copy assignment allocates and fills a replacement before releasing the destination's old array.]({{ '/assets/img/cpp-rule-of-five/assignment.svg' | relative_url }})

Deleting the old array first could leave `data` dangling if allocation failed. For arbitrary element types, copying elements may also throw; a temporary RAII owner or copy-and-swap is needed to protect the replacement allocation. RAII ties cleanup to an object's lifetime.

`return *this` returns the destination by reference, supporting `a = b = c` without constructing another buffer. This assignment takes O(n) time and allocates space for n integers.

**If omitted:** an available implicit copy assignment behaves like:

```cpp
Buffer& operator=(const Buffer& other) {
    data = other.data;
    size = other.size;
    return *this;
}
```

It loses the destination's old allocation, leaking it, and gives both buffers ownership of the source's allocation.

**With `unique_ptr<int[]>` members:** implicit copy assignment is deleted. Implement the deep-copy policy explicitly:

```cpp
Buffer& operator=(const Buffer& other) {
    if (this == &other) return *this;

    auto replacement = other.size
        ? std::make_unique<int[]>(other.size) : nullptr;
    if (other.size != 0) {
        std::copy_n(other.data.get(), other.size, replacement.get());
    }

    data = std::move(replacement);
    size = other.size;
    return *this;
}
```

Here `std::move(replacement)` allows `data` to take ownership of the replacement. The `unique_ptr` assignment releases the old array and acquires the new one. The local owner also releases the replacement if work before that assignment throws. We will examine `std::move` next.

**When to delete it:** for a noncopyable owner, or a type that allows creation of a copy but forbids replacing an existing object's value. Choose that distinction deliberately.

## What std::move allows

```cpp
Buffer source(3);
std::move(source);                // Alone, this changes nothing in source.
Buffer target(std::move(source)); // Selects our move constructor.
```

`std::move(source)` means “this object may give up its resources.” It changes how the source expression is presented to overload resolution; it does not transfer the array. The selected constructor or assignment operator must perform the transfer.

A move constructor accepts `Buffer&&`, an **rvalue reference**. It can bind to an expression such as `std::move(source)`. Inside a function, however, using the parameter's name alone behaves like ordinary named-variable access:

```cpp
void example(Buffer&& other) {
    Buffer first(other);             // Copies.
    Buffer second(std::move(other)); // Moves.
}
```

This is the meaning of “a named rvalue reference is an lvalue expression.” `&&` allows the parameter to receive a movable source. Passing that parameter onward by name does not automatically allow the next operation to take its resources; use `std::move(other)` to allow that transfer.

Constness survives the cast:

```cpp
const Buffer source(3);
Buffer target(std::move(source)); // Copies: const Buffer&& cannot bind to Buffer&&.
```

Our copy constructor's `const Buffer&` can accept that expression. Moving ownership usually requires modifying the source, which our move constructor cannot do through a const reference.

## Move constructor: transfer the array

```cpp
Buffer source(3);
Buffer destination(std::move(source)); // New destination.
```

```cpp
class Buffer {
    int* data;
    std::size_t size;

public:
    Buffer(Buffer&& other) noexcept
        : data(std::exchange(other.data, nullptr)),
          size(std::exchange(other.size, 0)) {}

    // Other operations omitted.
};
```

`std::exchange(other.data, nullptr)` returns the old pointer and replaces it with null. We likewise take the old size and reset it to zero. The destination owns the allocation, and the source is empty.

![Moving transfers the same heap allocation to the destination and resets the source to null and zero.]({{ '/assets/img/cpp-rule-of-five/move.svg' | relative_url }})

No integers move in memory, and there is no allocation. This move construction is O(1). The source still exists and can be destroyed or assigned another value. Our class promises that it is empty; another type may promise only a valid but unspecified state.

**If omitted:** our handwritten destructor suppresses implicit move construction. If memberwise move generation were allowed, its behavior for these raw members would be:

```cpp
Buffer(Buffer&& other) noexcept
    : data(other.data), size(other.size) {}
```

Moving a raw pointer copies its address; moving an integer copies its value. Neither clears the source. Requesting this behavior with `= default` would therefore violate exclusive ownership too.

**With `unique_ptr<int[]>` members:** a memberwise move would transfer the pointer but copy the size:

```cpp
// Conceptual generated behavior for these members:
Buffer(Buffer&& other) noexcept
    : data(std::move(other.data)), size(other.size) {}
```

The source would have a null pointer but its old nonzero size. To preserve our empty-state contract, coordinate the members:

```cpp
Buffer(Buffer&& other) noexcept
    : data(std::move(other.data)), size(std::exchange(other.size, 0)) {}
```

`unique_ptr` handles ownership transfer; our code restores the pointer-size relationship. Moving is not universally O(1), but both representations here allow it.

**When to delete it:** when moving conflicts with a type's promises, such as other objects depending on its address. Decide copying separately. We will distinguish an absent move from a deleted move below.

## Move assignment: release, then transfer

```cpp
Buffer source(3);
Buffer destination(5);
destination = std::move(source); // Existing destination.
```

```cpp
class Buffer {
    int* data;
    std::size_t size;

public:
    Buffer& operator=(Buffer&& other) noexcept {
        if (this == &other) return *this;

        delete[] data;
        data = std::exchange(other.data, nullptr);
        size = std::exchange(other.size, 0);
        return *this;
    }

    // Other operations omitted.
};
```

Unlike move construction, the destination already owns an array. We release it, take the source's pointer and size, and leave the source empty. No replacement allocation is needed. The self-move check makes `a = std::move(a)` leave `a` unchanged.

**If omitted:** our destructor also suppresses implicit move assignment. If generation were allowed, memberwise assignment for raw members would behave like:

```cpp
Buffer& operator=(Buffer&& other) noexcept {
    data = other.data; // Loses the old allocation; source keeps the address.
    size = other.size;
    return *this;
}
```

That leaks the destination's old array and duplicates ownership of the source's array.

**With `unique_ptr<int[]>` members:** generated move assignment would release the old array and transfer the pointer, but would not reset the source's scalar size. Preserve our contract explicitly:

```cpp
Buffer& operator=(Buffer&& other) noexcept {
    if (this == &other) return *this;

    data = std::move(other.data);
    size = std::exchange(other.size, 0);
    return *this;
}
```

[`unique_ptr` move assignment](https://en.cppreference.com/w/cpp/memory/unique_ptr/operator%3D.html) handles releasing and acquiring the allocation. Calling `.release()` instead removes ownership without deleting the array, making cleanup our responsibility again.

**When to delete it:** when an existing object must retain its identity or resource. Move construction can still be allowed if transfer into a new object makes sense. To forbid both copying and moving, explicitly delete all four operations.

## Why noexcept matters for moves

Our moves only transfer ownership, release an integer array when needed, and update scalar state. They cannot throw, so we declare them `noexcept`. An exception escaping a `noexcept` function terminates the program; the keyword is a promise, not exception handling.

When `std::vector<Buffer>` grows beyond capacity, it constructs elements in new storage. A nonthrowing **move constructor** allows resource transfer without a partially completed, throwing move breaking rollback. If moving might throw and copying is available, vector can copy instead. If copying is unavailable and a throwing move fails, the strong guarantee can be waived for the operation.

This reallocation path uses move construction, not move assignment. For our integer buffer, acquiring the array is constant time. For a type with nontrivial elements, move assignment can still spend O(n) time destroying the destination's old contents.

## When does the compiler supply these functions?

The compiler uses declarations and member capabilities. It does not inspect a destructor to invent matching ownership behavior.

| Operation omitted | Availability for an ordinary class |
|---|---|
| Default constructor | Implicitly declared if no constructor is user-declared |
| Destructor | Implicitly declared if no destructor is user-declared |
| Copy constructor | Implicitly declared, but defined as deleted if either move operation is user-declared |
| Copy assignment | Implicitly declared, but defined as deleted if either move operation is user-declared |
| Move constructor | Implicitly declared only if there is no user-declared copy constructor, copy assignment, move assignment, or destructor |
| Move assignment | Implicitly declared only if there is no user-declared copy constructor, move constructor, copy assignment, or destructor |

An implicitly declared or explicitly defaulted operation can still be deleted because of its bases or members. For example, `unique_ptr` prevents copying. An ordinary sized constructor prevents an implicit default constructor but does not suppress moves. Declaring a function with `= default` or `= delete` still counts as user-declaring it.

**A destructor does not require a move constructor.** It stops automatic move generation. A class can support copying only, implement moves explicitly, or forbid both. For our owner, we implement moves because we want array transfer.

### No move overload can mean copying

```cpp
#include <string>
#include <utility>

struct Message {
    std::string text;
};

struct MessageWithDestructor {
    std::string text;
    ~MessageWithDestructor() = default;
};

Message a{"hello"};
Message b(std::move(a)); // Implicit move constructor moves the string.

MessageWithDestructor c{"hello"};
MessageWithDestructor d(std::move(c)); // No move constructor; copies the string.
```

The destructor declaration suppresses moves in the second type. Its implicit copy constructor remains available, and its `const MessageWithDestructor&` parameter can accept the result of `std::move`. Allowing a move does not require the compiler to find one. Relying on implicitly generated copying alongside a user-declared destructor is deprecated; this example demonstrates the interaction rather than recommending the design.

For a raw-pointer owner, that fallback is safe only with our explicit deep copy. An available memberwise copy would duplicate ownership.

### A deleted move is different from an absent move

```cpp
Buffer(Buffer&&) = delete;
// Buffer b(std::move(a)); // Error: the deleted move is the best match.
```

The compiler does not retry with copying after selecting an explicitly deleted move. There is a special exception: a defaulted move constructor that becomes deleted because of its members is ignored by overload resolution, allowing copying from an rvalue.

## What happens when a function returns a Buffer?

Returning by value creates a function's result object. The caller determines whether that result initializes a new object or is assigned to an existing one.

### Initialize a new object

```cpp
Buffer make_buffer() {
    return Buffer(3);
}

Buffer b = make_buffer();
```

In C++17, `Buffer(3)` constructs `b` directly. Only the sized constructor runs; there is no intermediate buffer to move or copy. This is commonly called guaranteed copy elision.

### Assign to an existing object

```cpp
Buffer b(5);
b = make_buffer();
```

Here `b` already exists. The function constructs a temporary result holding three integers. Move assignment releases `b`'s old array and takes that result's array. At the end of the statement, the now-empty temporary is destroyed.

![A returned temporary is constructed, move-assigned into an existing buffer, and destroyed after giving up its array.]({{ '/assets/img/cpp-rule-of-five/return-assignment.svg' | relative_url }})

### Return a named local

```cpp
Buffer make_filled_buffer() {
    Buffer local(3);
    // Fill its elements here.
    return local;
}

Buffer b = make_filled_buffer();
```

The compiler may construct `local` directly in `b`'s storage. This is **named return value optimization**, or NRVO. They are then the same object, destroyed when `b` leaves scope.

NRVO is optional. Without it, our move constructor transfers the local's array into the result, which initializes `b` directly. The empty local is destroyed as the function exits. No assignment occurs because `b` is being created.

| Caller code | Work with our Buffer in C++17 |
|---|---|
| `Buffer b = make_buffer();` | Sized construction directly in `b` |
| `b = make_buffer();` | Sized construction of the result, then move assignment |
| `Buffer b = make_filled_buffer();` | Sized construction; also move construction if NRVO is not performed |
| `b = make_filled_buffer();` | Sized construction; possible move construction; then move assignment |

These cases assume our move operations are available. Without a move overload, copying may be selected; an explicitly deleted move may instead cause an error.

Write `return local;`. Return rules already allow moving from this local when needed. `return std::move(local);` prevents NRVO for that expression and requires a move for our buffer. The [copy elision rules](https://en.cppreference.com/w/cpp/language/copy_elision.html) distinguish guaranteed direct construction from optional NRVO.

## Complete implementations

The destructor, copy constructor, copy assignment, move constructor, and move assignment must agree on ownership. The **rule of three** covers the first three; the **rule of five** adds the two moves. An operation can be implemented, defaulted, or deleted. The default constructor is a special member too, but is not one of those five.

The following are alternative implementations. Compile either one with the example `main` below. `length()` reports the element count; `operator[]` requires an index less than `length()` and does not check bounds.

### Raw-pointer ownership

```cpp
#include <algorithm>
#include <cstddef>
#include <utility>

class Buffer {
    int* data;
    std::size_t size;

public:
    // Default constructor
    Buffer() : data(nullptr), size(0) {}

    // Sized constructor
    explicit Buffer(std::size_t count)
        : data(count ? new int[count]{} : nullptr), size(count) {}

    ~Buffer() {
        delete[] data;
    }

    Buffer(const Buffer& other)
        : data(other.size ? new int[other.size] : nullptr),
          size(other.size) {
        if (size != 0) {
            std::copy_n(other.data, size, data);
        }
    }

    Buffer& operator=(const Buffer& other) {
        if (this == &other) return *this;

        int* new_data = other.size ? new int[other.size] : nullptr;
        if (other.size != 0) {
            std::copy_n(other.data, other.size, new_data);
        }

        delete[] data;
        data = new_data;
        size = other.size;
        return *this;
    }

    Buffer(Buffer&& other) noexcept
        : data(std::exchange(other.data, nullptr)),
          size(std::exchange(other.size, 0)) {}

    Buffer& operator=(Buffer&& other) noexcept {
        if (this == &other) return *this;

        delete[] data;
        data = std::exchange(other.data, nullptr);
        size = std::exchange(other.size, 0);
        return *this;
    }

    std::size_t length() const noexcept { return size; }
    int& operator[](std::size_t i) noexcept { return data[i]; }
    const int& operator[](std::size_t i) const noexcept { return data[i]; }
};
```

### Ownership through unique_ptr

```cpp
#include <algorithm>
#include <cstddef>
#include <memory>
#include <utility>

class Buffer {
    std::unique_ptr<int[]> data;
    std::size_t size = 0;

public:
    Buffer() = default;
    explicit Buffer(std::size_t count)
        : data(count ? std::make_unique<int[]>(count) : nullptr), size(count) {}

    Buffer(const Buffer& other) : Buffer(other.size) {
        if (size != 0) {
            std::copy_n(other.data.get(), size, data.get());
        }
    }

    Buffer& operator=(const Buffer& other) {
        if (this == &other) return *this;

        auto replacement = other.size
            ? std::make_unique<int[]>(other.size) : nullptr;
        if (other.size != 0) {
            std::copy_n(other.data.get(), other.size, replacement.get());
        }

        data = std::move(replacement);
        size = other.size;
        return *this;
    }

    Buffer(Buffer&& other) noexcept
        : data(std::move(other.data)), size(std::exchange(other.size, 0)) {}

    Buffer& operator=(Buffer&& other) noexcept {
        if (this == &other) return *this;

        data = std::move(other.data);
        size = std::exchange(other.size, 0);
        return *this;
    }

    std::size_t length() const noexcept { return size; }
    int& operator[](std::size_t i) noexcept { return data[i]; }
    const int& operator[](std::size_t i) const noexcept { return data[i]; }
};
```

There is no destructor declaration in the `unique_ptr` version: member destruction releases its array. We still implement copying to preserve independent arrays, and moving to restore the source's empty state.

To make this version move-only, replace the two copy implementations with `= delete` and retain the custom moves. `unique_ptr` removes manual cleanup; it does not choose a deep-copy policy or coordinate the pointer with a separate size.

### Exercise both versions

```cpp
#include <cassert>

int main() {
    Buffer a(3);
    a[0] = 10;

    Buffer b = a;              // Copy construction.
    b[0] = 20;
    assert(a[0] == 10);         // Independent arrays.

    Buffer c = std::move(a);   // Move construction.
    assert(a.length() == 0);
    assert(c[0] == 10);

    b = c;                     // Copy assignment.
    c[0] = 30;
    assert(b[0] == 10);

    b = std::move(c);          // Move assignment releases b's old array.
    assert(c.length() == 0);
    assert(b[0] == 30);

    Buffer& same = b;
    b = same;                  // Self-copy.
    b = std::move(same);       // Self-move, preserved by our implementation.
    assert(b[0] == 30);

    Buffer empty;
    b = empty;
    assert(b.length() == 0);
    a = Buffer(2);             // Reuse a moved-from object.
    assert(a.length() == 2);
} // Remaining owned arrays are released.
```

## The rule of zero

For an ordinary integer buffer, a standard container can manage both the allocation and its element count:

```cpp
#include <cstddef>
#include <vector>

class Buffer {
    std::vector<int> data;

public:
    Buffer() = default;
    explicit Buffer(std::size_t count) : data(count) {}
};
```

Generated copies copy the vector's elements. Generated moves use its move operations. Destruction releases its storage. The class needs none of the five ownership-related declarations: this is the **rule of zero**.

The vector keeps its storage and size consistent internally. Its moved-from state follows its own contract; our wrapper should not promise a stronger state without implementing it. In contrast, the two manual representations above explicitly promise an empty source after a move.

For any representation, follow the allocation: who owns it before an operation, who owns it afterward, and which destructor will release it?

## References

- [Special member functions and the rules of three, five, and zero](https://en.cppreference.com/w/cpp/language/rule_of_three.html)
- [Move constructor generation and overload selection](https://en.cppreference.com/w/cpp/language/move_constructor.html)
- [Copy elision and return value optimization](https://en.cppreference.com/w/cpp/language/copy_elision.html)
- [Array ownership with unique_ptr](https://en.cppreference.com/w/cpp/memory/unique_ptr.html)
- [Vector reallocation and exception guarantees](https://en.cppreference.com/w/cpp/container/vector/reserve.html)
