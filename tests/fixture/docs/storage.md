# Storage {#storage-guide}

The scheduler keeps its tasks in one array whose capacity never changes. This page explains the layout, for readers who
want to put Tempo on a very small machine. tempo::RingBuffer brings the same idea to your own data.

@section layout Layout of an entry

| Bytes  | Field    | Notes                                  |
|-------:|----------|----------------------------------------|
| 0&ndash;7   | due      | Ticks since the clock started          |
| 8&ndash;15  | period   | 0 for one-shot tasks                   |
| 16&ndash;23 | task     | Pointer to what runs                   |
| 24&ndash;27 | id       | 0 is never used                        |
| 28     | priority | See @ref ties                          |
| 29     | state    | See @ref life                          |

<dl>
<dt>Entry</dt>
<dd>One scheduled task. It takes 2<sup>5</sup> bytes on a 64-bit machine, so its index is its offset shifted by
log<sub>2</sub>&thinsp;32 = 5 bits.</dd>
<dt>Slot</dt>
<dd>A place for an entry. A slot is <em>free</em>, <strong>taken</strong> or <del>lost</del>: slots cannot be lost.</dd>
</dl>

@subsection growth Growth

There is none. When the buffer is full, tempo::Scheduler::every throws tempo::CapacityError.

@parblock
This is a deliberate choice: a scheduler that can fail in the middle of the night is worse than one that fails on the
first line of `main()`.

Size it generously.
@endparblock

@htmlonly
<p class="budget">Budget: <meter min="0" max="64" value="24">24 of 64</meter> slots used by the demo.</p>
@endhtmlonly

<pre>
slot   0    1    2    3
due   10   10   20  ---
</pre>
