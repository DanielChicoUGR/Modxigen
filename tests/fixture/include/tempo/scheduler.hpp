/**
 * @file
 * @brief The scheduler: the only header most programs include.
 */
#pragma once

#include <cstddef>
#include <functional>
#include <memory>
#include <stdexcept>
#include <vector>

#include "tempo/clock.hpp"
#include "tempo/task.hpp"

namespace tempo {

/// @addtogroup scheduling
/// @{

class Trace;

/** Thrown when a scheduler is asked to hold more tasks than it was built for. */
class CapacityError : public std::length_error {
public:
    using std::length_error::length_error;
};

/** The part of the scheduler that does not depend on the clock. */
class SchedulerBase {
public:
    /** Reserves room for the tasks. @param capacity How many tasks fit. */
    explicit SchedulerBase(std::size_t capacity);

    /**
     * Adds a task.
     *
     * @param[in] task      Task to add. The scheduler becomes its owner.
     * @param[in] first     Instant of its first beat.
     * @param[in] period    Time between beats. Zero means that it runs only once.
     * @param[in] priority  Who goes first in a tie.
     * @return The name of the task in this scheduler.
     * @throws CapacityError          There is no room left.
     * @throws std::invalid_argument  @p task is null or @p period is negative.
     */
    TaskId add(std::unique_ptr<Task> task, Ticks first, Ticks period, Priority priority = Priority::Normal);

    /**
     * Forgets a task.
     *
     * A task may cancel itself. It finishes the beat it is in.
     *
     * @param id  Name returned by add().
     * @return `false` if there was no such task, or if it had already ended.
     */
    bool cancel(TaskId id) noexcept;

    /** State of a task. @param id Name returned by add(). @return TaskState::Done once the scheduler has forgotten it. */
    [[nodiscard]] TaskState state(TaskId id) const noexcept;

    /** Reports every beat to @p trace. @param trace Where to report, or `nullptr` to stop. */
    void attach(Trace* trace) noexcept { trace_ = trace; }

protected:
    /**
     * Runs everything that is due.
     *
     * Beats run in order of time; ties follow the rules in @ref ties "the guide". The cost is \f$O(k \cdot n)\f$ for
     * \f$k\f$ beats and \f$n\f$ tasks.
     *
     * @param now  Current time.
     * @return Number of beats run.
     * @pre It is not called from inside a task.
     * @post The tasks that have ended leave their place free.
     *
     * @todo Report how late each beat was.
     * @bug A task that throws stays in TaskState::Running for ever.
     */
    std::size_t run_due(Ticks now);

private:
    /** A task and its place in time. */
    struct Entry {
        Ticks due;                   ///< Instant of its next beat.
        Ticks period;                ///< Time between beats, or zero.
        std::unique_ptr<Task> task;  ///< The task itself.
        TaskId id;                   ///< Name of the task.
        Priority priority;           ///< Who goes first in a tie.
        TaskState state;             ///< Where it is in its life.
    };

    std::vector<Entry> entries_;   ///< In order of creation.
    std::size_t capacity_;         ///< Entries that fit.
    TaskId next_id_ = 1;           ///< Name of the next task.
    Trace* trace_ = nullptr;       ///< Where to report, if anywhere.
};

/**
 * Runs tasks when their time comes.
 *
 * @image html timeline.svg "Two tasks: one every half second, one every second" width=640px
 *
 * All the work happens in the thread that calls poll() or run_for(). There is nothing to lock.
 *
 * @internal
 * The clock is a template parameter, not a virtual interface, so that a test never pays for a call that the program does
 * not make.
 * @endinternal
 *
 * @decision Keep a reference to the clock instead of a copy: several schedulers can share one.
 *
 * @tparam C  Type of the clock.
 *
 * @see ManualClock
 * @see Trace
 */
template <Clock C>
class Scheduler : public SchedulerBase {
public:
    /** Creates it. @param clock Must outlive the scheduler. @param capacity How many tasks fit. */
    Scheduler(const C& clock, std::size_t capacity) : SchedulerBase(capacity), clock_(clock) {}

    /**
     * Calls a function periodically. The first beat is one period from now.
     *
     * @tparam F  Something you can call without arguments.
     * @param period  Time between beats. More than zero.
     * @param action  What to call.
     * @return The name of the new task.
     */
    template <std::invocable F>
    TaskId every(Ticks period, F action) {
        return add(std::make_unique<PeriodicTask>("every", std::move(action)), clock_.now() + period, period);
    }

    /**
     * Calls a function once.
     *
     * @param delay   How long from now.
     * @param action  What to call.
     * @return The name of the new task.
     */
    TaskId after(Ticks delay, std::function<void()> action) {
        return add(std::make_unique<OneShotTask>("after", std::move(action)), clock_.now() + delay, Ticks{});
    }

    /** Runs what is due and returns. @return Number of beats run. */
    std::size_t poll() { return run_due(clock_.now()); }

    /**
     * Polls until some time has passed.
     *
     * @param duration  How long.
     * @warning With a ManualClock that nobody moves, it never returns.
     */
    void run_for(Ticks duration) {
        const Ticks end = clock_.now() + duration;
        while (clock_.now() < end) poll();
    }

    /**
     * Old name of run_for().
     * @param duration  How long.
     * @deprecated Since 1.1. Use run_for().
     */
    [[deprecated("use run_for()")]] void spin(Ticks duration) { run_for(duration); }

private:
    const C& clock_;  ///< The clock everything is measured with.
};

/// @}

}  // namespace tempo
