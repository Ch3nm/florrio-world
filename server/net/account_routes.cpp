#include "net/account_routes.hpp"

#include "app/session.hpp"
#include "core/json.hpp"
#include "world/world_catalog.hpp"

namespace florr::net {

bool is_account_route(std::string_view target) {
  const auto path = route_path(target);
  return path == "/world/accounts/register" || path == "/world/accounts/token" ||
         path == "/world/accounts/reset-password" || path == "/world/accounts/verify" ||
         path == "/world/accounts/policy";
}

AccountResponse handle_account_request(std::string_view method, std::string_view target,
                                       std::string_view content_type, std::string_view body,
                                       store::Guests& guests,
                                       const world::WorldCatalog* catalog) {
  if (!is_account_route(target)) {
    return error(404, "unknown-route");
  }
  if (route_path(target) == "/world/accounts/policy") {
    if (method != "GET") {
      return error(405, "method-not-allowed");
    }
    const auto settings = guests.world_settings();
    return {200, std::string("{\"allowGuests\":") +
                     (settings.allow_guests ? "true" : "false") +
                     ",\"cancelMarkConfinement\":" +
                     (settings.cancel_mark_confinement ? "true" : "false") +
                     (catalog ? ",\"catalog\":" + catalog->json() : "") + "}"};
  }
  if (method != "POST") {
    return error(405, "method-not-allowed");
  }
  if (auto failure = validate_json_body(body, content_type, 4096)) {
    return *failure;
  }
  core::JsonValue input;
  try {
    input = core::parse_json(body);
  } catch (const core::JsonError&) {
    return error(400, "invalid-request");
  }
  if (!input.is_object()) {
    return error(400, "invalid-request");
  }
  if (route_path(target) == "/world/accounts/verify") {
    const auto* token = input.find("token");
    if (!token || !token->is_string()) {
      return error(400, "invalid-request");
    }
    return !guests.account_for_token(token->as_string()).empty() ? AccountResponse{204, {}}
                                                                 : error(401, "invalid-token");
  }
  const auto* name = input.find("username");
  const auto* password = input.find("password");
  if (!password || !password->is_string() || (name && !name->is_string())) {
    return error(400, "invalid-request");
  }
  const bool registration = route_path(target) == "/world/accounts/register";
  store::AccountResult account;
  if (route_path(target) == "/world/accounts/reset-password") {
    const auto* token = input.find("token");
    if (!token || !token->is_string()) {
      return error(400, "invalid-request");
    }
    account = guests.reset_password(token->as_string(), password->as_string(),
                                    name ? name->as_string() : "");
  } else {
    if (!name) {
      return error(400, "invalid-request");
    }
    account = registration ? guests.register_account(name->as_string(), password->as_string())
                           : guests.account_token(name->as_string(), password->as_string());
  }
  if (!account.success) {
    const bool unauthorized =
        account.error == "invalid-credentials" || account.error == "invalid-token";
    return error(account.error == "name-taken" ? 409 : unauthorized ? 401 : 400, account.error);
  }
  // Both stored fields use the game's ASCII name alphabet or hexadecimal tokens.
  return {registration ? 201U : 200U, "{\"username\":\"" + account.name + "\",\"token\":\"" +
                                          account.token + "\",\"url\":\"/?token=" + account.token +
                                          "\"}"};
}

AccountResponse handle_chat_preferences_request(std::string_view method,
                                                std::string_view authorization,
                                                std::string_view content_type,
                                                std::string_view body, store::Guests& guests,
                                                app::Sessions& sessions) {
  if (method != "GET" && method != "POST") {
    return error(405, "method-not-allowed");
  }
  const auto account = authenticated_account(authorization, guests);
  if (account.empty()) {
    return error(401, "invalid-token");
  }
  if (method == "GET") {
    const auto settings = guests.social_settings(account);
    return {200, std::string("{\"superCraft\":") +
                     (settings.super_craft_chat ? "true}" : "false}")};
  }
  if (auto failure = validate_json_body(body, content_type, 256)) {
    return *failure;
  }
  core::JsonValue input;
  try {
    input = core::parse_json(body);
  } catch (const core::JsonError&) {
    return error(400, "invalid-request");
  }
  if (!input.is_object() || input.size() != 1) {
    return error(400, "invalid-request");
  }
  const auto* enabled = input.find("superCraft");
  if (!enabled || !enabled->is_boolean()) {
    return error(400, "invalid-request");
  }
  if (!sessions.set_super_craft_chat(account, enabled->as_bool())) {
    return error(401, "invalid-token");
  }
  return {200, std::string("{\"superCraft\":") + (enabled->as_bool() ? "true}" : "false}")};
}

namespace {
std::string guild_ui_json(const app::Sessions::GuildUiState& ui) {
  std::string out = std::string("{\"inGuild\":") + (ui.in_guild ? "true" : "false") +
                    ",\"name\":" + core::quote_json(ui.name) +
                    ",\"tag\":" + core::quote_json(ui.tag) +
                    ",\"leaderName\":" + core::quote_json(ui.leader_name) +
                    ",\"totalMembers\":" + std::to_string(ui.total_members) +
                    ",\"maxMembers\":" + std::to_string(ui.max_members) +
                    ",\"page\":" + std::to_string(ui.page) +
                    ",\"pageCount\":" + std::to_string(ui.page_count) +
                    ",\"pageSize\":" + std::to_string(ui.page_size) +
                    ",\"officerCount\":" + std::to_string(ui.officer_count) +
                    ",\"maxOfficers\":" + std::to_string(ui.max_officers) +
                    ",\"isLeader\":" + (ui.is_leader ? "true" : "false") +
                    ",\"isOfficer\":" + (ui.is_officer ? "true" : "false") +
                    ",\"officerNames\":[";
  for (std::size_t i = 0; i < ui.officer_names.size(); ++i) {
    if (i > 0) out += ',';
    out += core::quote_json(ui.officer_names[i]);
  }
  out += "],\"memberNames\":[";
  for (std::size_t i = 0; i < ui.member_names.size(); ++i) {
    if (i > 0) out += ',';
    out += core::quote_json(ui.member_names[i]);
  }
  out += "]}";
  return out;
}
}  // namespace

AccountResponse handle_guild_ui_request(std::string_view method, std::string_view authorization,
                                        std::string_view content_type, std::string_view body,
                                        store::Guests& guests, app::Sessions& sessions) {
  if (method != "GET" && method != "POST") {
    return error(405, "method-not-allowed");
  }
  const auto account = authenticated_account(authorization, guests);
  if (account.empty()) {
    return error(401, "invalid-token");
  }
  if (method == "GET") {
    return {200, guild_ui_json(sessions.guild_ui_state(account))};
  }
  if (auto failure = validate_json_body(body, content_type, 512)) {
    return *failure;
  }
  core::JsonValue input;
  try {
    input = core::parse_json(body);
  } catch (const core::JsonError&) {
    return error(400, "invalid-request");
  }
  if (!input.is_object()) {
    return error(400, "invalid-request");
  }
  if (const auto* action = input.find("action")) {
    if (!action->is_string()) {
      return error(400, "invalid-request");
    }
    const auto& action_name = action->as_string();
    if (action_name == "set-officer") {
      if (input.size() != 3) return error(400, "invalid-request");
      const auto* name = input.find("name");
      const auto* officer = input.find("officer");
      if (!name || !name->is_string() || name->as_string().empty() || !officer ||
          !officer->is_boolean()) {
        return error(400, "invalid-request");
      }
      const auto result =
          sessions.set_guild_officer_by_name(account, name->as_string(), officer->as_bool());
      if (!result.ok) {
        return error(result.status, result.error);
      }
      return {200, guild_ui_json(result.state)};
    }
    if (action_name == "command") {
      if (input.size() != 2) return error(400, "invalid-request");
      const auto* command = input.find("command");
      if (!command || !command->is_string() || command->as_string().empty()) {
        return error(400, "invalid-request");
      }
      const auto result = sessions.execute_guild_command(account, command->as_string());
      if (!result.ok) {
        return error(result.status, result.error);
      }
      return {200, guild_ui_json(result.state)};
    }
    return error(400, "invalid-request");
  }
  if (input.size() != 1) {
    return error(400, "invalid-request");
  }
  const auto* page = input.find("page");
  if (!page || !page->is_number()) {
    return error(400, "invalid-request");
  }
  std::int64_t value{};
  try {
    value = page->as_integer();
  } catch (const core::JsonError&) {
    return error(400, "invalid-request");
  }
  if (value < 0 || value > 100) {
    return error(400, "invalid-request");
  }
  return {200, guild_ui_json(sessions.set_guild_page(account, static_cast<std::size_t>(value)))};
}
}  // namespace florr::net
