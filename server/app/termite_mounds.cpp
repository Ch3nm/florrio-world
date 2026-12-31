#include "app/world_router.hpp"

#include <algorithm>

namespace florr::app {

WorldRouter::TermiteMound* WorldRouter::open_termite_mound(
    world::WorldInstance& source, core::EntityId entrance) {
  if (const auto existing = termite_mounds_.find(entrance); existing != termite_mounds_.end()) {
    return existing->second.closed ? nullptr : &existing->second;
  }
  if (const auto retry = failed_mound_opens_.find(entrance);
      retry != failed_mound_opens_.end() && source.elapsed() < retry->second) {
    return nullptr;
  }
  const auto* mound = source.profile(entrance);
  const auto* body = std::as_const(source).bodies().find(entrance);
  if (!mound || !body || mound->mob != world::Mob::termite_mound) return nullptr;
  const int tier = world::client_rarity(mound->rarity);
  const auto name = "ant_hole" + std::to_string(5 - std::clamp(tier - 2, 0, 4));
  const auto resource = mound_maps_.find(name);
  if (resource == mound_maps_.end()) return nullptr;
  const auto id = core::WorldInstanceId(next_instance_++);
  auto instance = std::make_unique<world::WorldInstance>(id, resource->second,
      seed_source_ ? seed_source_() : id.value(), catalog_);
  instance->share_spawn_settings(primary_);
  if (initializer_) initializer_(*instance);
  if (!instance->populate_termite_mound(mound->rarity)) {
    failed_mound_opens_[entrance] = source.elapsed() + 2.0;
    return nullptr;
  }
  failed_mound_opens_.erase(entrance);
  instance->enable_mound_contributions();
  const auto route = "mound-" + std::to_string(source.id().value()) + "-" +
                     std::to_string(entrance.slot) + "-" + std::to_string(entrance.generation);
  auto* interior = instance.get();
  owned_.emplace(route, std::move(instance));
  worlds_.emplace(route, interior);
  // Sessions can still be publishing their return after the route closes.
  mound_sources_.emplace(interior, &source);
  // Once a player enters the mound, clear the wild unentered idle timer; the
  // mound lifecycle is now governed by its encounter deadline and occupancy.
  if (auto* entrance_profile = source.profile(entrance)) {
    entrance_profile->lifetime = 0;
  }
  TermiteMound encounter;
  encounter.source = &source;
  encounter.interior = interior;
  encounter.entrance = entrance;
  encounter.position = body->position;
  encounter.route = route;
  return &termite_mounds_.emplace(entrance, std::move(encounter)).first->second;
}

void WorldRouter::update_termite_mounds() {
  struct Entry {
    world::WorldInstance* source;
    core::EntityId mound;
    core::Vec2 mound_position;
    core::AccountId account;
    core::ConnectionId connection;
    core::LifeId life;
  };
  const double charge_seconds = primary_.current_tuning().mound_charge_seconds;
  std::vector<Entry> entries;
  std::set<core::AccountId> charging_accounts;
  for (const auto& [route, instance] : worlds_) {
    (void)route;
    if (instance->players().present().empty()) continue;
    if (instance->termite_mound_ids().empty()) {
      for (const auto& [account, player] : instance->players().present()) {
        (void)player;
        if (instance->owner_account(account) != account || world_for(account) != instance) continue;
        mound_armed_[account] = true;
        mound_ingress_.erase(account);
      }
      continue;
    }
    std::vector<world::WorldEntityView> entrances;
    // Preserve slot order for overlapping entrances without rescanning the
    // entire population on the router thread after the simulation barrier.
    for (const auto id : instance->termite_mound_ids()) {
      if (const auto existing = termite_mounds_.find(id);
          existing != termite_mounds_.end() && existing->second.closed) {
        continue;
      }
      const auto* value = instance->profile(id);
      if (value && value->mob == world::Mob::termite_mound && value->health > 0) {
        if (auto entity = instance->view(id)) entrances.push_back(std::move(*entity));
      }
    }
    if (entrances.empty()) {
      for (const auto& [account, player] : instance->players().present()) {
        (void)player;
        if (instance->owner_account(account) != account || world_for(account) != instance) continue;
        mound_armed_[account] = true;
        mound_ingress_.erase(account);
      }
      continue;
    }
    for (const auto& [account, player] : instance->players().present()) {
      if (instance->owner_account(account) != account || world_for(account) != instance) {
        continue;
      }
      if (player.phase != sim::PlayerPhase::alive || !player.controller.valid() ||
          active_transfers_.contains(account)) {
        mound_ingress_.erase(account);
        continue;
      }
      const auto* body = std::as_const(*instance).bodies().find(player.body);
      auto* profile = instance->profile(player.body);
      if (!body || !profile) {
        mound_ingress_.erase(account);
        continue;
      }
      const world::WorldEntityView* entered{};
      const auto active_ingress = mound_ingress_.find(account);
      for (const auto& mound : entrances) {
        // Enter by crossing the hole itself; while already charging this mound,
        // keep a 65-unit hold radius so the native portal swirl (50-unit equilibrium)
        // never flings the player out of smaller Common/Rare mounds.
        const bool already_charging =
            active_ingress != mound_ingress_.end() && active_ingress->second.life == player.life &&
            active_ingress->second.mound == mound.id;
        const double threshold = already_charging ? std::max(mound.radius, 65.0) : mound.radius;
        if ((body->position - mound.position).length() <= threshold) {
          entered = &mound;
          break;
        }
      }
      if (!entered) {
        mound_armed_[account] = true;
        mound_ingress_.erase(account);
        continue;
      }
      const auto armed = mound_armed_.try_emplace(account, true).first;
      if (!armed->second) {
        mound_ingress_.erase(account);
        continue;
      }
      if (charge_seconds <= 1e-9) {
        entries.push_back(
            {instance, entered->id, entered->position, account, player.controller, player.life});
        mound_ingress_.erase(account);
        continue;
      }
      const auto ingress = mound_ingress_.try_emplace(
          account, MoundIngress{player.life, entered->id, instance->elapsed()}).first;
      if (ingress->second.life != player.life || ingress->second.mound != entered->id) {
        ingress->second = {player.life, entered->id, instance->elapsed()};
      }
      profile->portal_charging = true;
      profile->portal_center = entered->position;
      charging_accounts.insert(account);
      if (instance->elapsed() - ingress->second.started + 1e-9 < charge_seconds) {
        continue;
      }
      entries.push_back(
          {instance, entered->id, entered->position, account, player.controller, player.life});
      mound_ingress_.erase(account);
    }
  }
  std::erase_if(mound_ingress_, [&](const auto& item) {
    return !charging_accounts.contains(item.first);
  });
  for (const auto& entry : entries) {
    const auto clear_charging = [&] {
      if (const auto* player = entry.source->players().find_life(entry.life)) {
        if (auto* profile = entry.source->profile(player->body)) {
          profile->portal_charging = false;
          profile->portal_center.reset();
        }
      }
    };
    auto* mound = open_termite_mound(*entry.source, entry.mound);
    if (!mound) {
      clear_charging();
      continue;
    }
    const auto preferred = mound->interior->termite_mound_landing(entry.account);
    if (!preferred) {
      clear_charging();
      continue;
    }
    const auto operation = transfer_to(entry.account, entry.connection, entry.life, mound->route,
                                       "", "", preferred, true);
    if (!operation.committed()) {
      clear_charging();
      continue;
    }
    mound_armed_[entry.account] = false;
    mound->contributions.try_emplace(entry.account, 1);
    mound->participants[operation.destination_life] = entry.account;
    if (mound->deadline == 0) {
      mound->deadline = mound->source->elapsed() +
          catalog_->mob_behavior(world::Mob::termite_mound).mechanic("selfDestructSeconds", 600);
    }
  }
  for (auto& [id, mound] : termite_mounds_) {
    (void)id;
    if (mound.finished || mound.deadline == 0) continue;
    for (const auto& [account, player] : mound.interior->players().present()) {
      if (world_for(account) == mound.interior && player.life.valid()) {
        mound.participants[player.life] = account;
      }
    }
    for (const auto& credit : mound.interior->take_mound_contributions()) {
      mound.contributions[credit.contributor] += credit.damage;
    }
    mound.interior->credit_diggers(mound.contributions);
    if (!mound.closed) {
      bool any_living_or_arriving = false;
      for (const auto& [account, player] : mound.interior->players().present()) {
        if (world_for(account) == mound.interior && player.phase == sim::PlayerPhase::alive) {
          any_living_or_arriving = true;
          break;
        }
      }
      if (!any_living_or_arriving) {
        for (const auto& [account, op] : active_transfers_) {
          (void)account;
          if (op && op->destination == mound.route) {
            any_living_or_arriving = true;
            break;
          }
        }
      }
      if (any_living_or_arriving) {
        mound.occupied_once = true;
        mound.empty_since = 0;
      } else if (mound.occupied_once) {
        if (mound.empty_since == 0) {
          mound.empty_since = mound.source->elapsed();
        }
      }
      const bool abandoned_timeout =
          mound.empty_since > 0 && mound.source->elapsed() - mound.empty_since + 1e-9 >= 20.0;
      // Only wild termites count toward clearing; allied summons (e.g. Ant Egg
      // + Relic Termite Soldiers) must never block the mound from bursting.
      mound.cleared = !mound.interior->has_living_wild_termite();
      mound.closed = mound.cleared || !mound.source->profile(mound.entrance) ||
                     abandoned_timeout || mound.source->elapsed() + 1e-9 >= mound.deadline;
    }
    if (!mound.closed) continue;
    std::vector<core::AccountId> disconnected_inside;
    struct ReturnCandidate {
      core::AccountId account;
      core::ConnectionId connection;
      core::LifeId life;
    };
    std::vector<ReturnCandidate> return_candidates;
    for (const auto& [account, player] : mound.interior->players().present()) {
      if (world_for(account) != mound.interior) continue;
      if (!player.controller.valid()) {
        disconnected_inside.push_back(account);
        continue;
      }
      if (active_transfers_.contains(account)) {
        continue;
      }
      if (player.phase == sim::PlayerPhase::alive) {
        return_candidates.push_back({account, player.controller, player.life});
      } else if (player.phase == sim::PlayerPhase::dead && !pending_marks_.contains(account)) {
        // Eject dead corpses out of the burst mound too so teammates on the
        // exterior map can see and revive them.
        return_candidates.push_back({account, player.controller, player.life});
      }
    }
    // Disconnected bodies inside a closed mound must not trap completion or
    // keep the private world alive for five minutes.
    for (const auto account : disconnected_inside) {
      (void)abandon_termite_mound(account);
    }
    if (!return_candidates.empty() && mound.source->elapsed() >= mound.next_return_at) {
      bool any_return_blocked{};
      for (const auto& candidate : return_candidates) {
        auto op = transfer_to(candidate.account, candidate.connection, candidate.life,
                              mound.source->map().map_id(), "", "", mound.position, true, true,
                              true);
        if (!op.committed()) {
          // If the exterior entrance is crowded or blocked, fall back to the
          // exterior map's spawn point instead of trapping players inside.
          op = transfer_to(candidate.account, candidate.connection, candidate.life,
                           mound.source->map().map_id(), "", "", std::nullopt, true, true, true);
        }
        if (!op.committed()) {
          any_return_blocked = true;
        }
      }
      if (any_return_blocked) {
        mound.next_return_at = mound.source->elapsed() + 0.5;
      }
    }
    // Return first so the normal reward pipeline sees the recipients' new lives.
    bool living_inside{}, waiting{};
    for (const auto& [account, player] : mound.interior->players().present()) {
      if (world_for(account) != mound.interior) continue;
      waiting = true;
      living_inside = living_inside || player.phase == sim::PlayerPhase::alive;
    }
    if (mound.cleared && !mound.rewarded && !living_inside) {
      mound.source->complete_termite_mound(mound.entrance, mound.contributions);
      mound.rewarded = true;
    }
    if (!mound.cleared) mound.source->erase_entity(mound.entrance);
    // A submitted drop belongs to this instance until its writer confirms it.
    if (living_inside || mound.interior->rewards_pending()) continue;
    if (mound.source->elapsed() < mound.next_evacuate_at) continue;
    std::map<core::LifeId, core::LifeId> returned_lives;
    for (const auto& [life, account] : mound.participants) {
      const auto* player = mound.source->players().find_account(account);
      if (world_for(account) == mound.source && player &&
          player->phase == sim::PlayerPhase::alive) {
        returned_lives[life] = player->life;
      }
    }
    const bool evacuated = mound.interior->evacuate_termite_mound(
        *mound.source, mound.position, returned_lives);
    if (!evacuated) {
      mound.next_evacuate_at = mound.source->elapsed() + 0.5;
      continue;
    }
    if (!waiting) {
      // Closed worlds keep stable addresses for sessions still publishing their
      // destination baseline, but no longer advance an abandoned population.
      for (const auto& entity : mound.interior->visible_entities()) {
        mound.interior->erase_entity(entity.id);
      }
      worlds_.erase(mound.route);
      mound.finished = true;
    }
  }
}

}  // namespace florr::app
