/** @file
 *  Declarations that Doxygen takes apart. */
#pragma once

/** Everything around the name. */
template <typename T>
struct Hooks {
    /** Parameters with the name in the middle. */
    void add(void (*done)(int code, const char* text), int (&slots)[4], int (*const* table)[2], T (Hooks::*read)() const);
    Hooks(Hooks&& other) noexcept(noexcept(T(other.value))) = default;  ///< Moves.
    T value;                                                            ///< Value.
    friend class Foo;                                                   ///< A friend.
};

/** Returns a pointer to a function. */
void (*previous(int signal, void (*next)(int)))(int);

/** Operators in a value. */
constexpr int kArea = 4 * 5 & 0xFF;
/** The same, as text. */
#define SALT "salt & pepper * 2"

/** Resets. @relates Outer */
void reset(Outer& outer);

struct Tiny { int size; };  ///< In one line.

namespace foo {
/** Listed in two places. @relatesalso Tiny */
void inspect(const Tiny& value);
}  // namespace foo

/** A very long name. */
template <typename A, typename B, typename C>
struct Table {};
/** Specialized. */
template <>
struct Table<Box<Box<Box<Box<int, 1000000>, 1000001>, 1000002>, 1000003>, Box<Box<Box<Box<int, 1000000>, 1000001>, 1000002>, 1000003>, Box<Box<Box<Box<int, 1000000>, 1000001>, 1000002>, 1000003>> {};
