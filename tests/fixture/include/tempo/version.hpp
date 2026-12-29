/**
 * @file
 * @brief Version of the library, for code that must support more than one.
 */
#pragma once

/** Major version. It changes when code that used to compile may stop doing so. */
#define TEMPO_VERSION_MAJOR 1

/** Minor version. It changes when something is added. */
#define TEMPO_VERSION_MINOR 2

/**
 * Tells whether this is version @p major.@p minor or later.
 *
 * @param major  Major version you need.
 * @param minor  Minor version you need.
 * @return A constant expression, so it also works in `#if`.
 */
#define TEMPO_AT_LEAST(major, minor) \
    (TEMPO_VERSION_MAJOR > (major) || (TEMPO_VERSION_MAJOR == (major) && TEMPO_VERSION_MINOR >= (minor)))
