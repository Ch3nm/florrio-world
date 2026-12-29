#pragma once

#include <array>
#include <cstdint>
#include <map>

namespace florr::core {

// Compiled once from the content catalog (and optionally overridden by
// GameplayTuning). A zero price excludes that rarity from the shop;
// indices 0..3 represent Legendary through Super.
struct ShopPetalRules {
  std::array<std::uint32_t, 4> prices{};
  std::array<bool, 4> random_eligible{};
  bool magic{};
};

using ShopRules = std::map<std::uint32_t, ShopPetalRules>;

}  // namespace florr::core
