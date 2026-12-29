/**
 * @file
 * @brief Durations and the clocks that measure them.
 */
#pragma once

#include <chrono>
#include <compare>
#include <concepts>
#include <cstdint>

namespace tempo {

/// @addtogroup time
/// @{

/**
 * A length of time, or an instant counted from the start of a clock, in microseconds.
 *
 * One microsecond is enough for any human-scale beat, and 63 bits of them last 292&nbsp;471 years.
 *
 * @invariant Arithmetic never changes the unit: `a + b - b == a` unless it overflows.
 */
struct Ticks {
    std::int64_t count = 0;  ///< Microseconds. Negative values are earlier than the start of the clock.

    /** Orders by length, from shorter to longer. */
    friend constexpr auto operator<=>(const Ticks&, const Ticks&) = default;

    /** Adds two lengths. @param other Length to add. @return The sum. */
    constexpr Ticks operator+(Ticks other) const noexcept { return {count + other.count}; }
    /** Subtracts a length. @param other Length to take away. @return The difference, negative if @p other is longer. */
    constexpr Ticks operator-(Ticks other) const noexcept { return {count - other.count}; }
    /** Repeats a length. @param times How many times. @return The product. */
    constexpr Ticks operator*(std::int64_t times) const noexcept { return {count * times}; }
    /** Adds in place. @param other Length to add. @return This same object. */
    constexpr Ticks& operator+=(Ticks other) noexcept { count += other.count; return *this; }
    /** Tells whether there is any time at all. @return `false` only for zero. */
    constexpr explicit operator bool() const noexcept { return count != 0; }
};

/** Short ways to write a duration: `500_ms`, `2_s`. */
inline namespace literals {

/** Milliseconds. @param value Number of milliseconds. @return The same length in Ticks. */
constexpr Ticks operator""_ms(unsigned long long value) { return {static_cast<std::int64_t>(value) * 1'000}; }

/** Seconds. @param value Number of seconds. @return The same length in Ticks. */
constexpr Ticks operator""_s(unsigned long long value) { return {static_cast<std::int64_t>(value) * 1'000'000}; }

}  // namespace literals

/**
 * What the scheduler asks of a clock: to say what time it is, without failing.
 *
 * @tparam T  Type to check. ManualClock and SteadyClock both qualify.
 */
template <typename T>
concept Clock = requires(const T& clock) {
    { clock.now() } noexcept -> std::same_as<Ticks>;
};

/**
 * A clock that only moves when you tell it to.
 *
 * It makes tests exact and instantaneous:
 * @code
 * tempo::ManualClock clock;
 * clock.advance(3_s);
 * assert(clock.now() == 3_s);
 * @endcode
 *
 * @test Advancing by zero leaves the time as it was.
 */
class ManualClock {
public:
    /** Current time. @return What has been advanced so far. */
    [[nodiscard]] Ticks now() const noexcept { return now_; }

    /**
     * Moves the clock forward.
     *
     * @param[in] step  How much. It must not be negative.
     * @pre  `step >= Ticks{0}`.
     * @pre  The sum fits in 63 bits.
     * @post now() has grown by exactly @p step.
     */
    void advance(Ticks step) noexcept { now_ += step; }

private:
    Ticks now_;  ///< Time shown by the clock.
};

/**
 * The real clock of the machine. It never goes back, even if somebody changes the date.
 *
 * @since 1.1
 */
class SteadyClock {
public:
    /** Time since the clock was created. @return Never less than in the previous call. */
    [[nodiscard]] Ticks now() const noexcept {
        const auto elapsed = std::chrono::steady_clock::now() - start_;
        return {std::chrono::duration_cast<std::chrono::microseconds>(elapsed).count()};
    }

private:
    std::chrono::steady_clock::time_point start_ = std::chrono::steady_clock::now();  ///< When it was created.
};

/// @}

}  // namespace tempo
