/**
 * @file
 * @brief A queue that never allocates.
 */
#pragma once

#include <array>
#include <cstddef>
#include <optional>
#include <utility>

namespace tempo {

/**
 * First-in, first-out queue with a fixed capacity.
 *
 * The elements live inside the object, one after another, and wrap around at the end:
 *
 * @dot "Four slots, three of them taken"
 * digraph ring {
 *   rankdir=LR; node [shape=record];
 *   slots [label="{<a>0|c}|{<b>1|}|{<c>2|a}|{<d>3|b}"];
 *   head -> slots:c; tail -> slots:b;
 * }
 * @enddot
 *
 * @tparam T         Type of the elements. It must be movable.
 * @tparam Capacity  How many fit. It cannot change later.
 *
 * @ingroup storage
 */
template <typename T, std::size_t Capacity = 16>
class RingBuffer {
public:
    using value_type = T;  ///< Type of the elements.

    /** Number of elements that fit. */
    static constexpr std::size_t capacity = Capacity;

    /**
     * Adds an element at the end.
     *
     * @param value  Element to add. It is moved in, even when the function returns `false`.
     * @retval true   It is in the queue.
     * @retval false  The queue was full and nothing has changed.
     * @complexity{Constant: \f$O(1)\f$.}
     */
    bool push(T value) {
        if (size_ == Capacity) return false;
        slots_[(head_ + size_++) % Capacity] = std::move(value);
        return true;
    }

    /**
     * Takes the oldest element out.
     *
     * @return The element, or nothing if the queue is empty.
     * @complexity{Constant: \f$O(1)\f$.}
     */
    std::optional<T> pop() {
        if (size_ == 0) return std::nullopt;
        std::optional<T> value{std::move(slots_[head_])};
        head_ = (head_ + 1) % Capacity;
        --size_;
        return value;
    }

    /** Number of elements in the queue. @return Between 0 and #capacity. */
    [[nodiscard]] std::size_t size() const noexcept { return size_; }

    /** @name Access by position
     *  Position 0 is the oldest element. Neither function checks the index.
     *  @{ */
    /** Element that you can change. @param index Less than size(). @return A reference, valid until the next pop(). */
    T& operator[](std::size_t index) noexcept { return slots_[(head_ + index) % Capacity]; }
    /** Element that you can only read. @copydetails operator[](std::size_t) */
    const T& operator[](std::size_t index) const noexcept { return slots_[(head_ + index) % Capacity]; }
    /** @} */

private:
    std::array<T, Capacity> slots_{};  ///< Storage. Only #size_ slots from #head_ hold live elements.
    std::size_t head_ = 0;             ///< Slot of the oldest element.
    std::size_t size_ = 0;             ///< Slots taken.
};

/**
 * A queue where nothing fits, so that generic code does not divide by zero.
 *
 * @tparam T  Type of the elements that will never be stored.
 * @ingroup storage
 */
template <typename T>
class RingBuffer<T, 0> {
public:
    /** Always refuses. @return `false`. */
    bool push(T) { return false; }
    /** Always empty. @return Nothing. */
    std::optional<T> pop() { return std::nullopt; }
};

}  // namespace tempo
