#include "app/session.hpp"
#include "app/world_router.hpp"
#include "core/overload.hpp"
#include "wire/localized_chat.hpp"

#include <algorithm>
#include <cmath>
#include <iomanip>
#include <set>
#include <sstream>

namespace florr::app {
namespace {
// Colors/<rarity> in 52618cae/embedded/i18n/base.txt, indexed by client rarity.
constexpr std::array<wire::ChatColor, world::rarity_count> rarity_colors{{
    {0x7e, 0xef, 0x6d}, {0xff, 0xe6, 0x5d}, {0x4d, 0x52, 0xe3}, {0x86, 0x1f, 0xde},
    {0xde, 0x1f, 0x1f}, {0x1f, 0xdb, 0xde}, {0xff, 0x2b, 0x75}, {0x2b, 0xff, 0xa3},
    {0xee, 0xee, 0xee}, {0x55, 0x55, 0x55},
}};
constexpr wire::ChatColor damage_color{0x66, 0x66, 0xff};
constexpr std::array<std::uint8_t, 3> loot_received_color{0x4d, 0xff, 0x9e};
constexpr std::array<std::uint8_t, 3> no_loot_color{0xb8, 0xb8, 0xb8};
constexpr std::array<std::uint8_t, 3> squad_breakdown_color{0x99, 0xcc, 0xff};
constexpr std::uint32_t spawn_notice_level = 75;

std::string format_compact_damage(double damage) {
  if (!std::isfinite(damage) || damage <= 0.0) return "0";
  if (damage < 1.0) {
    std::ostringstream out;
    out << std::fixed << std::setprecision(1) << damage;
    return out.str();
  }
  const auto format_scaled = [](double scaled, const char* suffix) {
    std::ostringstream out;
    if (scaled < 10.0) {
      const double rounded = std::round(scaled * 10.0) / 10.0;
      if (std::abs(rounded - std::round(rounded)) < 1e-6) {
        out << static_cast<std::uint64_t>(std::round(rounded)) << suffix;
      } else {
        out << std::fixed << std::setprecision(1) << rounded << suffix;
      }
    } else {
      out << static_cast<std::uint64_t>(std::llround(scaled)) << suffix;
    }
    return out.str();
  };
  if (damage < 1'000.0) {
    return std::to_string(static_cast<std::uint64_t>(std::llround(damage)));
  }
  if (damage < 1'000'000.0) return format_scaled(damage / 1'000.0, "k");
  if (damage < 1'000'000'000.0) return format_scaled(damage / 1'000'000.0, "m");
  if (damage < 1'000'000'000'000.0) return format_scaled(damage / 1'000'000'000.0, "b");
  return format_scaled(damage / 1'000'000'000'000.0, "t");
}

struct LootNoticeStrings {
  const char* loot_received;
  const char* no_loot;
  const char* loot_received_squad;
  const char* no_loot_squad;
};

LootNoticeStrings loot_notice_strings(std::string_view language) {
  if (language == "zh_CN") {
    return {
        "[掉落] 已获得掉落",
        "[掉落] 未获得掉落",
        "[掉落] 已获得掉落 | 小队伤害：",
        "[掉落] 未获得掉落 | 小队伤害：",
    };
  }
  if (language == "zh_TW") {
    return {
        "[掉落] 已獲得掉落",
        "[掉落] 未獲得掉落",
        "[掉落] 已獲得掉落 | 小隊傷害：",
        "[掉落] 未獲得掉落 | 小隊傷害：",
    };
  }
  if (language == "ja_JP") {
    return {
        "[ドロップ] ドロップ獲得",
        "[ドロップ] ドロップなし",
        "[ドロップ] ドロップ獲得 | スクワッドダメージ：",
        "[ドロップ] ドロップなし | スクワッドダメージ：",
    };
  }
  if (language == "pt_BR") {
    return {
        "[Saque] Saque Recebido",
        "[Saque] Sem Saque",
        "[Saque] Saque Recebido | Dano do Esquadrão:",
        "[Saque] Sem Saque | Dano do Esquadrão:",
    };
  }
  if (language == "ru_RU") {
    return {
        "[Добыча] Добыча получена",
        "[Добыча] Нет добычи",
        "[Добыча] Добыча получена | Урон отряда:",
        "[Добыча] Нет добычи | Урон отряда:",
    };
  }
  if (language == "vi_VN") {
    return {
        "[Vật phẩm] Đã nhận vật phẩm",
        "[Vật phẩm] Không có vật phẩm",
        "[Vật phẩm] Đã nhận vật phẩm | Sát thương đội:",
        "[Vật phẩm] Không có vật phẩm | Sát thương đội:",
    };
  }
  return {
      "[Loot] Loot Received",
      "[Loot] No Loot",
      "[Loot] Loot Received | Squad Damage:",
      "[Loot] No Loot | Squad Damage:",
  };
}

wire::ChatMob chat_mob(world::AnnouncedMob mob) {
  return {world::client_mob(mob.mob), world::client_rarity(mob.rarity)};
}
}  // namespace

void Sessions::announce_craft(const LogicalSession& player, std::uint32_t type, int rarity,
                              std::uint32_t produced) {
  const auto tier = world::rarity_from_client(rarity);
  if (!tier || !produced) return;
  if (*tier >= world::Rarity::super) {
    if (router_) {
      for (const auto& [route, instance] : router_->worlds()) instance->announce_super_craft();
    } else {
      world_->announce_super_craft();
    }
  } else if (type != world::client_petal(world::Petal::square) || *tier < world::Rarity::rare) {
    return;
  }
  const wire::ChatPetal petal{type, world::client_rarity(*tier)};
  const std::array<wire::ChatArgument, 2> arguments{petal, player.name};
  const bool named = !player.name.empty();
  const auto key = named ? "Chat/PetalCraftedNamed" : "Chat/PetalCraftedUnnamed";
  const auto notice = wire::localized_notice(key, std::span(arguments).first(named ? 2 : 1),
                                             rarity_colors[petal.rarity]);
  if (*tier == world::Rarity::super) {
    for (const auto& [identity, weak] : by_identity_) {
      (void)identity;
      if (auto state = weak.lock();
          state && !state->connections.empty() && state->social_settings.super_craft_chat) {
        queue_social(*state, notice, produced);
      }
    }
    return;
  }
  broadcast_chat(notice, produced);
}

void Sessions::publish_announcements(world::WorldInstance& instance) {
  const auto spawn = [&](world::AnnouncedMob announced, std::string_view special) {
    const auto mob = chat_mob(announced);
    const std::array<wire::ChatArgument, 2> arguments{mob, special};
    const auto color = rarity_colors[mob.rarity];
    const auto here = wire::localized_notice("Chat/MobSpawnedHere", arguments, color);
    const auto elsewhere = wire::localized_notice("Chat/MobSpawnedSomewhere", arguments, color);
    for (const auto& [identity, weak] : by_identity_) {
      const auto recipient = weak.lock();
      if (!recipient || recipient->connections.empty()) continue;
      const auto* location = social_world(*recipient);
      if (!location || location->player_level(recipient->account) < spawn_notice_level) continue;
      queue_social(*recipient, location == &instance ? here : elsewhere);
    }
  };
  const auto player_for = [&](core::AccountId account) -> std::shared_ptr<LogicalSession> {
    const auto known = known_accounts_.find(account);
    return known == known_accounts_.end() ? nullptr : present(known->second);
  };
  const auto notify_player = [&](core::AccountId target, core::AccountId source,
                                 std::string_view key, const char* fallback) {
    const auto recipient = player_for(target);
    if (!recipient) return;
    const auto actor = player_for(source);
    queue_social(*recipient, wire::localized_notice(
        key, {actor && !actor->name.empty() ? actor->name : fallback}));
  };
  const auto project = core::Overload{
    [&](const world::MobSpawnAnnouncement& event) { spawn(event.mob, ""); },
    [&](const world::MobSacrificeAnnouncement& event) { spawn(event.mob, "sacrifice"); },
    [&](const world::MobDefeatAnnouncement& event) {
      const auto actor = known_accounts_.find(event.top_contributor);
      const auto mob = chat_mob(event.mob);
      // Highest individual damage wins attribution. Loot can go to several other squads.
      std::vector<std::string> names;
      const auto add_name = [&](const std::string& identity) {
        const auto player = present(identity);
        auto name = player ? player->name : guests_.name(identity);
        if (!name.empty()) names.push_back(std::move(name));
      };
      if (actor != known_accounts_.end()) {
        add_name(actor->second);
        const auto membership = squad_members_.find(actor->second);
        if (membership != squad_members_.end()) {
          const auto& squad = squads_.at(membership->second);
          if (squad.scope == squad_scope(&instance)) {
            for (const auto& member : squad.members) {
              if (member != actor->second) add_name(member);
            }
          }
        }
      }
      std::vector<wire::ChatArgument> arguments{mob, static_cast<std::int32_t>(names.size())};
      for (const auto& name : names) arguments.emplace_back(name);
      broadcast_chat(wire::localized_notice("Chat/MobDefeated", arguments, rarity_colors[mob.rarity]));
    },
    [&](const world::MobDamageAnnouncement& event) {
      if (const auto recipient = player_for(event.contributor)) {
        const std::array<wire::ChatArgument, 2> arguments{event.damage, chat_mob(event.mob)};
        queue_social(*recipient, wire::localized_notice("Chat/DamageDone/Self", arguments, damage_color));
      }
    },
    [&](const world::MobLootSummaryAnnouncement& event) {
      std::set<core::AccountId> notified;
      for (const auto& [account, amount] : event.damages) {
        if (amount > 0) notified.insert(account);
      }
      for (const auto account : event.loot_recipients) {
        notified.insert(account);
      }
      const auto scope = squad_scope(&instance);
      const auto display_name = [&](const std::string& identity) {
        const auto player = present(identity);
        auto name = player ? player->name : guests_.name(identity);
        return name.empty() ? std::string{"Guest"} : name;
      };
      for (const auto account : notified) {
        const auto recipient = player_for(account);
        if (!recipient) continue;
        const bool looted = event.loot_recipients.contains(account);
        const auto status_color = looted ? loot_received_color : no_loot_color;
        const auto strings = loot_notice_strings(recipient->language);
        const auto membership = squad_members_.find(recipient->identity);
        const Squad* active_squad = nullptr;
        if (membership != squad_members_.end()) {
          if (const auto found = squads_.find(membership->second);
              found != squads_.end() && found->second.scope == scope &&
              found->second.members.size() >= 2) {
            active_squad = &found->second;
          }
        }
        if (!active_squad) {
          queue_social(*recipient,
                       wire::notice_command(looted ? strings.loot_received : strings.no_loot,
                                            status_color));
          continue;
        }
        queue_social(*recipient,
                     wire::notice_command(
                         looted ? strings.loot_received_squad : strings.no_loot_squad,
                         status_color));
        struct Entry {
          std::string name;
          double damage{};
        };
        std::vector<Entry> ranked_squad;
        ranked_squad.reserve(active_squad->members.size());
        for (const auto& member_identity : active_squad->members) {
          double member_damage = 0.0;
          const auto member_session = present(member_identity);
          const auto member_account =
              member_session ? member_session->account : core::AccountId{};
          if (member_account.valid()) {
            if (const auto found = event.damages.find(member_account);
                found != event.damages.end()) {
              member_damage = found->second;
            }
          } else {
            for (const auto& [dmg_account, dmg_amount] : event.damages) {
              const auto known = known_accounts_.find(dmg_account);
              if (known != known_accounts_.end() && known->second == member_identity) {
                member_damage = dmg_amount;
                break;
              }
            }
          }
          ranked_squad.push_back({display_name(member_identity), member_damage});
        }
        std::ranges::sort(ranked_squad, [](const Entry& left, const Entry& right) {
          if (left.damage != right.damage) return left.damage > right.damage;
          return left.name < right.name;
        });
        for (std::size_t idx = 0; idx < ranked_squad.size(); ++idx) {
          const auto line = std::to_string(idx + 1) + ". " + ranked_squad[idx].name + ": " +
                            format_compact_damage(ranked_squad[idx].damage);
          queue_social(*recipient, wire::notice_command(line, squad_breakdown_color));
        }
      }
    },
    [&](const world::PlayerRevivedAnnouncement& event) {
      notify_player(event.player, event.rescuer, "Chat/Revived",
                    event.rescuer_mob == world::Mob::titan ? "Titan" : "Guest");
    },
    [&](const world::PlayerMarkedAnnouncement& event) {
      notify_player(event.player, event.marker, "Chat/Marked", "Guest");
    },
    [&](const world::PetalFoundAnnouncement& event) {
      const wire::ChatPetal petal{world::client_petal(event.petal),
                                  world::client_rarity(event.rarity)};
      std::string finder_name;
      if (const auto actor = player_for(event.finder)) {
        finder_name = actor->name;
      } else if (const auto known = known_accounts_.find(event.finder);
                 known != known_accounts_.end()) {
        finder_name = guests_.name(known->second);
      }
      const bool named = !finder_name.empty();
      const std::array<wire::ChatArgument, 2> arguments{petal, finder_name};
      const auto key = named ? "Chat/PetalFoundNamed" : "Chat/PetalFoundUnnamed";
      broadcast_chat(wire::localized_notice(key, std::span(arguments).first(named ? 2 : 1),
                                            rarity_colors[petal.rarity]));
    },
  };
  for (const auto& event : instance.take_chat_events()) {
    std::visit(project, event);
  }
}

}  // namespace florr::app
