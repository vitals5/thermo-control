"""Authenticated panel API with server-side validation and edit revisions."""

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN
from .manager import SIGNAL_ROOMS


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/rooms"})
@websocket_api.require_admin
@callback
def ws_rooms(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    connection.send_result(msg["id"], hass.data[DOMAIN].snapshot())


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/subscribe"})
@websocket_api.require_admin
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    @callback
    def updated() -> None:
        connection.send_event(msg["id"], hass.data[DOMAIN].get_snapshot())

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_ROOMS, updated)
    connection.send_result(msg["id"])
    updated()


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/save_room",
        vol.Required("config"): dict,
        vol.Required("revision"): vol.All(int, vol.Range(min=0)),
        vol.Optional("room_id"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save_room(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    try:
        room_id = await hass.data[DOMAIN].async_save_room(
            msg["config"], msg["revision"], msg.get("room_id")
        )
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_configuration", str(err))
    except OSError:
        connection.send_error(
            msg["id"], "storage_error", "Die Konfiguration konnte nicht gespeichert werden."
        )
    else:
        connection.send_result(msg["id"], {"room_id": room_id})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/delete_room",
        vol.Required("room_id"): str,
        vol.Required("revision"): vol.All(int, vol.Range(min=0)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_delete_room(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    try:
        await hass.data[DOMAIN].async_delete_room(msg["room_id"], msg["revision"])
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_configuration", str(err))
    except OSError:
        connection.send_error(msg["id"], "storage_error", "Der Raum konnte nicht gelöscht werden.")
    else:
        connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/save_settings",
        vol.Required("config"): dict,
        vol.Required("revision"): vol.All(int, vol.Range(min=0)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save_settings(hass, connection, msg):
    try:
        await hass.data[DOMAIN].async_save_settings(msg["config"], msg["revision"])
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_configuration", str(err))
    except OSError:
        connection.send_error(
            msg["id"], "storage_error", "Systemeinstellungen konnten nicht gespeichert werden."
        )
    else:
        connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): f"{DOMAIN}/master_offset", vol.Required("offset"): vol.Coerce(float)}
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_master_offset(hass, connection, msg):
    try:
        await hass.data[DOMAIN].async_set_master_offset(msg["offset"])
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_configuration", str(err))
    except OSError:
        connection.send_error(
            msg["id"], "storage_error", "Sollwertverschiebung konnte nicht gespeichert werden."
        )
    else:
        connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/trigger_dhw_boost",
        vol.Optional("enable", default=True): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_trigger_dhw_boost(hass, connection, msg):
    try:
        await hass.data[DOMAIN].heat_pump.async_trigger_dhw_boost(msg.get("enable", True))
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_configuration", str(err))
    except OSError:
        connection.send_error(msg["id"], "storage_error", "Status konnte nicht gespeichert werden.")
    else:
        connection.send_result(msg["id"])


@callback
def async_register_commands(hass: HomeAssistant) -> None:
    for command in (
        ws_rooms,
        ws_subscribe,
        ws_save_room,
        ws_delete_room,
        ws_save_settings,
        ws_master_offset,
        ws_get_schedules,
        ws_save_schedule,
        ws_copy_schedule,
        ws_set_mixed_curve,
        ws_trigger_dhw_boost,
    ):
        websocket_api.async_register_command(hass, command)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/set_mixed_curve",
        vol.Required("end"): vol.Coerce(float),
        vol.Required("shift"): vol.Coerce(float),
        vol.Required("revision"): vol.All(int, vol.Range(min=0)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_set_mixed_curve(hass, connection, msg):
    from homeassistant.exceptions import HomeAssistantError

    try:
        await hass.data[DOMAIN].heat_pump.async_set_mixed_curve(
            msg["end"], msg["shift"], msg["revision"]
        )
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_configuration", str(err))
    except (HomeAssistantError, TimeoutError, OSError) as err:
        connection.send_error(msg["id"], "device_error", str(err))
    else:
        connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/get_schedules"})
@websocket_api.require_admin
@callback
def ws_get_schedules(hass, connection, msg):
    connection.send_result(msg["id"], hass.data[DOMAIN].schedules.snapshot())


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/save_schedule",
        vol.Required("schedule"): dict,
        vol.Required("revision"): vol.All(int, vol.Range(min=0)),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save_schedule(hass, connection, msg):
    from homeassistant.exceptions import HomeAssistantError

    try:
        await hass.data[DOMAIN].schedules.async_save(msg["schedule"], msg["revision"])
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_configuration", str(err))
    except OSError:
        connection.send_error(
            msg["id"], "storage_error", "Zeitplan konnte nicht gespeichert werden."
        )
    except (HomeAssistantError, TimeoutError) as err:
        connection.send_error(
            msg["id"],
            "device_error",
            f"Zeitplan gespeichert; Geräteumschaltung fehlgeschlagen: {err}",
        )
    else:
        connection.send_result(msg["id"], hass.data[DOMAIN].schedules.snapshot())


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/copy_schedule",
        vol.Required("source"): str,
        vol.Required("targets"): [str],
        vol.Required("revision"): vol.All(int, vol.Range(min=0)),
        vol.Optional("source_day"): str,
        vol.Optional("target_days"): [str],
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_copy_schedule(hass, connection, msg):
    try:
        await hass.data[DOMAIN].schedules.async_copy(
            msg["source"],
            msg["targets"],
            msg["revision"],
            source_day=msg.get("source_day"),
            target_days=msg.get("target_days"),
        )
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_configuration", str(err))
    except OSError:
        connection.send_error(msg["id"], "storage_error", "Zeitpläne konnten nicht kopiert werden.")
    else:
        connection.send_result(msg["id"], hass.data[DOMAIN].schedules.snapshot())
