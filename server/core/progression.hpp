#pragma once

#include "core/level_stats.hpp"

#include <cstdint>
#include <limits>

namespace florr::core {

inline constexpr std::uint32_t base_talent_points(std::uint32_t level) {
  return level - 1 + level / 5 + 8 * (level / 10);
}

struct Progression {
  static constexpr std::uint32_t max_level = level_experience_thresholds.size();
  // The native talent panel computes its budget in an unsigned i32.
  static constexpr auto max_multiplier =
      std::numeric_limits<std::uint32_t>::max() / base_talent_points(max_level);

  std::uint32_t level_cap{200};
  std::uint32_t tp_multiplier{1};

  [[nodiscard]] std::uint32_t level(std::int64_t experience) const {
    return std::min(level_cap, level_from_experience(experience));
  }

  [[nodiscard]] std::uint32_t talent_points(std::uint32_t level) const {
    return base_talent_points(std::min(level, level_cap)) * tp_multiplier;
  }
};

}  // namespace florr::core
