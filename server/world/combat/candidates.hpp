#pragma once

#include "world/tick_tasks.hpp"

#include <array>
#include <span>
#include <vector>

namespace florr::world {

// Each block appends to its own pool. Reading the slices in source order
// preserves the original contact order regardless of which worker ran first.
template <std::size_t BlockSize, typename Candidate = std::size_t>
class ContactCandidates {
 public:
  template <typename Collect>
  ContactCandidates(const TickTasks& tasks, std::size_t count, Collect collect)
      : blocks_((count + BlockSize - 1) / BlockSize) {
    tasks.for_each(blocks_.size(), 1, [&](std::size_t index) {
      auto& block = blocks_[index];
      const auto begin = index * BlockSize;
      const auto end = std::min(count, begin + BlockSize);
      for (auto i = begin; i < end; ++i) {
        collect(i, block.slots);
        block.offsets[i - begin + 1] = block.slots.size();
      }
    });
  }

  std::span<const Candidate> operator[](std::size_t i) const {
    const auto& block = blocks_[i / BlockSize];
    const auto row = i % BlockSize;
    const auto begin = block.offsets[row];
    return std::span(block.slots).subspan(begin, block.offsets[row + 1] - begin);
  }

 private:
  struct Block {
    std::vector<Candidate> slots;
    std::array<std::size_t, BlockSize + 1> offsets{};
  };
  std::vector<Block> blocks_;
};

}  // namespace florr::world
