/**
 * @file
 * @brief A record of what ran and when.
 */
#pragma once

#include <iosfwd>
#include <string>
#include <vector>

#include "tempo/clock.hpp"

namespace tempo {

/**
 * Remembers every beat of a scheduler.
 *
 * @code{.cpp}
 * tempo::Trace trace;
 * scheduler.attach(&trace);
 * scheduler.poll();
 * std::cout << trace;
 * @endcode
 *
 * The output has one line for each beat:
 *
 * @verbatim
 *   500000  every
 *  1000000  every
 *  1000000  heartbeat   <- lower priority, same instant
 * @endverbatim
 *
 * @ingroup scheduling
 */
class Trace {
public:
    /** One line of the record. */
    struct Beat {
        Ticks due;         ///< When it was planned.
        std::string task;  ///< Name of the task.
    };

    /** Called after each beat. The argument is the beat that just ran. */
    using Listener = void (*)(const Beat& beat);

    /** Adds a beat and tells the listener. @param beat What ran. */
    void record(Beat beat);

    /** Beats so far. @return In the order in which they ran. */
    [[nodiscard]] const std::vector<Beat>& beats() const noexcept { return beats_; }

    /** Function to call after each beat, or `nullptr`. */
    Listener listener = nullptr;

private:
    std::vector<Beat> beats_;  ///< See beats().
};

/**
 * Longest time between two consecutive beats.
 *
 * @param trace  A record with any number of beats.
 * @return Zero when there are fewer than two.
 * @relatesalso Trace
 */
Ticks longest_gap(const Trace& trace);

/**
 * Writes a record as text.
 *
 * @param[in,out] out  Where to write.
 * @param[in] trace    What to write.
 * @return @p out, as usual.
 */
std::ostream& operator<<(std::ostream& out, const Trace& trace);

}  // namespace tempo
