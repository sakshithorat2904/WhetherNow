"""Automated tests for WeatherNow backend services and API endpoints."""

from unittest.mock import patch

from django.core.cache import cache
from django.test import Client, TestCase
from django.urls import reverse

from .services import (
    LocationNotFoundError,
    WeatherServiceError,
    degrees_to_compass,
    map_weather_code,
    parse_current_weather,
    parse_daily_forecast,
    parse_hourly_forecast,
)

SAMPLE_GEO_RESULTS = [
    {
        'id': 1261731,
        'name': 'Nashik',
        'admin1': 'Maharashtra',
        'country': 'India',
        'country_code': 'IN',
        'latitude': 19.9975,
        'longitude': 73.7898,
        'timezone': 'Asia/Kolkata',
        'population': 1486053,
        'display_name': 'Nashik, Maharashtra, India',
    }
]

SAMPLE_RAW_WEATHER = {
    'latitude': 20.0,
    'longitude': 73.8,
    'elevation': 584.0,
    'timezone': 'Asia/Kolkata',
    'timezone_abbreviation': 'IST',
    'utc_offset_seconds': 19800,
    'current': {
        'time': '2026-12-22T15:30',
        'temperature_2m': 27.4,
        'relative_humidity_2m': 42,
        'apparent_temperature': 26.8,
        'is_day': 1,
        'precipitation': 0.0,
        'weather_code': 0,
        'cloud_cover': 10,
        'pressure_msl': 1015.2,
        'surface_pressure': 950.0,
        'wind_speed_10m': 11.3,
        'wind_direction_10m': 315,
        'wind_gusts_10m': 18.0,
    },
    'hourly': {
        'time': [f'2026-12-22T{h:02d}:00' for h in range(24)]
        + [f'2026-12-23T{h:02d}:00' for h in range(24)],
        'temperature_2m': [20.0 + (h % 10) for h in range(48)],
        'relative_humidity_2m': [50] * 48,
        'apparent_temperature': [20.5 + (h % 10) for h in range(48)],
        'precipitation_probability': [10] * 48,
        'precipitation': [0.0] * 48,
        'weather_code': [0 if (6 <= h % 24 <= 18) else 2 for h in range(48)],
        'pressure_msl': [1015.0] * 48,
        'visibility': [10000.0] * 48,
        'wind_speed_10m': [10.0] * 48,
        'wind_direction_10m': [270] * 48,
        'is_day': [1 if (6 <= h % 24 <= 18) else 0 for h in range(48)],
    },
    'daily': {
        'time': [f'2026-12-{22 + i:02d}' for i in range(7)],
        'weather_code': [0, 1, 2, 61, 3, 0, 95],
        'temperature_2m_max': [29.1, 28.4, 27.0, 24.5, 26.2, 28.9, 25.0],
        'temperature_2m_min': [14.2, 13.8, 14.0, 15.1, 13.5, 13.0, 14.4],
        'apparent_temperature_max': [29.0] * 7,
        'apparent_temperature_min': [13.5] * 7,
        'sunrise': [f'2026-12-{22 + i:02d}T07:05' for i in range(7)],
        'sunset': [f'2026-12-{22 + i:02d}T18:02' for i in range(7)],
        'uv_index_max': [6.5] * 7,
        'precipitation_probability_max': [0, 5, 15, 70, 20, 0, 80],
        'precipitation_sum': [0.0, 0.0, 0.0, 4.2, 0.0, 0.0, 8.5],
        'wind_speed_10m_max': [14.0] * 7,
    },
}


class WeatherServiceHelpersTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_degrees_to_compass(self):
        self.assertEqual(degrees_to_compass(0), 'N')
        self.assertEqual(degrees_to_compass(90), 'E')
        self.assertEqual(degrees_to_compass(180), 'S')
        self.assertEqual(degrees_to_compass(270), 'W')
        self.assertEqual(degrees_to_compass(315), 'NW')
        self.assertEqual(degrees_to_compass(None), 'N/A')

    def test_map_weather_code_day_and_night(self):
        day_clear = map_weather_code(0, is_day=True)
        night_clear = map_weather_code(0, is_day=False)
        self.assertEqual(day_clear['label'], 'Clear Sky')
        self.assertEqual(day_clear['theme'], 'sunny')
        self.assertEqual(day_clear['icon'], 'clear-day')
        self.assertEqual(night_clear['icon'], 'clear-night')

        rain = map_weather_code(63, is_day=True)
        self.assertEqual(rain['theme'], 'rainy')
        self.assertEqual(rain['icon'], 'rain')

        snow = map_weather_code(73, is_day=True)
        self.assertEqual(snow['theme'], 'snowy')

    def test_parse_current_hourly_daily(self):
        current = parse_current_weather(SAMPLE_RAW_WEATHER)
        self.assertEqual(current['temperature'], 27.4)
        self.assertEqual(current['temp_max'], 29.1)
        self.assertEqual(current['temp_min'], 14.2)
        self.assertEqual(current['visibility_km'], 10.0)
        self.assertEqual(current['wind_direction_label'], 'NW')
        self.assertEqual(current['pressure'], 1015)

        hourly = parse_hourly_forecast(SAMPLE_RAW_WEATHER, hours=24)
        self.assertEqual(len(hourly), 24)
        self.assertTrue(hourly[0]['is_now'])
        self.assertEqual(hourly[0]['time'], '2026-12-22T15:00')

        daily = parse_daily_forecast(SAMPLE_RAW_WEATHER)
        self.assertEqual(len(daily), 7)
        self.assertEqual(daily[0]['date'], '2026-12-22')
        self.assertEqual(daily[3]['theme'], 'rainy')


class WeatherViewsTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = Client()

    def test_homepage_renders(self):
        response = self.client.get(reverse('weather:index'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'WeatherNow')
        self.assertContains(response, 'Discover Your Weather')

    def test_search_empty_returns_400(self):
        response = self.client.get(reverse('weather:api_search'), {'q': '   '})
        self.assertEqual(response.status_code, 400)
        self.assertIn('error', response.json())

    def test_search_too_short_returns_400(self):
        response = self.client.get(reverse('weather:api_search'), {'q': 'a'})
        self.assertEqual(response.status_code, 400)

    @patch('weather.views.search_locations', return_value=SAMPLE_GEO_RESULTS)
    def test_search_valid_location(self, mock_search):
        response = self.client.get(reverse('weather:api_search'), {'q': 'Nashik'})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data['results']), 1)
        self.assertEqual(data['results'][0]['name'], 'Nashik')
        mock_search.assert_called_once()

    @patch('weather.services.search_locations', return_value=[])
    def test_weather_location_not_found_returns_404(self, mock_search):
        response = self.client.get(
            reverse('weather:api_weather'), {'city': 'NonExistentCityXYZ'}
        )
        self.assertEqual(response.status_code, 404)
        self.assertIn('No location found', response.json()['error'])

    @patch('weather.services.fetch_weather_raw', return_value=SAMPLE_RAW_WEATHER)
    @patch('weather.services.search_locations', return_value=SAMPLE_GEO_RESULTS)
    def test_weather_bundle_endpoint(self, mock_search, mock_fetch):
        response = self.client.get(reverse('weather:api_weather'), {'city': 'Nashik'})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data['location']['name'], 'Nashik')
        self.assertEqual(data['current']['temperature'], 27.4)
        self.assertEqual(len(data['hourly']), 24)
        self.assertEqual(len(data['daily']), 7)

    @patch('weather.services.fetch_weather_raw', return_value=SAMPLE_RAW_WEATHER)
    @patch('weather.services.search_locations', return_value=SAMPLE_GEO_RESULTS)
    def test_individual_api_endpoints(self, mock_search, mock_fetch):
        r_curr = self.client.get(reverse('weather:api_current'), {'city': 'Nashik'})
        self.assertEqual(r_curr.status_code, 200)
        self.assertIn('current', r_curr.json())

        r_hourly = self.client.get(reverse('weather:api_hourly'), {'city': 'Nashik'})
        self.assertEqual(r_hourly.status_code, 200)
        self.assertEqual(len(r_hourly.json()['hourly']), 24)

        r_daily = self.client.get(reverse('weather:api_forecast'), {'city': 'Nashik'})
        self.assertEqual(r_daily.status_code, 200)
        self.assertEqual(len(r_daily.json()['daily']), 7)

    def test_invalid_coordinates_return_400(self):
        response = self.client.get(
            reverse('weather:api_weather'), {'lat': '999', 'lon': '73.78'}
        )
        self.assertEqual(response.status_code, 400)

    @patch('weather.views.search_locations', side_effect=WeatherServiceError('API down'))
    def test_upstream_failure_returns_502(self, mock_search):
        response = self.client.get(reverse('weather:api_search'), {'q': 'Nashik'})
        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.json()['error'], 'API down')

    @patch('weather.views.get_weather_bundle', side_effect=LocationNotFoundError('Missing'))
    def test_not_found_exception_returns_404(self, mock_bundle):
        response = self.client.get(reverse('weather:api_weather'), {'city': 'GhostTown'})
        self.assertEqual(response.status_code, 404)
