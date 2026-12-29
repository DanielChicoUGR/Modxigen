#include <iostream>

#include "tempo/scheduler.hpp"
#include "tempo/trace.hpp"

using namespace tempo::literals;

int main() {
    tempo::ManualClock clock;
    tempo::Scheduler scheduler{clock, 4};
    tempo::Trace trace;
    scheduler.attach(&trace);

    bool on = false;
    scheduler.every(500_ms, [&] { on = !on; });
    scheduler.after(1_s, [] { std::cout << "one second\n"; });

    //! [replay]
    for (int step = 0; step < 4; ++step) {
        clock.advance(500_ms);
        scheduler.poll();
    }
    //! [replay]

    std::cout << trace;
}
