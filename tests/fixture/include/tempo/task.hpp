/**
 * @file
 * @brief What a task is, and the kinds that come with the library.
 */
#pragma once

#include <cstdint>
#include <functional>
#include <memory>
#include <string>

#include "tempo/clock.hpp"

namespace tempo {

/// @addtogroup scheduling
/// @{

/** Names a task inside its scheduler. It is never reused. */
using TaskId = std::uint32_t;

/** Who goes first when two tasks are due at the same instant. See @ref ties. */
enum class Priority : std::uint8_t {
    High = 0,    ///< Before everything else.
    Normal = 1,  ///< The default.
    Low = 2,     ///< When there is nothing better to do.
};

/** Where a task is in its life. See @ref life. */
enum class TaskState : std::uint8_t {
    Waiting,    ///< Its next beat is in the future.
    Running,    ///< It is on the call stack right now.
    Done,       ///< It ran its last beat.
    Cancelled,  ///< Somebody called Scheduler::cancel().
};

/**
 * Something that runs on a beat.
 *
 * Derive from it when a lambda is not enough, for example to keep state between beats or to choose the next one.
 *
 * @author Ada Fixture
 * @version 1.2
 * @date 2026
 * @copyright MIT
 */
class Task {
public:
    /** Creates a task. @param name Shown in traces. */
    explicit Task(std::string name) : name_(std::move(name)) {}
    virtual ~Task() = default;

    Task(const Task&) = delete;             ///< Tasks have identity: they are not copied.
    Task& operator=(const Task&) = delete;  ///< Tasks have identity: they are not assigned.

    /**
     * Does the work of one beat.
     *
     * @param now  Instant for which the beat was planned, not the instant at which it runs.
     * @return Whether the task wants another beat.
     */
    virtual bool run(Ticks now) = 0;

    /** Name given in the constructor. @return Valid as long as the task. */
    [[nodiscard]] const std::string& name() const noexcept { return name_; }

private:
    std::string name_;  ///< See name().
};

/** A task that calls a function on every beat. */
class PeriodicTask : public Task {
public:
    /** Creates it. @param name Shown in traces. @param action What to call; it must not be empty. */
    PeriodicTask(std::string name, std::function<void()> action);
    /** Calls the function. @param now Not used. @return Always `true`. */
    bool run(Ticks now) override;

protected:
    std::function<void()> action_;  ///< What to call.
};

/** A task that calls a function once and retires. */
class OneShotTask final : public PeriodicTask {
public:
    using PeriodicTask::PeriodicTask;
    /** Calls the function. @param now Not used. @return Always `false`. */
    bool run(Ticks now) override;
};

/// @}

}  // namespace tempo
