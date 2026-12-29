# How a beat is chosen {#scheduling-guide}

Every task has a *period* \f$p\f$ and a *phase* \f$\varphi\f$, the instant of its first beat. Beat number \f$n\f$ is due at

\f[
  t_n = \varphi + n \cdot p, \qquad n = 0, 1, 2, \dots
\f]

so a late beat never pushes the next ones: errors do not add up. If the scheduler wakes up at \f$t\f$, the beats it owes are

\f{eqnarray*}{
  k &=& \left\lfloor \frac{t - \varphi}{p} \right\rfloor + 1 - n \\
    &\ge& 0
\f}

@tableofcontents

## The life of a task {#life}

@dotfile lifecycle.dot "States of a task and what moves it between them"

A task goes from `Waiting` to `Running` and back, until it is cancelled, or until its last beat. The states are the values
of tempo::TaskState.

@anchor one-poll
### One call to poll

@startuml{poll.svg} "What happens inside poll()"
actor Loop
Loop -> Scheduler : poll()
Scheduler -> Clock : now()
loop while something is due
  Scheduler -> Queue : pop()
  Scheduler -> Task : run()
end
Scheduler --> Loop : beats run
@enduml

The same conversation, for those who prefer Mermaid:

```mermaid
sequenceDiagram
  Loop->>Scheduler: poll()
  Scheduler->>Clock: now()
  Scheduler->>Task: run()
  Scheduler-->>Loop: beats run
```

And as a message sequence chart:

@msc "Cancelling from inside a task"
  Task, Scheduler, Queue;
  Task => Scheduler [label="cancel(id)"];
  Scheduler => Queue [label="mark"];
  Scheduler >> Task [label="true"];
@endmsc

## Ties {#ties}

When two tasks are due at the same instant, this table decides. Read it from top to bottom and stop at the first row that
tells them apart.

<table>
<caption id="ties-table">Order of two tasks that are due together</caption>
<tr><th>Rule</th><th>First</th><th>Then</th></tr>
<tr><td rowspan="2">Priority</td><td>tempo::Priority::High</td><td>tempo::Priority::Normal</td></tr>
<tr><td>tempo::Priority::Normal</td><td>tempo::Priority::Low</td></tr>
<tr><td>Order of creation</td><td colspan="2" align="center">the older task goes first</td></tr>
</table>

@warning A task that is cancelled while it runs finishes its current beat.

@attention The order is part of the contract: tests may rely on it.

@important Change a priority and you change the replay of every recorded trace.

@remark Two beats of the *same* task are never reordered.

@par Why not a heap?
A sorted array of a few dozen entries is faster than a heap and easier to inspect in a debugger.

Details about the storage live in @subpage storage-guide.

@see tempo::Scheduler::poll, [the paper that started it all](https://dl.acm.org/doi/10.1145/41457.37504) &mdash; Varghese &amp; Lauck, 1987.
