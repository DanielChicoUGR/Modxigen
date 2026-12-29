/** @file
 *  Text of several lines in the code. */
#include "names.hpp"

/** Writes the head. */
const char* head() {
    return R"(<html>
<head>
</head>
)";
}

/** Uses the next one before it is defined. */
const char* body(int n) { return tail(n) + R"x(
)")x"; }

/** Closes. */
const char* tail(int) { return ""; }

/** Closes twice. */
const char* tail(double) { return ""; }
