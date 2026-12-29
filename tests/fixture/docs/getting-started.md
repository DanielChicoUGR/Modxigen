# Getting started {#getting-started}

[TOC]

This page takes you from nothing to a light that blinks twice a second.

## Install {#install}

Tempo has no dependencies. Add it to your build:

```cmake
add_subdirectory(tempo)
target_link_libraries(app PRIVATE tempo)
```

or copy `include/` into your project and tell the compiler where it is:

```sh
c++ -std=c++20 -Itempo/include blink.cpp tempo/src/*.cpp -o blink
./blink --beats 4
```

## Your first task {#first-task}

A task is anything you can call without arguments:

```cpp
#include <tempo/scheduler.hpp>

using namespace tempo::literals;

int main() {
    tempo::SteadyClock clock;
    tempo::Scheduler scheduler{clock, 8};
    const tempo::TaskId light = scheduler.every(500_ms, [] { /* toggle the pin */ });
    scheduler.run_for(4_s);
    scheduler.cancel(light);
}
```

That is all: @emoji bulb your light blinks.

@note tempo::Scheduler::run_for blocks the calling thread. To share the thread with something else, call
tempo::Scheduler::poll from your own loop.

## Test it without waiting {#test-it}

Swap the clock and four seconds pass in no time:

```cpp
tempo::ManualClock clock;
tempo::Scheduler scheduler{clock, 8};
int beats = 0;
scheduler.every(500_ms, [&] { ++beats; });
clock.advance(4_s);
scheduler.poll();
assert(beats == 8);
```

The example @ref blink.cpp does the same step by step:

@snippet blink.cpp replay

The configuration used by the demo board is plain JSON:

```json
{ "period_ms": 500, "priority": "normal" }
```

### If something goes wrong

<details>
<summary>The task never runs</summary>

The scheduler only runs tasks when somebody calls it. Check that your loop reaches tempo::Scheduler::poll, and that the
clock moves: a tempo::ManualClock stands still until you call `advance()`.

</details>

<details>
<summary>The beats come late</summary>

One slow task delays the rest. Look for the culprit with tempo::Trace.

</details>

Continue with @ref scheduling-guide.
