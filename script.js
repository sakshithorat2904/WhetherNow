
/* =================================
   1. SAMPLE WEATHER DATA
================================= */

const sampleWeather = {

    city: "Nashik",

    current: {
        temperature: 28,
        condition: "sunny",
        humidity: 45,
        wind: 12,
        feelsLike: 30
    },

    daily: [
        { date: "2026-12-21", temp: 28, condition: "sunny" },
        { date: "2026-12-22", temp: 27, condition: "cloudy" },
        { date: "2026-12-23", temp: 25, condition: "rain" },
        { date: "2026-12-24", temp: 26, condition: "sunny" },
        { date: "2026-12-25", temp: 29, condition: "cloudy" },
        { date: "2026-12-26", temp: 30, condition: "sunny" },
        { date: "2026-12-27", temp: 24, condition: "rain" }
    ]

};


/* =================================
   2. TEMPERATURE UNIT
================================= */

let unit = "C";


/* =================================
   3. CELSIUS TO FAHRENHEIT
================================= */

function toFahrenheit(c) {
    return (c * 9 / 5) + 32;
}


/* =================================
   4. TEMPERATURE FORMAT
================================= */

function formatTemperature(celsius) {

    const temperature = unit === "C"
        ? celsius
        : toFahrenheit(celsius);

    return `${Math.round(temperature)}°${unit}`;

}


/* =================================
   5. WEATHER EMOJI
================================= */

function getWeatherEmoji(condition) {

    const emojis = {
        sunny: "☀️",
        cloudy: "☁️",
        rain: "🌧️",
        rainy: "🌧️",
        snow: "❄️",
        storm: "⛈️",
        windy: "💨",
        fog: "🌫️"
    };

    return emojis[condition.toLowerCase()] || "🌤️";

}


/* =================================
   6. CURRENT WEATHER RENDERING
================================= */

function renderCurrent(data) {

    document.getElementById("cityName").textContent =
        data.city;

    document.getElementById("temperature").textContent =
        formatTemperature(data.current.temperature);

    document.getElementById("condition").textContent =
        data.current.condition.charAt(0).toUpperCase() +
        data.current.condition.slice(1);

    document.getElementById("feelsLike").textContent =
        `Feels like ${formatTemperature(data.current.feelsLike)}`;

    document.getElementById("humidity").textContent =
        `${data.current.humidity}%`;

    document.getElementById("wind").textContent =
        `${data.current.wind} km/h`;

    document.getElementById("mainEmoji").textContent =
        getWeatherEmoji(data.current.condition);

    // Change background based on weather

    document.body.classList.remove(
        "sunny",
        "cloudy",
        "rainy"
    );

    const condition = data.current.condition.toLowerCase();

    if (condition === "sunny") {
        document.body.classList.add("sunny");
    }
    else if (condition === "cloudy" || condition === "fog") {
        document.body.classList.add("cloudy");
    }
    else {
        document.body.classList.add("rainy");
    }

}


/* =================================
   7. FORECAST RENDERING
================================= */

function renderForecast(days) {

    const forecastContainer =
        document.getElementById("forecastContainer");

    // Clear old forecast cards

    forecastContainer.innerHTML = "";

    // Generate new cards using JavaScript

    days.forEach(day => {

        const dayName = new Date(day.date + "T00:00:00")
            .toLocaleDateString("en-IN", {
                weekday: "short"
            });

        const forecastCard = document.createElement("div");

        forecastCard.className = "forecast-card";

        forecastCard.innerHTML = `
            <h4>${dayName}</h4>

            <div class="forecast-icon">
                ${getWeatherEmoji(day.condition)}
            </div>

            <h3>${formatTemperature(day.temp)}</h3>

            <p>${day.condition}</p>
        `;

        forecastContainer.appendChild(forecastCard);

    });

}


/* =================================
   8. TEMPERATURE TOGGLE
================================= */

const unitToggle =
    document.getElementById("unitToggle");

unitToggle.addEventListener("click", function() {

    // Switch temperature unit

    unit = unit === "C" ? "F" : "C";

    // Update button text

    unitToggle.textContent =
        unit === "C" ? "Switch to °F" : "Switch to °C";

    // Render all temperatures again

    renderCurrent(sampleWeather);

    renderForecast(sampleWeather.daily);

});


/* =================================
   9. CITY SEARCH FUNCTIONALITY
================================= */

const searchForm =
    document.getElementById("searchForm");

const cityInput =
    document.getElementById("cityInput");

const searchMessage =
    document.getElementById("searchMessage");


searchForm.addEventListener("submit", function(event) {

    event.preventDefault();

    const city = cityInput.value.trim();

    // Check empty input

    if (city === "") {

        searchMessage.textContent =
            "Please enter a city name!";

        searchMessage.className = "search-message error";

        cityInput.focus();

        return;

    }

    // Update the city name

    sampleWeather.city = city;

    renderCurrent(sampleWeather);

    searchMessage.textContent =
        `Showing sample weather for ${city}.`;

    searchMessage.className = "search-message success";

});


/* =================================
   10. DISPLAY CURRENT DATE
================================= */

function displayCurrentDate() {

    const today = new Date();

    document.getElementById("currentDate").textContent =
        today.toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        });

}


/* =================================
   11. INITIALIZE DASHBOARD
================================= */

function initializeDashboard() {

    displayCurrentDate();

    renderCurrent(sampleWeather);

    renderForecast(sampleWeather.daily);

}


// Run dashboard

initializeDashboard();
