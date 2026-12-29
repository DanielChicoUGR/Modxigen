/**
 * @file
 * @brief Implementation of the scheduler and of the tasks that come with it.
 */
#include "tempo/scheduler.hpp"

#include <algorithm>
#include <stdexcept>
#include <tuple>
#include <utility>

#include "tempo/trace.hpp"

namespace tempo {

namespace {

/** Ways to finish a beat. */
enum class Outcome {
    Again,  ///< Plan the next beat.
    Retire  ///< There will not be another one.
};

/**
 * Decides what to do after a beat.
 *
 * @param wants_more  What the task answered.
 * @param period      Time between beats.
 * @return Outcome::Retire for one-shot tasks, whatever they answer.
 */
Outcome after_beat(bool wants_more, Ticks period) {
    return wants_more && period ? Outcome::Again : Outcome::Retire;
}

}  // namespace

PeriodicTask::PeriodicTask(std::string name, std::function<void()> action)
    : Task(std::move(name)), action_(std::move(action)) {}

bool PeriodicTask::run(Ticks) {
    action_();
    return true;
}

bool OneShotTask::run(Ticks) {
    action_();
    return false;
}

SchedulerBase::SchedulerBase(std::size_t capacity) : capacity_(capacity) {
    entries_.reserve(capacity);
}

TaskId SchedulerBase::add(std::unique_ptr<Task> task, Ticks first, Ticks period, Priority priority) {
    if (!task || period < Ticks{}) throw std::invalid_argument("a task needs a body and a period");
    if (entries_.size() == capacity_) throw CapacityError("the scheduler is full");
    entries_.push_back({first, period, std::move(task), next_id_, priority, TaskState::Waiting});
    return next_id_++;
}

bool SchedulerBase::cancel(TaskId id) noexcept {
    for (Entry& entry : entries_) {
        if (entry.id != id) continue;
        const bool alive = entry.state == TaskState::Waiting || entry.state == TaskState::Running;
        if (alive) entry.state = TaskState::Cancelled;
        return alive;
    }
    return false;
}

TaskState SchedulerBase::state(TaskId id) const noexcept {
    const auto found = std::find_if(entries_.begin(), entries_.end(), [id](const Entry& e) { return e.id == id; });
    return found == entries_.end() ? TaskState::Done : found->state;
}

std::size_t SchedulerBase::run_due(Ticks now) {
    std::size_t beats = 0;
    for (;;) {
        // min_element returns the first of the smallest, so creation order breaks the last tie.
        const auto next = std::min_element(entries_.begin(), entries_.end(), [](const Entry& a, const Entry& b) {
            const auto rank = [](const Entry& e) {
                return std::tuple(e.state != TaskState::Waiting, e.due, e.priority);
            };
            return rank(a) < rank(b);
        });
        if (next == entries_.end() || next->state != TaskState::Waiting || next->due > now) break;

        next->state = TaskState::Running;
        const Ticks due = next->due;
        const bool wants_more = next->task->run(due);
        if (trace_) trace_->record({due, next->task->name()});
        ++beats;

        if (next->state == TaskState::Cancelled) continue;
        if (after_beat(wants_more, next->period) == Outcome::Again) {
            next->due += next->period;
            next->state = TaskState::Waiting;
        } else {
            next->state = TaskState::Done;
        }
    }
    std::erase_if(entries_, [](const Entry& e) { return e.state == TaskState::Done || e.state == TaskState::Cancelled; });
    return beats;
}

}  // namespace tempo
