#pragma once

#include "core/json.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <map>
#include <optional>
#include <sstream>
#include <string>
#include <string_view>

namespace florr::core {

// Per-spawn-area override keyed by stable map spawn area id (e.g. "ant_hell/4/72").
struct SpawnZoneOverride {
  std::optional<double> density_scale;            // 0.0..50.0 (0 disables spawning)
  std::optional<std::uint32_t> capacity_override; // 0..2000 (exact mob cap)
  std::optional<double> extra_spawn_delay;        // 0.0..3600.0 seconds
  std::optional<double> difficulty_offset;        // -100.0..100.0

  [[nodiscard]] bool operator==(const SpawnZoneOverride&) const = default;
  [[nodiscard]] bool empty() const {
    return !density_scale && !capacity_override && !extra_spawn_delay && !difficulty_offset;
  }
  [[nodiscard]] bool valid() const {
    const auto finite_in = [](double value, double low, double high) {
      return std::isfinite(value) && value >= low && value <= high;
    };
    if (density_scale && !finite_in(*density_scale, 0.0, 50.0)) return false;
    if (capacity_override && *capacity_override > 2000) return false;
    if (extra_spawn_delay && !finite_in(*extra_spawn_delay, 0.0, 3600.0)) return false;
    if (difficulty_offset && !finite_in(*difficulty_offset, -100.0, 100.0)) return false;
    return true;
  }
};

// Live-tunable gameplay & physics parameters editable at runtime from the
// Admin Console and persisted in world_settings.gameplay_tuning (JSON).
struct GameplayTuning {
  // Pharaoh Crown summoned Mummy Beetle rarity (client rarity id: 0=Common..9=Unique, 6=Ultra).
  std::uint32_t crown_summon_rarity{6};
  // Coefficient of restitution for collisions involving a player flower (0 = inelastic, 1 = elastic).
  double player_restitution{0.2};
  // Base outward knockback velocity (units/s) on player-vs-mob contact without Rubber.
  double player_base_kick{60.0};
  // Base outward knockback velocity (units/s) on non-PvP player-vs-player contact.
  double player_player_kick{0.0};
  // Multiplier applied to petal orbit spring acceleration.
  double petal_attraction_scale{1.8};
  // Upper clamp on distance^2/900 in the petal orbit spring (prevents far trailing when running).
  double petal_max_attraction_factor{18.0};
  // Effective mass (density) multipliers relative to radius^2.
  double petal_mass_multiplier{3.0};
  double moon_mass_multiplier{16.0};
  double heavy_mass_multiplier{12.0};
  double mob_mass_multiplier{1.5};
  // Portal-style charge duration (seconds) required to enter a Termite Mound.
  double mound_charge_seconds{1.0};
  // Multiplier applied to non-Eternal mob loot recipient caps.
  double loot_recipient_scale{1.0};
  // Multiplier applied to mob loot minimum damage thresholds (1.0 = current tuned default).
  double loot_damage_threshold_scale{1.0};
  // Whether equipping Unique Corruption locks its slot while alive.
  bool unique_corruption_locks_slot{true};
  // Whether equipping Unique Corruption immediately cancels active Bandage Undead state.
  bool unique_corruption_cancels_bandage{true};
  // Natural spawn anti-face-spawn exclusion radius (units) around living players.
  double spawn_exclusion_radius{500.0};
  // Per-zone spawn overrides keyed by stable spawn area id (e.g. "ant_hell/4/72").
  std::map<std::string, SpawnZoneOverride> spawn_zone_overrides;

  [[nodiscard]] bool operator==(const GameplayTuning&) const = default;

  // Historical calibration matching older recording replay fixtures.
  [[nodiscard]] static GameplayTuning recorded_vanilla() {
    GameplayTuning tuning;
    tuning.crown_summon_rarity = 5;  // Mythic
    tuning.player_restitution = 1.0;
    tuning.player_base_kick = 200.0;
    tuning.player_player_kick = 200.0;
    tuning.petal_attraction_scale = 1.0;
    tuning.petal_max_attraction_factor = 5.0;
    tuning.petal_mass_multiplier = 1.0;
    tuning.moon_mass_multiplier = 1.0;
    tuning.heavy_mass_multiplier = 1.0;
    tuning.mob_mass_multiplier = 1.0;
    tuning.mound_charge_seconds = 1.0;
    tuning.loot_recipient_scale = 1.0;
    tuning.loot_damage_threshold_scale = 1.0;
    tuning.unique_corruption_locks_slot = true;
    tuning.unique_corruption_cancels_bandage = true;
    tuning.spawn_exclusion_radius = 500.0;
    return tuning;
  }

  [[nodiscard]] bool valid() const {
    const auto finite_in = [](double value, double low, double high) {
      return std::isfinite(value) && value >= low && value <= high;
    };
    if (spawn_zone_overrides.size() > 512) return false;
    for (const auto& [id, zone] : spawn_zone_overrides) {
      if (id.empty() || id.size() > 128 || zone.empty() || !zone.valid()) return false;
    }
    return crown_summon_rarity <= 9 &&
           finite_in(player_restitution, 0.0, 1.5) &&
           finite_in(player_base_kick, 0.0, 1000.0) &&
           finite_in(player_player_kick, 0.0, 1000.0) &&
           finite_in(petal_attraction_scale, 0.2, 10.0) &&
           finite_in(petal_max_attraction_factor, 1.0, 200.0) &&
           finite_in(petal_mass_multiplier, 0.1, 50.0) &&
           finite_in(moon_mass_multiplier, 0.5, 200.0) &&
           finite_in(heavy_mass_multiplier, 0.5, 200.0) &&
           finite_in(mob_mass_multiplier, 0.1, 50.0) &&
           finite_in(mound_charge_seconds, 0.0, 10.0) &&
           finite_in(loot_recipient_scale, 0.25, 20.0) &&
           finite_in(loot_damage_threshold_scale, 0.0, 10.0) &&
           finite_in(spawn_exclusion_radius, 0.0, 3000.0);
  }

  [[nodiscard]] static std::string zone_override_json(const SpawnZoneOverride& zone) {
    const auto num = [](double value) {
      std::ostringstream out;
      out << std::setprecision(12) << value;
      return out.str();
    };
    std::string out = "{";
    auto add_sep = [&] {
      if (out.size() > 1) out += ',';
    };
    if (zone.density_scale) {
      add_sep();
      out += "\"densityScale\":" + num(*zone.density_scale);
    }
    if (zone.capacity_override) {
      add_sep();
      out += "\"capacityOverride\":" + std::to_string(*zone.capacity_override);
    }
    if (zone.extra_spawn_delay) {
      add_sep();
      out += "\"extraSpawnDelay\":" + num(*zone.extra_spawn_delay);
    }
    if (zone.difficulty_offset) {
      add_sep();
      out += "\"difficultyOffset\":" + num(*zone.difficulty_offset);
    }
    return out + "}";
  }

  [[nodiscard]] static std::optional<SpawnZoneOverride> parse_zone_override(const JsonValue& obj) {
    if (!obj.is_object()) return std::nullopt;
    SpawnZoneOverride zone;
    try {
      if (const auto* v = obj.find("densityScale"); v && !v->is_null()) {
        zone.density_scale = v->as_number();
      }
      if (const auto* v = obj.find("capacityOverride"); v && !v->is_null()) {
        const auto raw = v->as_integer();
        if (raw < 0 || raw > 2000) return std::nullopt;
        zone.capacity_override = static_cast<std::uint32_t>(raw);
      }
      if (const auto* v = obj.find("extraSpawnDelay"); v && !v->is_null()) {
        zone.extra_spawn_delay = v->as_number();
      }
      if (const auto* v = obj.find("difficultyOffset"); v && !v->is_null()) {
        zone.difficulty_offset = v->as_number();
      }
    } catch (const std::exception&) {
      return std::nullopt;
    }
    return zone.valid() ? std::optional<SpawnZoneOverride>{zone} : std::nullopt;
  }

  [[nodiscard]] std::string to_json() const {
    const auto num = [](double value) {
      std::ostringstream out;
      out << std::setprecision(12) << value;
      return out.str();
    };
    std::string zones = "{";
    for (const auto& [id, zone] : spawn_zone_overrides) {
      if (zone.empty()) continue;
      if (zones.size() > 1) zones += ',';
      zones += quote_json(id) + ":" + zone_override_json(zone);
    }
    zones += "}";
    return std::string{"{\"crownSummonRarity\":"} + std::to_string(crown_summon_rarity) +
           ",\"playerRestitution\":" + num(player_restitution) +
           ",\"playerBaseKick\":" + num(player_base_kick) +
           ",\"playerPlayerKick\":" + num(player_player_kick) +
           ",\"petalAttractionScale\":" + num(petal_attraction_scale) +
           ",\"petalMaxAttractionFactor\":" + num(petal_max_attraction_factor) +
           ",\"petalMassMultiplier\":" + num(petal_mass_multiplier) +
           ",\"moonMassMultiplier\":" + num(moon_mass_multiplier) +
           ",\"heavyMassMultiplier\":" + num(heavy_mass_multiplier) +
           ",\"mobMassMultiplier\":" + num(mob_mass_multiplier) +
           ",\"moundChargeSeconds\":" + num(mound_charge_seconds) +
           ",\"lootRecipientScale\":" + num(loot_recipient_scale) +
           ",\"lootDamageThresholdScale\":" + num(loot_damage_threshold_scale) +
           ",\"uniqueCorruptionLocksSlot\":" + (unique_corruption_locks_slot ? "true" : "false") +
           ",\"uniqueCorruptionCancelsBandage\":" +
           (unique_corruption_cancels_bandage ? "true" : "false") +
           ",\"spawnExclusionRadius\":" + num(spawn_exclusion_radius) +
           ",\"spawnZoneOverrides\":" + zones + "}";
  }

  [[nodiscard]] static std::optional<GameplayTuning> from_json_object(
      const JsonValue& object, GameplayTuning base = {}) {
    if (!object.is_object()) return std::nullopt;
    try {
      if (const auto* v = object.find("crownSummonRarity")) {
        const auto raw = v->as_integer();
        if (raw < 0 || raw > 9) return std::nullopt;
        base.crown_summon_rarity = static_cast<std::uint32_t>(raw);
      }
      if (const auto* v = object.find("playerRestitution")) base.player_restitution = v->as_number();
      if (const auto* v = object.find("playerBaseKick")) base.player_base_kick = v->as_number();
      if (const auto* v = object.find("playerPlayerKick")) base.player_player_kick = v->as_number();
      if (const auto* v = object.find("petalAttractionScale")) {
        base.petal_attraction_scale = v->as_number();
      }
      if (const auto* v = object.find("petalMaxAttractionFactor")) {
        base.petal_max_attraction_factor = v->as_number();
      }
      if (const auto* v = object.find("petalMassMultiplier")) {
        base.petal_mass_multiplier = v->as_number();
      }
      if (const auto* v = object.find("moonMassMultiplier")) {
        base.moon_mass_multiplier = v->as_number();
      }
      if (const auto* v = object.find("heavyMassMultiplier")) {
        base.heavy_mass_multiplier = v->as_number();
      }
      if (const auto* v = object.find("mobMassMultiplier")) {
        base.mob_mass_multiplier = v->as_number();
      }
      if (const auto* v = object.find("moundChargeSeconds")) {
        base.mound_charge_seconds = v->as_number();
      }
      if (const auto* v = object.find("lootRecipientScale")) {
        base.loot_recipient_scale = v->as_number();
      }
      if (const auto* v = object.find("lootDamageThresholdScale")) {
        base.loot_damage_threshold_scale = v->as_number();
      }
      if (const auto* v = object.find("uniqueCorruptionLocksSlot")) {
        base.unique_corruption_locks_slot = v->as_bool();
      }
      if (const auto* v = object.find("uniqueCorruptionCancelsBandage")) {
        base.unique_corruption_cancels_bandage = v->as_bool();
      }
      if (const auto* v = object.find("spawnExclusionRadius")) {
        base.spawn_exclusion_radius = v->as_number();
      }
      if (const auto* v = object.find("spawnZoneOverrides")) {
        if (!v->is_object()) return std::nullopt;
        std::map<std::string, SpawnZoneOverride> parsed_zones;
        for (const auto& [id, raw_zone] : v->members()) {
          if (id.empty() || id.size() > 128) return std::nullopt;
          const auto zone = parse_zone_override(raw_zone);
          if (!zone) return std::nullopt;
          if (!zone->empty()) {
            parsed_zones.emplace(id, *zone);
          }
        }
        base.spawn_zone_overrides = std::move(parsed_zones);
      }
    } catch (const std::exception&) {
      return std::nullopt;
    }
    return base.valid() ? std::optional<GameplayTuning>{base} : std::nullopt;
  }

  [[nodiscard]] static GameplayTuning parse_persisted_json(std::string_view text) {
    if (text.empty()) return {};
    try {
      const auto parsed = parse_json(text);
      if (const auto decoded = from_json_object(parsed)) return *decoded;
    } catch (const std::exception&) {
    }
    return {};
  }
};

}  // namespace florr::core
