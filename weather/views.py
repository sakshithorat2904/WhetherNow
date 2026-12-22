"""
Views for WeatherNow dashboard and JSON weather API endpoints.
"""

from __future__ import annotations

from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import render
from django.views.decorators.http import require_GET

from .services import (
    InvalidInputError,
    WeatherAppError,
    get_weather_bundle,
    parse_current_weather,
    parse_daily_forecast,
    parse_hourly_forecast,
    resolve_location_and_weather,
    reverse_geocode,
    search_locations,
    validate_coordinates,
)


def _error_response(exc: WeatherAppError) -> JsonResponse:
    """Return a consistent JSON error payload with an appropriate HTTP status."""
    return JsonResponse({'error': exc.message}, status=exc.status_code)


def _extract_location_params(request: HttpRequest) -> dict[str, str | None]:
    """Read common location query parameters from a GET request."""
    return {
        'city': request.GET.get('city') or request.GET.get('q'),
        'lat_raw': request.GET.get('lat'),
        'lon_raw': request.GET.get('lon'),
        'name': request.GET.get('name'),
        'admin1': request.GET.get('admin1'),
        'country': request.GET.get('country'),
    }


def _parse_hours(request: HttpRequest, default: int = 24) -> int:
    """Safely parse and clamp the requested hourly forecast length."""
    raw = request.GET.get('hours')
    if not raw:
        return default
    try:
        hours = int(raw)
    except ValueError as exc:
        raise InvalidInputError('The "hours" parameter must be an integer.') from exc
    return max(1, min(hours, 48))


@require_GET
def index(request: HttpRequest) -> HttpResponse:
    """Render the main WeatherNow dashboard page."""
    return render(request, 'weather/index.html')


@require_GET
def api_search(request: HttpRequest) -> JsonResponse:
    """Search for cities, towns, and villages via the Open-Meteo Geocoding API."""
    query = request.GET.get('q') or request.GET.get('city')
    count_raw = request.GET.get('count', '6')
    try:
        count = int(count_raw)
        results = search_locations(query, count=count)
    except ValueError:
        return JsonResponse(
            {'error': 'The "count" parameter must be an integer.'}, status=400
        )
    except WeatherAppError as exc:
        return _error_response(exc)

    return JsonResponse({'query': (query or '').strip(), 'results': results})


@require_GET
def api_reverse_geocode(request: HttpRequest) -> JsonResponse:
    """Resolve latitude and longitude coordinates to a location name."""
    try:
        lat, lon = validate_coordinates(
            request.GET.get('lat'), request.GET.get('lon')
        )
        location = reverse_geocode(lat, lon)
    except WeatherAppError as exc:
        return _error_response(exc)

    return JsonResponse({'location': location})


@require_GET
def api_weather(request: HttpRequest) -> JsonResponse:
    """Return combined current weather, hourly forecast, and 7-day forecast."""
    try:
        hours = _parse_hours(request, default=24)
        payload = get_weather_bundle(hours=hours, **_extract_location_params(request))
    except WeatherAppError as exc:
        return _error_response(exc)

    return JsonResponse(payload)


@require_GET
def api_current(request: HttpRequest) -> JsonResponse:
    """Return current weather conditions for a city or coordinates."""
    try:
        location, raw = resolve_location_and_weather(**_extract_location_params(request))
    except WeatherAppError as exc:
        return _error_response(exc)

    return JsonResponse({
        'location': location,
        'current': parse_current_weather(raw),
    })


@require_GET
def api_hourly(request: HttpRequest) -> JsonResponse:
    """Return the hourly forecast for a city or coordinates."""
    try:
        hours = _parse_hours(request, default=24)
        location, raw = resolve_location_and_weather(**_extract_location_params(request))
    except WeatherAppError as exc:
        return _error_response(exc)

    return JsonResponse({
        'location': location,
        'hourly': parse_hourly_forecast(raw, hours=hours),
    })


@require_GET
def api_forecast(request: HttpRequest) -> JsonResponse:
    """Return the 7-day weather forecast for a city or coordinates."""
    try:
        location, raw = resolve_location_and_weather(**_extract_location_params(request))
    except WeatherAppError as exc:
        return _error_response(exc)

    return JsonResponse({
        'location': location,
        'daily': parse_daily_forecast(raw),
    })
