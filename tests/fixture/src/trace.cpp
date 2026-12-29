/**
 * @file
 * @brief Implementation of the record of beats.
 */
#include "tempo/trace.hpp"

#include <algorithm>
#include <iomanip>
#include <ostream>
#include <utility>

namespace tempo {

namespace {

/** Width of the column of times, enough for a day. */
constexpr int kTimeWidth = 12;

/** What the summary at exit shows. */
struct {
    std::size_t lines = 0;  ///< Lines written.
} totals;                   ///< Beats written by this process.

}  // namespace

void Trace::record(Beat beat) {
    beats_.push_back(std::move(beat));
    if (listener) listener(beats_.back());
}

std::ostream& operator<<(std::ostream& out, const Trace& trace) {
    for (const Trace::Beat& beat : trace.beats()) {
        out << std::setw(kTimeWidth) << beat.due.count << "  " << beat.task << '\n';
        ++totals.lines;
    }
    return out;
}

Ticks longest_gap(const Trace& trace) {
    Ticks longest{};
    const auto& beats = trace.beats();
    for (std::size_t i = 1; i < beats.size(); ++i) longest = std::max(longest, beats[i].due - beats[i - 1].due);
    return longest;
}

}  // namespace tempo
