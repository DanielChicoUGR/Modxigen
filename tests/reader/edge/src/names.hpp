/** @file
 *  Names that collide where case does not matter. */
#pragma once

/** Upper. */
class Foo {
public:
    void run();  ///< Lower-case member.
    void Run();  ///< Upper-case member.
    bool operator==(const Foo&) const;   ///< Equal.
    bool operator!=(const Foo&) const;   ///< Different.
    bool operator<(const Foo&) const;    ///< Less.
    Foo& operator<<(int);                ///< Shift.
    int operator()(int a, int b = (1 + 2)) const;  ///< Call.
    operator const char*() const;        ///< Conversion.
    ~Foo();                              ///< Destructor.
    Foo& operator=(Foo&&) & noexcept = default;  ///< Move.
    void overloaded(int);                ///< One.
    void overloaded(double);             ///< Two.
    void (*callback)(int code);          ///< Pointer to function.
    int table[4][2];                     ///< Array.
    unsigned flag : 3;                   ///< Bit-field.
    /** Nested, with the name of its parent. */
    struct foo {
        int x;  ///< Inside.
    };
};

/** Lower. */
namespace foo {
/** Inside lower. */
struct Bar {};
}  // namespace foo

/** Primary. */
template <typename T, int N = 1>
struct Box {
    T value;  ///< Value.
};
/** For pointers. */
template <typename T>
struct Box<T*, 1> {};
/** For references. */
template <typename T>
struct Box<T&, 1> {};

/** Constrained. @tparam T Number. */
template <typename T>
    requires(sizeof(T) > 1)
struct Wide {
    /** Doubles. */
    auto twice(T x) const -> T
        requires(sizeof(T) < 16);
};

namespace {
/** Hidden function. */
int hidden() { return 1; }
/** Hidden class. */
class Secret {
    int s;  ///< Private.
};
}  // namespace

/** Outer, with things that have no name. */
struct Outer {
    union {
        int as_int;      ///< Integer.
        float as_float;  ///< Real.
    };                   ///< One of the two.
    struct {
        int left;  ///< Left.
    } sides;       ///< Named variable of a nameless type.
    enum { kFirst, kSecond = 4 };  ///< Nameless enum.
};

/** @page case-page Page with a title & <signs>
 *  First words. @ref missing-thing
 *  @section case-section Sección con acentos
 *  Text.
 *  @section case_section2 Sección con acentos
 *  Text &copy; &para; &sect; &Alpha; &thetasym; &trade; &nbsp;end.
 *  <h3>An HTML heading</h3>
 *  :smile: and <kbd>Ctrl</kbd>.
 *  \~english Only in English. \~spanish Solo en español. \~ Both.
 *  <center>Centred</center> <ins>new</ins> <s>old</s> <cite>Title</cite> <small>tiny</small>
 *  Line<br>break. {@literal a<b} and {@code x<y}.
 *  \image latex nothing.eps "Only for LaTeX"
 *  \latexonly \LaTeX \endlatexonly
 *  - one
 *    1. nested
 *    2. list
 *  - two
 *
 *  A) letter
 */

/** @requirement REQ_ONE Names are unique
 *  Two pages never share a URL. */

/** Checks it. @verifies REQ_ONE */
void check_names();

/** @xrefitem idea "Idea" "Ideas" Say it better. */
void improve();

/** Macro with arguments. */
#define TWICE(x) ((x) + (x))
