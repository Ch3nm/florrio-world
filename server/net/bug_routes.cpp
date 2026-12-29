#include "net/bug_routes.hpp"

#include "core/json.hpp"

#include <algorithm>
#include <charconv>

namespace florr::net {
bool AccountRateLimiter::consume(const std::string& account, Clock::time_point now) {
  std::lock_guard lock(mutex_);
  if (now >= next_prune_ || (entries_.size() >= max_entries_ && !entries_.contains(account))) {
    prune(now);
    next_prune_ = now + std::chrono::seconds(60);
  }
  if (entries_.size() >= max_entries_ && !entries_.contains(account)) {
    return false;
  }
  auto [it, inserted] = entries_.try_emplace(account, Bucket{capacity_, now});
  auto& bucket = it->second;
  if (!inserted) {
    const double elapsed =
        std::max(0.0, std::chrono::duration<double>(now - bucket.updated).count());
    bucket.tokens = std::min(capacity_, bucket.tokens + elapsed * refill_per_second_);
    bucket.updated = now;
  }
  if (bucket.tokens < 1.0) {
    return false;
  }
  bucket.tokens -= 1.0;
  return true;
}

void AccountRateLimiter::prune(Clock::time_point now) {
  for (auto it = entries_.begin(); it != entries_.end();) {
    const double elapsed =
        std::max(0.0, std::chrono::duration<double>(now - it->second.updated).count());
    if (it->second.tokens + elapsed * refill_per_second_ >= capacity_) {
      it = entries_.erase(it);
    } else {
      ++it;
    }
  }
}

namespace {
bool valid_submission_text(const std::string& text, std::size_t maximum, bool multiline) {
  if (text.empty() || text.size() > maximum || text.find('\0') != std::string::npos) {
    return false;
  }
  bool content{};
  for (const unsigned char c : text) {
    if ((c < 32 && !(multiline && (c == '\n' || c == '\r' || c == '\t'))) || c == 127) {
      return false;
    }
    content = content || c > 32;
  }
  return content;
}

std::int64_t integer(std::string_view value, bool zero = false) {
  std::int64_t result{};
  const auto [end, ec] = std::from_chars(value.data(), value.data() + value.size(), result);
  if (ec != std::errc{} || end != value.data() + value.size() || result < (zero ? 0 : 1)) {
    throw core::JsonError("Invalid integer");
  }
  return result;
}

AccountResponse list(std::string_view target, store::Guests& guests,
                     const world::WorldCatalog& catalog) {
  std::int64_t before{};
  std::string status;
  bool seen_before{}, seen_status{};
  const auto separator = target.find('?');
  auto query =
      separator == std::string_view::npos ? std::string_view{} : target.substr(separator + 1);
  while (!query.empty()) {
    const auto end = query.find('&');
    const auto part = query.substr(0, end);
    if (part.starts_with("before=") && !seen_before) {
      before = integer(part.substr(7));
      seen_before = true;
    } else if (part.starts_with("status=") && !seen_status) {
      status = part.substr(7);
      if (!store::valid_bug_status(status)) {
        return error(400, "invalid-request");
      }
      seen_status = true;
    } else {
      return error(400, "invalid-request");
    }
    query = end == std::string_view::npos ? std::string_view{} : query.substr(end + 1);
  }
  const auto reports = guests.bug_reports(before, status);
  std::string result = "{\"bugs\":[";
  const auto count = std::min<std::size_t>(reports.size(), 50);
  for (std::size_t i = 0; i < count; ++i) {
    const auto& bug = reports[i];
    if (i) {
      result += ',';
    }
    result += "{\"id\":" + core::quote_json(std::to_string(bug.id)) +
              ",\"username\":" + core::quote_json(bug.username) +
              ",\"title\":" + core::quote_json(bug.title) +
              ",\"description\":" + core::quote_json(bug.description) +
              ",\"status\":" + core::quote_json(bug.status) +
              ",\"createdAt\":" + core::quote_json(bug.created_at + "Z") +
              ",\"updatedAt\":" + core::quote_json(bug.updated_at + "Z") +
              ",\"version\":" + core::quote_json(std::to_string(bug.version)) +
              ",\"replyCount\":" + std::to_string(bug.reply_count) + ",\"reward\":";
    if (bug.reward) {
      const auto kind = world::petal_from_client(bug.reward->type);
      const auto* petal = kind ? catalog.find_petal(*kind) : nullptr;
      result +=
          "{\"type\":" + std::to_string(bug.reward->type) + ",\"name\":" +
          core::quote_json(petal ? petal->name : "Petal #" + std::to_string(bug.reward->type)) +
          ",\"rarity\":" + std::to_string(bug.reward->rarity) +
          ",\"count\":1,\"grantedAt\":" + core::quote_json(bug.reward->granted_at + "Z") + "}";
    } else {
      result += "null";
    }
    result += "}";
  }
  return {200,
          result + "],\"nextBefore\":" +
              (reports.size() > 50 ? core::quote_json(std::to_string(reports[49].id)) : "null") +
              "}"};
}

AccountResponse replies(std::string_view target, std::int64_t id, store::Guests& guests) {
  std::int64_t before{};
  const auto separator = target.find('?');
  if (separator != std::string_view::npos && separator + 1 < target.size()) {
    const auto query = target.substr(separator + 1);
    if (!query.starts_with("before=")) {
      return error(400, "invalid-request");
    }
    before = integer(query.substr(7));
  }
  const auto page = guests.bug_replies(id, before);
  if (!page) {
    return error(404, "unknown-bug");
  }
  std::string result = "{\"replies\":[";
  const auto count = std::min<std::size_t>(page->replies.size(), 50);
  for (std::size_t i = 0; i < count; ++i) {
    const auto& reply = page->replies[i];
    if (i) {
      result += ',';
    }
    result += "{\"id\":" + core::quote_json(std::to_string(reply.id)) +
              ",\"username\":" + core::quote_json(reply.username) +
              ",\"content\":" + core::quote_json(reply.content) +
              ",\"createdAt\":" + core::quote_json(reply.created_at + "Z") + "}";
  }
  return {200,
          result + "],\"total\":" + std::to_string(page->total) + ",\"nextBefore\":" +
              (page->replies.size() > 50 ? core::quote_json(std::to_string(page->replies[49].id))
                                         : "null") +
              "}"};
}
}  // namespace

bool is_bug_route(std::string_view target) {
  const auto route = route_path(target);
  return route == "/world/bugs" || route.starts_with("/world/bugs/");
}

AccountResponse handle_bug_request(std::string_view method, std::string_view target,
                                   std::string_view authorization, std::string_view content_type,
                                   std::string_view body, store::Guests& guests,
                                   const world::WorldCatalog& catalog,
                                   AccountRateLimiter* limiter) {
  const auto route = route_path(target);
  const bool collection = route == "/world/bugs";
  const bool identity = route == "/world/bugs/me";
  constexpr std::string_view prefix = "/world/bugs/";
  constexpr std::string_view suffix = "/replies";
  const bool reply_route = route.ends_with(suffix) && route.size() > prefix.size() + suffix.size();
  constexpr std::string_view reward_suffix = "/reward";
  const bool reward_route =
      route.ends_with(reward_suffix) && route.size() > prefix.size() + reward_suffix.size();
  if (!is_bug_route(target)) {
    return error(404, "unknown-route");
  }
  try {
    if (collection && method == "GET") {
      return list(target, guests, catalog);
    }
    if (reply_route && method == "GET") {
      return replies(
          target,
          integer(route.substr(prefix.size(), route.size() - prefix.size() - suffix.size())),
          guests);
    }
    if ((identity && method != "GET") || (collection && method != "POST") ||
        (reply_route && method != "POST") || (reward_route && method != "POST") ||
        (!identity && !collection && !reply_route && !reward_route && method != "PATCH" &&
         method != "DELETE")) {
      return error(405, "method-not-allowed");
    }
    const auto actor = authenticated_account(authorization, guests);
    if (actor.empty()) {
      return error(401, "invalid-token");
    }
    if (identity) {
      return {200, "{\"username\":" + core::quote_json(guests.name(actor)) +
                       ",\"isAdmin\":" + (guests.is_admin(actor) ? "true" : "false") + "}"};
    }
    if (is_account_banned(actor, guests)) {
      return error(403, "account-banned");
    }
    if (!collection && !reply_route && !guests.is_admin(actor)) {
      return error(403, "admin-required");
    }
    if (auto failure = validate_json_body(body, content_type, 32768)) {
      return *failure;
    }
    const auto input = core::parse_json(body);
    if (collection) {
      const auto& title = input.at("title").as_string();
      const auto& description = input.at("description").as_string();
      if (!valid_submission_text(title, 300, false) ||
          !valid_submission_text(description, 12000, true)) {
        return error(400, "invalid-report");
      }
      if (limiter && !guests.is_admin(actor) && !limiter->consume(actor)) {
        return error(429, "too-many-requests");
      }
      const auto report = guests.report_bug(actor, title, description);
      if (!report.error.empty()) {
        return error(report.error == "invalid-token" ? 401 : 400, report.error);
      }
      return {201, "{\"id\":" + core::quote_json(std::to_string(report.id)) + "}"};
    }
    if (reply_route) {
      const auto id =
          integer(route.substr(prefix.size(), route.size() - prefix.size() - suffix.size()));
      const auto& content = input.at("content").as_string();
      if (!valid_submission_text(content, 12000, true)) {
        return error(400, "invalid-reply");
      }
      if (limiter && !guests.is_admin(actor) && !limiter->consume(actor)) {
        return error(429, "too-many-requests");
      }
      const auto reply = guests.reply_to_bug(actor, id, content);
      if (!reply.error.empty()) {
        return error(reply.error == "invalid-token" ? 401
                     : reply.error == "unknown-bug" ? 404
                                                    : 400,
                     reply.error);
      }
      return {201, "{\"id\":" + core::quote_json(std::to_string(reply.id)) + "}"};
    }
    if (reward_route) {
      const auto id =
          integer(route.substr(prefix.size(), route.size() - prefix.size() - reward_suffix.size()));
      const auto result = guests.reward_bug(actor, id);
      return mutation_result(result);
    }
    const auto id = integer(route.substr(std::string_view("/world/bugs/").size()));
    const auto version = integer(input.at("version").as_string(), true);
    const auto result = guests.moderate_bug(
        actor, id, version,
        method == "PATCH" ? std::optional(input.at("status").as_string()) : std::nullopt);
    return mutation_result(result);
  } catch (const core::JsonError&) {
    return error(400, "invalid-request");
  }
}
}  // namespace florr::net
