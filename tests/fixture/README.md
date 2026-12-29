# Tempo

![Tempo](docs/images/logo.svg "Three beats on a line")

**Tempo** is a small C++20 library that runs tasks on a beat. You give it a clock, you add tasks with a period, and it
calls each one when its time comes: no threads, no allocation after start-up and no surprises in tests, because time is
just another argument.

```cpp
tempo::SteadyClock clock;
tempo::Scheduler scheduler{clock, 8};

scheduler.every(500_ms, [] { blink(); });
scheduler.run_for(10_s);
```

## Why another scheduler

| Need                        | Tempo                               | A thread per timer |
|:----------------------------|:-----------------------------------:|-------------------:|
| Deterministic tests         | yes, with a tempo::ManualClock      | no                 |
| Memory after start-up       | constant                            | grows              |
| Two tasks at the same time  | ordered by tempo::Priority          | a race             |

- [x] Periodic and one-shot tasks
- [x] Priorities and cancellation
- [ ] Time zones: out of scope

## Where to go next

1. Read [Getting started](docs/getting-started.md): five minutes, one blinking light.
2. Understand [how a beat is chosen](docs/scheduling.md).
3. Browse @ref scheduling "the scheduling module" or the example @ref blink.cpp.

> A schedule that you cannot replay is a schedule that you cannot debug.

---

Tempo is published under the [MIT licence](https://opensource.org/license/mit).
