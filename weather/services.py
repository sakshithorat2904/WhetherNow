"""
Weather API service layer for WeatherNow.

Uses Open-Meteo Geocoding and Forecast APIs via Python's standard library
(urllib) to keep dependencies minimal while providing clean error handling,
WMO weather-code mapping, and lightweight response caching.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from django.core.cache import cache

GEOCODING_API_URL = 'https://geocoding-api.open-meteo.com/v1/search'
WEATHER_API_URL = 'https://api.open-meteo.com/v1/forecast'
REVERSE_GEOCODING_API_URL = 'https://nominatim.openstreetmap.org/reverse'

DEFAULT_TIMEOUT = 10
WEATHER_CACHE_TTL = 300       # 5 minutes
GEOCODING_CACHE_TTL = 3600    # 1 hour
REVERSE_GEO_CACHE_TTL = 3600  # 1 hour
MAX_QUERY_LENGTH = 100

COMPASS_DIRECTIONS = (
    'N', 'NNE', 'NE', 'ENE',
    'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW',
    'W', 'WNW', 'NW', 'NNW',
)

WMO_WEATHER_CODES: dict[int, dict[str, str]] = {
    0: {'label': 'Clear Sky', 'theme': 'sunny', 'icon': 'clear'},
    1: {'label': 'Mainly Clear', 'theme': 'sunny', 'icon': 'partly-cloudy'},
    2: {'label': 'Partly Cloudy', 'theme': 'cloudy', 'icon': 'partly-cloudy'},
    3: {'label': 'Overcast', 'theme': 'cloudy', 'icon': 'cloudy'},
    45: {'label': 'Foggy', 'theme': 'cloudy', 'icon': 'fog'},
    48: {'label': 'Depositing Rime Fog', 'theme': 'cloudy', 'icon': 'fog'},
    51: {'label': 'Light Drizzle', 'theme': 'rainy', 'icon': 'drizzle'},
    53: {'label': 'Moderate Drizzle', 'theme': 'rainy', 'icon': 'drizzle'},
    55: {'label': 'Dense Drizzle', 'theme': 'rainy', 'icon': 'drizzle'},
    56: {'label': 'Light Freezing Drizzle', 'theme': 'snowy', 'icon': 'sleet'},
    57: {'label': 'Dense Freezing Drizzle', 'theme': 'snowy', 'icon': 'sleet'},
    61: {'label': 'Slight Rain', 'theme': 'rainy', 'icon': 'rain'},
    63: {'label': 'Moderate Rain', 'theme': 'rainy', 'icon': 'rain'},
    65: {'label': 'Heavy Rain', 'theme': 'rainy', 'icon': 'heavy-rain'},
    66: {'label': 'Light Freezing Rain', 'theme': 'snowy', 'icon': 'sleet'},
    67: {'label': 'Heavy Freezing Rain', 'theme': 'snowy', 'icon': 'sleet'},
    71: {'label': 'Slight Snowfall', 'theme': 'snowy', 'icon': 'snow'},
    73: {'label': 'Moderate Snowfall', 'theme': 'snowy', 'icon': 'snow'},
    75: {'label': 'Heavy Snowfall', 'theme': 'snowy', 'icon': 'snow'},
    77: {'label': 'Snow Grains', 'theme': 'snowy', 'icon': 'snow'},
    80: {'label': 'Slight Rain Showers', 'theme': 'rainy', 'icon': 'rain'},
    81: {'label': 'Moderate Rain Showers', 'theme': 'rainy', 'icon': 'rain'},
    82: {'label': 'Violent Rain Showers', 'theme': 'storm', 'icon': 'heavy-rain'},
    85: {'label': 'Slight Snow Showers', 'theme': 'snowy', 'icon': 'snow'},
    86: {'label': 'Heavy Snow Showers', 'theme': 'snowy', 'icon': 'snow'},
    95: {'label': 'Thunderstorm', 'theme': 'storm', 'icon': 'storm'},
    96: {'label': 'Thunderstorm with Light Hail', 'theme': 'storm', 'icon': 'storm'},
    99: {'label': 'Thunderstorm with Heavy Hail', 'theme': 'storm', 'icon': 'storm'},
}


class WeatherAppError(Exception):
    """Base exception for WeatherNow service errors."""

    status_code = 500

    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code


class InvalidInputError(WeatherAppError):
    """Raised when user-supplied query parameters are missing or invalid."""

    status_code = 400


class LocationNotFoundError(WeatherAppError):
    """Raised when a requested location cannot be resolved."""

    status_code = 404


class WeatherServiceError(WeatherAppError):
    """Raised when an upstream weather or geocoding API request fails."""

    status_code = 502


def _safe_index(values: list[Any] | None, index: int, default: Any = None) -> Any:
    """Safely retrieve an item from a list returned by an external API."""
    if not values or index < 0 or index >= len(values):
        return default
    return values[index]


def _round_value(value: Any, digits: int = 1) -> float | int | None:
    """Round numeric API values cleanly while preserving None."""
    if value is None:
        return None
    try:
        rounded = round(float(value), digits)
        return int(rounded) if digits == 0 else rounded
    except (TypeError, ValueError):
        return None


def map_weather_code(code: Any, is_day: bool = True) -> dict[str, str]:
    """Map a numeric WMO weather code to label, theme, and day/night icon key."""
    try:
        numeric_code = int(code)
    except (TypeError, ValueError):
        numeric_code = -1

    info = WMO_WEATHER_CODES.get(
        numeric_code,
        {'label': 'Unknown', 'theme': 'cloudy', 'icon': 'cloudy'},
    )
    icon = info['icon']
    if icon == 'clear':
        icon = 'clear-day' if is_day else 'clear-night'
    elif icon == 'partly-cloudy':
        icon = 'partly-cloudy-day' if is_day else 'partly-cloudy-night'

    return {
        'label': info['label'],
        'theme': info['theme'],
        'icon': icon,
    }


def degrees_to_compass(degrees: Any) -> str:
    """Convert wind direction in degrees (0-360) to a 16-point compass label."""
    if degrees is None:
        return 'N/A'
    try:
        deg = float(degrees) % 360
    except (TypeError, ValueError):
        return 'N/A'
    index = int((deg + 11.25) // 22.5) % 16
    return COMPASS_DIRECTIONS[index]


def validate_query(query: str | None) -> str:
    """Clean and validate a location search query."""
    cleaned = (query or '').strip()
    if not cleaned:
        raise InvalidInputError('Please enter a city, town, or village name.')
    if len(cleaned) < 2:
        raise InvalidInputError('Please enter at least 2 characters to search.')
    if len(cleaned) > MAX_QUERY_LENGTH:
        raise InvalidInputError(
            f'Location name must be {MAX_QUERY_LENGTH} characters or fewer.'
        )
    return cleaned


def validate_coordinates(lat_raw: Any, lon_raw: Any) -> tuple[float, float]:
    """Parse and validate latitude and longitude values."""
    if lat_raw in (None, '') or lon_raw in (None, ''):
        raise InvalidInputError('Both latitude and longitude are required.')
    try:
        lat = float(lat_raw)
        lon = float(lon_raw)
    except (TypeError, ValueError) as exc:
        raise InvalidInputError('Coordinates must be valid numbers.') from exc

    if not (-90.0 <= lat <= 90.0):
        raise InvalidInputError('Latitude must be between -90 and 90.')
    if not (-180.0 <= lon <= 180.0):
        raise InvalidInputError('Longitude must be between -180 and 180.')
    return lat, lon


def _format_display_name(name: str, admin1: str = '', country: str = '') -> str:
    """Build a readable location display name without duplicate parts."""
    parts: list[str] = []
    for part in (name, admin1, country):
        cleaned = (part or '').strip()
        if cleaned and cleaned.lower() not in (p.lower() for p in parts):
            parts.append(cleaned)
    return ', '.join(parts) if parts else 'Unknown Location'


def _fetch_json(
    url: str,
    params: dict[str, Any] | None = None,
    timeout: int = DEFAULT_TIMEOUT,
    headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Perform a GET request and return decoded JSON."""
    full_url = url
    if params:
        full_url = f'{url}?{urllib.parse.urlencode(params)}'

    req_headers = {
        'Accept': 'application/json',
        'User-Agent': 'WeatherNow-Django/1.0 (+https://github.com/sakshithorat2904/WhetherNow)',
    }
    if headers:
        req_headers.update(headers)

    request = urllib.request.Request(full_url, headers=req_headers, method='GET')
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            status = getattr(response, 'status', 200)
            if status >= 400:
                raise WeatherServiceError(
                    'Weather service returned an unexpected error. Please try again.'
                )
            payload = response.read().decode('utf-8')
            return json.loads(payload)
    except urllib.error.HTTPError as exc:
        raise WeatherServiceError(
            'Unable to reach the weather service right now. Please try again shortly.'
        ) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise WeatherServiceError(
            'Could not connect to the weather API. Please check your internet connection and try again.'
        ) from exc
    except json.JSONDecodeError as exc:
        raise WeatherServiceError(
            'Received an invalid response from the weather service.'
        ) from exc


def search_locations(query: str | None, count: int = 6) -> list[dict[str, Any]]:
    """Search cities, towns, and villages via the Open-Meteo Geocoding API."""
    cleaned_query = validate_query(query)
    safe_count = max(1, min(int(count), 10))
    cache_key = f'geo:{cleaned_query.lower()}:{safe_count}'
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    data = _fetch_json(
        GEOCODING_API_URL,
        params={
            'name': cleaned_query,
            'count': safe_count,
            'language': 'en',
            'format': 'json',
        },
    )

    raw_results = data.get('results') or []
    locations: list[dict[str, Any]] = []
    for item in raw_results:
        name = item.get('name') or cleaned_query
        admin1 = item.get('admin1') or ''
        country = item.get('country') or ''
        locations.append({
            'id': item.get('id'),
            'name': name,
            'admin1': admin1,
            'country': country,
            'country_code': item.get('country_code') or '',
            'latitude': item.get('latitude'),
            'longitude': item.get('longitude'),
            'timezone': item.get('timezone') or 'auto',
            'population': item.get('population'),
            'display_name': _format_display_name(name, admin1, country),
        })

    cache.set(cache_key, locations, GEOCODING_CACHE_TTL)
    return locations


def reverse_geocode(lat: float, lon: float) -> dict[str, Any]:
    """Resolve coordinates into a friendly location name with graceful fallback."""
    cache_key = f'revgeo:{lat:.2f}:{lon:.2f}'
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    fallback = {
        'name': 'Current Location',
        'admin1': '',
        'country': '',
        'country_code': '',
        'latitude': round(lat, 4),
        'longitude': round(lon, 4),
        'display_name': f'Current Location ({lat:.2f}°, {lon:.2f}°)',
    }

    try:
        data = _fetch_json(
            REVERSE_GEOCODING_API_URL,
            params={
                'lat': f'{lat:.4f}',
                'lon': f'{lon:.4f}',
                'format': 'jsonv2',
                'zoom': 10,
                'accept-language': 'en',
            },
            timeout=6,
        )
    except WeatherServiceError:
        return fallback

    address = data.get('address') or {}
    name = (
        address.get('city')
        or address.get('town')
        or address.get('village')
        or address.get('municipality')
        or address.get('county')
        or address.get('state_district')
        or data.get('name')
        or 'Current Location'
    )
    admin1 = address.get('state') or ''
    country = address.get('country') or ''
    country_code = (address.get('country_code') or '').upper()

    result = {
        'name': name,
        'admin1': admin1,
        'country': country,
        'country_code': country_code,
        'latitude': round(lat, 4),
        'longitude': round(lon, 4),
        'display_name': _format_display_name(name, admin1, country),
    }
    cache.set(cache_key, result, REVERSE_GEO_CACHE_TTL)
    return result


def fetch_weather_raw(lat: float, lon: float) -> dict[str, Any]:
    """Fetch current, hourly, and 7-day forecast data from Open-Meteo."""
    cache_key = f'weather:{lat:.2f}:{lon:.2f}'
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    params = {
        'latitude': f'{lat:.4f}',
        'longitude': f'{lon:.4f}',
        'current': ','.join([
            'temperature_2m',
            'relative_humidity_2m',
            'apparent_temperature',
            'is_day',
            'precipitation',
            'weather_code',
            'cloud_cover',
            'pressure_msl',
            'surface_pressure',
            'wind_speed_10m',
            'wind_direction_10m',
            'wind_gusts_10m',
        ]),
        'hourly': ','.join([
            'temperature_2m',
            'relative_humidity_2m',
            'apparent_temperature',
            'precipitation_probability',
            'precipitation',
            'weather_code',
            'pressure_msl',
            'visibility',
            'wind_speed_10m',
            'wind_direction_10m',
            'is_day',
        ]),
        'daily': ','.join([
            'weather_code',
            'temperature_2m_max',
            'temperature_2m_min',
            'apparent_temperature_max',
            'apparent_temperature_min',
            'sunrise',
            'sunset',
            'uv_index_max',
            'precipitation_probability_max',
            'precipitation_sum',
            'wind_speed_10m_max',
        ]),
        'timezone': 'auto',
        'forecast_days': 7,
    }

    data = _fetch_json(WEATHER_API_URL, params=params, timeout=12)
    if 'current' not in data:
        raise WeatherServiceError(
            'Weather data is temporarily unavailable for this location.'
        )

    cache.set(cache_key, data, WEATHER_CACHE_TTL)
    return data


def _find_current_hour_index(raw: dict[str, Any]) -> int:
    """Locate the hourly index matching the location's current local hour."""
    hourly_times = (raw.get('hourly') or {}).get('time') or []
    current_time = (raw.get('current') or {}).get('time') or ''
    if not hourly_times or not current_time:
        return 0

    current_hour_prefix = current_time[:13]  # YYYY-MM-DDTHH
    for idx, timestamp in enumerate(hourly_times):
        if timestamp.startswith(current_hour_prefix):
            return idx
    return 0


def parse_current_weather(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalize current weather metrics from an Open-Meteo payload."""
    current = raw.get('current') or {}
    hourly = raw.get('hourly') or {}
    daily = raw.get('daily') or {}

    hour_idx = _find_current_hour_index(raw)
    is_day = bool(current.get('is_day', 1))
    weather_code = current.get('weather_code')
    code_info = map_weather_code(weather_code, is_day=is_day)

    visibility_m = _safe_index(hourly.get('visibility'), hour_idx)
    visibility_km = _round_value(visibility_m / 1000.0, 1) if visibility_m is not None else None

    pressure = current.get('pressure_msl')
    if pressure is None:
        pressure = current.get('surface_pressure')

    wind_deg = _round_value(current.get('wind_direction_10m'), 0)

    return {
        'time': current.get('time'),
        'timezone': raw.get('timezone') or 'UTC',
        'timezone_abbreviation': raw.get('timezone_abbreviation') or '',
        'utc_offset_seconds': raw.get('utc_offset_seconds', 0),
        'is_day': is_day,
        'temperature': _round_value(current.get('temperature_2m'), 1),
        'feels_like': _round_value(current.get('apparent_temperature'), 1),
        'temp_max': _round_value(_safe_index(daily.get('temperature_2m_max'), 0), 1),
        'temp_min': _round_value(_safe_index(daily.get('temperature_2m_min'), 0), 1),
        'humidity': _round_value(current.get('relative_humidity_2m'), 0),
        'wind_speed': _round_value(current.get('wind_speed_10m'), 1),
        'wind_gusts': _round_value(current.get('wind_gusts_10m'), 1),
        'wind_direction_deg': wind_deg,
        'wind_direction_label': degrees_to_compass(wind_deg),
        'pressure': _round_value(pressure, 0),
        'visibility_km': visibility_km,
        'cloud_cover': _round_value(current.get('cloud_cover'), 0),
        'precipitation': _round_value(current.get('precipitation'), 1),
        'precipitation_probability': _round_value(
            _safe_index(hourly.get('precipitation_probability'), hour_idx), 0
        ),
        'uv_index_max': _round_value(_safe_index(daily.get('uv_index_max'), 0), 1),
        'sunrise': _safe_index(daily.get('sunrise'), 0),
        'sunset': _safe_index(daily.get('sunset'), 0),
        'weather_code': weather_code,
        'condition': code_info['label'],
        'theme': code_info['theme'],
        'icon': code_info['icon'],
    }


def parse_hourly_forecast(raw: dict[str, Any], hours: int = 24) -> list[dict[str, Any]]:
    """Normalize the next N hours of forecast data starting at current local hour."""
    hourly = raw.get('hourly') or {}
    times = hourly.get('time') or []
    start_idx = _find_current_hour_index(raw)
    end_idx = min(len(times), start_idx + max(1, hours))

    items: list[dict[str, Any]] = []
    for idx in range(start_idx, end_idx):
        is_day_val = _safe_index(hourly.get('is_day'), idx, 1)
        is_day = bool(is_day_val)
        weather_code = _safe_index(hourly.get('weather_code'), idx)
        code_info = map_weather_code(weather_code, is_day=is_day)
        visibility_m = _safe_index(hourly.get('visibility'), idx)

        items.append({
            'time': times[idx],
            'is_now': idx == start_idx,
            'is_day': is_day,
            'temperature': _round_value(_safe_index(hourly.get('temperature_2m'), idx), 1),
            'feels_like': _round_value(_safe_index(hourly.get('apparent_temperature'), idx), 1),
            'humidity': _round_value(_safe_index(hourly.get('relative_humidity_2m'), idx), 0),
            'precipitation_probability': _round_value(
                _safe_index(hourly.get('precipitation_probability'), idx), 0
            ),
            'precipitation': _round_value(_safe_index(hourly.get('precipitation'), idx), 1),
            'wind_speed': _round_value(_safe_index(hourly.get('wind_speed_10m'), idx), 1),
            'wind_direction_label': degrees_to_compass(
                _safe_index(hourly.get('wind_direction_10m'), idx)
            ),
            'pressure': _round_value(_safe_index(hourly.get('pressure_msl'), idx), 0),
            'visibility_km': _round_value(visibility_m / 1000.0, 1) if visibility_m is not None else None,
            'weather_code': weather_code,
            'condition': code_info['label'],
            'theme': code_info['theme'],
            'icon': code_info['icon'],
        })

    return items


def parse_daily_forecast(raw: dict[str, Any]) -> list[dict[str, Any]]:
    """Normalize the 7-day daily forecast from an Open-Meteo payload."""
    daily = raw.get('daily') or {}
    dates = daily.get('time') or []

    days: list[dict[str, Any]] = []
    for idx, date_str in enumerate(dates):
        weather_code = _safe_index(daily.get('weather_code'), idx)
        code_info = map_weather_code(weather_code, is_day=True)
        days.append({
            'date': date_str,
            'weather_code': weather_code,
            'condition': code_info['label'],
            'theme': code_info['theme'],
            'icon': code_info['icon'],
            'temp_max': _round_value(_safe_index(daily.get('temperature_2m_max'), idx), 1),
            'temp_min': _round_value(_safe_index(daily.get('temperature_2m_min'), idx), 1),
            'feels_like_max': _round_value(
                _safe_index(daily.get('apparent_temperature_max'), idx), 1
            ),
            'feels_like_min': _round_value(
                _safe_index(daily.get('apparent_temperature_min'), idx), 1
            ),
            'precipitation_probability_max': _round_value(
                _safe_index(daily.get('precipitation_probability_max'), idx), 0
            ),
            'precipitation_sum': _round_value(
                _safe_index(daily.get('precipitation_sum'), idx), 1
            ),
            'wind_speed_max': _round_value(
                _safe_index(daily.get('wind_speed_10m_max'), idx), 1
            ),
            'uv_index_max': _round_value(
                _safe_index(daily.get('uv_index_max'), idx), 1
            ),
            'sunrise': _safe_index(daily.get('sunrise'), idx),
            'sunset': _safe_index(daily.get('sunset'), idx),
        })

    return days


def resolve_location_and_weather(
    city: str | None = None,
    lat_raw: str | None = None,
    lon_raw: str | None = None,
    name: str | None = None,
    admin1: str | None = None,
    country: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Resolve either coordinates or a city query and return (location, raw_weather)."""
    has_coords = lat_raw not in (None, '') or lon_raw not in (None, '')
    if has_coords:
        lat, lon = validate_coordinates(lat_raw, lon_raw)
        if name:
            location = {
                'name': name.strip()[:100],
                'admin1': (admin1 or '').strip()[:100],
                'country': (country or '').strip()[:100],
                'country_code': '',
                'latitude': round(lat, 4),
                'longitude': round(lon, 4),
                'display_name': _format_display_name(
                    name.strip()[:100],
                    (admin1 or '').strip()[:100],
                    (country or '').strip()[:100],
                ),
            }
        else:
            location = reverse_geocode(lat, lon)
    else:
        cleaned_city = validate_query(city)
        matches = search_locations(cleaned_city, count=1)
        if not matches:
            raise LocationNotFoundError(
                f'No location found matching "{cleaned_city}". Please check the spelling and try again.'
            )
        location = matches[0]
        lat = float(location['latitude'])
        lon = float(location['longitude'])

    raw = fetch_weather_raw(lat, lon)
    location = {
        **location,
        'timezone': raw.get('timezone') or location.get('timezone') or 'UTC',
        'elevation': raw.get('elevation'),
    }
    return location, raw


def get_weather_bundle(
    city: str | None = None,
    lat_raw: str | None = None,
    lon_raw: str | None = None,
    name: str | None = None,
    admin1: str | None = None,
    country: str | None = None,
    hours: int = 24,
) -> dict[str, Any]:
    """Return combined location, current weather, hourly forecast, and 7-day forecast."""
    location, raw = resolve_location_and_weather(
        city=city,
        lat_raw=lat_raw,
        lon_raw=lon_raw,
        name=name,
        admin1=admin1,
        country=country,
    )
    return {
        'location': location,
        'current': parse_current_weather(raw),
        'hourly': parse_hourly_forecast(raw, hours=hours),
        'daily': parse_daily_forecast(raw),
    }
