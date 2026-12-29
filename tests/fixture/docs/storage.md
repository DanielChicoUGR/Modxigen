# Storage {#storage-guide}

The scheduler keeps its tasks in a tempo::RingBuffer whose capacity never changes. This page explains the layout, for
readers who want to put Tempo on a very small machine.

@section layout Layout of an entry

| Bytes  | Field    | Notes                                  |
|-------:|----------|----------------------------------------|
| 0&ndash;7   | due      | Ticks since the clock's epoch          |
| 8&ndash;15  | period   | 0 for one-shot tasks                   |
| 16&ndash;19 | id       | H<sub>2</sub>-style subscripts are not used here |

<dl>
<dt>Entry</dt>
<dd>One scheduled task. Its size is 2<sup>5</sup> bytes on every platform.</dd>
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
