# WeatherNow – Full-Stack Real-Time Weather Dashboard

**WeatherNow** is a responsive full-stack weather dashboard built with **Django 5.2**, **HTML5**, **CSS3**, **Bootstrap 5**, and **JavaScript**, powered by live data from the **Open-Meteo Geocoding & Weather APIs**.

It upgrades the original static WeatherNow frontend into a complete Django-powered web application while preserving its clean light-slate background, white cards, blue accents (`#0284c7`), and signature gradient hero weather card.

---

## Features

- **Live Global Weather Search**: Search any city, town, or village worldwide with real-time geocoding autocomplete suggestions and keyboard navigation.
- **Zero Hardcoded Weather Data**: All current conditions, hourly forecasts, and 7-day forecasts are fetched live from Open-Meteo via the Django backend.
- **Detailed Current Weather Overview**:
  - Current temperature, weather condition & feels-like temperature
  - Daily high & low temperatures
  - Humidity, wind speed & wind direction (compass + degree indicator with rotating arrow)
  - Atmospheric pressure (hPa), visibility (km) & rain probability
  - Sunrise and sunset times in the searched location's local timezone
- **Dynamic Weather Themes & Day/Night Visuals**:
  - Subtle visual adaptations for sunny, cloudy, rainy, snowy, stormy, and nighttime skies while retaining the core WeatherNow blue palette.
  - Custom day/night-aware inline SVG weather icons.
- **24-Hour Hourly Forecast**: Horizontally scrollable forecast strip with icons, temperatures, and precipitation probability.
- **7-Day Weather Forecast**: Daily cards with condition labels, rain probability, highs/lows, and visual temperature range bars.
- **Celsius / Fahrenheit Toggle**: Instantly converts current, feels-like, high/low, hourly, and 7-day temperatures (saved in `localStorage`).
- **Browser Geolocation ("Use My Location")**: Detects current coordinates with permission handling and reverse-geocodes the location name.
- **Recent Searches History**: Persisted in `localStorage` as clickable chips with a Clear option.
- **Live Local Date & Clock**: Displays the searched location's real-time local date and ticking clock using its IANA timezone.
- **Robust Error & Loading States**: Shimmer loading skeletons, button spinners, inline status feedback, retry banners, and full handling for empty, invalid, or unknown locations and API failures.
- **Responsive Design**: Optimized for mobile, tablet, and desktop viewports.

---

## Technology Stack

- **Frontend**: HTML5, CSS3, JavaScript (ES6+), Bootstrap 5 (utilities & spinner)
- **Backend**: Python 3, Django 5.2
- **APIs**: [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api) & [Open-Meteo Weather Forecast API](https://open-meteo.com/en/docs), OpenStreetMap Nominatim (reverse geocoding with coordinate fallback)
- **Database**: SQLite (default Django database for sessions/admin)

---

## Project Structure

```text
WeatherNow/
├── manage.py
├── requirements.txt
├── .gitignore
├── README.md
├── weather_project/
│   ├── __init__.py
│   ├── asgi.py
│   ├── settings.py
│   ├── urls.py
│   └── wsgi.py
├── weather/
│   ├── __init__.py
│   ├── admin.py
│   ├── apps.py
│   ├── models.py
│   ├── services.py          # Open-Meteo API integration, WMO mapping & caching
│   ├── tests.py             # Unit and API endpoint tests
│   ├── urls.py              # App routes
│   ├── views.py             # Page view & JSON API endpoints
│   └── migrations/
├── templates/
│   └── weather/
│       └── index.html       # Main Django dashboard template
├── static/
│   ├── css/
│   │   └── style.css        # Theme, responsive layout & dynamic weather effects
│   └── js/
│       └── script.js        # Fetch integration, charts/UI rendering & localStorage
├── index.html               # Original Week 2 static version (preserved)
├── style.css                # Original Week 2 static stylesheet (preserved)
└── script.js                # Original Week 2 static script (preserved)
```

---

## Django API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Renders the WeatherNow dashboard |
| `GET` | `/api/search/?q=<query>` | Geocoding search returning matching cities, towns, or villages |
| `GET` | `/api/reverse-geocode/?lat=<lat>&lon=<lon>` | Converts coordinates into a readable location name |
| `GET` | `/api/weather/?city=<name>` or `?lat=<lat>&lon=<lon>` | Combined location, current weather, 24-hour & 7-day forecast |
| `GET` | `/api/current/?city=<name>` or `?lat=<lat>&lon=<lon>` | Current weather conditions only |
| `GET` | `/api/hourly/?city=<name>` or `?lat=<lat>&lon=<lon>` | Next 24 hours forecast (supports optional `&hours=1..48`) |
| `GET` | `/api/forecast/?city=<name>` or `?lat=<lat>&lon=<lon>` | 7-day daily forecast |

---

## Installation & Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/sakshithorat2904/WhetherNow.git
   cd WhetherNow
   ```

2. **Create and activate a virtual environment**
   - Windows (PowerShell):
     ```powershell
     python -m venv venv
     .\venv\Scripts\Activate.ps1
     ```
   - macOS / Linux:
     ```bash
     python3 -m venv venv
     source venv/bin/activate
     ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Apply database migrations**
   ```bash
   python manage.py migrate
   ```

5. **Run the development server**
   ```bash
   python manage.py runserver
   ```

6. **Open the app in your browser**
   Visit `http://127.0.0.1:8000/`

---

## Running Tests & Checks

```bash
python manage.py check
python manage.py test
```

---

## Author

Developed as part of the **SkillMe Web Development Internship**.
Repository: [https://github.com/sakshithorat2904/WhetherNow](https://github.com/sakshithorat2904/WhetherNow)
